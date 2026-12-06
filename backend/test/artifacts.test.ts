import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { ArtifactIngest } from '../src/artifacts/artifactIngest.js';
import { ArtifactStore, safePublishedPath } from '../src/artifacts/artifactStore.js';
import { applyEdits } from '../src/artifacts/artifactTranscript.js';
import { ARTIFACT_LIMITS, type ArtifactMeta, type ArtifactView } from '../src/artifacts/artifacts.schemas.js';
import { SESSION_STATE_FILES, writeSessionHook } from '../src/terminals/sessionState.js';
import { TerminalManager } from '../src/terminals/terminalManager.js';
import { waitFor } from './fakeClaude.js';
import { TEST_USERNAME, removeDir, testConfig, testStateStore } from './helpers.js';

const TERMINAL = '6f1f2a7e-3b0c-4c8e-9a51-2d7f0e4b9c11';
const ARTIFACT = '1ed3dff1-e8e0-4d25-8e6e-ba174001e720';
const OTHER_ARTIFACT = '2ad3dff1-e8e0-4d25-8e6e-ba174001e721';
const PASSWORD = 'artifacts test password';

let dataDir: string;
let source: string;
let project: string;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'wfa-artifacts-'));
  source = join(dataDir, 'scratch');
  project = join(dataDir, 'project');
  mkdirSync(join(source, 'css'), { recursive: true });
  mkdirSync(project, { recursive: true });
  writeFileSync(join(source, 'report.html'), '<link rel="stylesheet" href="css/site.css"><h1>v1</h1>');
  writeFileSync(join(source, 'css', 'site.css'), 'h1{color:red}');
});
afterEach(() => removeDir(dataDir));

type RecordOverrides = {
  artifactId?: string;
  path?: string | null;
  files?: { [published: string]: string };
  root?: string | null;
  typed?: boolean;
  title?: string | null;
  at?: string;
  cwd?: string | null;
  url?: string;
  source?: string;
  transcript?: string | null;
  toolUseId?: string | null;
  mode?: string | null;
  remove?: string[];
  editPath?: string | null;
};

function record(overrides: RecordOverrides = {}) {
  return {
    at: '2026-12-05T10:00:00.000Z',
    url: 'https://claude.ai/artifact/AbC123',
    artifactId: ARTIFACT,
    title: 'Relatório',
    version: '1796052687-a9b0',
    path: join(source, 'report.html'),
    files: { 'css/site.css': 'css/site.css' },
    root: null,
    cwd: project,
    typed: false,
    ...overrides,
  };
}

let seq = 0;
function leaveRecord(body: unknown, terminal = TERMINAL) {
  const folder = join(dataDir, SESSION_STATE_FILES.dir, terminal, SESSION_STATE_FILES.artifacts);
  mkdirSync(folder, { recursive: true });
  const name = `${Date.now()}${seq++}-abc.json`;
  writeFileSync(join(folder, name), typeof body === 'string' ? body : JSON.stringify(body));
  return join(folder, name);
}

function setup(terminalCwd: string | null = project) {
  const store = new ArtifactStore(dataDir);
  const changed: string[] = [];
  const warnings: unknown[] = [];
  const ingest = new ArtifactIngest({
    dataDir,
    store,
    watcher: { subscribe: () => () => {} },
    terminalCwd: () => terminalCwd,
    transcriptRoots: () => [join(dataDir, 'claude')],
    onChange: (path) => changed.push(path),
    log: { warn: (obj: unknown) => warnings.push(obj), info: () => {} } as never,
  });
  return { store, ingest, changed, warnings };
}

const copyDir = (id = ARTIFACT) => join(dataDir, 'artifacts', id);
const meta = (id = ARTIFACT) => JSON.parse(readFileSync(join(copyDir(id), 'meta.json'), 'utf8')) as ArtifactMeta;

describe('ArtifactIngest + ArtifactStore (ADR 0044)', () => {
  it('copies the page and its supporting files, writes meta.json, deletes the record and tells the project', () => {
    const { ingest, store, changed } = setup();
    const file = leaveRecord(record());
    ingest.ingest(TERMINAL);
    expect(readFileSync(join(copyDir(), 'files', 'index.html'), 'utf8')).toContain('v1');
    expect(readFileSync(join(copyDir(), 'files', 'css', 'site.css'), 'utf8')).toBe('h1{color:red}');
    expect(meta()).toMatchObject({ artifactId: ARTIFACT, projectPath: project, terminalId: TERMINAL, typed: false, viewable: true, page: 'index.html', title: 'Relatório' });
    expect(meta().files.map((f) => f.path).sort()).toEqual(['css/site.css', 'index.html']);
    expect(existsSync(file)).toBe(false);
    expect(changed).toEqual([project]);
    expect(store.list(project)).toEqual([
      expect.objectContaining({ id: ARTIFACT, kind: 'published', format: 'html', viewable: true, url: 'https://claude.ai/artifact/AbC123' }),
    ]);
  });

  it('a republication replaces the copy (only the last version), keeping firstPublishedAt', () => {
    const { ingest } = setup();
    leaveRecord(record());
    ingest.ingest(TERMINAL);
    writeFileSync(join(source, 'report.html'), '<h1>v2</h1>');
    leaveRecord(record({ at: '2026-12-05T11:00:00.000Z', files: {} }));
    ingest.ingest(TERMINAL);
    expect(readFileSync(join(copyDir(), 'files', 'index.html'), 'utf8')).toBe('<h1>v2</h1>');
    expect(existsSync(join(copyDir(), 'files', 'css'))).toBe(false);
    expect(meta()).toMatchObject({ firstPublishedAt: '2026-12-05T10:00:00.000Z', publishedAt: '2026-12-05T11:00:00.000Z' });
    expect(readdirSync(join(dataDir, 'artifacts'))).toEqual([ARTIFACT]);
  });

  it('with a root, the page keeps its path under it, and the origins resolve from the root', () => {
    mkdirSync(join(source, 'project'), { recursive: true });
    writeFileSync(join(source, 'project', 'Main.html'), '<p>main</p>');
    writeFileSync(join(source, 'project', 'data.json'), '{}');
    const { ingest } = setup();
    leaveRecord(record({ path: join(source, 'project', 'Main.html'), root: source, files: { 'project/data.json': 'project/data.json' } }));
    ingest.ingest(TERMINAL);
    expect(meta()).toMatchObject({ page: 'project/Main.html', viewable: true });
    expect(existsSync(join(copyDir(), 'files', 'project', 'data.json'))).toBe(true);
  });

  it('an artifact made from a type that is not a canvas keeps its files but is still only the link (ADR 0047)', () => {
    const { ingest, store } = setup();
    leaveRecord(record({ typed: true }));
    ingest.ingest(TERMINAL);
    expect(meta()).toMatchObject({ typed: true, viewable: false, page: null });
    expect(store.list(project)[0]).toMatchObject({ viewable: false, canvas: false, url: 'https://claude.ai/artifact/AbC123' });
  });

  it('a canvas of the Design type is seen from its copied files, and a later send keeps the boards it does not name (ADR 0047)', () => {
    const { ingest, store } = setup();
    const canvasRoot = join(source, 'canvas');
    mkdirSync(join(canvasRoot, 'project'), { recursive: true });
    const index = { title: 'Quota', boards: { 'Main.dc.html': { x: 0, y: 0, w: 960, h: 540, title: '1 · Dois anéis' }, 'Pill.dc.html': { x: 1040, y: 0, w: 960, h: 540 } }, order: ['Main.dc.html', 'Pill.dc.html'] };
    writeFileSync(join(canvasRoot, 'project', 'canvas.json'), JSON.stringify(index));
    writeFileSync(join(canvasRoot, 'project', 'Main.dc.html'), '<x-dc><h1>Anéis</h1></x-dc>');
    writeFileSync(join(canvasRoot, 'project', 'Pill.dc.html'), '<x-dc><h1>Pílula</h1></x-dc>');
    // The Artifact tool: the index and the first board, then only the second board.
    leaveRecord(record({ typed: true, root: canvasRoot, path: join(canvasRoot, 'project', 'canvas.json'), files: { 'project/Main.dc.html': 'project/Main.dc.html' } }));
    ingest.ingest(TERMINAL);
    leaveRecord(record({ typed: true, root: canvasRoot, path: join(canvasRoot, 'project', 'Pill.dc.html'), files: {}, at: '2026-12-05T10:05:00.000Z' }));
    ingest.ingest(TERMINAL);
    expect(meta().files.map((file) => file.path).sort()).toEqual(['project/Main.dc.html', 'project/Pill.dc.html', 'project/canvas.json']);
    expect(meta()).toMatchObject({ typed: true, viewable: false, page: null });
    expect(store.list(project)[0]).toMatchObject({ viewable: true, canvas: true, summary: '2 quadros: 1 · Dois anéis, Pill' });
  });

  it('the same canvas sent with publish_files (the MCP server) is a canvas too', () => {
    const { ingest, store } = setup();
    mkdirSync(join(source, 'project'), { recursive: true });
    writeFileSync(join(source, 'project', 'canvas.json'), JSON.stringify({ description: 'Propostas para a quota.', boards: { 'Main.dc.html': {} } }));
    writeFileSync(join(source, 'project', 'Main.dc.html'), '<x-dc></x-dc>');
    leaveRecord(record({ source: 'publish_files', path: null, mode: 'patch', files: { 'project/canvas.json': join(source, 'project', 'canvas.json'), 'project/Main.dc.html': join(source, 'project', 'Main.dc.html') } }));
    ingest.ingest(TERMINAL);
    expect(store.list(project)[0]).toMatchObject({ viewable: true, canvas: true, summary: 'Propostas para a quota.' });
  });

  it('a page says what it holds: its description, else its heading and first paragraph (ADR 0047)', () => {
    const { ingest, store } = setup();
    writeFileSync(join(source, 'report.html'), '<head><title>x</title><style>p{}</style></head><h1>Custos de março</h1><p>Os custos subiram 12% por causa do alojamento novo.</p>');
    leaveRecord(record());
    ingest.ingest(TERMINAL);
    expect(store.list(project)[0]).toMatchObject({ canvas: false, summary: 'Custos de março — Os custos subiram 12% por causa do alojamento novo.' });
  });

  it('refuses unsafe published paths, missing files and over-limit publications — nothing is copied, the record goes', () => {
    writeFileSync(join(source, 'big.bin'), Buffer.alloc(ARTIFACT_LIMITS.fileBytes + 1));
    const many: { [k: string]: string } = {};
    for (let i = 0; i <= ARTIFACT_LIMITS.files; i++) many[`f${i}.txt`] = 'css/site.css';
    const bad = [
      record({ files: { '../escape.css': 'css/site.css' } }),
      record({ files: { '/etc/passwd': 'css/site.css' } }),
      record({ files: { 'C:/x.css': 'css/site.css' } }),
      record({ files: { 'a/../../x.css': 'css/site.css' } }),
      record({ files: { 'gone.css': 'css/nothing.css' } }),
      record({ files: { 'big.bin': 'big.bin' } }),
      record({ files: { 'css': 'css' } }),
      record({ files: many }),
    ];
    for (const body of bad) {
      const { ingest, warnings, changed } = setup();
      const file = leaveRecord(body);
      ingest.ingest(TERMINAL);
      expect(existsSync(file), JSON.stringify(Object.keys(body.files)).slice(0, 60)).toBe(false);
      expect(existsSync(copyDir())).toBe(false);
      expect(warnings).toHaveLength(1);
      expect(changed).toEqual([]);
    }
    expect(existsSync(join(dataDir, 'artifacts')) ? readdirSync(join(dataDir, 'artifacts')) : []).toEqual([]);
  });

  it('a refused republication leaves the previous copy as it was', () => {
    const { ingest } = setup();
    leaveRecord(record());
    ingest.ingest(TERMINAL);
    leaveRecord(record({ at: '2026-12-05T11:00:00.000Z', files: { 'gone.css': 'nothing.css' } }));
    ingest.ingest(TERMINAL);
    expect(meta().publishedAt).toBe('2026-12-05T10:00:00.000Z');
    expect(readFileSync(join(copyDir(), 'files', 'index.html'), 'utf8')).toContain('v1');
  });

  it('an invalid record (garbage, wrong id, foreign url) is deleted and logged', () => {
    for (const body of ['not json', { ...record(), artifactId: '../../etc' }, { ...record(), url: 'https://evil.example/a' }, { at: 'x' }]) {
      const { ingest, warnings } = setup();
      const file = leaveRecord(body);
      ingest.ingest(TERMINAL);
      expect(existsSync(file)).toBe(false);
      expect(warnings).toHaveLength(1);
    }
    expect(existsSync(join(dataDir, 'artifacts'))).toBe(false);
  });

  it("the project is the terminal's saved cwd; the hook's cwd only when the terminal is gone", () => {
    const other = join(dataDir, 'elsewhere');
    setup(other).ingest.ingest((leaveRecord(record()), TERMINAL));
    expect(meta().projectPath).toBe(other);
    setup(null).ingest.ingest((leaveRecord(record({ artifactId: OTHER_ARTIFACT })), TERMINAL));
    expect(meta(OTHER_ARTIFACT).projectPath).toBe(project);
  });

  it('start() handles what a previous backend left behind', () => {
    leaveRecord(record());
    setup().ingest.start();
    expect(existsSync(join(copyDir(), 'meta.json'))).toBe(true);
  });

  it('list is per project, newest first; remove deletes only the copy', () => {
    const { ingest, store } = setup();
    leaveRecord(record());
    ingest.ingest(TERMINAL);
    leaveRecord(record({ artifactId: OTHER_ARTIFACT, at: '2026-12-05T12:00:00.000Z', title: 'Segundo' }));
    ingest.ingest(TERMINAL);
    expect(store.list(project).map((a) => a.title)).toEqual(['Segundo', 'Relatório']);
    expect(store.list(join(dataDir, 'elsewhere'))).toEqual([]);
    expect(store.remove(ARTIFACT).projectPath).toBe(project);
    expect(existsSync(copyDir())).toBe(false);
    expect(() => store.remove(ARTIFACT)).toThrow(expect.objectContaining({ code: 'ARTIFACT_001' }));
  });

  it('safePublishedPath', () => {
    expect(safePublishedPath('index.html')).toBe('index.html');
    expect(safePublishedPath('./css/site.css')).toBe('css/site.css');
    expect(safePublishedPath('css\\site.css')).toBe('css/site.css');
    for (const bad of ['', '.', '..', '../a', 'a/../../b', '/a', '\\a', 'C:/a', 'c:a', 'a//b', 'a/', 'a\0b']) expect(safePublishedPath(bad), bad).toBeNull();
  });
});

describe('session-hook.cjs — Artifact publication (ADR 0044)', () => {
  const runHook = (payload: object, env: { [k: string]: string } = { WFA_TERMINAL_ID: TERMINAL }) => {
    writeSessionHook(dataDir);
    const result = spawnSync(process.execPath, [join(dataDir, SESSION_STATE_FILES.hook)], {
      input: JSON.stringify(payload),
      env: { PATH: process.env.PATH ?? '', ...env },
      encoding: 'utf8',
    });
    return { status: result.status, stdout: result.stdout };
  };
  const records = () => {
    const folder = join(dataDir, SESSION_STATE_FILES.dir, TERMINAL, SESSION_STATE_FILES.artifacts);
    try {
      return readdirSync(folder).map((name) => ({ name, body: readFileSync(join(folder, name), 'utf8') }));
    } catch {
      return [];
    }
  };
  const publish = (input: object, response: unknown) => ({
    hook_event_name: 'PostToolUse',
    tool_name: 'Artifact',
    cwd: project,
    tool_input: input,
    tool_response: response,
  });
  const RESPONSE = { url: 'https://claude.ai/artifact/AbC123', artifact_id: ARTIFACT, title: 'Relatório', version: '1-a', path: '/x/report.html', seq: 2 };

  it('a publication leaves one record with paths only — never edits nor the page text', () => {
    const { status, stdout } = runHook(
      publish({ file_path: join(source, 'report.html'), files: { 'css/site.css': 'css/site.css' }, edits: [{ old_text: 'SECRET-OLD', new_text: 'SECRET-NEW' }], description: 'SECRET-DESC' }, RESPONSE),
    );
    expect(status).toBe(0);
    expect(stdout).toBe('');
    const [only, ...rest] = records();
    expect(rest).toEqual([]);
    expect(only!.name).toMatch(/^\d+-[a-z0-9]+\.json$/);
    expect(only!.body).not.toContain('SECRET');
    expect(JSON.parse(only!.body)).toEqual({
      at: expect.any(String),
      source: 'artifact',
      transcript: null,
      toolUseId: null,
      mode: null,
      remove: [],
      editPath: null,
      url: RESPONSE.url,
      artifactId: ARTIFACT,
      title: 'Relatório',
      version: '1-a',
      path: join(source, 'report.html'),
      files: { 'css/site.css': 'css/site.css' },
      root: null,
      cwd: project,
      typed: false,
    });
  });

  it('a typed artifact is marked typed; a result given as text is still read', () => {
    runHook(publish({ type_url: 'https://claude.ai/artifact/T' }, { ...RESPONSE, type: { url: 'https://claude.ai/artifact/T' } }));
    expect(JSON.parse(records()[0]!.body)).toMatchObject({ typed: true, path: '/x/report.html' });
    removeDir(join(dataDir, SESSION_STATE_FILES.dir));
    runHook(publish({ file_path: '/x/a.html' }, [{ type: 'text', text: JSON.stringify(RESPONSE) }]));
    expect(JSON.parse(records()[0]!.body)).toMatchObject({ artifactId: ARTIFACT, url: RESPONSE.url });
  });

  it('open, assets, other tools, other events, results without an id, and terminals without an id leave none', () => {
    runHook(publish({ action: 'open', url: RESPONSE.url }, RESPONSE));
    runHook(publish({ action: 'publish', asset: '/x/logo.png' }, RESPONSE));
    runHook({ ...publish({ file_path: '/x/a.html' }, RESPONSE), tool_name: 'Write' });
    runHook({ ...publish({ file_path: '/x/a.html' }, RESPONSE), hook_event_name: 'PreToolUse' });
    runHook(publish({ file_path: '/x/a.html' }, { ...RESPONSE, artifact_id: 'nope' }));
    runHook(publish({ file_path: '/x/a.html' }, { ...RESPONSE, url: 'https://evil.example/' }));
    runHook(publish({ file_path: '/x/a.html' }, RESPONSE), {});
    expect(records()).toEqual([]);
  });
});

describe('claude-artifacts MCP publications (ADR 0045)', () => {
  const transcriptFile = () => join(dataDir, 'claude', 'projects', 'proj', 'session.jsonl');
  /** One assistant line per tool call, as Claude Code writes them. */
  function transcript(calls: { id: string; name: string; input: object }[]) {
    mkdirSync(join(dataDir, 'claude', 'projects', 'proj'), { recursive: true });
    const lines = calls.map((call) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', ...call }] } }));
    writeFileSync(transcriptFile(), `{"type":"user","message":{"content":"x"}}\n${lines.join('\n')}\n`);
  }
  const mcp = (source: string, overrides: object = {}) =>
    record({ source, path: null, root: null, files: {}, transcript: transcriptFile(), toolUseId: null, mode: null, remove: [], editPath: null, ...overrides } as RecordOverrides);
  const page = () => readFileSync(join(copyDir(), 'files', 'index.html'), 'utf8');

  it('publish_files copies from the paths; patch keeps unnamed files, remove drops them, replace keeps only the named', () => {
    const { ingest } = setup();
    const css = join(source, 'css', 'site.css');
    leaveRecord(mcp('publish_files', { files: { 'index.html': join(source, 'report.html'), 'site.css': css }, mode: 'patch' }));
    ingest.ingest(TERMINAL);
    expect(meta()).toMatchObject({ page: 'index.html', viewable: true });
    expect(meta().files.map((f) => f.path)).toEqual(['index.html', 'site.css']);

    writeFileSync(join(source, 'v2.html'), '<h1>v2</h1>');
    leaveRecord(mcp('publish_files', { files: { 'index.html': join(source, 'v2.html') }, mode: 'patch' }));
    ingest.ingest(TERMINAL);
    expect(page()).toBe('<h1>v2</h1>');
    expect(readFileSync(join(copyDir(), 'files', 'site.css'), 'utf8')).toBe('h1{color:red}');

    leaveRecord(mcp('publish_files', { files: {}, mode: 'patch', remove: ['site.css'] }));
    ingest.ingest(TERMINAL);
    expect(meta().files.map((f) => f.path)).toEqual(['index.html']);

    leaveRecord(mcp('publish_files', { files: { 'other.css': css }, mode: 'replace' }));
    ingest.ingest(TERMINAL);
    expect(meta()).toMatchObject({ page: null, viewable: false, files: [{ path: 'other.css', size: 13 }] });
  });

  it('publish_version: the content is read from the transcript (by tool_use id, else the last call of that tool)', () => {
    transcript([
      { id: 'toolu_old', name: 'mcp__claude-artifacts__publish_version', input: { content: '<h1>antigo</h1>' } },
      { id: 'toolu_1', name: 'mcp__claude-artifacts__publish_version', input: { content: '<h1>inline</h1>', title: 'T' } },
    ]);
    const { ingest } = setup();
    leaveRecord(mcp('publish_version', { toolUseId: 'toolu_old' }));
    ingest.ingest(TERMINAL);
    expect(page()).toBe('<h1>antigo</h1>');
    leaveRecord(mcp('publish_version'));
    ingest.ingest(TERMINAL);
    expect(page()).toBe('<h1>inline</h1>');
    expect(meta()).toMatchObject({ page: 'index.html', viewable: true });
  });

  it('edit_version applies the edits to the previous copy; one that does not apply leaves it as it was', () => {
    transcript([{ id: 'toolu_1', name: 'mcp__claude-artifacts__publish_version', input: { content: '<h1>um dois</h1>' } }]);
    const { ingest, warnings } = setup();
    leaveRecord(mcp('publish_version', { toolUseId: 'toolu_1' }));
    ingest.ingest(TERMINAL);
    transcript([{ id: 'toolu_2', name: 'mcp__claude-artifacts__edit_version', input: { edits: [{ old_text: 'um', new_text: 'três' }, { old_text: 'dois', new_text: 'quatro' }] } }]);
    leaveRecord(mcp('edit_version', { toolUseId: 'toolu_2' }));
    ingest.ingest(TERMINAL);
    expect(page()).toBe('<h1>três quatro</h1>');
    transcript([{ id: 'toolu_3', name: 'mcp__claude-artifacts__edit_version', input: { edits: [{ old_text: 'nada', new_text: 'x' }] } }]);
    leaveRecord(mcp('edit_version', { toolUseId: 'toolu_3' }));
    ingest.ingest(TERMINAL);
    expect(page()).toBe('<h1>três quatro</h1>');
    expect(warnings).toHaveLength(1);
  });

  it('edit_version without a previous copy, or a transcript outside the Claude folders, copies nothing', () => {
    const outside = join(dataDir, 'elsewhere.jsonl');
    writeFileSync(outside, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'mcp__claude-artifacts__publish_version', input: { content: 'x' } }] } }));
    for (const body of [mcp('edit_version'), mcp('publish_version', { transcript: outside }), mcp('publish_version', { transcript: join(dataDir, 'claude', '..', 'elsewhere.jsonl') })]) {
      const { ingest, warnings } = setup();
      leaveRecord(body);
      ingest.ingest(TERMINAL);
      expect(warnings).toHaveLength(1);
    }
    expect(existsSync(copyDir())).toBe(false);
  });

  it('a tool_use not in the transcript yet: the record waits (retry); after 10 s it is dropped', () => {
    transcript([]);
    const { ingest, warnings } = setup();
    const at = new Date().toISOString();
    const file = leaveRecord(mcp('publish_version', { at, toolUseId: 'toolu_late' }));
    ingest.ingest(TERMINAL, Date.parse(at) + 1000);
    expect(existsSync(file)).toBe(true);
    expect(warnings).toEqual([]);
    transcript([{ id: 'toolu_late', name: 'mcp__claude-artifacts__publish_version', input: { content: '<p>chegou</p>' } }]);
    ingest.ingest(TERMINAL, Date.parse(at) + 2000);
    expect(page()).toBe('<p>chegou</p>');
    const late = leaveRecord(mcp('publish_version', { at, toolUseId: 'toolu_never' }));
    ingest.ingest(TERMINAL, Date.parse(at) + 11_000);
    expect(existsSync(late)).toBe(false);
    expect(warnings).toHaveLength(1);
    ingest.stop();
  });

  it('applyEdits: in order, each old_text exactly once', () => {
    expect(applyEdits('a b', [{ old_text: 'a', new_text: 'b' }, { old_text: 'b b', new_text: 'c' }])).toBe('c');
    expect(applyEdits('a a', [{ old_text: 'a', new_text: 'b' }])).toBeNull();
    expect(applyEdits('a', [{ old_text: '', new_text: 'b' }])).toBeNull();
    expect(applyEdits('a', [])).toBeNull();
    expect(applyEdits('a', 'nope')).toBeNull();
  });
});

describe('session-hook.cjs — claude-artifacts MCP tools (ADR 0045)', () => {
  const runHook = (payload: object) => {
    writeSessionHook(dataDir);
    const result = spawnSync(process.execPath, [join(dataDir, SESSION_STATE_FILES.hook)], {
      input: JSON.stringify({ transcript_path: '/c/claude/projects/p/s.jsonl', tool_use_id: 'toolu_9', cwd: project, hook_event_name: 'PostToolUse', ...payload }),
      env: { PATH: process.env.PATH ?? '', WFA_TERMINAL_ID: TERMINAL },
      encoding: 'utf8',
    });
    return result.status;
  };
  const records = () => {
    const folder = join(dataDir, SESSION_STATE_FILES.dir, TERMINAL, SESSION_STATE_FILES.artifacts);
    return existsSync(folder) ? readdirSync(folder).map((name) => readFileSync(join(folder, name), 'utf8')) : [];
  };
  const RESULT_TEXT = JSON.stringify({ slug: ARTIFACT.toUpperCase(), url: 'https://claude.ai/artifact/2tsJz6', title: 'TESTE', version: '179-b700' });
  // As measured live on 2026-12-05: MCP text blocks, the JSON first and a sentence after.
  const mcpResponse = [{ type: 'text', text: RESULT_TEXT }, { type: 'text', text: 'Once this session watches…' }];

  it('publish_files: paths as published → origin, patch by default, the transcript and the call id', () => {
    expect(runHook({ tool_name: 'mcp__claude-artifacts__publish_files', tool_input: { title: 'TESTE', files: [{ as: 'index.html', path: '/p/report.html' }, { as: 'site.css', path: '/p/site.css' }] }, tool_response: mcpResponse })).toBe(0);
    expect(JSON.parse(records()[0]!)).toMatchObject({
      source: 'publish_files',
      artifactId: ARTIFACT,
      url: 'https://claude.ai/artifact/2tsJz6',
      title: 'TESTE',
      files: { 'index.html': '/p/report.html', 'site.css': '/p/site.css' },
      mode: 'patch',
      remove: [],
      transcript: '/c/claude/projects/p/s.jsonl',
      toolUseId: 'toolu_9',
      path: null,
    });
  });

  it('publish_version and edit_version keep neither the content nor the edits; a result as {content: [...]} is read too', () => {
    runHook({ tool_name: 'mcp__claude-artifacts__publish_version', tool_input: { content: '<h1>SECRET-PAGE</h1>', title: 'T' }, tool_response: { content: mcpResponse } });
    runHook({ tool_name: 'mcp__claude-artifacts__edit_version', tool_input: { slug: ARTIFACT, edits: [{ old_text: 'SECRET-OLD', new_text: 'SECRET-NEW' }], path: 'css/a.css' }, tool_response: RESULT_TEXT });
    const [published, edited] = records().map((body) => body);
    expect(published).not.toContain('SECRET');
    expect(edited).not.toContain('SECRET');
    expect(JSON.parse(published!)).toMatchObject({ source: 'publish_version', files: {}, mode: null });
    expect(JSON.parse(edited!)).toMatchObject({ source: 'edit_version', editPath: 'css/a.css' });
  });

  it('other tools of the server, other servers and results without a slug leave none', () => {
    runHook({ tool_name: 'mcp__claude-artifacts__guide', tool_input: { topic: 'pages' }, tool_response: mcpResponse });
    runHook({ tool_name: 'mcp__claude-artifacts__read_artifact', tool_input: { slug: ARTIFACT }, tool_response: mcpResponse });
    runHook({ tool_name: 'mcp__other__publish_files', tool_input: { files: [] }, tool_response: mcpResponse });
    runHook({ tool_name: 'mcp__claude-artifacts__publish_files', tool_input: { files: [] }, tool_response: [{ type: 'text', text: 'error: conflict' }] });
    expect(records()).toEqual([]);
  });
});

describe('/api/artifacts (ADR 0044)', () => {
  let base: string;
  let root: string;
  let alpha: string;
  let passwordHash: string;
  let app: FastifyInstance;
  let cookie: string;
  let appDataDir: string;

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  });
  beforeEach(async () => {
    base = mkdtempSync(join(tmpdir(), 'wfa-artifacts-routes-'));
    root = join(base, 'root');
    mkdirSync(join(root, 'alpha'), { recursive: true });
    mkdirSync(join(base, 'outside'), { recursive: true });
    alpha = realpathSync.native(join(root, 'alpha'));
    appDataDir = join(base, 'data');
    const config = testConfig({ ALLOWED_ROOTS: root, APP_PASSWORD_HASH: passwordHash, DATA_DIR: appDataDir });
    const terminalManager = new TerminalManager({ spawn: () => { throw new Error('no spawn'); }, maxTerminals: 1, scrollbackBytes: 1024 });
    app = await buildApp({ stateStore: await testStateStore(), config, terminalManager, logger: false });
    await app.ready();
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: TEST_USERNAME, password: PASSWORD } });
    cookie = `session=${login.cookies.find((c) => c.name === 'session')!.value}`;
  });
  afterEach(async () => {
    await app.close();
    removeDir(base);
  });

  const list = (path: string) => app.inject({ method: 'GET', url: `/api/artifacts?${new URLSearchParams({ projectPath: path }).toString()}`, headers: { cookie } });

  it('needs a session on every route', async () => {
    for (const [method, url] of [['GET', '/api/artifacts'], ['DELETE', `/api/artifacts/${ARTIFACT}`]] as const) {
      const res = await app.inject({ method, url });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
      expect(res.json()).toMatchObject({ errorCode: 'AUTH_002' });
    }
  });

  it('a project outside ALLOWED_ROOTS is FOLDER_001; a bad id is COMMON_001; an unknown one ARTIFACT_001', async () => {
    expect((await list(join(base, 'outside'))).json()).toMatchObject({ errorCode: 'FOLDER_001' });
    expect((await app.inject({ method: 'GET', url: '/api/artifacts', headers: { cookie } })).json()).toMatchObject({ errorCode: 'COMMON_001' });
    expect((await app.inject({ method: 'DELETE', url: '/api/artifacts/..%2F..%2Fx', headers: { cookie } })).json()).toMatchObject({ errorCode: 'COMMON_001' });
    const unknown = await app.inject({ method: 'DELETE', url: `/api/artifacts/${ARTIFACT}`, headers: { cookie } });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ errorCode: 'ARTIFACT_001' });
  });

  it('end to end: the real hook writes, the watcher sees it, the copy shows in the list; DELETE removes it', async () => {
    const page = join(base, 'page.html');
    writeFileSync(page, '<h1>ola</h1>');
    writeSessionHook(appDataDir);
    const result = spawnSync(process.execPath, [join(appDataDir, SESSION_STATE_FILES.hook)], {
      input: JSON.stringify({
        hook_event_name: 'PostToolUse',
        tool_name: 'Artifact',
        cwd: alpha,
        tool_input: { file_path: page },
        tool_response: { url: 'https://claude.ai/artifact/AbC123', artifact_id: ARTIFACT, title: 'Ola' },
      }),
      env: { PATH: process.env.PATH ?? '', WFA_TERMINAL_ID: TERMINAL },
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    await waitFor(() => existsSync(join(appDataDir, 'artifacts', ARTIFACT, 'meta.json')), 5000);
    const rows = (await list(alpha)).json<ArtifactView[]>();
    expect(rows).toEqual([expect.objectContaining({ id: ARTIFACT, title: 'Ola', viewable: true })]);
    const removed = await app.inject({ method: 'DELETE', url: `/api/artifacts/${ARTIFACT}`, headers: { cookie } });
    expect(removed.statusCode).toBe(204);
    expect((await list(alpha)).json()).toEqual([]);
  });
});
