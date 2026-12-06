// Artefactos por projeto, Fase 3 (ADR 0044) + apagar relatórios (ADR 0046): the .html/.md of <project>/artifacts/
// show in ARTEFACTOS without a reload, open in the viewer (Markdown with the app's component, HTML in the sandboxed
// iframe with its css beside it), follow a new version, leave out subfolders and other formats, and can be deleted —
// which deletes the file. The hook is replaced: the scenario writes the report AND the artifacts-touch.json the hook
// would leave for a terminal of the project (a real terminal of the instance, so its saved cwd is Alfa).
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/artifacts-reports.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { existsSync, mkdirSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();

const ALFA = instance.projects.Alfa;
const BETA = instance.projects.Beta;
const reports = join(ALFA, 'artifacts');

const row = (id) => `document.querySelector('[data-artifact-item="${id}"]')`;
const viewer = (id) => `document.querySelector('[data-artifact-viewer="${id}"]')`;
const markdown = `document.querySelector('[data-artifact-markdown]')`;
const frame = `document.querySelector('[data-artifact-frame]')`;
const framed = `window.__framed ?? ''`;
const menuItems = `[...document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item')]`;
const dialog = `document.querySelector('.ant-modal')`;
const confirmButton = (label) => `[...document.querySelectorAll('.ant-modal button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;

let terminalId = null;
/** What the hook leaves after a Write/Edit in artifacts/: only {at}, atomically. */
function touch() {
  const folder = join(instance.dataDir, 'session-state', terminalId);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, 'artifacts-touch.json');
  writeFileSync(`${file}.1.tmp`, JSON.stringify({ at: new Date().toISOString() }));
  renameSync(`${file}.1.tmp`, file);
}
async function rightClick(element) {
  const { x, y } = await page.evaluate(`(() => { const r = ${element}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 });
}

let documents = 0;
page.on('Network.requestWillBeSent', ({ type }) => {
  if (type === 'Document') documents++;
});

try {
  await page.send('Network.enable');
  check('login', await login(page, instance));
  await page.waitFor(`!!document.querySelector('button[data-project-switcher]')`, 15000);
  const created = await page.api('POST', '/terminals', { cwd: ALFA, mode: 'new', cols: 100, rows: 30 });
  terminalId = created.body?.id;
  check('a terminal in Alfa (its saved cwd is the project)', created.status === 201);
  check('open Alfa', await openProject(page, ALFA));
  await page.evaluate(`document.querySelector('[data-artifacts-toggle]').click()`);
  check('the gallery opens from the sidebar button', await page.waitFor(`!!document.querySelector('[data-artifacts-gallery]')`, 3000));
  await page.evaluate(`window.addEventListener('message', (e) => { if (e.data && e.data.wfaVerify) window.__framed = e.data.wfaVerify; }); true`);
  documents = 0;

  // ── A Markdown report appears without a reload; subfolders and other formats do not ──
  mkdirSync(join(reports, 'sub'), { recursive: true });
  writeFileSync(join(reports, 'sub', 'escondido.md'), '# não');
  writeFileSync(join(reports, 'documento.pdf'), '%PDF');
  writeFileSync(join(reports, 'relatorio.md'), '# Relatório de teste\n\n- primeiro ponto\n- segundo ponto\n');
  const start = Date.now();
  touch();
  const shown = await page.waitFor(`!!${row('report:relatorio.md')}`, 5000);
  check('the .md shows in ARTEFACTOS, no reload', shown && documents === 0, `${Date.now() - start} ms`);
  const ids = await page.evaluate(`[...document.querySelectorAll('[data-artifact-item]')].map((e) => e.dataset.artifactItem)`);
  check('artifacts/sub/ and the .pdf are not listed', JSON.stringify(ids) === JSON.stringify(['report:relatorio.md']), JSON.stringify(ids));
  check('its tooltip is the path in artifacts/', (await page.evaluate(`${row('report:relatorio.md')}.title`)).startsWith('artifacts/relatorio.md'));

  // ── It opens formatted, and follows a new version ──
  await page.evaluate(`${row('report:relatorio.md')}.click()`);
  check('opens with the Markdown component (h1 + list)', await page.waitFor(`!!${markdown} && ${markdown}.querySelector('h1')?.textContent === 'Relatório de teste' && ${markdown}.querySelectorAll('li').length === 2`, 5000));
  check('no iframe for Markdown', await page.evaluate(`!${frame}`));
  check('no "Abrir no claude.ai" for a report', await page.evaluate(`!${viewer('report:relatorio.md')}.textContent.includes('claude.ai')`));
  await sleep(1100); // a new mtime
  writeFileSync(join(reports, 'relatorio.md'), '# Relatório v2\n\nOutro texto.\n');
  touch();
  check('another edit shows the new version in the open viewer', await page.waitFor(`${markdown}?.querySelector('h1')?.textContent === 'Relatório v2'`, 5000));
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);

  // ── An HTML report: same viewer, sandboxed, its css beside it in artifacts/ ──
  mkdirSync(join(reports, 'assets'), { recursive: true });
  writeFileSync(join(reports, 'assets', 'p.css'), 'h1{color:rgb(220, 20, 60)}');
  writeFileSync(
    join(reports, 'painel.html'),
    `<!doctype html><link rel="stylesheet" href="assets/p.css"><h1 id="t">Painel</h1><script>
      window.parent.postMessage({ wfaVerify: 'ran ' + getComputedStyle(document.getElementById('t')).color }, '*');
    </script>`,
  );
  touch();
  check('the .html shows too, newest first', await page.waitFor(`${row('report:painel.html')} && [...document.querySelectorAll('[data-artifact-item]')][0].dataset.artifactItem === 'report:painel.html'`, 5000));
  await page.evaluate(`${row('report:painel.html')}.click()`);
  check('it opens in the sandboxed iframe', await page.waitFor(`!!${frame} && !${frame}.sandbox.contains('allow-same-origin')`, 5000));
  check('its script ran and its css loaded', await page.waitFor(`(${framed}) === 'ran rgb(220, 20, 60)'`, 5000), await page.evaluate(framed));

  // ── Delete from the viewer: the confirm says it is the file; it closes; the file is gone ──
  await page.evaluate(`${viewer('report:painel.html')}.querySelector('button[aria-label="Apagar ficheiro"]').click()`);
  check('the confirm says it deletes artifacts/painel.html from the disk', await page.waitFor(`!!${dialog} && ${dialog}.textContent.includes('artifacts/painel.html') && ${dialog}.textContent.includes('do disco')`, 3000));
  await page.evaluate(`${confirmButton('Apagar ficheiro')}.click()`);
  check('the viewer closes and the row goes', await page.waitFor(`!${viewer('report:painel.html')} && !${row('report:painel.html')}`, 5000));
  check('…and the file is gone, its css stays', !existsSync(join(reports, 'painel.html')) && existsSync(join(reports, 'assets', 'p.css')));

  // ── Delete from the sidebar menu ──
  await page.waitFor(`!document.querySelector('.ant-modal-wrap:not([style*="display: none"])')`, 3000);
  await rightClick(row('report:relatorio.md'));
  await page.waitFor(`${menuItems}.length > 0`, 3000);
  check('the menu of a report: only "Apagar ficheiro"', JSON.stringify(await page.evaluate(`${menuItems}.map((e) => e.textContent.trim())`)) === JSON.stringify(['Apagar ficheiro']));
  await page.evaluate(`${menuItems}.at(-1).click()`);
  await page.waitFor(`!!${confirmButton('Apagar ficheiro')}`, 3000);
  await page.evaluate(`${confirmButton('Apagar ficheiro')}.click()`);
  check('the row goes, and the file', (await page.waitFor(`!${row('report:relatorio.md')}`, 5000)) && !existsSync(join(reports, 'relatorio.md')));
  check('what was never listed stays (sub/, .pdf)', existsSync(join(reports, 'sub', 'escondido.md')) && existsSync(join(reports, 'documento.pdf')));

  // ── The gallery groups by day, with each day's count (the report's date is its file's mtime) ──
  const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(12, 0, 0, 0); return d; };
  const minutesAgo = (n) => new Date(Date.now() - n * 60_000);
  for (const [name, ago] of [['hoje-a.md', 0], ['hoje-b.md', 0], ['ontem.md', 1], ['antigo.md', 3]]) {
    writeFileSync(join(reports, name), `# ${name}`);
    const when = ago > 0 ? daysAgo(ago) : minutesAgo(name === 'hoje-a.md' ? 2 : 1);
    utimesSync(join(reports, name), when, when);
  }
  touch();
  const days = `[...document.querySelectorAll('[data-artifact-day]')].map((s) => s.dataset.artifactDay + ' | ' + s.querySelector('[data-artifact-day-count]').textContent + ' | ' + [...s.querySelectorAll('[data-artifact-item]')].map((e) => e.dataset.artifactItem).join(','))`;
  check('one section per day, newest first, with the count', await page.waitFor(`(() => { const d = ${days}; return d.length === 3 && d[0] === 'Hoje | 2 artefactos | report:hoje-b.md,report:hoje-a.md' && d[1] === 'Ontem | 1 artefacto | report:ontem.md' && /^(domingo|segunda|terça|quarta|quinta|sexta|sábado), \\d+ [a-z]{3} \\| 1 artefacto \\| report:antigo.md$/.test(d[2]); })()`, 5000), JSON.stringify(await page.evaluate(days)));
  check('a card in a day shows only its time', /· \d\d:\d\d$/.test((await page.evaluate(`${row('report:ontem.md')}.textContent`)).trim()));
  await page.evaluate(`[...document.querySelectorAll('[data-artifacts-gallery] .filter-chip')][1].click()`);
  check('a filter with nothing in it leaves no empty day', await page.waitFor(`document.querySelectorAll('[data-artifact-day]').length === 0`, 3000));
  await page.evaluate(`[...document.querySelectorAll('[data-artifacts-gallery] .filter-chip')][0].click()`);

  // ── Another project does not see Alfa's reports ──
  writeFileSync(join(reports, 'outro.md'), '# outro');
  touch();
  await page.waitFor(`!!${row('report:outro.md')}`, 5000);
  check('open Beta', await openProject(page, BETA));
  check('Beta does not list Alfa\'s reports', await page.waitFor(`!${row('report:outro.md')}`, 5000));

  await sleep(300);
  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
finish();
