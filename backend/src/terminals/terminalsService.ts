import { randomUUID } from 'node:crypto';
import { isAbsolute, relative, resolve as resolvePath } from 'node:path';
import { AppError } from '../common/errors.js';
import type { TerminalPreview } from '../preview/previewService.js';
import { resolveAllowedPath } from '../folders/cwdPolicy.js';
import type { ClaudeSessions } from '../sessions/claudeSessions.js';
import type { AccountId, AppState, SavedTerminal } from '../state/state.schema.js';
import type { StateStore } from '../state/stateStore.js';
import { type ClaudeArgsOptions, type ClaudeLaunch, GUIDED_COMMANDS, type GuidedPurpose, claudeArgs } from './claudeArgs.js';
import { bracketedPaste } from './paste.js';
import { remoteControlName } from './remoteName.js';
import { GitBranchReader } from './gitBranch.js';
import type { TerminalActivity, TerminalAgent } from './sessionState.js';
import { ClaudeBinError } from './spawnClaude.js';
import { TerminalLimitError, type TerminalManager } from './terminalManager.js';

/** running/exited come from memory; stopped = saved in state.json but not in memory (the backend restarted). */
export type TerminalStatus = 'running' | 'exited' | 'stopped';

export type TerminalView = {
  id: string;
  label: string | null;
  cwd: string;
  claudeSessionId: string;
  status: TerminalStatus;
  exitCode: number | null;
  createdAt: string;
  lastOpenedAt: string;
  /** Launched with --remote-control: also reachable from the Claude app (ADR 0017). */
  remoteControl: boolean;
  /** A live dev-server preview on the tailnet (ADR 0018), or null. */
  preview: TerminalPreview | null;
  /** Started by an import (ADR 0019); hidden ones are left out of `list()` until revealed. */
  importId: string | null;
  /** Started by a guided session (ADR 0020); hidden like an import's until revealed. */
  guidedId: string | null;
  hidden: boolean;
  /** The Claude account it runs in (ADR 0027). */
  accountId: AccountId;
  /** The git branch its folder is on, for the pane header (ADR 0036); null outside a repository or with a detached HEAD. */
  branch: string | null;
  /**
   * What its `claude` is doing, from the session hooks (ADR 0031): only for a running normal terminal, else null
   * ("ended" is `status`).
   */
  activity: TerminalActivity | null;
  /** The agents its claude launched, this batch (ADR 0031 point 5); [] when `activity` is null. */
  agents: TerminalAgent[];
};

/**
 * Hidden without being an import's, a guided session's or an app run's: only createLogin starts those. An app run
 * that was revealed has `hidden: false`, like any other, but stays `appRun`.
 */
function isLoginTerminal(saved: SavedTerminal): boolean {
  return saved.hidden && saved.importId === null && saved.guidedId === null && !saved.appRun;
}

/** Opened by the person (not an import's, a guided session's, an app run's or a login): the ones with session state. */
function isNormalTerminal(saved: SavedTerminal): boolean {
  return saved.importId === null && saved.guidedId === null && !saved.appRun && !isLoginTerminal(saved);
}

/** A hidden terminal that runs `/import <requestPath>` in the Workflow (ADR 0019). Only the imports module calls it. */
export type CreateImportTerminal = {
  importId: string;
  /** WORKFLOW_PATH: must be inside ALLOWED_ROOTS and already trusted by Claude Code. */
  cwd: string;
  requestPath: string;
  /** The import's own folder, plus the project folder when the source is one — already resolved. */
  addDirs: string[];
  cols: number;
  rows: number;
};

/** A hidden terminal that runs a guided session's command (ADR 0020). Only the guided module calls it. */
export type CreateGuidedTerminal = {
  guidedId: string;
  /** Chosen by the caller, so the hook's session index exists before the process starts. */
  sessionId: string;
  purpose: GuidedPurpose;
  /** WORKFLOW_PATH for `create`: inside ALLOWED_ROOTS and already trusted by Claude Code. */
  cwd: string;
  inputPath: string;
  /** The guided session's own folder. */
  addDirs: string[];
  cols: number;
  rows: number;
};

/** An account's login terminal (ADR 0027): visible, in DEFAULT_CWD, first message `/login`. Only the accounts call it. */
export type CreateLoginTerminal = {
  accountId: AccountId;
  /** DEFAULT_CWD: inside ALLOWED_ROOTS. */
  cwd: string;
  label: string;
  cols: number;
  rows: number;
};

/** A project's app run (spec correr-a-app): hidden, first message `/run`, in the project's folder. Only appRuns calls it. */
export type CreateAppRunTerminal = {
  /** The project folder, inside ALLOWED_ROOTS and already trusted by Claude Code. */
  cwd: string;
  label: string;
  cols: number;
  rows: number;
};

export type CreateTerminal = {
  cwd: string;
  mode: 'new' | 'resume' | 'continue';
  sessionId?: string;
  label?: string | null;
  cols: number;
  rows: number;
  /** Only the Telegram bot sets it (ADR 0017); the REST body has no such field. */
  remoteControl?: boolean;
  /** Omitted → the active account (ADR 0027). Must exist: ACCOUNT_001. */
  accountId?: AccountId;
};

/** What the terminals need from the accounts (accounts/accountsService.ts). */
export type TerminalAccounts = {
  resolve(id: AccountId): AccountId;
  activeAccountId(): AccountId;
  require(id: AccountId): AccountId;
  prepareLaunch(id: AccountId): Promise<string | undefined>;
};

export type TerminalsServiceDeps = {
  stateStore: StateStore;
  terminalManager: TerminalManager;
  sessions: ClaudeSessions;
  allowedRoots: readonly string[];
  /** DATA_DIR/claude-settings.json when the quota status line is on (step 8). */
  settingsPath?: string;
  /** DATA_DIR/claude-import-settings.json (status line + hooks, ADR 0019). Omitted → imports are refused. */
  importSettingsPath?: string;
  /** DATA_DIR/claude-guided-settings.json (status line + blocking hooks, ADR 0020). Omitted → guided sessions are refused. */
  guidedSettingsPath?: string;
  /**
   * Whether Claude Code already trusts a folder (`isTrustedFolder`, sessions/claudeTrust.ts), in the account
   * whose CLAUDE_CONFIG_DIR is given (`undefined` = the primary). Only launches with nobody at the PTY ask.
   * Omitted → never trusted.
   */
  isTrustedFolder?: (cwd: string, configDir: string | undefined) => Promise<boolean>;
  /**
   * The app's own data folder (DATA_DIR) and how to trust it in an account (`trustFolder`, ADR 0049). An --add-dir
   * folder inside it is trusted on the spot instead of refused with TERMINAL_008. Omitted → refused, as before.
   */
  appDataDir?: { path: string; trust: (configDir: string | undefined) => Promise<boolean> };
  /** The Claude accounts (ADR 0027). Omitted → every terminal runs in the primary, as before. */
  accounts?: TerminalAccounts;
  /** The previews (ADR 0018); omitted when TAILSCALE_BIN is not set — every terminal shows `preview: null`. */
  previews?: { get(terminalId: string): TerminalPreview | undefined };
  /** What the session hooks recorded (ADR 0031; `SessionStateStore`). Omitted → `activity: null` everywhere. */
  sessionState?: { activity(terminalId: string): TerminalActivity; agents(terminalId: string): TerminalAgent[]; clear(terminalId: string): void };
  now?: () => Date;
};

/** Whether `path` is `folder` or under it (case-insensitive on Windows, where the file system is). */
function isInside(folder: string, path: string): boolean {
  const fold = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const rel = relative(fold(resolvePath(folder)), fold(resolvePath(path)));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

const normalizeLabel = (label: string | null | undefined) => (label?.trim() ? label.trim() : null);

/**
 * The terminals' life cycle: joins what survives a restart (state.json) with what does not (the PTYs in
 * TerminalManager). The only place that decides which `claude` to launch, and where.
 */
export class TerminalsService {
  private readonly now: () => Date;
  private readonly branches: GitBranchReader;

  constructor(private readonly deps: TerminalsServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.branches = new GitBranchReader(deps.allowedRoots);
  }

  /** The terminals the grid and the bot show — hidden ones (a running import) are left out. */
  list(): TerminalView[] {
    return [...this.deps.stateStore.read().terminals]
      .filter((saved) => !saved.hidden)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((saved) => this.view(saved));
  }

  get(id: string): TerminalView | undefined {
    const saved = this.saved(id);
    return saved && this.view(saved);
  }

  /** Terminal id by claudeSessionId, for every saved terminal (running, exited or stopped). */
  sessionsInUse(): Map<string, string> {
    return new Map(this.deps.stateStore.read().terminals.map((terminal) => [terminal.claudeSessionId, terminal.id]));
  }

  async create(request: CreateTerminal): Promise<TerminalView> {
    const cwd = resolveAllowedPath(request.cwd, this.deps.allowedRoots);
    const remoteControl = request.remoteControl === true;
    const accountId = request.accountId === undefined ? this.activeAccount() : this.requireAccount(request.accountId);
    const configDir = await this.deps.accounts?.prepareLaunch(accountId);
    if (remoteControl) await this.assertTrusted(cwd, configDir);
    const launch = await this.launchFor(cwd, request);
    const id = randomUUID();
    this.spawn(id, cwd, launch, request, {
      remoteControl: remoteControl ? await this.remoteControlFor(cwd, launch) : undefined,
      configDir,
      trackState: true,
    });

    const at = this.now().toISOString();
    const saved: SavedTerminal = {
      id,
      label: normalizeLabel(request.label),
      cwd,
      claudeSessionId: launch.sessionId,
      createdAt: at,
      updatedAt: at,
      lastOpenedAt: at,
      remoteControl,
      importId: null,
      guidedId: null,
      accountId,
      hidden: false,
      addDirs: [],
      appRun: false,
    };
    await this.save(saved, { touch: true });
    return this.view(saved);
  }

  /**
   * Starts an import's hidden terminal: a new conversation whose first message is `/import <requestPath>`,
   * with the imports' --settings and --add-dir folders (ADR 0019). The folder must already be trusted —
   * nobody is at the PTY to answer the trust dialog, whose default is "No, exit".
   */
  async createImport(request: CreateImportTerminal): Promise<TerminalView> {
    const settingsPath = this.deps.importSettingsPath;
    if (settingsPath === undefined) throw new Error('imports need importSettingsPath');
    const cwd = resolveAllowedPath(request.cwd, this.deps.allowedRoots);
    const accountId = this.activeAccount();
    const configDir = await this.deps.accounts?.prepareLaunch(accountId);
    await this.assertTrusted(cwd, configDir, request.addDirs);
    const launch: ClaudeLaunch = { kind: 'import', sessionId: randomUUID(), requestPath: request.requestPath };
    const id = randomUUID();
    this.spawn(id, cwd, launch, request, { settingsPath, addDirs: request.addDirs, configDir });

    const at = this.now().toISOString();
    const saved: SavedTerminal = {
      id,
      label: 'Importação',
      cwd,
      claudeSessionId: launch.sessionId,
      createdAt: at,
      updatedAt: at,
      lastOpenedAt: at,
      remoteControl: false,
      importId: request.importId,
      guidedId: null,
      accountId,
      hidden: true,
      addDirs: request.addDirs,
      appRun: false,
    };
    // Not a recent folder: the user never picked the Workflow for this terminal.
    await this.save(saved, { touch: false });
    return this.view(saved);
  }

  /**
   * Starts a guided session's hidden terminal (ADR 0020): a new conversation whose first message is the
   * purpose's command, with the guided --settings, --add-dir and --permission-mode default. Like an import, the
   * folder must already be trusted.
   */
  async createGuided(request: CreateGuidedTerminal): Promise<TerminalView> {
    const settingsPath = this.deps.guidedSettingsPath;
    if (settingsPath === undefined) throw new Error('guided sessions need guidedSettingsPath');
    const cwd = resolveAllowedPath(request.cwd, this.deps.allowedRoots);
    const accountId = this.activeAccount();
    const configDir = await this.deps.accounts?.prepareLaunch(accountId);
    await this.assertTrusted(cwd, configDir, request.addDirs);
    if (this.sessionsInUse().has(request.sessionId)) throw new AppError('TERMINAL_003');
    const launch: ClaudeLaunch = { kind: 'guided', sessionId: request.sessionId, purpose: request.purpose, inputPath: request.inputPath };
    const id = randomUUID();
    this.spawn(id, cwd, launch, request, { settingsPath, addDirs: request.addDirs, permissionMode: 'default', configDir });

    const at = this.now().toISOString();
    const saved: SavedTerminal = {
      id,
      label: GUIDED_COMMANDS[request.purpose].label,
      cwd,
      claudeSessionId: launch.sessionId,
      createdAt: at,
      updatedAt: at,
      lastOpenedAt: at,
      remoteControl: false,
      importId: null,
      guidedId: request.guidedId,
      accountId,
      hidden: true,
      addDirs: request.addDirs,
      appRun: false,
    };
    // Not a recent folder: the user never picked the Workflow for this terminal.
    await this.save(saved, { touch: false });
    return this.view(saved);
  }

  /**
   * Starts an account's login terminal (ADR 0027), whose first message is `/login`. It is hidden: a login is not a
   * project, so it never shows in the grid, and the app shows it in a window of its own. The owner closes it after
   * also answering the account's first-run dialogs — a guided session or an import started later has nobody at its
   * PTY. One left behind (the browser closed mid-login) is replaced here, or goes with the account.
   */
  async createLogin(request: CreateLoginTerminal): Promise<TerminalView> {
    const cwd = resolveAllowedPath(request.cwd, this.deps.allowedRoots);
    const accountId = this.requireAccount(request.accountId);
    await this.closeLogins(accountId);
    const configDir = await this.deps.accounts?.prepareLaunch(accountId);
    const launch: ClaudeLaunch = { kind: 'login', sessionId: randomUUID() };
    const id = randomUUID();
    this.spawn(id, cwd, launch, request, { configDir });

    const at = this.now().toISOString();
    const saved: SavedTerminal = {
      id,
      label: request.label,
      cwd,
      claudeSessionId: launch.sessionId,
      createdAt: at,
      updatedAt: at,
      lastOpenedAt: at,
      remoteControl: false,
      importId: null,
      guidedId: null,
      accountId,
      hidden: true,
      addDirs: [],
      appRun: false,
    };
    // Not a recent folder: the owner never picked it for this terminal.
    await this.save(saved, { touch: false });
    return this.view(saved);
  }

  /**
   * Starts a project's app-run terminal: a new conversation in the active account whose first message is `/run`.
   * Like an import, nobody is at the PTY, so the folder must already be trusted. It is not a recent folder, and
   * it never reaches the history when closed (an app run is not a conversation to resume).
   */
  async createAppRun(request: CreateAppRunTerminal): Promise<TerminalView> {
    const cwd = resolveAllowedPath(request.cwd, this.deps.allowedRoots);
    const accountId = this.activeAccount();
    const configDir = await this.deps.accounts?.prepareLaunch(accountId);
    await this.assertTrusted(cwd, configDir);
    const launch: ClaudeLaunch = { kind: 'run', sessionId: randomUUID() };
    const id = randomUUID();
    this.spawn(id, cwd, launch, request, { configDir });

    const at = this.now().toISOString();
    const saved: SavedTerminal = {
      id,
      label: request.label,
      cwd,
      claudeSessionId: launch.sessionId,
      createdAt: at,
      updatedAt: at,
      lastOpenedAt: at,
      remoteControl: false,
      importId: null,
      guidedId: null,
      accountId,
      hidden: true,
      addDirs: [],
      appRun: true,
    };
    await this.save(saved, { touch: false });
    return this.view(saved);
  }

  /**
   * At startup: the app runs of a previous backend are gone with their PTYs, so their saved terminals go too
   * (they would show as `stopped` terminals nobody asked for).
   */
  dropAppRuns(): void {
    this.deps.stateStore.update((draft) => {
      draft.terminals = draft.terminals.filter((terminal) => !terminal.appRun);
    });
  }

  /** Ends an account's login terminals, running or not. */
  async closeLogins(accountId: AccountId): Promise<void> {
    const logins = this.deps.stateStore.read().terminals.filter((saved) => isLoginTerminal(saved) && this.resolveAccount(saved.accountId) === accountId);
    for (const saved of logins) await this.close(saved.id);
  }

  /** The size of a terminal's conversation in tokens (ADR 0027), before "Continuar noutra conta". */
  async contextTokens(id: string): Promise<number | null> {
    const saved = this.saved(id);
    if (!saved) throw new AppError('TERMINAL_001');
    return this.deps.sessions.contextTokens(saved.cwd, saved.claudeSessionId);
  }

  /** A stored account id as the API shows it: one that was removed reads as the primary. */
  accountOf(id: AccountId): AccountId {
    return this.resolveAccount(id);
  }

  /**
   * How many terminals of an account are running now (a removal is refused while any is). A login terminal does not
   * count: the owner cannot see it, so it could block a removal with nothing to close.
   */
  runningCount(accountId: AccountId): number {
    return this.deps.stateStore
      .read()
      .terminals.filter(
        (saved) => !isLoginTerminal(saved) && this.resolveAccount(saved.accountId) === accountId && this.deps.terminalManager.get(saved.id)?.status === 'running',
      ).length;
  }

  /**
   * Types text into a running terminal as one bracketed paste, then Enter — what the keyboard would do, for a
   * guided session's free-text answer (ADR 0020). Control characters are stripped first (bracketedPaste).
   */
  async paste(id: string, text: string): Promise<void> {
    if (!this.saved(id)) throw new AppError('TERMINAL_001');
    if (this.deps.terminalManager.get(id)?.status !== 'running') throw new AppError('TERMINAL_006', 'Terminal is not running');
    this.deps.terminalManager.write(id, bracketedPaste(text));
    // Enter apart from the paste, as a person would (the spike sent it 300 ms later).
    await new Promise((resolve) => setTimeout(resolve, 150));
    this.deps.terminalManager.write(id, '\r');
  }

  /**
   * Resolves true once the terminal has printed nothing for `quietMs` (the TUI finished drawing), false if that does
   * not happen within `timeoutMs` or the terminal is not there. A resumed guided session only takes a paste then.
   */
  async waitForQuiet(id: string, { quietMs, timeoutMs }: { quietMs: number; timeoutMs: number }): Promise<boolean> {
    let lastOutputAt = Date.now();
    const subscription = this.deps.terminalManager.attach(id, { onData: () => void (lastOutputAt = Date.now()), onExit: () => {} });
    if (!subscription) return false;
    try {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (Date.now() - lastOutputAt >= quietMs) return this.deps.terminalManager.get(id)?.status === 'running';
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return false;
    } finally {
      subscription.detach();
    }
  }

  /** Makes a hidden terminal a normal one in the grid ("Ver terminal"). */
  reveal(id: string): TerminalView {
    if (!this.saved(id)) throw new AppError('TERMINAL_001');
    const at = this.now().toISOString();
    this.deps.stateStore.update((draft) => {
      const terminal = draft.terminals.find((t) => t.id === id);
      if (terminal) Object.assign(terminal, { hidden: false, updatedAt: at });
    });
    return this.view(this.saved(id)!);
  }

  private async save(saved: SavedTerminal, { touch }: { touch: boolean }): Promise<void> {
    try {
      this.deps.stateStore.update((draft) => {
        draft.terminals.push(saved);
        if (touch) touchFolder(draft, saved.cwd, saved.createdAt);
      });
    } catch (error) {
      // A terminal that is not saved could never be listed or closed: do not leave its process behind.
      await this.deps.terminalManager.kill(saved.id);
      throw error;
    }
  }

  /**
   * Brings back an exited or stopped terminal, keeping its id, label and position: `--resume` when the
   * conversation is saved. Claude Code does not save a session that never had a message, so without a
   * .jsonl there is nothing to resume — the same terminal starts a new conversation with the same UUID
   * (`freshSession: true`, the UI says so).
   *
   * A terminal saved with Remote Control comes back with it; `remoteControl: true` turns it on (the bot).
   * It comes back in its own account; `accountId` reopens it in another one ("Continuar noutra conta": the
   * conversation is shared, ADR 0027) and is saved.
   */
  async reopen(
    id: string,
    size: { cols: number; rows: number },
    options: { remoteControl?: boolean; accountId?: AccountId } = {},
  ): Promise<TerminalView & { freshSession: boolean }> {
    const saved = this.saved(id);
    if (!saved) throw new AppError('TERMINAL_001');
    const inMemory = this.deps.terminalManager.get(id);
    if (inMemory?.status === 'running') throw new AppError('TERMINAL_006');
    // ALLOWED_ROOTS may have changed since the terminal was opened.
    const cwd = resolveAllowedPath(saved.cwd, this.deps.allowedRoots);
    const remoteControl = options.remoteControl ?? saved.remoteControl;
    const accountId = options.accountId === undefined ? this.resolveAccount(saved.accountId) : this.requireAccount(options.accountId);
    const configDir = await this.deps.accounts?.prepareLaunch(accountId);
    if (remoteControl) await this.assertTrusted(cwd, configDir);
    // A hidden terminal's --add-dir folders: an untrusted one stops it at a dialog nobody answers.
    if (saved.addDirs.length > 0) await this.assertTrusted(cwd, configDir, saved.addDirs);
    const freshSession = !this.deps.sessions.hasSession(cwd, saved.claudeSessionId);
    const launch: ClaudeLaunch = { kind: freshSession ? 'new' : 'resume', sessionId: saved.claudeSessionId };
    const remote = remoteControl ? await this.remoteControlFor(cwd, launch) : undefined;

    if (inMemory) await this.deps.terminalManager.kill(id); // exited: forget it so the id can be reused
    // An import's or a guided session's terminal keeps its hooks and folders; it never gets its first prompt again.
    const hiddenLaunch: ClaudeArgsOptions =
      saved.importId !== null
        ? { settingsPath: this.deps.importSettingsPath, addDirs: saved.addDirs }
        : saved.guidedId !== null
          ? { settingsPath: this.deps.guidedSettingsPath, addDirs: saved.addDirs, permissionMode: 'default' }
          : {};
    this.spawn(id, cwd, launch, size, { remoteControl: remote, ...hiddenLaunch, configDir, trackState: isNormalTerminal(saved) });

    const at = this.now().toISOString();
    this.deps.stateStore.update((draft) => {
      const terminal = draft.terminals.find((t) => t.id === id);
      if (terminal) Object.assign(terminal, { cwd, remoteControl, accountId, lastOpenedAt: at, updatedAt: at });
      if (saved.importId === null && saved.guidedId === null && !saved.appRun) touchFolder(draft, cwd, at);
    });
    return { ...this.view(this.saved(id)!), freshSession };
  }

  /**
   * Ends the process but keeps the terminal, which shows as stopped with Reopen — what the bot's /parar does
   * (unlike close, it does not move to the history).
   */
  async stop(id: string): Promise<TerminalView> {
    const saved = this.saved(id);
    if (!saved) throw new AppError('TERMINAL_001');
    await this.deps.terminalManager.kill(id);
    return this.view(saved);
  }

  rename(id: string, label: string | null): TerminalView {
    if (!this.saved(id)) throw new AppError('TERMINAL_001');
    const at = this.now().toISOString();
    this.deps.stateStore.update((draft) => {
      const terminal = draft.terminals.find((t) => t.id === id);
      if (terminal) Object.assign(terminal, { label: normalizeLabel(label), updatedAt: at });
    });
    return this.view(this.saved(id)!);
  }

  /** Kills the process tree and moves the terminal to the history, with a summary from its .jsonl. A login leaves no history. */
  async close(id: string): Promise<void> {
    const saved = this.saved(id);
    if (!saved) throw new AppError('TERMINAL_001');
    await this.deps.terminalManager.kill(id);
    this.deps.sessionState?.clear(id);
    if (isLoginTerminal(saved) || saved.appRun) {
      this.deps.stateStore.update((draft) => {
        draft.terminals = draft.terminals.filter((t) => t.id !== id);
      });
      return;
    }
    // readSummary never throws: a missing or odd .jsonl leaves the history entry without a summary.
    const { summary, summarySource } = await this.deps.sessions.readSummary(saved.cwd, saved.claudeSessionId);
    const closedAt = this.now().toISOString();
    this.deps.stateStore.update((draft) => {
      draft.terminals = draft.terminals.filter((t) => t.id !== id);
      draft.closedTerminals.push({
        id: saved.id,
        label: saved.label,
        cwd: saved.cwd,
        claudeSessionId: saved.claudeSessionId,
        openedAt: saved.createdAt,
        closedAt,
        summary,
        summarySource,
        accountId: saved.accountId,
      });
    });
  }

  private async launchFor(cwd: string, request: CreateTerminal): Promise<ClaudeLaunch> {
    if (request.mode === 'new') return { kind: 'new', sessionId: randomUUID() };
    const sessionId = request.mode === 'continue' ? await this.deps.sessions.latestSessionId(cwd) : request.sessionId;
    if (!sessionId) throw new AppError(request.mode === 'continue' ? 'SESSION_001' : 'COMMON_001');
    // Two processes writing the same .jsonl would corrupt the conversation.
    if (this.sessionsInUse().has(sessionId)) throw new AppError('TERMINAL_003');
    if (!this.deps.sessions.hasSession(cwd, sessionId)) throw new AppError('TERMINAL_004');
    return { kind: 'resume', sessionId };
  }

  /**
   * The folder, and each --add-dir folder, must already be trusted in the account. Since Claude Code 2.1.327 an
   * untrusted --add-dir folder opens its own dialog ("Adding a new directory"), whose default is "No, exit".
   */
  private async assertTrusted(cwd: string, configDir: string | undefined, addDirs: readonly string[] = []): Promise<void> {
    const trusted = (folder: string) => this.deps.isTrustedFolder?.(folder, configDir) ?? Promise.resolve(false);
    if (!(await trusted(cwd))) throw new AppError('TERMINAL_007');
    for (const dir of addDirs) {
      if (await trusted(dir)) continue;
      // The app's own folder is the app's to trust (ADR 0049): written once per account, then checked again.
      const own = this.deps.appDataDir;
      if (own && isInside(own.path, dir) && (await own.trust(configDir)) && (await trusted(dir))) continue;
      throw new AppError('TERMINAL_008');
    }
  }

  private activeAccount(): AccountId {
    return this.deps.accounts?.activeAccountId() ?? 'primary';
  }

  private resolveAccount(id: AccountId): AccountId {
    return this.deps.accounts?.resolve(id) ?? 'primary';
  }

  private requireAccount(id: AccountId): AccountId {
    if (this.deps.accounts) return this.deps.accounts.require(id);
    if (id !== 'primary') throw new AppError('ACCOUNT_001');
    return id;
  }

  /** A new conversation gets Claude Code's automatic name (it follows the first prompt); a resumed one, "project · title". */
  private async remoteControlFor(cwd: string, launch: ClaudeLaunch): Promise<{ name?: string }> {
    if (launch.kind === 'new') return {};
    const info = await this.deps.sessions.sessionInfo(cwd, launch.sessionId);
    const name = remoteControlName(cwd, info?.preview ?? null);
    return name === undefined ? {} : { name };
  }

  private spawn(
    id: string,
    cwd: string,
    launch: ClaudeLaunch,
    size: { cols: number; rows: number },
    {
      remoteControl,
      settingsPath = this.deps.settingsPath,
      addDirs,
      permissionMode,
      configDir,
      trackState = false,
    }: { remoteControl?: { name?: string }; configDir?: string; trackState?: boolean } & ClaudeArgsOptions = {},
  ): void {
    const args = claudeArgs(launch, { settingsPath, remoteControl, addDirs, permissionMode });
    // A normal terminal: its hooks write under its id (ADR 0031) — an earlier run's events must not show.
    const stateId = trackState && this.deps.sessionState ? id : undefined;
    if (stateId) this.deps.sessionState!.clear(stateId);
    try {
      this.deps.terminalManager.create({ id, cwd, cols: size.cols, rows: size.rows, args, configDir, ...(stateId ? { stateId } : {}) });
    } catch (error) {
      if (error instanceof TerminalLimitError) throw new AppError('TERMINAL_002');
      if (error instanceof ClaudeBinError) throw new AppError('TERMINAL_005');
      throw error;
    }
  }

  private saved(id: string): SavedTerminal | undefined {
    return this.deps.stateStore.read().terminals.find((terminal) => terminal.id === id);
  }

  /** Only a running normal terminal has session state (ADR 0031). */
  private sessionStateOf(saved: SavedTerminal, running: boolean): Pick<TerminalView, 'activity' | 'agents'> {
    const store = this.deps.sessionState;
    if (!store || !running || !isNormalTerminal(saved)) return { activity: null, agents: [] };
    return { activity: store.activity(saved.id), agents: store.agents(saved.id) };
  }

  private view(saved: SavedTerminal): TerminalView {
    const inMemory = this.deps.terminalManager.get(saved.id);
    return {
      id: saved.id,
      label: saved.label,
      cwd: saved.cwd,
      claudeSessionId: saved.claudeSessionId,
      status: inMemory?.status ?? 'stopped',
      exitCode: inMemory?.exitCode ?? null,
      createdAt: saved.createdAt,
      lastOpenedAt: saved.lastOpenedAt,
      remoteControl: saved.remoteControl,
      preview: this.deps.previews?.get(saved.id) ?? null,
      importId: saved.importId,
      guidedId: saved.guidedId,
      hidden: saved.hidden,
      accountId: this.resolveAccount(saved.accountId),
      branch: this.branches.branchOf(saved.cwd),
      ...this.sessionStateOf(saved, inMemory?.status === 'running'),
    };
  }
}

/** Opening a terminal in a folder makes it a recent one (or refreshes it). */
function touchFolder(draft: AppState, path: string, at: string): void {
  const folder = draft.folders.find((f) => f.path === path);
  if (folder) folder.lastUsedAt = at;
  else draft.folders.push({ path, favorite: false, lastUsedAt: at });
}
