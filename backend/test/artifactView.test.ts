import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { ArtifactStore } from '../src/artifacts/artifactStore.js';
import { hookRecordSchema } from '../src/artifacts/artifacts.schemas.js';
import { VIEW_HEADERS } from '../src/artifacts/artifactViewHeaders.js';
import { ArtifactViewTokens } from '../src/artifacts/artifactViewTokens.js';
import { TerminalManager } from '../src/terminals/terminalManager.js';
import { TEST_USERNAME, removeDir, testConfig, testStateStore } from './helpers.js';

const PASSWORD = 'artifact view test password';
const A = '11111111-2222-4333-8444-555555555555';
const B = '11111111-2222-4333-8444-666666666666';
const TYPED = '11111111-2222-4333-8444-777777777777';

describe('ArtifactViewTokens', () => {
  it('a token opens its target for 12 h, then never again; malformed ones never', () => {
    let now = 1_000;
    const tokens = new ArtifactViewTokens(() => now);
    const token = tokens.issue({ kind: 'published', artifactId: A });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokens.resolve(token)).toEqual({ kind: 'published', artifactId: A });
    now += 12 * 60 * 60 * 1000 - 1;
    expect(tokens.resolve(token)).not.toBeNull();
    now += 1;
    expect(tokens.resolve(token)).toBeNull();
    for (const bad of ['', 'x', '../../etc', `${token}x`]) expect(tokens.resolve(bad)).toBeNull();
  });

  it('keeps at most 200: the oldest go first', () => {
    const tokens = new ArtifactViewTokens();
    const first = tokens.issue({ kind: 'published', artifactId: A });
    const second = tokens.issue({ kind: 'published', artifactId: A });
    for (let i = 0; i < 199; i++) tokens.issue({ kind: 'published', artifactId: B });
    expect(tokens.resolve(first)).toBeNull();
    expect(tokens.resolve(second)).not.toBeNull();
  });
});

describe('/api/artifacts/view + /artifact-view/:token/* (ADR 0044 point 5)', () => {
  let base: string;
  let dataDir: string;
  let passwordHash: string;
  let app: FastifyInstance;
  let cookie: string;

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
  });
  beforeEach(async () => {
    base = mkdtempSync(join(tmpdir(), 'wfa-artifact-view-'));
    dataDir = join(base, 'data');
    const root = join(base, 'root');
    mkdirSync(join(root, 'alpha'), { recursive: true });
    // Two copies with the same file names, and one made from a type.
    const store = new ArtifactStore(dataDir);
    const src = join(base, 'src');
    mkdirSync(join(src, 'a', 'css'), { recursive: true });
    mkdirSync(join(src, 'b'), { recursive: true });
    writeFileSync(join(src, 'a', 'index.html'), '<link rel="stylesheet" href="css/site.css"><script src="app.js"></script><h1>A</h1>');
    writeFileSync(join(src, 'a', 'css', 'site.css'), 'h1{color:red}');
    writeFileSync(join(src, 'a', 'app.js'), 'document.body.dataset.ran = "yes";');
    writeFileSync(join(src, 'b', 'index.html'), '<h1>B</h1>');
    const save = (artifactId: string, writes: { published: string; origin: string }[], typed = false) =>
      store.save({
        record: hookRecordSchema.parse({ at: new Date().toISOString(), url: 'https://claude.ai/artifact/x', artifactId, title: artifactId, version: null, path: null, files: {}, root: null, cwd: null, typed }),
        projectPath: join(root, 'alpha'),
        terminalId: 't',
        writes,
        keepPrevious: false,
        remove: [],
      });
    save(A, [
      { published: 'index.html', origin: join(src, 'a', 'index.html') },
      { published: 'css/site.css', origin: join(src, 'a', 'css', 'site.css') },
      { published: 'app.js', origin: join(src, 'a', 'app.js') },
    ]);
    save(B, [{ published: 'index.html', origin: join(src, 'b', 'index.html') }]);
    save(TYPED, [], true);

    const config = testConfig({ ALLOWED_ROOTS: root, APP_PASSWORD_HASH: passwordHash, DATA_DIR: dataDir });
    const terminalManager = new TerminalManager({ spawn: () => { throw new Error('no spawn'); }, maxTerminals: 1, scrollbackBytes: 1024 });
    app = await buildApp({ stateStore: await testStateStore(), config, terminalManager, logger: false });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: TEST_USERNAME, password: PASSWORD } });
    cookie = `session=${login.cookies.find((c) => c.name === 'session')!.value}`;
  });
  afterEach(async () => {
    await app.close();
    removeDir(base);
  });

  const view = (body: object, withCookie = true) =>
    app.inject({ method: 'POST', url: '/api/artifacts/view', payload: body, headers: withCookie ? { cookie } : {} });
  const linkTo = async (artifactId: string) => (await view({ kind: 'published', artifactId })).json<{ url: string }>().url;
  const expectViewHeaders = (headers: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(VIEW_HEADERS)) expect(headers[name.toLowerCase()], name).toBe(value);
  };

  it('the link needs a session; a bad body is COMMON_001, an unknown id ARTIFACT_001, a typed one ARTIFACT_002', async () => {
    expect((await view({ kind: 'published', artifactId: A }, false)).json()).toMatchObject({ errorCode: 'AUTH_002' });
    expect((await view({ kind: 'published', artifactId: 'nope' })).json()).toMatchObject({ errorCode: 'COMMON_001' });
    expect((await view({ kind: 'other' })).json()).toMatchObject({ errorCode: 'COMMON_001' });
    const unknown = await view({ kind: 'published', artifactId: '11111111-2222-4333-8444-000000000000' });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ errorCode: 'ARTIFACT_001' });
    const typed = await view({ kind: 'published', artifactId: TYPED });
    expect(typed.statusCode).toBe(409);
    expect(typed.json()).toMatchObject({ errorCode: 'ARTIFACT_002' });
  });

  it('serves the page and its files without a session, each with the sandbox CSP, no-referrer, nosniff, no-store', async () => {
    const url = await linkTo(A);
    expect(url).toMatch(/^\/artifact-view\/[A-Za-z0-9_-]{43}\/index\.html$/);
    const page = await app.inject({ method: 'GET', url });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(page.body).toContain('<h1>A</h1>');
    expectViewHeaders(page.headers);
    const folder = url.slice(0, -'index.html'.length);
    const css = await app.inject({ method: 'GET', url: `${folder}css/site.css` });
    expect([css.statusCode, css.headers['content-type'], css.body]).toEqual([200, 'text/css; charset=utf-8', 'h1{color:red}']);
    expectViewHeaders(css.headers);
    const js = await app.inject({ method: 'GET', url: `${folder}app.js` });
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect((await app.inject({ method: 'GET', url: folder })).body).toContain('<h1>A</h1>');
  });

  it('a token opens only its own copy; .., unlisted files, unknown tokens and bare prefixes are a plain 404', async () => {
    const folderA = (await linkTo(A)).slice(0, -'index.html'.length);
    const folderB = (await linkTo(B)).slice(0, -'index.html'.length);
    expect((await app.inject({ method: 'GET', url: `${folderB}index.html` })).body).toBe('<h1>B</h1>');
    expect((await app.inject({ method: 'GET', url: `${folderB}css/site.css` })).statusCode).toBe(404);
    const token = folderA.split('/')[2]!;
    for (const url of [
      `${folderA}..%2F..%2Fmeta.json`,
      `${folderA}css/%2e%2e/%2e%2e/meta.json`,
      `${folderA}../${B}/files/index.html`,
      `${folderA}css`,
      `${folderA}meta.json`,
      `${folderA}files/index.html`,
      `/artifact-view/${'x'.repeat(43)}/index.html`,
      `/artifact-view/${token}`,
      '/artifact-view',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.body, url).toBe('Not found');
      expectViewHeaders(res.headers);
    }
  });
});
