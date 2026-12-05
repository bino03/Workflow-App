// Artefactos por projeto, Fase 1 (ADR 0044): what the session hook leaves for an Artifact publication reaches the
// sidebar's ARTEFACTOS group through the events channel, in the right project only. The hook itself is replaced: the
// scenario writes its record (DATA_DIR/session-state/<terminal>/artifacts/<ms>-<rand>.json, atomically) — the real
// fs.watch → ArtifactIngest → copy → events socket → useTerminals → ArtifactsGroup path runs. Proof by DOM (rows,
// counts, the menu, the confirm), by the network (one GET /api/artifacts per change, no page reload) and by disk.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/artifacts-sidebar.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();

const ALFA = instance.projects.Alfa;
const BETA = instance.projects.Beta;
// A terminal id the instance does not know: the ingest then takes the project from the record's cwd.
const TERMINAL = '7a1f2a7e-3b0c-4c8e-9a51-2d7f0e4b9c99';
const ART1 = '11111111-2222-4333-8444-555555555555';
const ART2 = '11111111-2222-4333-8444-666666666666';

// The page and a supporting file, where the Claude would have written them (a scratchpad).
const scratch = join(instance.runDir, 'scratch');
mkdirSync(join(scratch, 'css'), { recursive: true });
writeFileSync(join(scratch, 'report.html'), '<link rel="stylesheet" href="css/site.css"><h1>teste</h1>');
writeFileSync(join(scratch, 'css', 'site.css'), 'h1{color:red}');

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
  url: 'https://claude.ai/artifact/VerifyOnly1',
  artifactId: ART1,
  title: 'Relatório de teste',
  version: '1',
  path: join(scratch, 'report.html'),
  files: { 'css/site.css': 'css/site.css' },
  root: null,
  cwd: ALFA,
  typed: false,
  ...overrides,
});

const group = `document.querySelector('[data-sidebar-group="artifacts"]')`;
const row = (id) => `document.querySelector('[data-artifact-item="${id}"]')`;
const rows = `[...document.querySelectorAll('[data-artifact-item]')].map((e) => e.dataset.artifactItem)`;
const count = `${group}?.querySelector('button span.font-mono')?.textContent`;
const openMenu = `document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu')`;
const menuItems = `[...document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item')]`;

async function rightClick(element) {
  const { x, y } = await page.evaluate(`(() => { const r = ${element}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 });
}

let artifactGets = 0;
let documents = 0;
page.on('Network.requestWillBeSent', ({ request, type }) => {
  if (request.method === 'GET' && new URL(request.url).pathname === '/api/artifacts') artifactGets++;
  if (type === 'Document') documents++;
});

async function timed(write, expression, timeout = 5000) {
  const start = Date.now();
  write();
  return (await page.waitFor(expression, timeout)) ? Date.now() - start : null;
}

try {
  await page.send('Network.enable');
  check('login', await login(page, instance));
  await page.waitFor(`!!document.querySelector('button[data-project-switcher]')`, 15000);
  check('open Alfa', await openProject(page, ALFA));
  check('ARTEFACTOS group with the empty state', await page.waitFor(`!!${group} && ${group}.textContent.includes('Ainda sem artefactos')`, 5000));
  // The "Abrir no claude.ai" of this phase: stubbed, so no real tab opens.
  await page.evaluate(`window.__opened = []; window.open = (url) => (window.__opened.push(url), null);`);

  artifactGets = 0;
  documents = 0;
  const t1 = await timed(() => hookRecord(record()), `!!${row(ART1)}`);
  check('a publication shows in Alfa\'s ARTEFACTOS in under 2 s', t1 !== null && t1 < 2000, `${t1} ms`);
  check('…without reloading the page, with one GET /api/artifacts', documents === 0 && artifactGets === 1, `docs ${documents}, GETs ${artifactGets}`);
  check('count 1, title and date in the row', (await page.evaluate(count)) === '1' && (await page.evaluate(`${row(ART1)}.textContent`)).includes('Relatório de teste'));
  const copy = join(instance.dataDir, 'artifacts', ART1);
  check('the copy is complete on disk (page + css + meta.json)', existsSync(join(copy, 'files', 'index.html')) && readFileSync(join(copy, 'files', 'css', 'site.css'), 'utf8') === 'h1{color:red}' && existsSync(join(copy, 'meta.json')));
  check('the hook record was deleted', !existsSync(join(instance.dataDir, 'session-state', TERMINAL, 'artifacts')) || readdirSync(join(instance.dataDir, 'session-state', TERMINAL, 'artifacts')).filter((n) => n.endsWith('.json')).length === 0);

  // ── A republication: same row, new title, never two ──
  const t2 = await timed(() => hookRecord(record({ title: 'Relatório de teste v2' })), `${row(ART1)}?.textContent.includes('v2')`);
  check('a republication updates the row in under 2 s', t2 !== null && t2 < 2000, `${t2} ms`);
  check('…and does not duplicate it', JSON.stringify(await page.evaluate(rows)) === JSON.stringify([ART1]));

  // ── An artifact made from a type: listed, link icon, only claude.ai ──
  await timed(() => hookRecord(record({ artifactId: ART2, title: 'Deck de teste', typed: true, url: 'https://claude.ai/artifact/VerifyOnly2' })), `!!${row(ART2)}`);
  check('newest first: the typed one above', JSON.stringify(await page.evaluate(rows)) === JSON.stringify([ART2, ART1]));
  check('the typed one says "só no claude.ai"', (await page.evaluate(`${row(ART2)}.title`)).includes('só no claude.ai'));
  check('only meta.json for the typed one', !existsSync(join(instance.dataDir, 'artifacts', ART2, 'files')));

  // ── Click: opens the viewer (phase 2 — artifacts-viewer.mjs proves the rest); "Terminais" goes back ──
  await page.evaluate(`${row(ART1)}.click()`);
  check('click opens the viewer', await page.waitFor(`!!document.querySelector('[data-artifact-viewer="${ART1}"]')`, 3000));
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);
  await page.waitFor(`!document.querySelector('[data-artifact-viewer]')`, 3000);

  // ── Another project does not see them ──
  check('open Beta', await openProject(page, BETA));
  check('Beta: empty, Alfa\'s artifacts not there', await page.waitFor(`!!${group} && ${group}.textContent.includes('Ainda sem artefactos') && !${row(ART1)}`, 5000));
  check('back to Alfa', await openProject(page, ALFA));
  await page.waitFor(`!!${row(ART1)}`, 5000);

  // ── Context menu: Abrir no claude.ai, Apagar cópia (confirm) ──
  await rightClick(row(ART1));
  check('right click opens the menu', await page.waitFor(`!!${openMenu}`, 3000));
  check('menu: Abrir no claude.ai, Apagar cópia (danger)', JSON.stringify(await page.evaluate(`${menuItems}.map((e) => e.textContent.trim())`)) === JSON.stringify(['Abrir no claude.ai', 'Apagar cópia']) && (await page.evaluate(`${menuItems}.at(-1).classList.contains('ant-dropdown-menu-item-danger')`)));
  await page.evaluate(`${menuItems}.at(-1).click()`);
  const dialog = `document.querySelector('.ant-modal')`;
  check('the confirm says the claude.ai one stays', await page.waitFor(`!!${dialog} && ${dialog}.textContent.includes('fica como está')`, 3000));
  await page.evaluate(`[...document.querySelectorAll('.ant-modal button')].find((b) => b.textContent.trim() === 'Apagar cópia').click()`);
  check('the row goes', await page.waitFor(`!${row(ART1)} && !!${row(ART2)}`, 3000));
  check('the copy folder goes', await (async () => { for (let i = 0; i < 20 && existsSync(copy); i++) await sleep(100); return !existsSync(copy); })());

  await sleep(300);
  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
process.exit(finish());
