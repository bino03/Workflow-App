// The navigation tabs' context menu (right click on Terminais, Projetos, Biblioteca, Upwork, Novo projeto): shortcuts to
// what each page already does, from any page. A request travels in location.state, is served once and is not repeated by
// a reload. Each action is confirmed on the API or the DOM. No prompt reaches the model.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/nav-menu.mjs [run dir] [--shots <dir>]
//   node scripts/verify/instance.mjs stop --clean
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, readInstance, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const instance = readInstance(args[0] && !args[0].startsWith('--') ? args[0] : undefined);
const { check, finish } = checker();
const page = await openBrowser();

const ALFA = instance.projects.Alfa;
const BETA = instance.projects.Beta;
const GAMA = instance.projects.Gama;
const q = (value) => JSON.stringify(value);
const tab = (to) => `document.querySelector('[data-nav-item="${to}"] a')`;
const root = `[...document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-root')].at(-1)`;
const entries = `[...(${root}?.children ?? [])].filter((i) => !i.matches('.ant-dropdown-menu-item-divider'))`;
const labels = () => page.evaluate(`${entries}.map((i) => i.textContent.trim()).join('|')`);
const entry = (label) => `${entries}.find((i) => i.textContent.trim() === ${q(label)})`;
const subItems = `[...document.querySelectorAll('.ant-dropdown-menu-submenu-popup:not(.ant-dropdown-menu-submenu-hidden) .ant-dropdown-menu-item')]`;
const centre = (element) => page.evaluate(`(() => { const r = ${element}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const terminals = async () => (await page.api('GET', '/terminals')).body;
const path = () => page.evaluate('location.pathname');
const activeProject = `document.querySelector('aside[data-project]')?.dataset.project`;

/** A real right click on a tab; resolves when the menu is open. */
async function openMenu(to) {
  await page.waitFor(`!(${root})`, 3000);
  const { x, y } = await centre(tab(to));
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'right', clickCount: 1 });
  return page.waitFor(`!!(${root})`, 3000);
}
const closeMenu = async () => {
  await page.key('Escape', 'Escape', 0, 27);
  await page.waitFor(`!(${root})`, 3000);
};
const pick = async (label) => {
  await page.waitFor(`!!${entry(label)}`, 4000);
  await page.evaluate(`${entry(label)}.click()`);
  await page.waitFor(`!(${root})`, 3000);
};
/** Hovers a submenu with the mouse, and (optionally) clicks one of its items. */
async function sub(label, item) {
  await page.waitFor(`!!${entry(label)} && !${entry(label)}.matches('.ant-dropdown-menu-submenu-disabled')`, 4000);
  await sleep(400); // the opening animation moves the items under the mouse
  const { x, y } = await centre(entry(label));
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await page.waitFor(`${subItems}.length > 0`, 4000);
  const found = await page.evaluate(`${subItems}.map((i) => i.textContent.trim())`);
  if (item) {
    if (!found.includes(item)) throw new Error(`"${label}" has no "${item}": ${found.join('|')}`);
    await page.evaluate(`${subItems}.find((i) => i.textContent.trim() === ${q(item)}).click()`);
    await page.waitFor(`!(${root})`, 3000);
  }
  return found;
}
const shot = async (name) => shots && writeFileSync(join(shots, `${name}.png`), Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
let replaying = false;
const nameOf = (projectPath) => projectNames.get(projectPath);
let projectNames = new Map();

try {
  check('login', await login(page, instance));
  projectNames = new Map((await page.api('GET', '/projects')).body.map((p) => [p.path, p.name]));
  const a1 = (await page.api('POST', '/terminals', { cwd: ALFA, mode: 'new', cols: 80, rows: 24 })).body;
  const b1 = (await page.api('POST', '/terminals', { cwd: BETA, mode: 'new', label: 'Beta um', cols: 80, rows: 24 })).body;
  const empty = { lifecycle: null, client: null, repoUrl: null, database: null, ci: null, domain: null, links: [], notes: '' };
  const env = { kind: 'production', name: 'Produção', url: 'https://example.com/', hosting: null, version: null, dashboardUrl: null, logsUrl: null, healthUrl: null, monthlyCostEur: null, deployBranch: null };
  const saved = await page.api('PUT', '/project-infos', { projectPath: BETA, info: { ...empty, environments: [env] } });
  check('Beta has a site in its info', saved.status === 200, JSON.stringify(saved.body));
  // window.open is recorded, not followed.
  const recordOpens = () => page.evaluate(`window.__opened = []; window.open = (url, target, features) => { window.__opened.push([url, target, features].join(' ')); return null; }; true`);

  // ── Terminais, from another page ──
  await page.navigate(`${instance.base}/library`);
  await page.waitFor(`!!${tab('/terminals')}`);
  await recordOpens();
  check('right click on Terminais opens the menu', await openMenu('/terminals'));
  check('… without leaving the page', (await path()) === '/library');
  await page.waitFor(`!!${entry(`${nameOf(BETA)} · Beta um`)}`, 5000); // the folder name until GET /projects answers
  const terminalLabels = await labels();
  check('waiting sessions first, with project and name', terminalLabels.includes(`${nameOf(ALFA)} · Terminal 1`) && terminalLabels.includes(`${nameOf(BETA)} · Beta um`), terminalLabels);
  check('no active project → "Novo terminal em"', /Novo terminal em\|Abrir outra pasta…\|Mudar para grelha\|Abrir em separador novo$/.test(terminalLabels), terminalLabels);
  await sleep(400);
  await shot('nav-terminals');
  await pick(`${nameOf(BETA)} · Beta um`);
  check('picking a session goes to it', (await page.waitFor(`location.pathname === '/terminals' && ${activeProject} === ${q(BETA)}`, 8000)) && (await page.waitFor(`document.querySelector('[data-terminal-pane="${b1.id}"]').checkVisibility()`, 5000)));

  await openMenu('/terminals');
  await page.waitFor(`!!${entry(`Novo terminal em ${nameOf(BETA)}`)}`, 4000);
  check('with an active project: a new one right there, and the others aside', /Novo terminal em .+\|Novo terminal noutro projeto\|/.test(await labels()), await labels());
  check('what is on screen is not listed', !(await labels()).includes('Beta um'), await labels());
  await pick(`Novo terminal em ${nameOf(BETA)}`);
  for (let i = 0; i < 40 && (await terminals()).length < 3; i++) await sleep(200);
  await sleep(1000);
  check('it opens exactly one, in Beta', (await terminals()).filter((t) => t.cwd === BETA).length === 2 && (await terminals()).length === 3);

  // From another page, into a project without terminals: the page mounts and must not go back to the first project.
  await page.evaluate(`${tab('/projects')}.click()`);
  await openMenu('/terminals');
  const others = await sub('Novo terminal em', nameOf(GAMA));
  check('the submenu lists every project, the ones in use first', others.length >= 3 && new Set(others.slice(0, 2)).size === 2 && others.slice(0, 2).every((n) => [nameOf(ALFA), nameOf(BETA)].includes(n)), others.join('|'));
  for (let i = 0; i < 40 && (await terminals()).length < 4; i++) await sleep(200);
  await sleep(1000);
  check('new terminal in Gama, only one', (await terminals()).filter((t) => t.cwd === GAMA).length === 1 && (await terminals()).length === 4);
  check('… and Gama is the active project', await page.waitFor(`${activeProject} === ${q(GAMA)}`, 5000), String(await page.evaluate(activeProject)));
  check('the request is gone from the history state', await page.evaluate(`!history.state?.usr`));
  await page.navigate(`${instance.base}/terminals`);
  await page.waitFor(`!!${activeProject}`, 8000);
  await sleep(1000);
  check('a reload does not repeat it', (await terminals()).length === 4);

  await openMenu('/terminals');
  await pick('Mudar para grelha');
  check('the layout changes', (await page.evaluate(`localStorage.getItem('workflow-app.layout')`)) === 'grid');
  await openMenu('/terminals');
  check('… and the item now offers the other one', (await labels()).includes('Mudar para foco'), await labels());
  await pick('Abrir outra pasta…');
  check('Abrir outra pasta… opens the folder modal', await page.waitFor(`[...document.querySelectorAll('.ant-modal')].some((m) => m.checkVisibility() && /pasta/i.test(m.innerText))`, 4000));

  // ── Projetos ──
  await page.navigate(`${instance.base}/library`);
  await page.waitFor(`!!${tab('/projects')}`);
  await recordOpens();
  await openMenu('/projects');
  check('Projetos: its menu', (await labels()) === 'Abrir nos Terminais|Ver ficha|Abrir site|Abrir em separador novo', await labels());
  const sites = await sub('Abrir site');
  await sleep(300);
  await shot('nav-projects');
  check('Abrir site lists the environments with a URL', sites.join('|') === `${nameOf(BETA)} · Produção`, sites.join('|'));
  await page.evaluate(`${subItems}[0].click()`);
  check('… and opens it in a new tab, without opener', (await page.evaluate(`window.__opened.join()`)) === 'https://example.com/ _blank noopener,noreferrer', await page.evaluate(`window.__opened.join()`));
  await openMenu('/projects');
  await sub('Ver ficha', nameOf(BETA));
  const sheet = `document.querySelector('.ant-drawer-open')`;
  check('Ver ficha opens that sheet right there, without leaving the page', (await page.waitFor(`/example\\.com/.test(${sheet}?.innerText ?? '') && ${sheet}.innerText.includes(${q(nameOf(BETA))})`, 6000)) && (await path()) === '/library');
  await page.evaluate(`[...${sheet}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Editar').click()`);
  await page.waitFor(`!!document.querySelector('.ant-drawer-open #pi-client')`, 3000);
  await page.type('#pi-client', 'ACME');
  await page.waitFor(`![...${sheet}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Guardar').disabled`, 3000);
  await page.evaluate(`[...${sheet}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Guardar').click()`);
  check('… it can be edited and saved there', await page.waitFor(`fetch('/api/project-infos').then((r) => r.json()).then((l) => l.some((i) => i.client === 'ACME' && i.environments.length === 1))`, 5000));
  await sleep(500);
  await shot('nav-sheet');
  await page.key('Escape', 'Escape', 0, 27);
  check('… and closing it leaves the page as it was', (await page.waitFor(`!${sheet}`, 4000)) && (await path()) === '/library');
  // Reading fails: no editing over a sheet that was not read; "Tentar de novo" recovers.
  let broken = true;
  page.on('Fetch.requestPaused', ({ requestId, request }) => {
    if (broken && request.method === 'GET' && new URL(request.url).pathname === '/api/project-infos') return void page.send('Fetch.fulfillRequest', { requestId, responseCode: 500, body: '' });
    if (!replaying) return void page.send('Fetch.continueRequest', { requestId });
  });
  broken = false;
  await page.navigate(`${instance.base}/library`);
  await page.waitFor(`!!${tab('/projects')}`);
  await openMenu('/projects');
  await page.waitFor(`!!${entry('Ver ficha')} && !${entry('Ver ficha')}.matches('.ant-dropdown-menu-submenu-disabled')`, 4000);
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/project-infos', requestStage: 'Request' }] });
  broken = true;
  await sub('Ver ficha', nameOf(BETA));
  check('unread sheet: an error and Editar disabled', await page.waitFor(`!!${sheet}?.querySelector('.ant-alert-error') && [...${sheet}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Editar').disabled`, 5000));
  broken = false;
  await page.evaluate(`[...${sheet}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Tentar de novo').click()`);
  check('… Tentar de novo reads it', await page.waitFor(`/ACME/.test(${sheet}.innerText) && ![...${sheet}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Editar').disabled`, 5000));
  await page.send('Fetch.disable');
  await page.navigate(`${instance.base}/library`);
  await page.waitFor(`!!${tab('/projects')}`);
  await openMenu('/projects');
  await sub('Abrir nos Terminais', nameOf(BETA));
  check('Abrir nos Terminais activates the project', await page.waitFor(`location.pathname === '/terminals' && ${activeProject} === ${q(BETA)}`, 8000));
  check('… without creating a terminal', (await terminals()).length === 4);

  // ── Biblioteca ──
  const selectedTab = `document.querySelector('.ant-tabs-tab-active')?.innerText ?? ''`;
  await openMenu('/library');
  await page.waitFor(`!!${entry('Importar…')}`, 3000);
  check('Biblioteca: its menu', (await labels()) === 'Stacks|Designs|Skills|Importar…|Abrir em separador novo', await labels());
  const designs = await sub('Designs');
  check('Designs opens to the side: Identidades and Estruturas', designs.join('|') === 'Identidades|Estruturas', designs.join('|'));
  await sleep(300);
  await shot('nav-library');
  await page.evaluate(`${subItems}.find((i) => i.textContent.trim() === 'Estruturas').click()`);
  await page.waitFor(`!(${root})`, 3000);
  check('Estruturas: the Designs tab, on that part', await page.waitFor(`location.pathname === '/library' && /Designs/.test(${selectedTab}) && /Estruturas/.test(document.querySelector('[data-design-part] [aria-pressed="true"]')?.innerText ?? '')`, 6000));
  await openMenu('/library');
  await sub('Designs', 'Identidades');
  check('Identidades: the other part', await page.waitFor(`/Identidades/.test(document.querySelector('[data-design-part] [aria-pressed="true"]')?.innerText ?? '')`, 4000));
  await openMenu('/library');
  await pick('Skills');
  check('Skills, with the page already open', await page.waitFor(`/Skills/.test(${selectedTab})`, 4000));
  await openMenu('/library');
  await pick('Importar…');
  check('Importar… opens the drawer', await page.waitFor(`!!document.querySelector('.ant-drawer-open')`, 4000));

  // ── Upwork ──
  await page.navigate(`${instance.base}/terminals`);
  await page.waitFor(`!!${tab('/upwork')}`);
  await openMenu('/upwork');
  check('Upwork: its menu', (await labels()) === 'Nova candidatura|Abrir candidatura|Perfil|Arquivadas|Abrir em separador novo', await labels());
  check('no applications → that submenu is disabled', await page.evaluate(`${entry('Abrir candidatura')}.matches('.ant-dropdown-menu-submenu-disabled')`));
  await pick('Nova candidatura');
  check('Nova candidatura without a profile leads to the profile', await page.waitFor(`location.pathname === '/upwork' && /Perfil/.test(document.querySelector('.ant-drawer-open .ant-drawer-header')?.innerText ?? '')`, 6000));
  await page.api('PUT', '/upwork/profile', { markdown: '# Eu\n\nPrograma.' });
  await page.navigate(`${instance.base}/terminals`);
  await page.waitFor(`!!${tab('/upwork')}`);
  await openMenu('/upwork');
  await pick('Nova candidatura');
  check('… and with one, to the new application', await page.waitFor(`/Nova candidatura/.test(document.querySelector('.ant-drawer-open .ant-drawer-header')?.innerText ?? '')`, 6000));
  await page.navigate(`${instance.base}/terminals`);
  await page.waitFor(`!!${tab('/upwork')}`);
  await openMenu('/upwork');
  await pick('Arquivadas');
  check('Arquivadas shows the archived list', await page.waitFor(`[...document.querySelectorAll('.filter-chip')].find((c) => c.innerText.trim() === 'Arquivadas')?.getAttribute('aria-pressed') === 'true'`, 6000));

  // ── Novo projeto, and the plain click ──
  await recordOpens();
  await openMenu('/new-project');
  check('Novo projeto without a creation: only the new tab', (await labels()) === 'Abrir em separador novo', await labels());
  await pick('Abrir em separador novo');
  check('Abrir em separador novo opens that page', (await page.evaluate(`window.__opened.join()`)) === '/new-project _blank noopener');
  await page.evaluate(`${tab('/library')}.focus()`);
  await page.evaluate(`${tab('/library')}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 400, clientY: 20 }))`);
  check('the keyboard menu key (contextmenu on the link) opens it too', await page.waitFor(`!!(${root})`, 3000));
  await closeMenu();
  await page.evaluate(`${tab('/projects')}.click()`);
  check('a left click still just navigates', (await page.waitFor(`location.pathname === '/projects'`, 3000)) && !(await page.evaluate(`!!(${root})`)));
  check('the active tab keeps its underline', await page.evaluate(`getComputedStyle(${tab('/projects')}).boxShadow.includes('inset') && Math.round(${tab('/projects')}.getBoundingClientRect().height) >= 31`));
  check('Alfa untouched', (await terminals()).some((t) => t.id === a1.id));

  // ── What a fresh instance does not have, replayed (Fetch.requestPaused): stopped terminals, an application, a creation ──
  const listed = await terminals();
  const calls = [];
  const replay = {
    'GET /api/terminals': listed.map((t) => (t.id === a1.id ? { ...t, status: 'stopped', activity: null } : t)),
    [`POST /api/terminals/${a1.id}/reopen`]: { ...a1, freshSession: false },
    'GET /api/upwork/applications': [{ id: 'app-1', title: 'Loja de bicicletas', url: null, clientName: null, status: 'draft', history: [], connectsSpent: null, notes: '', guidedId: null, agreement: null, creationGuidedId: null, projectPath: null, archived: false, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', guided: null, package: null, packageError: null, attachments: null, attachmentsError: null }],
    'GET /api/creations/current': { id: 'creation-1', status: 'working' },
    'POST /api/guided/creation-1/reveal': b1,
  };
  page.on('Fetch.requestPaused', ({ requestId, request }) => {
    const key = `${request.method} ${new URL(request.url).pathname}`;
    calls.push(key);
    if (!(key in replay)) return void page.send('Fetch.continueRequest', { requestId });
    return void page.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify(replay[key])).toString('base64') });
  });
  replaying = true;
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }] });
  await page.navigate(`${instance.base}/projects`);
  await page.waitFor(`!!${tab('/terminals')}`);
  await openMenu('/terminals');
  check('one stopped → "Reabrir os parados (1)"', await page.waitFor(`!!${entry('Reabrir os parados (1)')}`, 4000), await labels());
  await pick('Reabrir os parados (1)');
  await page.waitFor(`location.pathname === '/terminals'`, 4000);
  for (let i = 0; i < 40 && !calls.includes(`POST /api/terminals/${a1.id}/reopen`); i++) await sleep(200);
  check('… and it reopens that one, once', calls.filter((c) => c.endsWith('/reopen')).join() === `POST /api/terminals/${a1.id}/reopen`, calls.filter((c) => c.endsWith('/reopen')).join());
  await openMenu('/upwork');
  await sub('Abrir candidatura', 'Loja de bicicletas');
  for (let i = 0; i < 30 && !calls.includes('GET /api/upwork/applications/app-1'); i++) await sleep(200);
  check('Abrir candidatura opens that application', (await path()) === '/upwork' && calls.includes('GET /api/upwork/applications/app-1'));
  await openMenu('/new-project');
  await page.waitFor(`!!${entry('Ver o terminal da criação')}`, 4000);
  check('with a creation open: go to it, or to its terminal', (await labels()) === 'Ver a criação aberta|Ver o terminal da criação|Abrir em separador novo', await labels());
  await pick('Ver o terminal da criação');
  check('… the terminal is revealed and focused', (await page.waitFor(`location.pathname === '/terminals' && ${activeProject} === ${q(BETA)}`, 8000)) && calls.includes('POST /api/guided/creation-1/reveal'));

  check('no console errors', page.errors.filter((e) => !/40[49]|500/.test(e)).length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
process.exit(finish());
