// ADR 0047: a canvas of the Design type opens inside the app — its boards laid out by canvas.json, each its copied
// .dc.html in a frame with no scripts — and every artifact carries a one-line summary read from its own content, on
// the gallery card and at the top of the viewer. The hook is replaced by its record, as in artifacts-sidebar.mjs; the
// canvas is the real one of the quota proposals (5 boards), copied to the run dir.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   CANVAS_DIR=<folder holding project/> node scripts/verify/artifacts-canvas.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { cpSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();
const shots = process.env.SHOTS_DIR;
if (shots) mkdirSync(shots, { recursive: true });

const ALFA = instance.projects.Alfa;
const TERMINAL = '7a1f2a7e-3b0c-4c8e-9a51-2d7f0e4b9c47';
const CANVAS = '47474747-2222-4333-8444-555555555555';
const PAGE = '47474747-2222-4333-8444-666666666666';

// The canvas: the quota proposals when CANVAS_DIR is given, else a small one written here.
const scratch = join(instance.runDir, 'scratch-canvas');
mkdirSync(join(scratch, 'project'), { recursive: true });
const source = process.env.CANVAS_DIR;
if (source && existsSync(join(source, 'project', 'canvas.json'))) cpSync(join(source, 'project'), join(scratch, 'project'), { recursive: true });
else {
  writeFileSync(
    join(scratch, 'project', 'canvas.json'),
    JSON.stringify({ title: 'Teste', boards: { 'Main.dc.html': { x: 0, y: 0, w: 600, h: 400, title: 'Um' }, 'Two.dc.html': { x: 680, y: 0, w: 600, h: 400 } }, order: ['Main.dc.html', 'Two.dc.html'] }),
  );
  writeFileSync(join(scratch, 'project', 'Main.dc.html'), '<x-dc><div style="width:600px;height:400px;background:#101018;color:#EFF0F6"><h1>Um</h1></div></x-dc>');
  writeFileSync(join(scratch, 'project', 'Two.dc.html'), '<x-dc><div style="width:600px;height:400px"><h1>Dois</h1></div></x-dc>');
}
const boardFiles = (await import('node:fs')).readdirSync(join(scratch, 'project')).filter((name) => name.endsWith('.dc.html'));

writeFileSync(join(scratch, 'page.html'), '<!doctype html><html><head><meta name="description" content="Comparação dos três planos de alojamento, com o custo mensal de cada um."></head><body><h1>Alojamento</h1></body></html>');
// A report in the project's artifacts/ folder: its summary is its heading and first paragraph.
mkdirSync(join(ALFA, 'artifacts'), { recursive: true });
writeFileSync(join(ALFA, 'artifacts', 'notas.md'), '# Notas da semana\n\nO que mudou no backend e o que ficou por fazer até sexta.\n');

let seq = 0;
function hookRecord(body) {
  const folder = join(instance.dataDir, 'session-state', TERMINAL, 'artifacts');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${Date.now()}${seq++}-verify.json`);
  writeFileSync(`${file}.999.tmp`, JSON.stringify(body));
  renameSync(`${file}.999.tmp`, file);
}
const base = { at: new Date().toISOString(), version: '1', root: null, cwd: ALFA, typed: false };
const files = Object.fromEntries(['canvas.json', ...boardFiles].map((name) => [`project/${name}`, join(scratch, 'project', name)]));

const card = (id) => `document.querySelector('[data-artifact-item="${id}"]')`;
const boardLoads = new Map();
page.on('Network.responseReceived', ({ response }) => {
  const path = new URL(response.url).pathname;
  if (path.startsWith('/artifact-view/') && path.endsWith('.dc.html')) boardLoads.set(decodeURIComponent(path.split('/').pop()), response);
});

async function shot(name) {
  if (!shots) return;
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
}

try {
  await page.send('Network.enable');
  check('login', await login(page, instance));
  await page.waitFor(`!!document.querySelector('button[data-project-switcher]')`, 15000);
  check('open Alfa', await openProject(page, ALFA));

  // The canvas as the MCP server publishes it (publish_files), and a page with its own description.
  hookRecord({ ...base, source: 'publish_files', mode: 'patch', url: 'https://claude.ai/artifact/VerifyCanvas', artifactId: CANVAS, title: 'Quota no topo — propostas', path: null, files });
  hookRecord({ ...base, url: 'https://claude.ai/artifact/VerifyPage', artifactId: PAGE, title: 'Alojamento', path: join(scratch, 'page.html'), files: {} });
  const listed = await page.waitFor(`(async () => (await fetch('/api/artifacts?projectPath=' + encodeURIComponent(${JSON.stringify(ALFA)})).then((r) => r.json())).length === 3)()`, 10000);
  check('the API lists the canvas, the page and the report', listed);
  const api = (await page.api('GET', `/artifacts?projectPath=${encodeURIComponent(ALFA)}`)).body;
  const canvasView = api.find((a) => a.id === CANVAS);
  check('the canvas is viewable, a canvas, with its boards as summary', canvasView?.viewable === true && canvasView.canvas === true && new RegExp(`^${boardFiles.length} quadros: `).test(canvasView.summary ?? ''), JSON.stringify(canvasView));
  check('the page: its meta description', api.find((a) => a.id === PAGE)?.summary === 'Comparação dos três planos de alojamento, com o custo mensal de cada um.');
  check('the report: heading and first paragraph', api.find((a) => a.kind === 'report')?.summary === 'Notas da semana — O que mudou no backend e o que ficou por fazer até sexta.', JSON.stringify(api.find((a) => a.kind === 'report')));

  // Gallery: each card shows its summary.
  await page.evaluate(`document.querySelector('[data-artifacts-toggle]').click()`);
  check('gallery open', await page.waitFor(`!!${card(CANVAS)}`, 5000));
  const summaries = await page.evaluate(`[...document.querySelectorAll('[data-artifact-card-summary]')].map((s) => s.textContent)`);
  check('three cards with a summary', summaries.length === 3, JSON.stringify(summaries));
  check('the canvas card says CANVAS', /CANVAS/.test(await page.evaluate(`${card(CANVAS)}.innerText`)));
  await shot('canvas-gallery');

  // The canvas opens inside the app: every board, each its own file, no scripts.
  await page.evaluate(`${card(CANVAS)}.click()`);
  check('the canvas viewer opens', await page.waitFor(`!!document.querySelector('[data-artifact-viewer="${CANVAS}"] [data-artifact-canvas]')`, 5000));
  check('one frame per board', await page.waitFor(`document.querySelectorAll('[data-canvas-board] iframe').length === ${boardFiles.length}`, 5000));
  check('frames run no scripts', await page.evaluate(`[...document.querySelectorAll('[data-canvas-board] iframe')].every((f) => f.getAttribute('sandbox') === '')`));
  check('the summary sits at the top', (await page.evaluate(`document.querySelector('[data-artifact-summary]')?.textContent`)) === canvasView.summary);
  check('every board file loads (200, sandbox CSP)', await page.waitFor(`true`, 1) && (await (async () => {
    for (let i = 0; i < 50 && boardLoads.size < boardFiles.length; i++) await new Promise((r) => setTimeout(r, 100));
    return boardFiles.every((name) => boardLoads.get(name)?.status === 200 && /sandbox/.test(boardLoads.get(name)?.headers['content-security-policy'] ?? boardLoads.get(name)?.headers['Content-Security-Policy'] ?? ''));
  })()), JSON.stringify([...boardLoads].map(([name, r]) => [name, r.status])));
  const fit = await page.evaluate(`document.querySelector('[data-canvas-zoom]').textContent`);
  check('fits the width by default', /^\d+%$/.test(fit) && Number.parseInt(fit, 10) <= 100, fit);
  await new Promise((r) => setTimeout(r, 1500));
  await shot('canvas-viewer');
  await page.evaluate(`document.querySelector('[aria-label="Aproximar"]').click()`);
  check('zoom in', await page.waitFor(`Number.parseInt(document.querySelector('[data-canvas-zoom]').textContent, 10) > ${Number.parseInt(fit, 10)}`, 2000));
  await page.evaluate(`document.querySelector('[data-canvas-zoom]').click()`);
  check('back to fit', await page.waitFor(`document.querySelector('[data-canvas-zoom]').textContent === ${JSON.stringify(fit)}`, 2000));
  check('Abrir no claude.ai is there', await page.evaluate(`[...document.querySelectorAll('[data-artifact-viewer] button')].some((b) => b.textContent.includes('Abrir no claude.ai'))`));

  // The page viewer shows its summary too.
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);
  await page.waitFor(`!!${card(PAGE)}`, 5000);
  await page.evaluate(`${card(PAGE)}.click()`);
  check('the page viewer: its summary', await page.waitFor(`document.querySelector('[data-artifact-summary]')?.textContent?.startsWith('Comparação dos três planos')`, 5000));
  check('no page errors', page.errors.length === 0, page.errors.join(' | '));
} finally {
  await page.close();
}
finish();
