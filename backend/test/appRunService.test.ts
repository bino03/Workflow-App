import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRunService, type AppRunServiceDeps } from '../src/appRuns/appRunService.js';
import { AppError, type ErrorCode } from '../src/common/errors.js';
import type { DevPort, DevPortQuery } from '../src/preview/listeningPorts.js';
import type { CreateAppRunTerminal, TerminalView } from '../src/terminals/terminalsService.js';
import { removeDir } from './helpers.js';

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfa-apprun-')));
const root = join(base, 'root');
const project = join(root, 'loja');
const bare = join(root, 'sem-stop');
const self = join(root, 'workflow-app');
const outside = join(base, 'outside');
for (const dir of [project, bare, self, outside]) mkdirSync(dir, { recursive: true });
function skill(dir: string, name: string) {
  mkdirSync(join(dir, '.claude', 'skills', name), { recursive: true });
  writeFileSync(join(dir, '.claude', 'skills', name, 'SKILL.md'), `# ${name}\n`);
}
skill(project, 'run');
skill(project, 'stop');
skill(bare, 'run'); // no /stop
skill(self, 'run');
skill(self, 'stop');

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

/** The terminals an app run talks to, in memory: a pid per terminal and what was typed into it. */
function fakeTerminals() {
  const views = new Map<string, TerminalView>();
  const pids = new Map<string, number>();
  const typed: { id: string; text: string }[] = [];
  const created: CreateAppRunTerminal[] = [];
  let next = 0;
  let nextPid = 4000;
  return {
    typed,
    created,
    views,
    pids,
    exit: (id: string) => void (views.get(id)!.status = 'exited'),
    pidOf: (id: string) => pids.get(id),
    terminals: {
      createAppRun: vi.fn(async (request: CreateAppRunTerminal) => {
        created.push(request);
        const id = `run-${++next}`;
        const view = { id, cwd: request.cwd, status: 'running', hidden: true } as TerminalView;
        views.set(id, view);
        pids.set(id, ++nextPid);
        return view;
      }),
      get: (id: string) => views.get(id),
      paste: vi.fn(async (id: string, text: string) => {
        if (views.get(id)?.status !== 'running') throw new AppError('TERMINAL_006');
        typed.push({ id, text });
      }),
      waitForQuiet: vi.fn(async () => true),
      reveal: vi.fn((id: string) => {
        views.get(id)!.hidden = false;
        return views.get(id)!;
      }),
      close: vi.fn(async (id: string) => {
        views.delete(id);
        pids.delete(id);
      }),
    },
  };
}

describe('AppRunService (ADR 0030)', () => {
  let fake: ReturnType<typeof fakeTerminals>;
  /** Ports listening below each pid — what devPortsOf would read from the OS. */
  let ports: Map<number, number[]>;
  /** Servers of the project outside the terminal's tree (ADR 0032) — what devPortsOf finds by the folder. */
  let orphans: DevPort[];
  /** The project's servers of any age (ADR 0041) — what devPortsOf finds by the folder without a `since`. */
  let externals: DevPort[];
  let queries: DevPortQuery[];
  let killed: number[];
  /** Ports whose `GET /` is an HTML page (ADR 0042), and every port asked. */
  let pages: Set<number>;
  let asked: number[];
  let clock: number;
  let service: AppRunService;

  function build(overrides: Partial<AppRunServiceDeps> = {}) {
    return new AppRunService({
      terminals: fake.terminals,
      pidOf: fake.pidOf,
      devPorts: async (query) => {
        queries.push(query);
        const below = (ports.get(query.rootPid ?? -1) ?? []).map((port): DevPort => ({ port, pid: query.rootPid!, process: 'node.exe' }));
        if (query.owner && !query.owner.since) return externals;
        return query.owner ? [...below, ...orphans] : below;
      },
      killPid: async (pid) => void killed.push(pid),
      servesPage: async (port) => {
        asked.push(port);
        return pages.has(port);
      },
      allowedRoots: [root],
      selfPath: self,
      stopGraceMs: 300,
      stopPollMs: 10,
      now: () => new Date(clock),
      ...overrides,
    });
  }

  const listen = (terminalId: string, ...open: number[]) => ports.set(fake.pids.get(terminalId)!, open);
  const minutes = (n: number) => (clock += n * 60_000);

  beforeEach(() => {
    fake = fakeTerminals();
    ports = new Map();
    orphans = [];
    externals = [];
    queries = [];
    killed = [];
    pages = new Set();
    asked = [];
    clock = Date.parse('2026-11-12T10:00:00Z');
    service = build();
  });

  it('idle → starting → running → stopping → idle, with /stop typed into the run and the terminal closed at the end', async () => {
    expect(await service.get(project)).toMatchObject({ path: project, phase: 'idle', unavailableReason: null, terminalId: null, ports: [] });

    const started = await service.start(project);
    expect(started).toMatchObject({ phase: 'starting', startedAt: '2026-11-12T10:00:00.000Z', runningSince: null });
    expect(fake.created).toEqual([{ cwd: project, label: 'loja · run', cols: 120, rows: 32 }]);
    const id = started.terminalId!;

    minutes(1);
    expect((await service.get(project)).phase).toBe('starting');
    listen(id, 5173, 3000);
    expect(await service.get(project)).toMatchObject({ phase: 'running', runningSince: '2026-11-12T10:01:00.000Z', ports: [5173, 3000] });
    minutes(10);
    expect((await service.get(project)).runningSince).toBe('2026-11-12T10:01:00.000Z');

    const stopping = await service.stop(project);
    expect(stopping.phase).toBe('stopping');
    expect(fake.typed).toEqual([{ id, text: '/stop' }]);
    // A second click while stopping changes nothing.
    expect((await service.stop(project)).phase).toBe('stopping');
    expect((await service.get(project)).phase).toBe('stopping');

    listen(id); // the /stop closed the ports
    await vi.waitFor(() => expect(fake.terminals.close).toHaveBeenCalledWith(id));
    expect(fake.terminals.waitForQuiet).toHaveBeenCalledWith(id, expect.objectContaining({ quietMs: 2_000 }));
    expect(await service.get(project)).toMatchObject({ phase: 'idle', terminalId: null });
  });

  it('the safety net: ports still open after the grace period → the terminal is closed anyway', async () => {
    const { terminalId } = await service.start(project);
    listen(terminalId!, 5173);
    await service.get(project);
    const before = Date.now();
    await service.stop(project);
    await vi.waitFor(() => expect(fake.terminals.close).toHaveBeenCalledWith(terminalId));
    expect(Date.now() - before).toBeGreaterThanOrEqual(250);
    expect(fake.terminals.waitForQuiet).not.toHaveBeenCalled();
    expect((await service.get(project)).phase).toBe('idle');
  });

  it('"Não arrancou": 3 min without a port, or the terminal ending before one', async () => {
    const first = await service.start(project);
    minutes(2.9);
    expect((await service.get(project)).phase).toBe('starting');
    minutes(0.2);
    expect(await service.get(project)).toMatchObject({ phase: 'failed', error: 'no-port', terminalId: first.terminalId });

    const second = await service.start(project);
    // Correr after a failure closes the old terminal and starts another.
    expect(fake.terminals.close).toHaveBeenCalledWith(first.terminalId);
    fake.exit(second.terminalId!);
    expect(await service.get(project)).toMatchObject({ phase: 'failed', error: 'exited' });
  });

  it('"Parou sozinha": the ports go while running, or the terminal ends while running', async () => {
    const run = await service.start(project);
    listen(run.terminalId!, 5173);
    await service.get(project);
    listen(run.terminalId!);
    expect(await service.get(project)).toMatchObject({ phase: 'failed', error: 'ports-gone', ports: [] });

    // Parar on a failed run just closes it.
    expect((await service.stop(project)).phase).toBe('idle');
    expect(fake.terminals.close).toHaveBeenCalledWith(run.terminalId);
    expect(fake.typed).toEqual([]);

    const again = await service.start(project);
    listen(again.terminalId!, 5173);
    await service.get(project);
    fake.exit(again.terminalId!);
    expect(await service.get(project)).toMatchObject({ phase: 'failed', error: 'ports-gone' });
  });

  it('a pid of 0 (the process is not up yet, ADR 0029) is never a root: only the project folder is looked at', async () => {
    const { terminalId } = await service.start(project);
    fake.pids.set(terminalId!, 0);
    expect((await service.get(project)).phase).toBe('starting');
    expect(queries.at(-1)).toEqual({ rootPid: undefined, owner: { path: project, since: new Date(clock), when: 'always' } });
  });

  it('ADR 0032: an orphan server of the project (the /run background task) makes the run "running"', async () => {
    const started = await service.start(project);
    minutes(1);
    expect((await service.get(project)).phase).toBe('starting');
    orphans = [{ port: 5174, pid: 3764, process: 'node.exe' }];
    expect(await service.get(project)).toMatchObject({ phase: 'running', ports: [5174] });
    expect(queries.at(-1)).toEqual({
      rootPid: fake.pids.get(started.terminalId!),
      owner: { path: project, since: new Date(started.startedAt!), when: 'always' },
    });
  });

  it('ADR 0032: Parar kills by pid what still listens after the grace period, then closes the terminal', async () => {
    const { terminalId } = await service.start(project);
    orphans = [
      { port: 5174, pid: 3764, process: 'node.exe' },
      { port: 5175, pid: 3764, process: 'node.exe' },
    ];
    await service.get(project);
    await service.stop(project);
    await vi.waitFor(() => expect(fake.terminals.close).toHaveBeenCalledWith(terminalId));
    expect(killed).toEqual([3764]);
  });

  it('ADR 0032: a /stop that ends the servers in time kills nothing', async () => {
    const { terminalId } = await service.start(project);
    orphans = [{ port: 5174, pid: 3764, process: 'node.exe' }];
    await service.get(project);
    await service.stop(project);
    orphans = []; // the /stop did its job
    await vi.waitFor(() => expect(fake.terminals.close).toHaveBeenCalledWith(terminalId));
    expect(killed).toEqual([]);
  });

  it('ADR 0041: an app already running outside shows as running, external, with no terminal and its oldest start', async () => {
    externals = [
      { port: 8080, pid: 20352, process: 'java.exe', startedAt: Date.parse('2026-11-12T08:00:00Z') },
      { port: 5173, pid: 22480, process: 'node.exe', startedAt: Date.parse('2026-11-12T08:05:00Z') },
    ];
    expect(await service.get(project)).toEqual({
      path: project,
      phase: 'running',
      unavailableReason: null,
      terminalId: null,
      startedAt: null,
      runningSince: '2026-11-12T08:00:00.000Z',
      ports: [5173, 8080],
      frontendPort: 5173,
      error: null,
      external: true,
    });
    expect(queries.at(-1)).toEqual({ owner: { path: project, when: 'always' } });
  });

  it('ADR 0041: Correr on an app already running starts nothing and shows it', async () => {
    externals = [{ port: 5173, pid: 22480, process: 'node.exe' }];
    expect(await service.start(project)).toMatchObject({ phase: 'running', external: true, ports: [5173], runningSince: null });
    expect(fake.created).toEqual([]);
  });

  it('ADR 0041: Parar on an app already running kills its listening processes by pid, once each', async () => {
    externals = [
      { port: 8080, pid: 20352, process: 'java.exe' },
      { port: 5173, pid: 22480, process: 'node.exe' },
      { port: 5174, pid: 22480, process: 'node.exe' },
    ];
    expect(await service.stop(project)).toMatchObject({ phase: 'idle', external: false });
    expect(killed.sort()).toEqual([20352, 22480]);
    expect(fake.terminals.paste).not.toHaveBeenCalled();
  });

  it('ADR 0041: a /run that failed because the app was already up gives way to the running app', async () => {
    const { terminalId } = await service.start(project);
    minutes(3);
    expect((await service.get(project)).phase).toBe('failed');
    externals = [{ port: 5173, pid: 22480, process: 'node.exe' }];
    expect(await service.get(project)).toMatchObject({ phase: 'running', external: true });
    expect(fake.terminals.close).toHaveBeenCalledWith(terminalId);
  });

  it('ADR 0041: a run of ours is never shown as external, and the age-free query is not asked while it is up', async () => {
    externals = [{ port: 5173, pid: 22480, process: 'node.exe' }];
    // Correr adopts it, so start ours first with nothing up yet.
    externals = [];
    const { terminalId } = await service.start(project);
    listen(terminalId!, 5173);
    externals = [{ port: 5173, pid: 22480, process: 'node.exe' }];
    queries = [];
    expect(await service.get(project)).toMatchObject({ phase: 'running', external: false, terminalId });
    expect(queries.every((q) => q.owner?.since)).toBe(true);
  });

  it('ADR 0041: nothing external for a project without the skills, and Parar there is APPRUN_003', async () => {
    externals = [{ port: 5173, pid: 22480, process: 'node.exe' }];
    expect(await service.get(bare)).toMatchObject({ phase: 'unavailable', external: false });
    await expectAppError(() => service.stop(bare), 'APPRUN_003');
    expect(killed).toEqual([]);
  });

  it('ADR 0042: the port to open is the one serving an HTML page, not the backend, even when the backend is lower', async () => {
    externals = [
      { port: 3000, pid: 10, process: 'java.exe' },
      { port: 5173, pid: 11, process: 'node.exe' },
    ];
    pages.add(5173);
    expect(await service.get(project)).toMatchObject({ ports: [3000, 5173], frontendPort: 5173 });
  });

  it('ADR 0042: no port serves a page (an API-only project) → the lowest; no ports → null', async () => {
    externals = [
      { port: 9000, pid: 10, process: 'java.exe' },
      { port: 8080, pid: 11, process: 'java.exe' },
    ];
    expect((await service.get(project)).frontendPort).toBe(8080);
    externals = [];
    expect((await service.get(project)).frontendPort).toBeNull();
  });

  it('ADR 0042: a page is asked once per process; a port without one is asked again only after 30 s', async () => {
    externals = [
      { port: 5173, pid: 11, process: 'node.exe' },
      { port: 8080, pid: 10, process: 'java.exe' },
    ];
    pages.add(5173);
    await service.get(project);
    await service.get(project);
    expect(asked).toEqual([5173]);

    pages.clear(); // 5173 still compiling its first page: falls back to the lowest, asks 8080
    externals = [
      { port: 5173, pid: 12, process: 'node.exe' },
      { port: 8080, pid: 10, process: 'java.exe' },
    ];
    asked = [];
    expect((await service.get(project)).frontendPort).toBe(5173);
    expect(asked).toEqual([5173, 8080]);
    pages.add(5173);
    asked = [];
    await service.get(project);
    expect(asked).toEqual([]); // within 30 s: the "no page" is remembered
    clock += 30_000;
    expect((await service.get(project)).frontendPort).toBe(5173);
    expect(asked).toEqual([5173]);
  });

  it('ADR 0042: a run of ours gets its frontendPort too, and loses it when it fails', async () => {
    const { terminalId } = await service.start(project);
    listen(terminalId!, 8080, 5174);
    pages.add(5174);
    expect(await service.get(project)).toMatchObject({ phase: 'running', ports: [8080, 5174], frontendPort: 5174 });
    listen(terminalId!);
    expect(await service.get(project)).toMatchObject({ phase: 'failed', frontendPort: null });
  });

  it('one run per project: a second Correr is APPRUN_001, also while the first is still being created', async () => {
    await service.start(project);
    await expectAppError(() => service.start(project), 'APPRUN_001');

    fake = fakeTerminals();
    service = build();
    const both = await Promise.allSettled([service.start(project), service.start(project)]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(fake.created).toHaveLength(1);
  });

  it('a terminal limit (or any create error) leaves no run behind', async () => {
    fake.terminals.createAppRun.mockRejectedValueOnce(new AppError('TERMINAL_002'));
    await expectAppError(() => service.start(project), 'TERMINAL_002');
    expect((await service.get(project)).phase).toBe('idle');
    expect((await service.start(project)).phase).toBe('starting');
  });

  it('unavailable: without both skills (APPRUN_002), and the Workflow App itself — even a folder below it (APPRUN_004)', async () => {
    expect(await service.get(bare)).toMatchObject({ phase: 'unavailable', unavailableReason: 'missing-skills' });
    await expectAppError(() => service.start(bare), 'APPRUN_002');

    expect(await service.get(self)).toMatchObject({ phase: 'unavailable', unavailableReason: 'self' });
    await expectAppError(() => service.start(self), 'APPRUN_004');
    mkdirSync(join(self, 'frontend'), { recursive: true });
    await expectAppError(() => service.start(join(self, 'frontend')), 'APPRUN_004');
    expect(fake.created).toEqual([]);
  });

  it('only folders inside ALLOWED_ROOTS (FOLDER_001), and the same project whatever the casing on Windows', async () => {
    await expectAppError(() => service.get(outside), 'FOLDER_001');
    await expectAppError(() => service.start(join(root, '..', 'outside')), 'FOLDER_001');
    await expectAppError(() => service.start('relative/path'), 'FOLDER_001');
    if (process.platform === 'win32') {
      await service.start(project);
      await expectAppError(() => service.start(project.toUpperCase()), 'APPRUN_001');
    }
  });

  it('Parar and Ver terminal without a run are APPRUN_003', async () => {
    await expectAppError(() => service.stop(project), 'APPRUN_003');
    await expectAppError(() => service.reveal(project), 'APPRUN_003');
  });

  it('Ver terminal reveals the hidden terminal; closing it from the grid ends the run', async () => {
    const run = await service.start(project);
    minutes(4);
    expect((await service.get(project)).error).toBe('no-port');
    expect(await service.reveal(project)).toEqual({ terminalId: run.terminalId });
    expect(fake.views.get(run.terminalId!)?.hidden).toBe(false);
    // The run stays failed while the owner looks at it…
    expect((await service.get(project)).phase).toBe('failed');

    // …and a running one whose terminal is closed from elsewhere is simply gone.
    const again = await service.start(project);
    await fake.terminals.close(again.terminalId!);
    expect(await service.get(project)).toMatchObject({ phase: 'idle', terminalId: null });
  });

  it('while the terminal is still being closed the run stays "stopping", and Correr is a 409 — never a second terminal', async () => {
    let finishClose!: () => void;
    const run = await service.start(project);
    fake.terminals.close.mockImplementationOnce(async (id: string) => {
      await new Promise<void>((resolve) => (finishClose = resolve));
      fake.views.delete(id);
    });
    await service.stop(project);
    await vi.waitFor(() => expect(fake.terminals.close).toHaveBeenCalledWith(run.terminalId));
    expect((await service.get(project)).phase).toBe('stopping');
    await expectAppError(() => service.start(project), 'APPRUN_001');

    finishClose();
    await vi.waitFor(async () => expect((await service.get(project)).phase).toBe('idle'));
    expect(fake.created).toHaveLength(1);
  });

  it('a /stop that cannot be typed (the terminal already ended) closes straight away', async () => {
    const run = await service.start(project);
    listen(run.terminalId!, 5173);
    await service.get(project);
    fake.views.get(run.terminalId!)!.status = 'exited';
    expect((await service.stop(project)).phase).toBe('stopping');
    await vi.waitFor(() => expect(fake.terminals.close).toHaveBeenCalledWith(run.terminalId));
    expect(fake.terminals.waitForQuiet).not.toHaveBeenCalled();
  });
});
