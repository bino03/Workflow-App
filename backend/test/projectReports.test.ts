import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { ArtifactIngest } from '../src/artifacts/artifactIngest.js';
import { ArtifactStore } from '../src/artifacts/artifactStore.js';
import { VIEW_HEADERS } from '../src/artifacts/artifactViewHeaders.js';
import { isReportName, listReports } from '../src/artifacts/projectReports.js';
import type { SessionStateChange } from '../src/terminals/sessionStateWatcher.js';
import { SESSION_STATE_FILES, writeSessionHook } from '../src/terminals/sessionState.js';
import { TerminalManager } from '../src/terminals/terminalManager.js';
import { TEST_USERNAME, removeDir, testConfig, testStateStore } from './helpers.js';

const PASSWORD = 'project reports test password';
const TERMINAL = '33333333-2222-4333-8444-555555555555';

let base: string;
let root: string;
let project: string;
let reports: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'wfa-reports-'));
  root = join(base, 'root');
  project = join(root, 'alpha');
  reports = join(project, 'artifacts');
  mkdirSync(join(reports, 'sub'), { recursive: true });
  mkdirSync(join(reports, 'assets'), { recursive: true });
  writeFileSync(join(reports, 'relatorio.md'), '# Olá\n\nTexto.');
  writeFileSync(join(reports, 'painel.html'), '<link rel="stylesheet" href="assets/p.css"><h1>Painel</h1>');
  writeFileSync(join(reports, 'assets', 'p.css'), 'h1{color:red}');
  writeFileSync(join(reports, 'sub', 'escondido.md'), '# não aparece');
  writeFileSync(join(reports, 'documento.pdf'), '%PDF');
  writeFileSync(join(reports, '.oculto.md'), 'x');
  writeFileSync(join(project, 'segredo.txt'), 'SECRET');
  utimesSync(join(reports, 'relatorio.md'), new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T10:00:00Z'));
  utimesSync(join(reports, 'painel.html'), new Date('2026-12-02T10:00:00Z'), new Date('2026-12-02T10:00:00Z'));
});
afterEach(() => removeDir(base));

describe('projectReports (ADR 0044 phase 3)', () => {
  it('lists the .html/.md of the first level only, newest first, as ArtifactView', () => {
    expect(listReports(project)).toEqual([
      { id: 'report:painel.html', kind: 'report', title: 'painel', format: 'html', viewable: true, canvas: false, summary: 'Painel', url: null, name: 'painel.html', sizeBytes: readFileSync(join(reports, 'painel.html')).length, updatedAt: '2026-12-02T10:00:00.000Z' },
      { id: 'report:relatorio.md', kind: 'report', title: 'relatorio', format: 'md', viewable: true, canvas: false, summary: 'Olá', url: null, name: 'relatorio.md', sizeBytes: readFileSync(join(reports, 'relatorio.md')).length, updatedAt: '2026-12-01T10:00:00.000Z' },
    ]);
  });

  it('no artifacts/ folder, or one that is a link out of the project: nothing', () => {
    expect(listReports(join(root, 'nope'))).toEqual([]);
    const other = join(root, 'beta');
    mkdirSync(other);
    try {
      symlinkSync(reports, join(other, 'artifacts'), 'junction');
    } catch {
      return; // No links on this machine.
    }
    expect(listReports(other)).toEqual([]);
  });

  it('a report name is a plain first-level .html/.md', () => {
    for (const ok of ['a.md', 'Relatório final.html', 'x.MD']) expect(isReportName(ok), ok).toBe(true);
    for (const bad of ['', 'a.txt', 'sub/a.md', 'sub\\a.md', '../a.md', '..md', '.a.md', 'C:a.md', 'a.md\0', 'a.htm']) expect(isReportName(bad), bad).toBe(false);
  });
});

describe('/api/artifacts with reports, /api/artifacts/report, view and DELETE (ADR 0046)', () => {
  let passwordHash: string;
  let app: FastifyInstance;
  let cookie: string;

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  });
  beforeEach(async () => {
    const config = testConfig({ ALLOWED_ROOTS: root, APP_PASSWORD_HASH: passwordHash, DATA_DIR: join(base, 'data') });
    const terminalManager = new TerminalManager({ spawn: () => { throw new Error('no spawn'); }, maxTerminals: 1, scrollbackBytes: 1024 });
    app = await buildApp({ stateStore: await testStateStore(), config, terminalManager, logger: false });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: TEST_USERNAME, password: PASSWORD } });
    cookie = `session=${login.cookies.find((c) => c.name === 'session')!.value}`;
  });
  afterEach(async () => {
    await app.close();
  });

  const query = (name: string, projectPath = project) => `projectPath=${encodeURIComponent(projectPath)}&name=${encodeURIComponent(name)}`;
  const inject = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, withCookie = true) =>
    app.inject({ method, url, payload, headers: withCookie ? { cookie } : {} });

  it('every route needs a session', async () => {
    expect((await inject('GET', `/api/artifacts/report?${query('relatorio.md')}`, undefined, false)).statusCode).toBe(401);
    expect((await inject('DELETE', `/api/artifacts/report?${query('relatorio.md')}`, undefined, false)).statusCode).toBe(401);
    expect(existsSync(join(reports, 'relatorio.md'))).toBe(true);
  });

  it('GET /api/artifacts joins the reports; the Markdown text comes as text/plain', async () => {
    const list = (await inject('GET', `/api/artifacts?projectPath=${encodeURIComponent(project)}`)).json<{ id: string }[]>();
    expect(list.map((a) => a.id)).toEqual(['report:painel.html', 'report:relatorio.md']);
    const text = await inject('GET', `/api/artifacts/report?${query('relatorio.md')}`);
    expect([text.statusCode, text.headers['content-type'], text.body]).toEqual([200, 'text/plain; charset=utf-8', '# Olá\n\nTexto.']);
  });

  it('a name out of the first level, another format or a project out of the roots is refused', async () => {
    for (const name of ['sub/escondido.md', '../segredo.txt', 'documento.pdf', 'falta.md', '.oculto.md']) {
      const res = await inject('GET', `/api/artifacts/report?${query(name)}`);
      expect(res.json().errorCode, name).toBe('ARTIFACT_003');
    }
    expect((await inject('GET', `/api/artifacts/report?${query('relatorio.md', base)}`)).json().errorCode).toBe('FOLDER_001');
    expect((await inject('GET', `/api/artifacts/report?${query('painel.html')}`)).json().errorCode).toBe('ARTIFACT_003');
  });

  it('a view link of an HTML report serves it and what sits beside it in artifacts/, nothing above', async () => {
    const res = await inject('POST', '/api/artifacts/view', { kind: 'report', projectPath: project, name: 'painel.html' });
    const { url } = res.json<{ url: string }>();
    expect(url).toMatch(/^\/artifact-view\/[A-Za-z0-9_-]{43}\/painel\.html$/);
    const page = await app.inject({ method: 'GET', url });
    expect([page.statusCode, page.body]).toEqual([200, '<link rel="stylesheet" href="assets/p.css"><h1>Painel</h1>']);
    for (const [name, value] of Object.entries(VIEW_HEADERS)) expect(page.headers[name.toLowerCase()]).toBe(value);
    const folder = url.slice(0, -'painel.html'.length);
    expect((await app.inject({ method: 'GET', url: `${folder}assets/p.css` })).body).toBe('h1{color:red}');
    expect((await app.inject({ method: 'GET', url: `${folder}relatorio.md` })).statusCode).toBe(200);
    for (const bad of [`${folder}..%2Fsegredo.txt`, `${folder}assets/%2e%2e/%2e%2e/segredo.txt`, `${folder}assets`, `${folder}nada.css`]) {
      const answer = await app.inject({ method: 'GET', url: bad });
      expect(answer.statusCode, bad).toBe(404);
      expect(answer.body, bad).not.toContain('SECRET');
    }
    expect((await inject('POST', '/api/artifacts/view', { kind: 'report', projectPath: project, name: 'sub/escondido.md' })).json().errorCode).toBe('ARTIFACT_003');
  });

  it('DELETE removes that one file, then a second DELETE is ARTIFACT_003; nothing else is touched', async () => {
    const res = await inject('DELETE', `/api/artifacts/report?${query('relatorio.md')}`);
    expect(res.statusCode).toBe(204);
    expect(existsSync(join(reports, 'relatorio.md'))).toBe(false);
    expect((await inject('DELETE', `/api/artifacts/report?${query('relatorio.md')}`)).json().errorCode).toBe('ARTIFACT_003');
    for (const name of ['../segredo.txt', 'sub/escondido.md', 'documento.pdf', 'assets']) {
      expect((await inject('DELETE', `/api/artifacts/report?${query(name)}`)).json().errorCode, name).toBe('ARTIFACT_003');
    }
    expect(readFileSync(join(project, 'segredo.txt'), 'utf8')).toBe('SECRET');
    expect(existsSync(join(reports, 'sub', 'escondido.md'))).toBe(true);
    expect(existsSync(join(reports, 'documento.pdf'))).toBe(true);
    expect(existsSync(join(reports, 'painel.html'))).toBe(true);
  });
});

describe('a Write/Edit in <cwd>/artifacts/ → artifacts-touch.json → the project event', () => {
  const runHook = (dataDir: string, payload: object) => {
    writeSessionHook(dataDir);
    spawnSync(process.execPath, [join(dataDir, SESSION_STATE_FILES.hook)], {
      input: JSON.stringify({ hook_event_name: 'PostToolUse', cwd: project, ...payload }),
      env: { PATH: process.env.PATH ?? '', WFA_TERMINAL_ID: TERMINAL },
      encoding: 'utf8',
    });
  };
  const touch = (dataDir: string) => join(dataDir, SESSION_STATE_FILES.dir, TERMINAL, SESSION_STATE_FILES.artifactsTouch);

  it('Write/Edit/MultiEdit inside artifacts/ (relative or absolute, subfolders too) leave only {at}', () => {
    for (const [tool, file] of [['Write', 'artifacts/a.md'], ['Edit', join(reports, 'b.html')], ['MultiEdit', 'artifacts/sub/c.md']]) {
      const dataDir = join(base, `data-${tool}`);
      runHook(dataDir, { tool_name: tool, tool_input: { file_path: file, content: 'SECRET' } });
      expect(Object.keys(JSON.parse(readFileSync(touch(dataDir), 'utf8'))), tool).toEqual(['at']);
    }
  });

  it('elsewhere, another tool, or a PreToolUse: nothing', () => {
    const dataDir = join(base, 'data-none');
    runHook(dataDir, { tool_name: 'Write', tool_input: { file_path: 'src/a.md' } });
    runHook(dataDir, { tool_name: 'Write', tool_input: { file_path: 'artifacts-old/a.md' } });
    runHook(dataDir, { tool_name: 'Write', tool_input: { file_path: '../alpha/artifactsx/a.md' } });
    runHook(dataDir, { tool_name: 'Read', tool_input: { file_path: 'artifacts/a.md' } });
    runHook(dataDir, { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'artifacts/a.md' } });
    expect(existsSync(touch(dataDir))).toBe(false);
  });

  it('the ingest tells the SAVED cwd of the terminal, once per burst; an unknown terminal tells nobody', async () => {
    let listener: ((change: SessionStateChange) => void) | null = null;
    const told: string[] = [];
    const ingest = new ArtifactIngest({
      dataDir: join(base, 'data-ingest'),
      store: new ArtifactStore(join(base, 'data-ingest')),
      watcher: { subscribe: (fn) => ((listener = fn), () => (listener = null)) },
      terminalCwd: (id) => (id === TERMINAL ? project : null),
      transcriptRoots: () => [],
      onChange: (path) => told.push(path),
      log: { warn: () => {}, info: () => {} },
      debounceMs: 20,
    });
    ingest.start();
    for (let i = 0; i < 3; i++) listener!({ terminalId: TERMINAL, path: SESSION_STATE_FILES.artifactsTouch });
    listener!({ terminalId: '33333333-2222-4333-8444-000000000000', path: SESSION_STATE_FILES.artifactsTouch });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(told).toEqual([project]);
    ingest.stop();
  });
});
