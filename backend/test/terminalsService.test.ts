import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AccountDirs } from '../src/accounts/accountDirs.js';
import { AccountsService } from '../src/accounts/accountsService.js';
import { AppError, type ErrorCode } from '../src/common/errors.js';
import { ClaudeSessions } from '../src/sessions/claudeSessions.js';
import { StateStore } from '../src/state/stateStore.js';
import { ClaudeBinError } from '../src/terminals/spawnClaude.js';
import { TerminalManager } from '../src/terminals/terminalManager.js';
import { type CreateImportTerminal, type TerminalAccounts, TerminalsService } from '../src/terminals/terminalsService.js';
import { fakeClaude, waitFor } from './fakeClaude.js';
import { removeDir } from './helpers.js';

const SAVED = '9089b683-e79e-4bd7-9d4b-69f6fd40cc0a';
const OTHER = '4c11a40a-9c91-4a62-9d86-00197ae5a535';

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfa-terminals-')));
const root = join(base, 'root');
const project = join(root, 'api-faturas');
const emptyProject = join(root, 'sandbox');
const outside = join(base, 'outside');
const claudeConfig = join(base, 'claude');
mkdirSync(project, { recursive: true });
mkdirSync(emptyProject);
mkdirSync(outside);

const sessions = new ClaudeSessions(claudeConfig);

function writeSession(cwd: string, id: string, title: string, mtime: Date) {
  const folder = sessions.folderOf(cwd);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${id}.jsonl`);
  writeFileSync(file, `${JSON.stringify({ type: 'ai-title', aiTitle: title })}\n`);
  utimesSync(file, mtime, mtime);
}
writeSession(project, OTHER, 'Sessão antiga', new Date('2026-09-20T10:00:00Z'));
writeSession(project, SAVED, 'Migração para prisma', new Date('2026-09-26T18:42:00Z')); // the latest

afterAll(() => removeDir(base));

async function expectAppError(action: () => unknown, code: ErrorCode) {
  let caught: unknown;
  try {
    await action();
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected ${code}`).toBeInstanceOf(AppError);
  expect((caught as AppError).code).toBe(code);
}

describe('TerminalsService', () => {
  let dataDir: string;
  let stateStore: StateStore;
  let manager: TerminalManager;
  let claude: ReturnType<typeof fakeClaude>;
  let clock: number;
  let service: TerminalsService;
  const size = { cols: 100, rows: 30 };

  function build(
    options: {
      settingsPath?: string;
      importSettingsPath?: string;
      isTrustedFolder?: (cwd: string, configDir: string | undefined) => Promise<boolean>;
      appDataDir?: { path: string; trust: (configDir: string | undefined) => Promise<boolean> };
      accounts?: TerminalAccounts;
    } = {},
  ) {
    return new TerminalsService({
      stateStore,
      terminalManager: manager,
      sessions,
      allowedRoots: [root],
      now: () => new Date((clock += 1000)),
      ...options,
    });
  }

  beforeEach(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'wfa-terminals-data-'));
    stateStore = await StateStore.load(dataDir);
    claude = fakeClaude();
    manager = new TerminalManager({ spawn: claude.spawn, maxTerminals: 2, scrollbackBytes: 64 * 1024 });
    clock = Date.parse('2026-09-28T10:00:00Z');
    service = build();
  });

  afterEach(async () => {
    await manager.killAll();
    await stateStore.flush();
    removeDir(dataDir);
  });

  describe('create', () => {
    it('a new terminal: --session-id with a fresh UUID, saved, and the folder becomes recent', async () => {
      const view = await service.create({ cwd: project, mode: 'new', label: '  api  ', ...size });
      expect(view).toMatchObject({ cwd: project, label: 'api', status: 'running', exitCode: null });
      expect(claude.launches).toEqual([{ cwd: project, ...size, args: ['--session-id', view.claudeSessionId] }]);
      expect(view.claudeSessionId).not.toBe(SAVED);

      const state = stateStore.read();
      expect(state.terminals).toEqual([
        { id: view.id, label: 'api', cwd: project, claudeSessionId: view.claudeSessionId, createdAt: view.createdAt, updatedAt: view.createdAt, lastOpenedAt: view.createdAt, remoteControl: false, importId: null, hidden: false, addDirs: [], guidedId: null, accountId: 'primary', appRun: false },
      ]);
      expect(state.folders).toEqual([{ path: project, favorite: false, lastUsedAt: view.createdAt }]);
    });

    it('refuses a folder outside ALLOWED_ROOTS before launching anything', async () => {
      await expectAppError(() => service.create({ cwd: outside, mode: 'new', ...size }), 'FOLDER_001');
      expect(claude.launches).toEqual([]);
      expect(stateStore.read().terminals).toEqual([]);
    });

    it('resume: --resume with the saved session; a missing .jsonl is TERMINAL_004', async () => {
      const view = await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size });
      expect(view.claudeSessionId).toBe(OTHER);
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', OTHER]);
      await expectAppError(
        () => service.create({ cwd: project, mode: 'resume', sessionId: '55555555-5555-4555-8555-555555555555', ...size }),
        'TERMINAL_004',
      );
    });

    it('a session already used by a saved terminal cannot be opened again (TERMINAL_003)', async () => {
      await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size });
      await expectAppError(() => service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size }), 'TERMINAL_003');
    });

    it('continue: resumes the most recent session of the folder; none → SESSION_001', async () => {
      const view = await service.create({ cwd: project, mode: 'continue', ...size });
      expect(view.claudeSessionId).toBe(SAVED);
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', SAVED]);
      await expectAppError(() => service.create({ cwd: emptyProject, mode: 'continue', ...size }), 'SESSION_001');
    });

    it('MAX_TERMINALS → TERMINAL_002, and nothing is saved', async () => {
      await service.create({ cwd: project, mode: 'new', ...size });
      await service.create({ cwd: project, mode: 'new', ...size });
      await expectAppError(() => service.create({ cwd: emptyProject, mode: 'new', ...size }), 'TERMINAL_002');
      expect(stateStore.read().terminals).toHaveLength(2);
    });

    it('a missing claude binary → TERMINAL_005', async () => {
      manager = new TerminalManager({
        spawn: () => {
          throw new ClaudeBinError('CLAUDE_BIN not found');
        },
        maxTerminals: 2,
        scrollbackBytes: 1024,
      });
      await expectAppError(() => build().create({ cwd: project, mode: 'new', ...size }), 'TERMINAL_005');
      expect(stateStore.read().terminals).toEqual([]);
    });

    it('passes --settings when the quota status line is on', async () => {
      const settingsPath = join(dataDir, 'claude-settings.json');
      const view = await build({ settingsPath }).create({ cwd: project, mode: 'new', ...size });
      expect(claude.launches.at(-1)!.args).toEqual(['--session-id', view.claudeSessionId, '--settings', settingsPath]);
    });
  });

  describe('status and reopen', () => {
    it('a claude that exits on its own stays listed as exited; reopen resumes it with the same id', async () => {
      const view = await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size });
      manager.write(view.id, 'q');
      await waitFor(() => service.get(view.id)?.status === 'exited');
      expect(service.list()).toMatchObject([{ id: view.id, status: 'exited', exitCode: 3 }]);

      const reopened = await service.reopen(view.id, size);
      expect(reopened).toMatchObject({ id: view.id, status: 'running', createdAt: view.createdAt });
      expect(reopened.lastOpenedAt > view.lastOpenedAt).toBe(true);
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', OTHER]);
      await expectAppError(() => service.reopen(view.id, size), 'TERMINAL_006');
    });

    it('after a backend restart saved terminals are stopped; reopen resumes, or starts fresh without a .jsonl', async () => {
      const kept = await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size });
      const fresh = await service.create({ cwd: emptyProject, mode: 'new', ...size });
      await manager.killAll();

      // A new manager is what a restart looks like: state.json survives, the PTYs do not.
      manager = new TerminalManager({ spawn: claude.spawn, maxTerminals: 2, scrollbackBytes: 1024 });
      const restarted = build();
      expect(restarted.list().map((t) => [t.id, t.status])).toEqual([
        [kept.id, 'stopped'],
        [fresh.id, 'stopped'],
      ]);

      const resumed = await restarted.reopen(kept.id, size);
      expect(resumed).toMatchObject({ status: 'running', freshSession: false });
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', OTHER]);

      // Claude Code never saves a session without messages (the fake writes no .jsonl either): nothing to
      // resume, so the same terminal starts a new conversation with the same UUID.
      const reopenedFresh = await restarted.reopen(fresh.id, size);
      expect(reopenedFresh).toMatchObject({ id: fresh.id, status: 'running', freshSession: true, claudeSessionId: fresh.claudeSessionId });
      expect(claude.launches.at(-1)!.args).toEqual(['--session-id', fresh.claudeSessionId]);
      await expectAppError(() => restarted.reopen('00000000-0000-4000-8000-000000000000', size), 'TERMINAL_001');
    });

    it('reopen re-checks the folder against ALLOWED_ROOTS (they may have changed)', async () => {
      const view = await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size });
      await manager.kill(view.id);
      const narrowed = new TerminalsService({ stateStore, terminalManager: manager, sessions, allowedRoots: [emptyProject] });
      await expectAppError(() => narrowed.reopen(view.id, size), 'FOLDER_001');
    });
  });

  describe('remote control (ADR 0017)', () => {
    const trusted = (cwd: string) => Promise.resolve(cwd === project);

    it('resume with RC: --remote-control "<project> · <title>" last, saved and shown', async () => {
      const rc = build({ isTrustedFolder: trusted });
      const view = await rc.create({ cwd: project, mode: 'resume', sessionId: OTHER, remoteControl: true, ...size });
      expect(view.remoteControl).toBe(true);
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', OTHER, '--remote-control', 'api-faturas · Sessão antiga']);
      expect(stateStore.read().terminals[0]).toMatchObject({ id: view.id, remoteControl: true });
    });

    it('a new conversation with RC has no name (Claude Code names it from the first prompt)', async () => {
      const view = await build({ isTrustedFolder: trusted }).create({ cwd: project, mode: 'new', remoteControl: true, ...size });
      expect(claude.launches.at(-1)!.args).toEqual(['--session-id', view.claudeSessionId, '--remote-control']);
    });

    it('a folder Claude Code does not trust → TERMINAL_007, nothing launched; without RC trust is not asked', async () => {
      const rc = build({ isTrustedFolder: trusted });
      await expectAppError(() => rc.create({ cwd: emptyProject, mode: 'new', remoteControl: true, ...size }), 'TERMINAL_007');
      // No isTrustedFolder at all = never trusted.
      await expectAppError(() => service.create({ cwd: project, mode: 'new', remoteControl: true, ...size }), 'TERMINAL_007');
      expect(claude.launches).toEqual([]);
      expect(stateStore.read().terminals).toEqual([]);
      await rc.create({ cwd: emptyProject, mode: 'new', ...size });
      expect(claude.launches).toHaveLength(1);
    });

    it('reopen keeps RC; reopen with remoteControl: true turns it on and saves it', async () => {
      const rc = build({ isTrustedFolder: trusted });
      const withRc = await rc.create({ cwd: project, mode: 'resume', sessionId: OTHER, remoteControl: true, ...size });
      const plain = await rc.create({ cwd: project, mode: 'resume', sessionId: SAVED, ...size });
      await rc.stop(withRc.id);
      await rc.stop(plain.id);

      await rc.reopen(withRc.id, size);
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', OTHER, '--remote-control', 'api-faturas · Sessão antiga']);

      await rc.reopen(plain.id, size, { remoteControl: true });
      expect(claude.launches.at(-1)!.args).toEqual(['--resume', SAVED, '--remote-control', 'api-faturas · Migração para prisma']);
      expect(rc.get(plain.id)!.remoteControl).toBe(true);
    });

    it('stop kills the process but keeps the terminal, stopped, with nothing moved to the history', async () => {
      const view = await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, ...size });
      const stopped = await service.stop(view.id);
      expect(stopped).toMatchObject({ id: view.id, status: 'stopped' });
      expect(manager.get(view.id)).toBeUndefined();
      expect(stateStore.read().terminals.map((t) => t.id)).toEqual([view.id]);
      expect(stateStore.read().closedTerminals).toEqual([]);
      await expectAppError(() => service.stop('00000000-0000-4000-8000-000000000000'), 'TERMINAL_001');
    });
  });

  describe('rename and close', () => {
    it('rename trims; empty means "use the folder name" (null)', async () => {
      const view = await service.create({ cwd: project, mode: 'new', ...size });
      expect(service.rename(view.id, '  faturas ').label).toBe('faturas');
      expect(service.rename(view.id, '   ').label).toBeNull();
      await expectAppError(() => service.rename('00000000-0000-4000-8000-000000000000', 'x'), 'TERMINAL_001');
    });

    it('close kills the process and moves the terminal to the history with the summary of its .jsonl', async () => {
      const view = await service.create({ cwd: project, mode: 'resume', sessionId: OTHER, label: 'antiga', ...size });
      await service.close(view.id);
      expect(manager.get(view.id)).toBeUndefined();
      const state = stateStore.read();
      expect(state.terminals).toEqual([]);
      expect(state.closedTerminals).toEqual([
        {
          id: view.id,
          label: 'antiga',
          cwd: project,
          claudeSessionId: OTHER,
          openedAt: view.createdAt,
          closedAt: expect.any(String),
          summary: 'Sessão antiga',
          summarySource: 'ai-title',
          accountId: 'primary',
        },
      ]);
    });

    it('closing never fails because of the summary: no .jsonl → summary null', async () => {
      const view = await service.create({ cwd: emptyProject, mode: 'new', ...size });
      await service.close(view.id);
      expect(stateStore.read().closedTerminals[0]).toMatchObject({ id: view.id, summary: null, summarySource: null });
      await expectAppError(() => service.close(view.id), 'TERMINAL_001');
    });
  });

  describe('accounts (ADR 0027)', () => {
    const EXTRA = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
    const GONE = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
    let accountsDir: string;
    let accounts: AccountsService;

    beforeEach(() => {
      accountsDir = join(dataDir, 'accounts');
      mkdirSync(claudeConfig, { recursive: true });
      writeFileSync(join(claudeConfig, 'settings.json'), '{"theme":"dark"}');
      const primaryClaudeJson = join(dataDir, 'primary.claude.json');
      writeFileSync(primaryClaudeJson, JSON.stringify({ mcpServers: { notion: { type: 'http' } } }));
      accounts = new AccountsService({ stateStore, dirs: new AccountDirs({ primaryDir: claudeConfig, primaryClaudeJson, accountsDir }) });
      stateStore.update((draft) => {
        draft.accounts.push({ id: EXTRA, label: 'Trabalho', createdAt: new Date(clock).toISOString() });
      });
    });

    const activate = (id: 'primary' | string) => stateStore.update((draft) => void (draft.activeAccountId = id));

    it('without accounts every claude is launched as before: no CLAUDE_CONFIG_DIR of ours, account primary', async () => {
      const view = await service.create({ cwd: project, mode: 'new', ...size });
      expect(claude.launches.at(-1)!.configDir).toBeUndefined();
      expect(view.accountId).toBe('primary');
      await expectAppError(() => service.create({ cwd: project, mode: 'new', accountId: EXTRA, ...size }), 'ACCOUNT_001');
    });

    it('the primary active: nothing new reaches the launch', async () => {
      const view = await build({ accounts }).create({ cwd: project, mode: 'new', ...size });
      expect(claude.launches.at(-1)!.configDir).toBeUndefined();
      expect(view.accountId).toBe('primary');
      expect(existsSync(accountsDir)).toBe(false);
    });

    it('an extra account active: its folder as CLAUDE_CONFIG_DIR, synced first, and saved with the terminal', async () => {
      activate(EXTRA);
      const view = await build({ accounts }).create({ cwd: project, mode: 'new', ...size });
      const dir = join(accountsDir, EXTRA);
      expect(claude.launches.at(-1)!.configDir).toBe(dir);
      expect(readFileSync(join(dir, 'settings.json'), 'utf8')).toBe('{"theme":"dark"}');
      expect(JSON.parse(readFileSync(join(dir, '.claude.json'), 'utf8'))).toEqual({ mcpServers: { notion: { type: 'http' } } });
      expect(view.accountId).toBe(EXTRA);
      expect(stateStore.read().terminals[0]?.accountId).toBe(EXTRA);
    });

    it('a chosen account wins over the active one; one that does not exist is ACCOUNT_001 and nothing starts', async () => {
      activate(EXTRA);
      const terminals = build({ accounts });
      const view = await terminals.create({ cwd: project, mode: 'new', accountId: 'primary', ...size });
      expect(claude.launches.at(-1)!.configDir).toBeUndefined();
      expect(view.accountId).toBe('primary');
      const launched = claude.launches.length;
      await expectAppError(() => terminals.create({ cwd: project, mode: 'new', accountId: GONE, ...size }), 'ACCOUNT_001');
      expect(claude.launches.length).toBe(launched);
    });

    it('reopen keeps the account; with another accountId it continues the same conversation there and saves it', async () => {
      const terminals = build({ accounts });
      const view = await terminals.create({ cwd: project, mode: 'resume', sessionId: SAVED, ...size });
      await manager.kill(view.id);

      const same = await terminals.reopen(view.id, size);
      expect(claude.launches.at(-1)!.configDir).toBeUndefined();
      expect(same.accountId).toBe('primary');
      await manager.kill(view.id);

      const moved = await terminals.reopen(view.id, { ...size }, { accountId: EXTRA });
      expect(claude.launches.at(-1)).toMatchObject({ configDir: join(accountsDir, EXTRA), args: expect.arrayContaining(['--resume', SAVED]) });
      expect(moved.accountId).toBe(EXTRA);
      expect(stateStore.read().terminals[0]?.accountId).toBe(EXTRA);
      await manager.kill(view.id);

      await terminals.reopen(view.id, size);
      expect(claude.launches.at(-1)!.configDir).toBe(join(accountsDir, EXTRA));
    });

    it('a terminal of an account that was removed reads and reopens as the primary', async () => {
      const terminals = build({ accounts });
      const view = await terminals.create({ cwd: project, mode: 'new', accountId: EXTRA, ...size });
      await manager.kill(view.id);
      stateStore.update((draft) => void (draft.accounts = []));
      expect(terminals.get(view.id)?.accountId).toBe('primary');
      await terminals.reopen(view.id, size);
      expect(claude.launches.at(-1)!.configDir).toBeUndefined();
    });

    it('the trust of a launch with nobody at the PTY is read in the account it runs in', async () => {
      activate(EXTRA);
      const asked: (string | undefined)[] = [];
      const trusted = (_cwd: string, configDir: string | undefined) => {
        asked.push(configDir);
        return Promise.resolve(configDir === undefined);
      };
      const terminals = build({ accounts, isTrustedFolder: trusted, importSettingsPath: join(base, 'data', 'claude-import-settings.json') });
      await expectAppError(() => terminals.create({ cwd: project, mode: 'new', remoteControl: true, ...size }), 'TERMINAL_007');
      await expectAppError(
        () => terminals.createImport({ importId: GONE, cwd: project, requestPath: join(base, 'r.json'), addDirs: [], ...size }),
        'TERMINAL_007',
      );
      expect(asked).toEqual([join(accountsDir, EXTRA), join(accountsDir, EXTRA)]);
      const view = await terminals.create({ cwd: project, mode: 'new', remoteControl: true, accountId: 'primary', ...size });
      expect(view).toMatchObject({ remoteControl: true, accountId: 'primary' });
    });
  });

  describe('imports (ADR 0019)', () => {
    const IMPORT_ID = '0f5c4a9e-7b1d-4c2a-9e3f-1a2b3c4d5e6f';
    const importDir = join(base, 'data', 'imports', IMPORT_ID);
    const requestPath = join(importDir, 'request.json');
    const importSettings = join(base, 'data', 'claude-import-settings.json');
    const trusted = (cwd: string) => Promise.resolve(cwd === project || cwd === importDir);
    const importOf = (overrides: Partial<CreateImportTerminal> = {}): CreateImportTerminal => ({
      importId: IMPORT_ID,
      cwd: project,
      requestPath,
      addDirs: [importDir],
      ...size,
      ...overrides,
    });

    it('a hidden terminal with the imports settings, --add-dir first and /import last; not a recent folder', async () => {
      const imports = build({ settingsPath: 'C:\\data\\claude-settings.json', importSettingsPath: importSettings, isTrustedFolder: trusted });
      const view = await imports.createImport(importOf());
      expect(view).toMatchObject({ importId: IMPORT_ID, hidden: true, status: 'running', label: 'Importação' });
      expect(claude.launches.at(-1)!.args).toEqual([
        '--add-dir',
        importDir,
        '--session-id',
        view.claudeSessionId,
        '--settings',
        importSettings,
        `/import ${requestPath}`,
      ]);
      expect(stateStore.read().terminals[0]).toMatchObject({ importId: IMPORT_ID, hidden: true, addDirs: [importDir] });
      expect(stateStore.read().folders).toEqual([]);
    });

    it('hidden terminals are left out of list() — the grid and the bot — until revealed; get() still finds them', async () => {
      const imports = build({ importSettingsPath: importSettings, isTrustedFolder: trusted });
      const normal = await imports.create({ cwd: project, mode: 'new', ...size });
      const hidden = await imports.createImport(importOf());
      expect(imports.list().map((t) => t.id)).toEqual([normal.id]);
      expect(imports.get(hidden.id)).toMatchObject({ hidden: true });

      expect(imports.reveal(hidden.id)).toMatchObject({ id: hidden.id, hidden: false });
      expect(imports.list().map((t) => t.id)).toEqual([normal.id, hidden.id]);
      expect(() => imports.reveal(OTHER)).toThrow(AppError);
    });

    it('reopening an import keeps its settings and folders and never sends /import again', async () => {
      const imports = build({ settingsPath: 'C:\\data\\claude-settings.json', importSettingsPath: importSettings, isTrustedFolder: trusted });
      const view = await imports.createImport(importOf());
      await manager.kill(view.id);
      await imports.reopen(view.id, size);
      const args = claude.launches.at(-1)!.args!;
      expect(args.slice(0, 2)).toEqual(['--add-dir', importDir]);
      expect(args).toContain(importSettings);
      expect(args.some((arg) => arg.startsWith('/import'))).toBe(false);
      expect(stateStore.read().folders).toEqual([]);
    });

    it('an untrusted folder → TERMINAL_007, and a folder outside ALLOWED_ROOTS is refused — nothing launched', async () => {
      const imports = build({ importSettingsPath: importSettings, isTrustedFolder: trusted });
      await expectAppError(() => imports.createImport(importOf({ cwd: emptyProject })), 'TERMINAL_007');
      await expect(imports.createImport(importOf({ cwd: outside }))).rejects.toBeInstanceOf(AppError);
      expect(claude.launches).toEqual([]);
      expect(stateStore.read().terminals).toEqual([]);
    });

    it('an untrusted --add-dir folder → TERMINAL_008 (CLI 2.1.327 asks for it in a dialog nobody answers), on create and reopen', async () => {
      const onlyProject = (cwd: string) => Promise.resolve(cwd === project);
      await expectAppError(() => build({ importSettingsPath: importSettings, isTrustedFolder: onlyProject }).createImport(importOf()), 'TERMINAL_008');
      expect(claude.launches).toEqual([]);
      expect(stateStore.read().terminals).toEqual([]);

      const view = await build({ importSettingsPath: importSettings, isTrustedFolder: trusted }).createImport(importOf());
      await manager.kill(view.id);
      const launches = claude.launches.length;
      await expectAppError(() => build({ importSettingsPath: importSettings, isTrustedFolder: onlyProject }).reopen(view.id, size), 'TERMINAL_008');
      expect(claude.launches.length).toBe(launches);
    });

    it('an untrusted --add-dir inside DATA_DIR is trusted by the app, in that account, and the launch goes on (ADR 0049)', async () => {
      const dataRoot = join(base, 'data');
      const trustedNow = new Set<string>([project]);
      const asked: (string | undefined)[] = [];
      const appDataDir = {
        path: dataRoot,
        trust: (configDir: string | undefined) => {
          asked.push(configDir);
          trustedNow.add(importDir);
          return Promise.resolve(true);
        },
      };
      const view = await build({ importSettingsPath: importSettings, isTrustedFolder: (cwd) => Promise.resolve(trustedNow.has(cwd)), appDataDir }).createImport(importOf());
      expect(asked).toEqual([undefined]); // the primary account
      expect(claude.launches.at(-1)?.args).toContain(importDir);
      expect(view.id).toBeTruthy();
    });

    it('DATA_DIR that cannot be trusted, or a folder outside it, is still TERMINAL_008 — the owner\'s folders are his call', async () => {
      const dataRoot = join(base, 'data');
      const onlyProject = (cwd: string) => Promise.resolve(cwd === project);
      const refuse = { path: dataRoot, trust: () => Promise.resolve(false) };
      await expectAppError(() => build({ importSettingsPath: importSettings, isTrustedFolder: onlyProject, appDataDir: refuse }).createImport(importOf()), 'TERMINAL_008');

      const asked: string[] = [];
      const elsewhere = { path: join(base, 'other-data'), trust: () => (asked.push('x'), Promise.resolve(true)) };
      await expectAppError(() => build({ importSettingsPath: importSettings, isTrustedFolder: onlyProject, appDataDir: elsewhere }).createImport(importOf()), 'TERMINAL_008');
      expect(asked).toEqual([]); // not inside it: never written
      expect(claude.launches).toEqual([]);
    });
  });

  describe('app runs (ADR 0030)', () => {
    const trusted = () => Promise.resolve(true);
    const appRunOf = (cwd = project) => ({ cwd, label: 'api-faturas · run', ...size });

    it('a hidden terminal whose first message is /run, in the active account; only in a trusted folder inside the roots', async () => {
      await expectAppError(() => service.createAppRun(appRunOf()), 'TERMINAL_007');
      await expect(build({ isTrustedFolder: trusted }).createAppRun(appRunOf(outside))).rejects.toBeInstanceOf(AppError);
      expect(claude.launches).toEqual([]);

      const view = await build({ isTrustedFolder: trusted }).createAppRun(appRunOf());
      expect(claude.launches.at(-1)?.args?.at(-1)).toBe('/run');
      expect(view).toMatchObject({ hidden: true, cwd: project, accountId: 'primary', importId: null, guidedId: null });
      expect(stateStore.read().terminals[0]).toMatchObject({ id: view.id, appRun: true, hidden: true });
      expect(service.list()).toEqual([]);
      // Not a recent folder: the owner never opened it.
      expect(stateStore.read().folders).toEqual([]);
    });

    it('is not taken for a login: closeLogins leaves it, and closing it leaves no history', async () => {
      const terminals = build({ isTrustedFolder: trusted });
      const view = await terminals.createAppRun(appRunOf());
      await terminals.closeLogins('primary');
      expect(terminals.get(view.id)?.status).toBe('running');

      await terminals.close(view.id);
      expect(stateStore.read().terminals).toEqual([]);
      expect(stateStore.read().closedTerminals).toEqual([]);
    });

    it('counts for MAX_TERMINALS like any running claude', async () => {
      const terminals = build({ isTrustedFolder: trusted });
      await terminals.create({ cwd: project, mode: 'new', ...size });
      await terminals.createAppRun(appRunOf());
      await expectAppError(() => terminals.create({ cwd: project, mode: 'new', ...size }), 'TERMINAL_002');
    });

    it('once revealed it is in list(), still an app run; dropAppRuns at startup takes only the app runs', async () => {
      const terminals = build({ isTrustedFolder: trusted });
      const normal = await terminals.create({ cwd: project, mode: 'new', ...size });
      const run = await terminals.createAppRun(appRunOf());
      terminals.reveal(run.id);
      expect(terminals.list().map((t) => t.id)).toEqual([normal.id, run.id]);
      expect(stateStore.read().terminals.find((t) => t.id === run.id)?.appRun).toBe(true);

      terminals.dropAppRuns();
      expect(stateStore.read().terminals.map((t) => t.id)).toEqual([normal.id]);
    });
  });

  describe('waitForQuiet (spec upwork step 5)', () => {
    it('false while the screen keeps changing, true once it has been quiet long enough; false for a terminal that is not there', async () => {
      const view = await service.create({ cwd: project, mode: 'new', ...size });
      await waitFor(() => manager.get(view.id)?.status === 'running');
      // The fake echoes what it gets: typing every 50 ms keeps the screen busy.
      const typing = setInterval(() => manager.write(view.id, 'x'), 50);
      try {
        expect(await service.waitForQuiet(view.id, { quietMs: 300, timeoutMs: 800 })).toBe(false);
      } finally {
        clearInterval(typing);
      }
      expect(await service.waitForQuiet(view.id, { quietMs: 300, timeoutMs: 3000 })).toBe(true);
      expect(await service.waitForQuiet('00000000-0000-4000-8000-000000000000', { quietMs: 10, timeoutMs: 100 })).toBe(false);
    });
  });
});
