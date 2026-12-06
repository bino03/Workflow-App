// Artefactos por projeto, Fase 2 (ADR 0044 points 5-6): a copy opens in the main area, in a sandboxed iframe served by
// a token link outside /api. The page's script runs and its CSS loads; a fetch it makes to the app's API gets no list
// (opaque origin, no cookie); the answer carries the sandbox CSP and no-referrer; "Terminais" (and Esc) go back to the
// grid without remaking the terminals; a typed artifact only offers "Abrir no claude.ai"; a republication reloads the
// open viewer; deleting the copy from the viewer closes it. The hook is replaced by its record, as in
// artifacts-sidebar.mjs.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/artifacts-viewer.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();

const ALFA = instance.projects.Alfa;
const TERMINAL = '7a1f2a7e-3b0c-4c8e-9a51-2d7f0e4b9c98';
const ART = '22222222-2222-4333-8444-555555555555';
const TYPED = '22222222-2222-4333-8444-666666666666';

// The page reports what it saw by changing its own DOM (the parent cannot read an opaque-origin frame): the script ran,
// the CSS applied, and what a fetch to the app's API gave.
const scratch = join(instance.runDir, 'scratch-viewer');
mkdirSync(join(scratch, 'css'), { recursive: true });
const pageHtml = (version) => `<!doctype html><html><head><link rel="stylesheet" href="css/site.css"></head><body>
<h1 id="t">${version}</h1><p id="ran">no</p><p id="api">pending</p><p id="color"></p>
<script>
  const report = () => window.parent.postMessage({ wfaVerify: document.body.innerText }, '*');
  document.getElementById('ran').textContent = 'yes';
  document.getElementById('color').textContent = getComputedStyle(document.getElementById('t')).color;
  fetch('/api/terminals', { credentials: 'include' })
    .then((r) => r.text().then((t) => { document.getElementById('api').textContent = 'status ' + r.status + ' ' + (t.includes('"id"') ? 'LIST' : 'nolist'); report(); }))
    .catch(() => { document.getElementById('api').textContent = 'blocked'; report(); });
  report();
</script></body></html>`;
writeFileSync(join(scratch, 'report.html'), pageHtml('v1'));
writeFileSync(join(scratch, 'css', 'site.css'), 'h1{color:rgb(220, 20, 60)}');

let seq = 0;
function hookRecord(body) {
  const folder = join(instance.dataDir, 'session-state', TERMINAL, 'artifacts');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${Date.now()}${seq++}-verify.json`);
  writeFileSync(`${file}.999.tmp`, JSON.stringify(body));
  renameSync(`${file}.999.tmp`, file);
}
const record = (overrides = {}) => ({
  at: new Date().toISOString(),
  url: 'https://claude.ai/artifact/VerifyView1',
  artifactId: ART,
  title: 'Página com script',
  version: '1',
  path: join(scratch, 'report.html'),
  files: { 'css/site.css': 'css/site.css' },
  root: null,
  cwd: ALFA,
  typed: false,
  ...overrides,
});

const row = (id) => `document.querySelector('[data-artifact-item="${id}"]')`;
const viewer = (id) => `document.querySelector('[data-artifact-viewer="${id}"]')`;
const frame = `document.querySelector('[data-artifact-frame]')`;
// What the framed page last posted (its body text): the only window into an opaque-origin frame.
const framed = `window.__framed ?? ''`;

let viewResponse = null;
page.on('Network.responseReceived', ({ response }) => {
  if (new URL(response.url).pathname.startsWith('/artifact-view/') && response.url.endsWith('/index.html')) viewResponse = response;
});

try {
  await page.send('Network.enable');
  check('login', await login(page, instance));
  await page.waitFor(`!!document.querySelector('button[data-project-switcher]')`, 15000);
  // A terminal in the grid, to prove it is not remade when the viewer closes. Made by the API, then the page reloads
  // to list it (a raw POST does not reach an open page).
  const created = await page.api('POST', '/terminals', { cwd: ALFA, mode: 'new', cols: 100, rows: 30 });
  check('a terminal in Alfa', created.status === 201, JSON.stringify(created.body).slice(0, 200));
  await page.evaluate(`location.reload()`);
  await sleep(500);
  await page.waitFor(`!!document.querySelector('button[data-project-switcher]')`, 15000);
  check('open Alfa', await openProject(page, ALFA));
  const pane = `document.querySelector('[data-terminal-id="${created.body?.id}"]')`;
  check('its pane is in the grid', await page.waitFor(`!!${pane}`, 10000));
  await page.evaluate(`(window.__pane = ${pane}, true)`);
  await page.evaluate(`window.addEventListener('message', (e) => { if (e.data && e.data.wfaVerify) window.__framed = e.data.wfaVerify; });`);
  await page.evaluate(`window.__opened = []; window.open = (url) => (window.__opened.push(url), null);`);

  hookRecord(record());
  hookRecord(record({ artifactId: TYPED, title: 'Deck de um tipo', typed: true, path: null, files: {}, url: 'https://claude.ai/artifact/VerifyView2' }));
  await page.evaluate(`document.querySelector('[data-artifacts-toggle]').click()`);
  check('both cards show in the gallery', await page.waitFor(`!!${row(ART)} && !!${row(TYPED)}`, 5000));

  // ── Open: the viewer replaces the grid, the iframe is sandboxed without allow-same-origin ──
  await page.evaluate(`${row(ART)}.click()`);
  check('the viewer opens in the main area', await page.waitFor(`!!${viewer(ART)} && !!${frame}`, 5000));
  check('the grid is hidden, not unmounted', await page.evaluate(`!!window.__pane && window.__pane.isConnected && window.__pane.offsetParent === null`));
  const sandbox = await page.evaluate(`${frame}.getAttribute('sandbox')`);
  check('iframe sandbox: scripts, no allow-same-origin', sandbox.includes('allow-scripts') && !sandbox.includes('allow-same-origin'), sandbox);
  check('the sidebar button stays pressed', await page.evaluate(`document.querySelector('[data-artifacts-toggle]').getAttribute('aria-pressed') === 'true'`));
  check('the src is a token link outside /api', /^\/artifact-view\/[A-Za-z0-9_-]{43}\/index\.html$/.test(new URL(await page.evaluate(`${frame}.src`)).pathname));

  // ── Inside: the script ran, the CSS loaded, the API gave nothing ──
  check('the script ran', await page.waitFor(`(${framed}).includes('yes')`, 5000), await page.evaluate(framed));
  check('the CSS loaded (crimson h1)', (await page.evaluate(framed)).includes('rgb(220, 20, 60)'));
  check('a fetch to /api/terminals from the page gets no list', await page.waitFor(`/status 401|blocked/.test(${framed})`, 5000) && !(await page.evaluate(framed)).includes('LIST'), await page.evaluate(framed));
  const apiResult = await page.evaluate(`(async () => {
    const r = await fetch(${frame}.src);
    return { csp: r.headers.get('content-security-policy'), ref: r.headers.get('referrer-policy') };
  })()`);
  check('the answer has the sandbox CSP', apiResult.csp?.startsWith('sandbox allow-scripts') && !apiResult.csp.includes('allow-same-origin'), apiResult.csp);
  check('…and no-referrer', apiResult.ref === 'no-referrer');
  check('the browser saw the same headers', viewResponse?.headers?.['content-security-policy']?.startsWith('sandbox') ?? false);

  // ── Back: "Artefactos" goes to the gallery; its "Terminais" shows the grid with the same terminal element ──
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);
  check('"Artefactos" closes the viewer, back to the gallery', await page.waitFor(`!${viewer(ART)} && !!document.querySelector('[data-artifacts-gallery]')`, 3000));
  await page.evaluate(`document.querySelector('[data-artifacts-close]').click()`);
  await page.waitFor(`!document.querySelector('[data-artifacts-gallery]')`, 3000);
  check('the same terminal pane is back (not remade)', await page.evaluate(`window.__pane === ${pane} && window.__pane.offsetParent !== null`));

  // ── Esc outside the iframe also goes back (to the gallery) ──
  await page.evaluate(`document.querySelector('[data-artifacts-toggle]').click()`);
  await page.waitFor(`!!${row(ART)}`, 3000);
  await page.evaluate(`${row(ART)}.click()`);
  await page.waitFor(`!!${viewer(ART)}`, 3000);
  await page.evaluate(`document.activeElement?.blur()`);
  await page.key('Escape', 'Escape', 0, 27);
  check('Esc closes the viewer, back to the gallery', await page.waitFor(`!${viewer(ART)} && !!${row(TYPED)}`, 3000));

  // ── A typed artifact: only the link ──
  await page.evaluate(`${row(TYPED)}.click()`);
  check('a typed one opens the viewer without a frame', await page.waitFor(`!!${viewer(TYPED)} && !${frame}`, 3000));
  check('…and offers "Abrir no claude.ai"', await page.evaluate(`${viewer(TYPED)}.textContent.includes('Abrir no claude.ai')`));
  await page.evaluate(`[...${viewer(TYPED)}.querySelectorAll('button')].filter((b) => b.textContent.includes('Abrir no claude.ai')).at(-1).click()`);
  check('…which opens the claude.ai link', (await page.evaluate(`window.__opened.at(-1)`)) === 'https://claude.ai/artifact/VerifyView2');
  const typedView = await page.api('POST', '/artifacts/view', { kind: 'published', artifactId: TYPED });
  check('the API refuses a view link for it (ARTIFACT_002)', typedView.status === 409 && typedView.body?.errorCode === 'ARTIFACT_002');

  // ── A republication reloads the open viewer ──
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);
  await page.waitFor(`!!${row(ART)}`, 3000);
  await page.evaluate(`window.__framed = ''; ${row(ART)}.click()`);
  check('reopened: v1 in the frame', await page.waitFor(`!!${frame} && (${framed}).includes('v1')`, 5000));
  const firstSrc = await page.evaluate(`${frame}.src`);
  writeFileSync(join(scratch, 'report.html'), pageHtml('v2'));
  hookRecord(record({ version: '2' }));
  check('a republication reloads it (v2, a new token)', await page.waitFor(`(${framed}).includes('v2') && ${frame}.src !== ${JSON.stringify(firstSrc)}`, 5000));

  // ── Delete from the viewer: confirm, it closes, the row goes ──
  await page.evaluate(`${viewer(ART)}.querySelector('button[aria-label="Apagar cópia"]').click()`);
  await page.waitFor(`!!document.querySelector('.ant-modal')`, 3000);
  await page.evaluate(`[...document.querySelectorAll('.ant-modal button')].find((b) => b.textContent.trim() === 'Apagar cópia').click()`);
  check('deleting closes the viewer and the row goes', await page.waitFor(`!${viewer(ART)} && !${row(ART)}`, 5000));
  check('the old link is a plain 404 now', (await page.evaluate(`fetch(${JSON.stringify(firstSrc)}).then((r) => r.status)`)) === 404);

  await sleep(300);
  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
finish();
