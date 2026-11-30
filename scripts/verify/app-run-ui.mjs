// Correr / Parar as the "Ações rápidas" of the Terminais sidebar, above Novo terminal (spec docs/features/correr-a-app.md,
// §4.4 as changed on 2026-11-30): only for a project with the run + stop skills, the six states, the Abrir tiles
// (one per port), the time going up without a new poll, Ver terminal, the compact column with the sidebar hidden,
// and nothing left in the header.
// idle / unavailable / the real errors come from the instance's backend; the instance's `claude` has no login and
// never runs a /run, so the running states are the backend's answers replayed by the scenario (Fetch.requestPaused).
// The real /run → /stop goes in step 8, on a real project.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/app-run-ui.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();

const ALFA = instance.projects.Alfa;
const BETA = instance.projects.Beta;
const size = { cols: 80, rows: 24 };
for (const skill of ['run', 'stop']) {
  mkdirSync(join(BETA, '.claude', 'skills', skill), { recursive: true });
  writeFileSync(join(BETA, '.claude', 'skills', skill, 'SKILL.md'), `---\nname: ${skill}\n---\n`);
}

const header = `document.querySelector('[data-terminals-header]')`;
const sidebar = `document.querySelector('aside')`;
const control = `${sidebar}?.querySelector('[data-app-run-phase]')`;
const statusText = `(${control}?.querySelector('[data-app-run-status]')?.innerText ?? '').trim()`;
const phaseIs = (phase) => `${control}?.dataset.appRunPhase === ${JSON.stringify(phase)}`;
const controlText = `(${control}?.innerText ?? '').replace(/\\s+/g, ' ').trim()`;
const picker = `${header}.querySelector('[aria-label="Estilo de grelha"]')`;
const button = (name) => `${control}?.querySelector('[data-app-run="${name}"]')`;
const sidebarItem = (id) => `document.querySelector('[data-terminal-item="${id}"]')`;
const pane = (id) => `document.querySelector('[data-terminal-pane="${id}"]')`;
const toast = `document.querySelector('.ant-notification-notice')?.innerText ?? ''`;

// Replayed answers: while `fake` is set, GET /api/app-runs answers it; POST /reveal answers `revealId`.
let fake = null;
let revealId = null;
const gets = { count: 0 };
const stops = { count: 0 };
const view = (over) => ({ path: BETA, phase: 'idle', unavailableReason: null, terminalId: null, startedAt: null, runningSince: null, ports: [], frontendPort: null, error: null, external: false, ...over });
const json = (value) => Buffer.from(JSON.stringify(value)).toString('base64');
const trace = [];
const t0 = Date.now();
page.on('Fetch.requestPaused', ({ requestId, request }) => {
  const url = new URL(request.url);
  trace.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${request.method} ${url.pathname}${fake ? ' (fake ' + fake.phase + ')' : ''}`);
  const fulfill = (body) =>
    page.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: json(body) });
  if (request.method === 'GET' && url.pathname === '/api/app-runs' && fake && url.searchParams.get('path') === BETA) {
    gets.count++;
    return void fulfill(fake);
  }
  if (request.method === 'POST' && url.pathname === '/api/app-runs/stop') stops.count++;
  if (request.method === 'POST' && url.pathname === '/api/app-runs/reveal' && revealId) return void fulfill({ terminalId: revealId });
  return void page.send('Fetch.continueRequest', { requestId });
});

const create = async (cwd, label) => (await page.api('POST', '/terminals', { cwd, mode: 'new', label, ...size })).body;
const headerLine = async () => page.evaluate(`[...${header}.children].slice(0, 2).map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' | ')`);

try {
  check('login', await login(page, instance));
  const alfa = await create(ALFA, 'Alfa um');
  const beta = await create(BETA, 'Beta um');
  const beta2 = await create(BETA, 'Beta dois');
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/app-runs*', requestStage: 'Request' }] });
  await page.navigate(`${instance.base}/terminals`);
  await page.waitFor(`!!${sidebarItem(beta.id)}`);

  // ── Focus mode (the default) ──
  await openProject(page, BETA);
  await page.evaluate(`${sidebarItem(beta.id)}.click()`);
  check('focus: the common header is there', await page.waitFor(`!!${header} && /2 abertos/.test(${header}.innerText)`));
  const focusLine = await headerLine();
  check('focus: no grid style picker', !(await page.evaluate(`!!${picker}`)));
  check('the header has no Correr/Parar', !(await page.evaluate(`!!${header}.querySelector('[data-app-run]')`)));
  check('focus: Beta (run + stop) shows Correr in the sidebar', await page.waitFor(`${phaseIs('idle')} && !!${button('start')}`));
  check('idle: "Ações rápidas · parada", Abrir there but disabled', await page.evaluate(`/Ações rápidas/i.test(${controlText}) && ${statusText} === 'parada' && [...${control}.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Abrir' && b.disabled)`), await page.evaluate(controlText));
  check('… above Novo terminal', await page.evaluate(`(${control}.compareDocumentPosition(document.querySelector('[data-new-terminal]')) & Node.DOCUMENT_POSITION_FOLLOWING) > 0`));

  await page.evaluate(`${button('start')}.click()`);
  check('Correr in a folder claude does not trust yet → the TERMINAL_007 message', await page.waitFor(`/confiança/.test(${toast})`), await page.evaluate(toast));
  check('… and stays at Correr', await page.evaluate(phaseIs('idle')));

  await openProject(page, ALFA);
  await page.evaluate(`${sidebarItem(alfa.id)}.click()`);
  check('Alfa (no skills): the sidebar has no control', await page.waitFor(`/1 abertos/.test(${header}.innerText) && !${control}`));
  const real = await page.api('GET', `/app-runs?path=${encodeURIComponent(ALFA)}`);
  check('… because the backend says missing-skills', real.body?.unavailableReason === 'missing-skills', JSON.stringify(real.body));

  await openProject(page, BETA);
  await page.evaluate(`${sidebarItem(beta.id)}.click()`);
  await page.waitFor(phaseIs('idle'));

  // ── The states, from the backend's answers ──
  fake = view({ phase: 'starting', terminalId: 'run-1', startedAt: new Date().toISOString() });
  check('starting: arc + "a arrancar…" + Parar', await page.waitFor(`${phaseIs('starting')} && ${statusText} === 'a arrancar…' && !!${control}.querySelector('.state-icon.is-work') && !!${button('stop')}`, 15000));

  const since = new Date(Date.now() - 12 * 60_000 + 8_000).toISOString(); // 11 min 52 s ago
  // ADR 0042: the backend listens on 3000 (lower), the front-end on 5173 — only the front-end is offered.
  fake = view({ phase: 'running', terminalId: 'run-1', startedAt: since, runningSince: since, ports: [3000, 5173], frontendPort: 5173 });
  check('running: dot + "11 min" + only two buttons, Parar and :5173', await page.waitFor(`${phaseIs('running')} && ${statusText} === '11 min' && /Parar :5173$/.test(${controlText}) && ${control}.querySelectorAll('button, a').length === 2 && !!${control}.querySelector('.state-icon.is-run')`, 10000), await page.evaluate(controlText));
  check('running: the front-end port is a link to localhost, the backend is not offered', await page.evaluate(`[...${control}.querySelectorAll('a[data-app-run-port]')].map((a) => a.href + ' ' + a.target).join() === 'http://localhost:5173/ _blank'`));
  check('running: Parar is enabled', await page.evaluate(`!${button('stop')}.disabled`));

  // Parar asks first; Cancelar stops nothing.
  const dialog = `document.querySelector('.ant-modal-confirm, .ant-modal')`;
  await page.evaluate(`${button('stop')}.click()`);
  check('Parar opens a confirmation "Parar a app?" with a Parar button', await page.waitFor(`!!${dialog} && ${dialog}.innerText.includes('Parar a app?') && [...${dialog}.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Parar')`, 5000), await page.evaluate(`${dialog}?.innerText ?? 'no dialog'`));
  check('… which says /stop is typed into the run', await page.evaluate(`${dialog}.innerText.includes('/stop')`));
  await page.evaluate(`[...${dialog}.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Cancelar').click()`);
  check('Cancelar: the dialog goes and no stop was sent', (await page.waitFor(`!document.querySelector('.ant-modal-wrap:not([style*="display: none"]) .ant-modal')`, 5000)) && stops.count === 0, `stops ${stops.count}`);
  const pollsBefore = gets.count;
  check('the time goes up by itself (11 → 12 min)', await page.waitFor(`${statusText} === '12 min'`, 25000), await page.evaluate(statusText));
  check('… with the same answer from the backend', gets.count >= pollsBefore);

  fake = view({ phase: 'running', terminalId: 'run-1', startedAt: since, runningSince: new Date(Date.now() - 65 * 60_000 - 30_000).toISOString(), ports: [5173], frontendPort: 5173 }); // the clock ticks every 15 s
  check('over an hour: "1 h 05 min", one Abrir tile', await page.waitFor(`${statusText} === '1 h 05 min' && /Parar :5173$/.test(${controlText})`, 10000), await page.evaluate(controlText));

  // ── The sidebar hidden: the same actions, as a column of icon buttons ──
  await page.evaluate(`document.querySelector('[aria-label^="Esconder lateral"]').click()`);
  check('hidden sidebar: Parar + :5173 as icon buttons', await page.waitFor(`${sidebar}.offsetWidth < 60 && ${phaseIs('running')} && !!${button('stop')} && !!${control}.querySelector('a[data-app-run-port="5173"]') && ${controlText} === ''`, 10000), await page.evaluate(`${sidebar}.offsetWidth + ' ' + ${controlText}`));
  await page.evaluate(`document.querySelector('[aria-label^="Mostrar lateral"]').click()`);
  await page.waitFor(`${sidebar}.offsetWidth > 200`);

  // ADR 0041: already running outside the app — "fora · <time>", Parar and Abrir, no terminal.
  fake = view({ phase: 'running', runningSince: new Date(Date.now() - 125 * 60_000).toISOString(), ports: [5173, 8080], frontendPort: 5173, external: true });
  check('external: "fora · 2 h 0x min" (the clock ticks every 15 s) + Parar + :5173 only', await page.waitFor(`/^fora · 2 h 0[45] min$/.test(${statusText}) && /Parar :5173$/.test(${controlText}) && ${control}.dataset.appRunExternal === 'true'`, 10000), await page.evaluate(controlText));
  await page.evaluate(`${button('stop')}.click()`);
  check('external: the confirmation names every port whose processes are ended', await page.waitFor(`!!${dialog} && /fora da Workflow App/.test(${dialog}.innerText) && /:5173, :8080/.test(${dialog}.innerText)`, 5000), await page.evaluate(`${dialog}?.innerText ?? 'no dialog'`));
  await page.evaluate(`[...${dialog}.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Cancelar').click()`);
  await page.waitFor(`!document.querySelector('.ant-modal-wrap:not([style*="display: none"]) .ant-modal')`, 5000);

  fake = view({ phase: 'stopping', terminalId: 'run-1', startedAt: since, runningSince: since, ports: [5173] });
  check('stopping: "a parar…" and Parar disabled', await page.waitFor(`${phaseIs('stopping')} && ${statusText} === 'a parar…' && ${button('stop')}.disabled`, 10000));

  fake = view({ phase: 'failed', terminalId: beta2.id, startedAt: since, error: 'no-port' });
  check('failed (no-port): ✕ "não arrancou" + Correr + Ver terminal', await page.waitFor(`${phaseIs('failed')} && ${statusText} === 'não arrancou' && !!${control}.querySelector('.state-icon.is-err') && !!${button('reveal')} && !!${button('start')}`, 15000));
  check('… in the error colour', await page.evaluate(`getComputedStyle(${control}.querySelector('[data-app-run-status]')).color === getComputedStyle(document.documentElement).getPropertyValue('--wfa-state-err').trim().replace(/^#(..)(..)(..)$/, (_, r, g, b) => 'rgb(' + [r, g, b].map((h) => parseInt(h, 16)).join(', ') + ')')`));

  fake = view({ phase: 'failed', terminalId: beta2.id, startedAt: since, error: 'ports-gone' });
  check('failed (ports-gone): "parou sozinha"', await page.waitFor(`${statusText} === 'parou sozinha'`, 15000));

  // ── Grid ──
  await page.evaluate(`localStorage.setItem('workflow-app.layout', 'grid'); window.dispatchEvent(new Event('workflow-app:layout'))`);
  check('grid: the grid is there', await page.waitFor(`!!document.querySelector('[data-terminal-grid]')`));
  check('grid: the same header line as in focus', (await headerLine()) === focusLine, `${await headerLine()} vs ${focusLine}`);
  check('grid: the picker in the header, Correr/Parar still only in the sidebar', await page.evaluate(`!!${picker} && !!${control} && !${header}.querySelector('[data-app-run]')`));

  revealId = beta2.id;
  await page.evaluate(`${button('reveal')}.click()`);
  check('Ver terminal: its terminal is shown, enlarged', await page.waitFor(`${pane(beta2.id)}?.checkVisibility() && !${pane(beta.id)}.checkVisibility()`, 10000));
  check('enlarged: the control stays, the style picker goes', await page.evaluate(`!!${control} && !${picker}`));

  fake = null;
  const getsBefore = gets.count;
  const backToIdle = await page.waitFor(phaseIs('idle'), 15000);
  const why = backToIdle ? '' : `${await page.evaluate(controlText).catch(String)} · replayed GETs after fake=null: ${gets.count - getsBefore} · visibility ${await page.evaluate('document.visibilityState').catch(String)} · trace: ${trace.slice(-4).join('; ')} · real now: ${JSON.stringify((await page.api('GET', `/app-runs?path=${encodeURIComponent(BETA)}`)).body?.phase)} · 12 s later: ${(await page.waitFor(phaseIs('idle'), 12000)) ? 'idle' : await page.evaluate(controlText)}`;
  check('the real backend again: Correr', backToIdle, why);
  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
await sleep(0);
process.exit(finish());
