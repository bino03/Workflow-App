// Artefactos por projeto (ADR 0044), o acesso pela lateral: what the session hook leaves for an Artifact publication
// reaches the project's artifacts button (count + "novo" dot) through the events channel, in the right project only;
// the button opens the gallery in place of the terminals grid. The hook itself is replaced: the scenario writes its
// record (DATA_DIR/session-state/<terminal>/artifacts/<ms>-<rand>.json, atomically) — the real fs.watch →
// ArtifactIngest → copy → events socket → useTerminals → TerminalsPage path runs. Proof by DOM (button, cards, the
// menus, the confirm), by the network (one GET /api/artifacts per change, no page reload) and by disk.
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

const toggle = `document.querySelector('[data-artifacts-toggle]')`;
const gallery = `document.querySelector('[data-artifacts-gallery]')`;
const dot = `${toggle}?.querySelector('[data-artifacts-unseen]')`;
const count = `${toggle}?.textContent.trim()`;
const card = (id) => `document.querySelector('[data-artifact-item="${id}"]')`;
const cards = `[...document.querySelectorAll('[data-artifact-item]')].map((e) => e.dataset.artifactItem)`;
const openMenu = `document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu')`;
const menuItems = `[...document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item')]`;
const gridShown = `!!document.querySelector('[data-terminals-header]') && document.querySelector('[data-terminals-header]').offsetParent !== null`;

async function mouse(element, button) {
  const { x, y } = await page.evaluate(`(() => { const r = ${element}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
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
  check('the artifacts button in the project row: 0, no dot', await page.waitFor(`${count} === '0' && !${dot}`, 5000), await page.evaluate(`${count}`));
  check('no ARTEFACTOS group in the sidebar list any more', await page.evaluate(`!document.querySelector('[data-sidebar-group="artifacts"]')`));
  // "Abrir no claude.ai": stubbed, so no real tab opens.
  await page.evaluate(`window.__opened = []; window.open = (url) => (window.__opened.push(url), null);`);

  // ── A publication, with the gallery closed: the button counts it and lights the dot ──
  artifactGets = 0;
  documents = 0;
  const t1 = await timed(() => hookRecord(record()), `${count} === '1' && !!${dot}`);
  check('a publication reaches the button (1 + dot) in under 2 s', t1 !== null && t1 < 2000, `${t1} ms`);
  check('…without reloading the page, with one GET /api/artifacts', documents === 0 && artifactGets === 1, `docs ${documents}, GETs ${artifactGets}`);
  const copy = join(instance.dataDir, 'artifacts', ART1);
  check('the copy is complete on disk (page + css + meta.json)', existsSync(join(copy, 'files', 'index.html')) && readFileSync(join(copy, 'files', 'css', 'site.css'), 'utf8') === 'h1{color:red}' && existsSync(join(copy, 'meta.json')));
  check('the hook record was deleted', !existsSync(join(instance.dataDir, 'session-state', TERMINAL, 'artifacts')) || readdirSync(join(instance.dataDir, 'session-state', TERMINAL, 'artifacts')).filter((n) => n.endsWith('.json')).length === 0);

  // ── The button opens the gallery in place of the grid; the card is "novo" until seen ──
  await page.evaluate(`${toggle}.click()`);
  check('the gallery takes the terminals area', await page.waitFor(`!!${gallery} && !(${gridShown})`, 3000));
  check('the button is pressed', await page.evaluate(`${toggle}.getAttribute('aria-pressed') === 'true'`));
  check('the card: title and "novo"', await page.waitFor(`${card(ART1)}?.textContent.includes('Relatório de teste') && ${card(ART1)}.textContent.includes('novo')`, 3000));
  check('opening the gallery clears the dot', await page.waitFor(`!${dot}`, 3000));

  // ── A republication: same card, new title, never two ──
  const t2 = await timed(() => hookRecord(record({ title: 'Relatório de teste v2' })), `${card(ART1)}?.textContent.includes('v2')`);
  check('a republication updates the card in under 2 s', t2 !== null && t2 < 2000, `${t2} ms`);
  check('…and does not duplicate it', JSON.stringify(await page.evaluate(cards)) === JSON.stringify([ART1]));
  check('…seen at once, since the gallery is open (no dot)', await page.evaluate(`!${dot}`));
  check('…and still marked "novo" while the gallery stays open', await page.evaluate(`${card(ART1)}.textContent.includes('novo')`));

  // ── An artifact made from a type: listed, only claude.ai ──
  await timed(() => hookRecord(record({ artifactId: ART2, title: 'Deck de teste', typed: true, url: 'https://claude.ai/artifact/VerifyOnly2' })), `!!${card(ART2)}`);
  check('newest first: the typed one first', JSON.stringify(await page.evaluate(cards)) === JSON.stringify([ART2, ART1]));
  check('the typed one says "só no claude.ai"', (await page.evaluate(`${card(ART2)}.title`)).includes('só no claude.ai'));
  // ADR 0047: a type's files are copied too, but only a canvas is seen from them.
  check('the typed one is not viewable (not a canvas)', await page.api('GET', `/artifacts?projectPath=${encodeURIComponent(ALFA)}`).then((r) => r.body.some((a) => a.id === ART2 && !a.viewable && !a.canvas)));
  check('filters: Publicados 2, Relatórios 0', await page.evaluate(`(() => { const t = [...${gallery}.querySelectorAll('.filter-chip')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()); return t.join('|') === 'Todos 2|Publicados 2|Relatórios 0'; })()`));

  // ── A card opens the viewer; its back goes to the gallery; Esc there goes to the terminals ──
  await page.evaluate(`${card(ART1)}.click()`);
  check('a card opens the viewer', await page.waitFor(`!!document.querySelector('[data-artifact-viewer="${ART1}"]') && !${gallery}`, 3000));
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);
  check('"Artefactos" goes back to the gallery', await page.waitFor(`!document.querySelector('[data-artifact-viewer]') && !!${gallery}`, 3000));
  await page.evaluate(`document.activeElement?.blur()`);
  await page.key('Escape', 'Escape', 0, 27);
  check('Esc in the gallery goes back to the terminals', await page.waitFor(`!${gallery} && (${gridShown})`, 3000));
  await page.evaluate(`${toggle}.click()`);
  await page.waitFor(`!!${gallery}`, 3000);
  await page.evaluate(`${toggle}.click()`);
  check('the button again closes it', await page.waitFor(`!${gallery} && (${gridShown})`, 3000));

  // ── Another project does not see them ──
  check('open Beta', await openProject(page, BETA));
  check('Beta: 0, no dot', await page.waitFor(`${count} === '0' && !${dot}`, 5000), await page.evaluate(`${count}`));
  await page.evaluate(`${toggle}.click()`);
  check('Beta\'s gallery: empty', await page.waitFor(`!!${gallery} && ${gallery}.textContent.includes('Ainda sem artefactos') && !${card(ART1)}`, 5000));
  check('back to Alfa', await openProject(page, ALFA));
  check('Alfa shows its grid (Beta\'s gallery stays with Beta)', await page.waitFor(`!${gallery} && (${gridShown}) && ${count} === '2'`, 5000));
  await page.evaluate(`${toggle}.click()`);
  await page.waitFor(`!!${card(ART1)}`, 5000);

  // ── The "⋯" menu: Abrir no claude.ai ──
  await mouse(card(ART1), 'none');
  await page.evaluate(`document.querySelector('[data-artifact-more="${ART1}"]').click()`);
  check('"⋯" opens the menu', await page.waitFor(`!!${openMenu}`, 3000));
  await page.evaluate(`${menuItems}[0].click()`);
  check('"Abrir no claude.ai" opens the link', (await page.evaluate(`window.__opened.at(-1)`)) === 'https://claude.ai/artifact/VerifyOnly1');
  check('…and does not open the viewer', await page.evaluate(`!document.querySelector('[data-artifact-viewer]')`));

  // ── Right click: Abrir no claude.ai, Apagar cópia (confirm) ──
  await page.waitFor(`!${openMenu}`, 3000);
  await mouse(card(ART1), 'right');
  check('right click opens the menu', await page.waitFor(`!!${openMenu}`, 3000));
  check('menu: Abrir no claude.ai, Apagar cópia (danger)', JSON.stringify(await page.evaluate(`${menuItems}.map((e) => e.textContent.trim())`)) === JSON.stringify(['Abrir no claude.ai', 'Apagar cópia']) && (await page.evaluate(`${menuItems}.at(-1).classList.contains('ant-dropdown-menu-item-danger')`)));
  await page.evaluate(`${menuItems}.at(-1).click()`);
  const dialog = `document.querySelector('.ant-modal')`;
  check('the confirm says the claude.ai one stays', await page.waitFor(`!!${dialog} && ${dialog}.textContent.includes('fica como está')`, 3000));
  await page.evaluate(`[...document.querySelectorAll('.ant-modal button')].find((b) => b.textContent.trim() === 'Apagar cópia').click()`);
  check('the card goes, the gallery stays', await page.waitFor(`!${card(ART1)} && !!${card(ART2)} && !!${gallery}`, 3000));
  check('the copy folder goes', await (async () => { for (let i = 0; i < 20 && existsSync(copy); i++) await sleep(100); return !existsSync(copy); })());
  check('the button counts 1', await page.waitFor(`${count} === '1'`, 3000));

  // ── The shortcut: in the catalogue, no key by default; bound in Definições → Atalhos, it toggles the gallery ──
  const action = (await page.api('GET', '/keybindings')).body?.actions?.find((a) => a.id === 'toggleArtifacts');
  check('"toggleArtifacts" is in the catalogue, unbound by default', !!action && action.binding === null && action.default === null, JSON.stringify(action));
  check('…and the sidebar button names no key', !(await page.evaluate(`${toggle}.title`)).includes('('));
  const bound = await page.api('PUT', '/keybindings/toggleArtifacts', { binding: { modifier: 'alt', code: 'KeyJ' } });
  check('bind it to Alt+J (as the Settings page does)', bound.status === 200);
  await page.evaluate(`location.reload()`);
  await sleep(500);
  await page.waitFor(`!!document.querySelector('button[data-project-switcher]')`, 15000);
  check('Alfa again', await openProject(page, ALFA));
  check('the button names the key', await page.waitFor(`${toggle}?.title.includes('(Alt+J)')`, 5000), await page.evaluate(`${toggle}?.title`));
  await page.evaluate(`document.activeElement?.blur()`);
  await page.key('KeyJ', 'j', 1);
  check('Alt+J opens the gallery', await page.waitFor(`!!${gallery}`, 3000));
  await page.key('KeyJ', 'j', 1);
  check('Alt+J again closes it', await page.waitFor(`!${gallery} && (${gridShown})`, 3000));
  await page.api('DELETE', '/keybindings/toggleArtifacts');

  await sleep(300);
  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
process.exit(finish());
