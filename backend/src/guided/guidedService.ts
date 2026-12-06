import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppError } from '../common/errors.js';
import { type ClaudeSessions, isUuid } from '../sessions/claudeSessions.js';
import { atomicWrite } from '../state/atomicWrite.js';
import { GUIDED_COMMANDS } from '../terminals/claudeArgs.js';
import type { TerminalsService } from '../terminals/terminalsService.js';
import { GUIDED_EVENTS, GUIDED_FILES, type GuidedEvent } from './guidedFiles.js';
import { type FeedEntry, TranscriptFeed, feedPage } from './transcriptFeed.js';
import {
  type CreateResult,
  type GuidedControl,
  type GuidedDisplay,
  type GuidedMeta,
  type GuidedMode,
  type GuidedPurpose,
  type GuidedView,
  type PendingFile,
  createResultSchema,
  guidedControlSchema,
  guidedMetaSchema,
  pendingFileSchema,
} from './guided.schemas.js';

/** Nobody sees this terminal until it is revealed; the grid resizes it then. */
const HIDDEN_SIZE = { cols: 120, rows: 40 };

const PENDING_FILE = /^pending-([0-9a-f-]{36})\.json$/i;

export type GuidedServiceDeps = {
  dataDir: string;
  terminals: Pick<TerminalsService, 'createGuided' | 'get' | 'reveal' | 'close' | 'reopen' | 'paste' | 'stop' | 'waitForQuiet'>;
  /** Waking a paused session (ADR 0022): how long for SessionStart and then the quiet screen. Tests shorten it. */
  wake?: { timeoutMs: number; quietMs: number };
  /** Where the session's .jsonl is (ClaudeSessions.fileOf). */
  sessions: Pick<ClaudeSessions, 'fileOf'>;
  feed?: TranscriptFeed;
  /** Whether a hook process is still waiting (its pid); tests replace it. */
  isAlive?: (pid: number) => boolean;
  now?: () => Date;
};

export type StartGuided = {
  purpose: GuidedPurpose;
  /** Where claude runs (WORKFLOW_PATH for `create`). */
  cwd: string;
  /** The content of the purpose's input file (the brief), written by the backend — never on the command line. */
  input: string;
  /** More files the skill reads, next to the input (`upwork`: a copy of profile.md). Plain names, never paths. */
  files?: Record<string, string>;
};

/** A file name the backend may write in a session folder: no separators, no dot-files, not one of the session's own. */
const EXTRA_FILE = /^[a-z0-9][a-z0-9-]*\.md$/;

/**
 * Purposes whose session never ends by a result (ADR 0022): `result.json` is not theirs, and a stopped terminal is
 * a pause — the session waits, saved, for the next message.
 */
const OPEN_ENDED: readonly GuidedPurpose[] = ['upwork'];

/** Purposes that can continue in the Claude app (ADR 0033): only the creation for now. */
const REMOTE_PURPOSES: readonly GuidedPurpose[] = ['create'];

/**
 * The only line the backend writes to turn remote control on: fixed, built here, never from the client (ADR 0033).
 * The name is the screen's, without the Workflow command behind it (ADR 0048).
 */
export function remoteControlLine(purpose: GuidedPurpose): string {
  return `/remote-control ${GUIDED_COMMANDS[purpose].label}`;
}

/**
 * Measured with the real claude (spec upwork step 5, 4 of 4): a paste right at SessionStart, or right after the spawn,
 * is lost; after SessionStart and then 1 s of a quiet screen it lands (2.9–5.7 s after the spawn).
 */
const DEFAULT_WAKE = { timeoutMs: 60_000, quietMs: 1000 };

/**
 * Guided sessions (ADR 0020): a hidden terminal driven through blocking hooks. A session **is** its folder,
 * `DATA_DIR/guided/<id>/`, and its status is never stored — it is derived from the result, the terminal, the
 * pending requests and the last hook event. Generic: it does not know what `/create` asks.
 */
export class GuidedService {
  private readonly now: () => Date;
  private readonly isAlive: (pid: number) => boolean;
  private readonly feedReader: TranscriptFeed;
  private readonly wakeTiming: { timeoutMs: number; quietMs: number };
  /** Sessions being woken by a message: a second message meanwhile is refused, not pasted twice. */
  private readonly waking = new Set<string>();

  constructor(private readonly deps: GuidedServiceDeps) {
    this.wakeTiming = deps.wake ?? DEFAULT_WAKE;
    this.now = deps.now ?? (() => new Date());
    this.isAlive = deps.isAlive ?? processIsAlive;
    this.feedReader = deps.feed ?? new TranscriptFeed();
  }

  private get guidedDir(): string {
    return join(this.deps.dataDir, GUIDED_FILES.dir);
  }

  private dirOf(id: string): string {
    return join(this.guidedDir, id);
  }

  /** Backend-only (ADR 0021 point 3): outside guided/**, where Claude may write. */
  private controlOf(id: string): string {
    return join(this.deps.dataDir, GUIDED_FILES.control, `${id}.json`);
  }

  private indexOf(sessionId: string): string {
    return join(this.guidedDir, GUIDED_FILES.bySession, sessionId.toLowerCase());
  }

  /** Writes the input file and the hook's index, then starts the hidden terminal. Nothing half-made stays behind. */
  async start({ purpose, cwd, input, files = {} }: StartGuided): Promise<GuidedView> {
    const inputFile = GUIDED_COMMANDS[purpose].inputFile;
    for (const name of Object.keys(files)) {
      if (!EXTRA_FILE.test(name) || name === inputFile) throw new Error(`not a guided session file name: ${name}`);
    }
    const id = randomUUID();
    const sessionId = randomUUID();
    const dir = this.dirOf(id);
    const inputPath = join(dir, inputFile);
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(this.guidedDir, GUIDED_FILES.bySession), { recursive: true });
    mkdirSync(join(this.deps.dataDir, GUIDED_FILES.control), { recursive: true });
    try {
      // Before the process: a destination born after this instant is the session's own (ADR 0021 point 1).
      writeFileSync(this.controlOf(id), JSON.stringify({ version: 1, mode: 'ask', startedAt: this.now().toISOString(), purpose } satisfies GuidedControl));
      writeFileSync(inputPath, input.endsWith('\n') ? input : `${input}\n`);
      for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
      // Before the process starts: the hook ignores a session it cannot find.
      writeFileSync(this.indexOf(sessionId), id);
      const terminal = await this.deps.terminals.createGuided({
        guidedId: id,
        sessionId,
        purpose,
        cwd,
        inputPath,
        addDirs: [dir],
        ...HIDDEN_SIZE,
      });
      const meta: GuidedMeta = { id, purpose, terminalId: terminal.id, claudeSessionId: sessionId, createdAt: this.now().toISOString() };
      writeFileSync(join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
      return this.view(meta);
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      rmSync(this.indexOf(sessionId), { force: true });
      rmSync(this.controlOf(id), { force: true });
      throw error;
    }
  }

  /** Open sessions of a purpose, oldest first. A folder without a valid meta.json (a start that died) is not one. */
  list(purpose: GuidedPurpose): GuidedView[] {
    if (!existsSync(this.guidedDir)) return [];
    return readdirSync(this.guidedDir)
      .filter(isUuid)
      .map((name) => readMeta(this.dirOf(name)))
      .filter((meta): meta is GuidedMeta => meta !== null && meta.purpose === purpose)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((meta) => this.view(meta));
  }

  get(id: string): GuidedView {
    return this.view(this.meta(id));
  }

  /**
   * The conversation so far, from the session's .jsonl, with the brief as its first entry (in place of the slash
   * command that carried it). `after` = how many entries the client has (feedPage).
   */
  async feed(id: string, after: number): Promise<{ entries: FeedEntry[]; cursor: string }> {
    const meta = this.meta(id);
    const brief: FeedEntry = { id: 'brief', type: 'user-text', text: this.readInput(meta), at: meta.createdAt };
    const cwd = this.deps.terminals.get(meta.terminalId)?.cwd;
    const transcript = cwd === undefined ? [] : await this.feedReader.read(this.deps.sessions.fileOf(cwd, meta.claudeSessionId));
    return feedPage([brief, ...transcript], after);
  }

  /** The owner's answer to an AskUserQuestion: one answer per question, keyed by the question's text. */
  async answer(id: string, { requestId, answers }: { requestId: string; answers: Record<string, string> }): Promise<void> {
    const meta = this.meta(id);
    const pending = this.livePending(meta);
    if (pending?.type !== 'question' || pending.requestId !== requestId) throw new AppError('GUIDED_002');
    const missing = pending.questions.filter((q) => !(q.question in answers)).map((q) => q.question);
    const unknown = Object.keys(answers).filter((key) => !pending.questions.some((q) => q.question === key));
    if (missing.length > 0 || unknown.length > 0) {
      throw new AppError('COMMON_001', undefined, [
        ...missing.map((q) => ({ field: 'answers', message: `falta a resposta a: ${q}` })),
        ...unknown.map((q) => ({ field: 'answers', message: `pergunta desconhecida: ${q}` })),
      ]);
    }
    await atomicWrite(join(this.dirOf(id), `answer-${requestId}.json`), JSON.stringify({ requestId, answers }));
  }

  async permission(id: string, { requestId, decision }: { requestId: string; decision: 'allow' | 'deny' }): Promise<void> {
    const meta = this.meta(id);
    const pending = this.livePending(meta);
    if (pending?.type !== 'permission' || pending.requestId !== requestId) throw new AppError('GUIDED_002');
    await atomicWrite(join(this.dirOf(id), `answer-${requestId}.json`), JSON.stringify({ requestId, decision }));
  }

  /**
   * Perguntar or Automático (ADR 0021). Switching to auto also allows the permissions already waiting — the hook
   * only reads the mode for the requests that come after.
   */
  async setMode(id: string, mode: GuidedMode): Promise<GuidedView> {
    const meta = this.meta(id);
    await this.writeControl(meta, { mode });
    if (mode === 'auto') {
      for (const { pending } of this.pendings(meta).filter((p) => p.alive && p.pending.type === 'permission')) {
        await atomicWrite(join(this.dirOf(meta.id), `answer-${pending.requestId}.json`), JSON.stringify({ requestId: pending.requestId, decision: 'allow' }));
      }
    }
    return this.view(meta);
  }

  /**
   * "Continuar no Claude app" (ADR 0033): marks the session remote **before** writing the fixed line
   * `/remote-control <label> · <purpose>` into the PTY, so the questions that follow already go to Claude Code's own
   * prompts. Only `create`, only while claude waits for text, only once. Nothing from the client reaches the PTY.
   */
  async continueInApp(id: string, display: GuidedDisplay): Promise<GuidedView> {
    const meta = this.meta(id);
    if (!REMOTE_PURPOSES.includes(meta.purpose)) throw new AppError('GUIDED_006');
    if (this.control(meta).remote) throw new AppError('GUIDED_005');
    if (this.waking.has(meta.id)) throw new AppError('GUIDED_004');
    const view = this.view(meta);
    if (view.status === 'stopped' || view.status === 'done' || view.status === 'failed') throw new AppError('GUIDED_003');
    if (view.status !== 'waiting-text') throw new AppError('GUIDED_004');
    await this.writeControl(meta, { remote: true, display });
    // A local slash command fires no Stop; the TUI's idle Notification follows (~60 s, measured in the spike).
    this.writeEvent(meta.id, 'UserPromptSubmit');
    try {
      await this.deps.terminals.paste(meta.terminalId, remoteControlLine(meta.purpose));
    } catch (error) {
      // The line never reached claude: the page answers again.
      await this.writeControl(meta, { remote: false, display: undefined });
      this.writeEvent(meta.id, 'Stop');
      throw error;
    }
    return this.view(meta);
  }

  /** Esconder aqui ↔ Manter aberto, after the fact. Only for a session already in the Claude app. */
  async setDisplay(id: string, display: GuidedDisplay): Promise<GuidedView> {
    const meta = this.meta(id);
    if (!this.control(meta).remote) throw new AppError('GUIDED_004');
    await this.writeControl(meta, { display });
    return this.view(meta);
  }

  /**
   * Free text from the owner, typed into the PTY as a bracketed paste. Only while claude waits for it:
   * writing in the middle of a turn scrambles the TUI.
   */
  async message(id: string, text: string): Promise<void> {
    const meta = this.meta(id);
    if (this.waking.has(meta.id)) throw new AppError('GUIDED_004');
    // A paused session that never ends (ADR 0022) wakes up for the message: writing is how the owner comes back.
    if (OPEN_ENDED.includes(meta.purpose) && this.view(meta).status === 'stopped') await this.wake(meta);
    const view = this.view(meta);
    if (view.status === 'stopped' || view.status === 'done' || view.status === 'failed') throw new AppError('GUIDED_003');
    if (view.status !== 'waiting-text' && view.status !== 'needs-you') throw new AppError('GUIDED_004');
    // The hook's UserPromptSubmit follows; recording it now stops a second message slipping in before it.
    this.writeEvent(meta.id, 'UserPromptSubmit');
    await this.deps.terminals.paste(meta.terminalId, text);
  }

  /**
   * Brings back a stopped session (`--resume`, through the terminal's reopen). A question or permission that was
   * waiting died with its hook; the resumed conversation sits at the prompt, so it shows as waiting for text.
   */
  async resume(id: string, size: { cols: number; rows: number }): Promise<GuidedView> {
    const meta = this.meta(id);
    for (const file of this.pendingFiles(meta.id)) rmSync(join(this.dirOf(meta.id), file), { force: true });
    // The resumed process has no remote control (ADR 0033, decided 2026-11-18): questions come back to the page.
    if (this.control(meta).remote) await this.writeControl(meta, { remote: false, display: undefined });
    await this.deps.terminals.reopen(meta.terminalId, size);
    this.writeEvent(meta.id, 'Stop');
    return this.view(meta);
  }

  /**
   * `--resume` and wait until the TUI takes a paste: the real SessionStart, then a quiet screen (DEFAULT_WAKE). Unlike
   * `resume`, no Stop is written up front — the session shows as working until it is ready. Not ready in time → the
   * Stop is written anyway (the TUI is up, only slow) and GUIDED_004, so the owner's retry goes through.
   */
  private async wake(meta: GuidedMeta): Promise<void> {
    this.waking.add(meta.id);
    try {
      for (const file of this.pendingFiles(meta.id)) rmSync(join(this.dirOf(meta.id), file), { force: true });
      rmSync(join(this.dirOf(meta.id), 'event.json'), { force: true });
      await this.deps.terminals.reopen(meta.terminalId, HIDDEN_SIZE);
      const { timeoutMs, quietMs } = this.wakeTiming;
      const deadline = Date.now() + timeoutMs;
      while (this.lastEvent(meta.id) !== 'SessionStart' && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
      const ready =
        this.lastEvent(meta.id) === 'SessionStart' &&
        (await this.deps.terminals.waitForQuiet(meta.terminalId, { quietMs, timeoutMs: Math.max(0, deadline - Date.now()) }));
      this.writeEvent(meta.id, 'Stop');
      if (!ready) throw new AppError('GUIDED_004');
    } finally {
      this.waking.delete(meta.id);
    }
  }

  /**
   * Pause (ADR 0022): the process ends, the terminal, the folder and the conversation stay — `resume` brings it back.
   * A question or permission still waiting dies with its hook; `resume` clears what it left.
   */
  async suspend(id: string): Promise<GuidedView> {
    const meta = this.meta(id);
    await this.deps.terminals.stop(meta.terminalId);
    return this.view(meta);
  }

  /** "Ver terminal": the hidden terminal joins the grid. */
  reveal(id: string) {
    return this.deps.terminals.reveal(this.meta(id).terminalId);
  }

  /** Cancel (running) or close (finished): the terminal goes to the history, the folder and its index are deleted. */
  async remove(id: string): Promise<void> {
    const meta = this.meta(id);
    try {
      await this.deps.terminals.close(meta.terminalId);
    } catch (error) {
      // Closed already (by hand, once revealed): the session still has to go.
      if (!(error instanceof AppError && error.code === 'TERMINAL_001')) throw error;
    }
    // Deleting the folder also ends any hook still waiting in it.
    rmSync(this.dirOf(meta.id), { recursive: true, force: true });
    rmSync(this.indexOf(meta.claudeSessionId), { force: true });
    rmSync(this.controlOf(meta.id), { force: true });
  }

  /** Rewrites the control file with `patch` over what it has — no field is dropped by another (the mode, the remote). */
  private async writeControl(meta: GuidedMeta, patch: Partial<Pick<GuidedControl, 'mode' | 'remote' | 'display'>>): Promise<void> {
    const current = this.control(meta);
    const next: GuidedControl = {
      version: 1,
      mode: current.mode,
      startedAt: current.startedAt ?? meta.createdAt,
      purpose: meta.purpose,
      ...(current.remote ? { remote: true } : {}),
      ...(current.display ? { display: current.display } : {}),
    };
    for (const [key, value] of Object.entries(patch) as [keyof typeof patch, unknown][]) {
      if (value === undefined || value === false) delete next[key];
      else (next as Record<string, unknown>)[key] = value;
    }
    await atomicWrite(this.controlOf(meta.id), JSON.stringify(next satisfies GuidedControl));
  }

  /** A session from before ADR 0021 has no control file: it asks, and has no start for the destination rule. */
  private control(meta: GuidedMeta): { mode: GuidedMode; startedAt: string | null; remote?: boolean | undefined; display?: GuidedDisplay | undefined } {
    try {
      const parsed = guidedControlSchema.safeParse(JSON.parse(readFileSync(this.controlOf(meta.id), 'utf8')));
      if (parsed.success) return parsed.data;
    } catch {
      // Absent or unreadable: the defaults below.
    }
    return { mode: 'ask', startedAt: null };
  }

  private meta(id: string): GuidedMeta {
    const meta = isUuid(id) ? readMeta(this.dirOf(id)) : null;
    if (!meta || meta.id !== id) throw new AppError('GUIDED_001');
    return meta;
  }

  private readInput(meta: GuidedMeta): string {
    try {
      return readFileSync(join(this.dirOf(meta.id), GUIDED_COMMANDS[meta.purpose].inputFile), 'utf8').trim();
    } catch {
      return '';
    }
  }

  private writeEvent(id: string, event: GuidedEvent): void {
    writeFileSync(join(this.dirOf(id), 'event.json'), JSON.stringify({ event, at: this.now().toISOString() }));
  }

  private lastEvent(id: string): GuidedEvent | null {
    try {
      const { event } = JSON.parse(readFileSync(join(this.dirOf(id), 'event.json'), 'utf8')) as { event?: unknown };
      return GUIDED_EVENTS.includes(event as GuidedEvent) ? (event as GuidedEvent) : null;
    } catch {
      return null;
    }
  }

  private pendingFiles(id: string): string[] {
    try {
      return readdirSync(this.dirOf(id)).filter((name) => PENDING_FILE.test(name));
    } catch {
      return [];
    }
  }

  /** Every readable pending request, oldest first, and whether its hook is still waiting. */
  private pendings(meta: GuidedMeta): { pending: PendingFile; alive: boolean }[] {
    return this.pendingFiles(meta.id)
      .map((name) => readPending(join(this.dirOf(meta.id), name), PENDING_FILE.exec(name)![1]!))
      .filter((pending): pending is PendingFile => pending !== null)
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((pending) => ({ pending, alive: this.isAlive(pending.pid) }));
  }

  private livePending(meta: GuidedMeta): PendingFile | undefined {
    return this.pendings(meta).find((p) => p.alive)?.pending;
  }

  /** The status, in this order (spec §4.1): a result; a terminal that is not running; a pending request; the last event. */
  private view(meta: GuidedMeta): GuidedView {
    const control = this.control(meta);
    const remote = control.remote === true;
    const base = {
      id: meta.id,
      purpose: meta.purpose,
      terminalId: meta.terminalId,
      createdAt: meta.createdAt,
      mode: control.mode,
      remote,
      display: remote ? (control.display ?? 'open') : null,
    };
    const result = OPEN_ENDED.includes(meta.purpose) ? undefined : readResult(join(this.dirOf(meta.id), 'result.json'));
    if (result !== undefined) {
      if ('invalid' in result) return { ...base, status: 'failed', pending: null, result: null, error: `result.json inválido: ${result.invalid}` };
      return { ...base, status: result.status, pending: null, result, error: result.status === 'failed' ? (result.error ?? null) : null };
    }
    if (this.deps.terminals.get(meta.terminalId)?.status !== 'running') {
      return { ...base, status: 'stopped', pending: null, result: null, error: null };
    }
    const pendings = this.pendings(meta);
    const live = pendings.find((p) => p.alive)?.pending;
    if (live?.type === 'question') {
      return { ...base, status: 'question', pending: { requestId: live.requestId, type: 'question', questions: live.questions }, result: null, error: null };
    }
    if (live?.type === 'permission') {
      return {
        ...base,
        status: 'permission',
        pending: { requestId: live.requestId, type: 'permission', tool: live.tool, summary: live.summary },
        result: null,
        error: null,
      };
    }
    // A request whose hook is gone (timed out, or killed): the TUI asks it now — only the terminal shows it.
    const event = this.lastEvent(meta.id);
    const status = pendings.length > 0 || event === 'Notification' ? 'needs-you' : event === 'Stop' ? 'waiting-text' : 'working';
    return { ...base, status, pending: null, result: null, error: null };
  }
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, it is just not ours to signal.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function readMeta(dir: string): GuidedMeta | null {
  try {
    const parsed = guidedMetaSchema.safeParse(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A pending file that does not parse, or whose requestId is not the one in its name, is ignored. */
function readPending(file: string, requestId: string): PendingFile | null {
  try {
    const parsed = pendingFileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    return parsed.success && parsed.data.requestId.toLowerCase() === requestId.toLowerCase() ? parsed.data : null;
  } catch {
    return null;
  }
}

/** undefined = no result yet; `{ invalid }` = there is one, but it breaks the contract (field and reason). */
function readResult(file: string): CreateResult | { invalid: string } | undefined {
  if (!existsSync(file)) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // The skill may still be writing it: the next poll reads it whole (the Write tool replaces the file at once).
    return { invalid: 'não é JSON' };
  }
  const parsed = createResultSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { invalid: `${issue.path.join('.') || '(raiz)'} — ${issue.message}` };
  }
  return parsed.data;
}
