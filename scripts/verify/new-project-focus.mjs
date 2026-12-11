// Novo projeto, direção D (ADR 0048): "uma pergunta de cada vez".
//
// The start screen (no /create text, Ctrl+Enter starts), the question alone in large type with the 1-9 keys and Enter,
// the keys ignored while typing in "Outro", the permission, the working state that breathes, the timeline on the right,
// and the done panel. The creation is the scenario's, answered over CDP (Fetch.requestPaused on /api/creations* and
// /api/guided/*), like guided-claude-app.mjs. Every answer the page sends is recorded and checked. Screenshots go to
// the run dir's `shots/`.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/new-project-focus.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker, login, openBrowser, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2] || undefined);
const { check, finish } = checker();
const page = await openBrowser({ width: 1440, height: 900 });
const shots = join(process.argv[2] ?? join(tmpdir(), 'wfa-verify-7498'), 'shots');
mkdirSync(shots, { recursive: true });

const ID = '6f0f5a7e-0000-4000-8000-0000000000d4';
const AT = '2026-12-06T10:00:00.000Z';
const QUESTION = {
  requestId: 'q-roles',
  type: 'question',
  questions: [
    {
      question: 'Quem cria e edita as aulas?',
      header: 'Papéis',
      multiSelect: false,
      options: [
        { label: 'Só o administrador (Recomendado)', description: 'Um papel só, mais simples.' },
        { label: 'Também os instrutores', description: 'Cada instrutor gere as suas aulas.' },
      ],
    },
  ],
};
let current = null;
let view = null;
const entries = [
  { id: 'brief', type: 'user-text', text: 'Uma app para o ginásio marcar aulas, com lista de espera.', at: AT },
  { id: 'a1', type: 'assistant-text', markdown: 'Que forma tem a app?', at: AT },
  {
    id: 'q1',
    type: 'question',
    questions: [{ question: 'Que forma tem?', header: 'Forma', multiSelect: false, options: [{ label: 'Web', description: '' }] }],
    answers: { 'Que forma tem?': 'Web' },
    at: AT,
  },
  { id: 'a2', type: 'assistant-text', markdown: 'Percebi: reservas com lista de espera. **Falta decidir quem gere as aulas.**', at: AT },
];
const sent = [];

const json = (value) => Buffer.from(JSON.stringify(value)).toString('base64');
page.on('Fetch.requestPaused', ({ requestId, request }) => {
  const url = new URL(request.url);
  const fulfill = (body, responseCode = 200) =>
    page.send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: json(body) });
  const body = () => JSON.parse(request.postData ?? '{}');
  if (url.pathname === '/api/creations/current') return void fulfill(current);
  if (url.pathname === '/api/creations' && request.method === 'POST') {
    sent.push(['start', body()]);
    view = { id: ID, purpose: 'create', status: 'working', terminalId: ID, createdAt: AT, mode: 'ask', remote: false, display: null, pending: null, result: null, error: null };
    current = view;
    return void fulfill(view);
  }
  if (url.pathname === `/api/guided/${ID}` && request.method === 'GET') return void fulfill(view);
  if (url.pathname === `/api/guided/${ID}/feed`) {
    const after = Number(url.searchParams.get('after') ?? 0);
    return void fulfill({ entries: entries.slice(Math.max(0, Math.min(after, entries.length) - 1)), cursor: String(entries.length) });
  }
  if (url.pathname === `/api/guided/${ID}/answer`) {
    sent.push(['answer', body()]);
    view = { ...view, status: 'working', pending: null };
    return void fulfill({});
  }
  if (url.pathname === `/api/guided/${ID}/permission`) {
    sent.push(['permission', body()]);
    view = { ...view, status: 'working', pending: null };
    return void fulfill({});
  }
  return void page.send('Fetch.continueRequest', { requestId });
});

const bodyText = `document.body.innerText`;
const shot = async (name) => {
  await sleep(700); // let the entry animations finish
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
};
const set = async (over, settle = 2500) => {
  view = { ...view, ...over };
  current = view;
  await sleep(settle); // the page polls every 1.5 s
};
const option = (n) => `document.querySelectorAll('[data-question-variant="focus"] .option-card')[${n}]`;
const keyDigit = (d) => page.key(`Digit${d}`, String(d), 0, 48 + d);

try {
  check('login', await login(page, instance));
  await page.send('Fetch.enable', {
    patterns: [
      { urlPattern: '*/api/creations*', requestStage: 'Request' },
      { urlPattern: `*/api/guided/${ID}*`, requestStage: 'Request' },
    ],
  });

  // 1. The start screen.
  await page.navigate(`${instance.base}/new-project`);
  check('start: "Conta-me a ideia."', await page.waitFor(`${bodyText}.includes('Conta-me a ideia.')`, 8000));
  check('start: no /create nor Workflow in the copy', await page.evaluate(`!${bodyText}.includes('/create') && !${bodyText}.includes('Workflow')`));
  check('start: the hints and Ctrl+Enter', await page.evaluate(`${bodyText}.includes('O resto, pergunto eu.') && ${bodyText}.includes('ou Ctrl+Enter')`));
  check('start: the field has focus', await page.evaluate(`document.activeElement?.id === 'new-project-description'`));
  const lit = `getComputedStyle(document.querySelector('.idea-input')).borderBottomColor === 'rgb(168, 143, 255)'`;
  check('start: the field lights its line in the accent while focused', await page.waitFor(lit, 2000), await page.evaluate(`getComputedStyle(document.querySelector('.idea-input')).borderBottomColor`));
  // The animation of the first step: shapes over the question; on a click they fall into the field's line; writing
  // lifts them again and builds a window, piece by piece.
  const canvas = `document.querySelector('[data-idea-animation]')`;
  const state = `${canvas}?.dataset.ideaAnimation`;
  // How many lit canvas pixels: over the question, and on the field's line.
  const lights = () => page.evaluate(`(() => {
    const c = ${canvas}, o = c.getBoundingClientRect(), k = c.width / o.width, x = c.getContext('2d');
    const line = document.querySelector('.idea-input').getBoundingClientRect(), h2 = document.querySelector('[data-start-form] h2').getBoundingClientRect();
    const count = (l, t, w, h) => { const d = x.getImageData(l * k, t * k, w * k, h * k).data; let n = 0, sum = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 110) n++; sum = (sum + i * d[i]) % 1e9; } return { n, sum }; };
    const soft = (l, t, w, h) => { const d = x.getImageData(l * k, t * k, w * k, h * k).data; let sum = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 90) sum += d[i]; return Math.round(sum / 1000); };
    return { glow: soft(o.width / 2 - 250, 40, 500, h2.top - o.top - 100), above: count(0, 0, o.width, h2.top - o.top - 40), line: count(line.left - o.left, line.bottom - o.top - 12, line.width, 16) };
  })()`);
  check('animation: idle while the field is empty, although it has focus', await page.waitFor(`${state} === 'idle'`, 3000));
  // Windows at 125%: the page's height is not a whole number of device pixels, and nothing may pile up on the last row.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 730, deviceScaleFactor: 1.25, mobile: false });
  await page.navigate(`${instance.base}/new-project`);
  await page.waitFor(`!!${canvas}`);
  await sleep(6000);
  const edge = await page.evaluate(`(() => { const c = ${canvas}, h = c.getBoundingClientRect().height * devicePixelRatio, d = c.getContext('2d').getImageData(0, c.height - 1, c.width, 1).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return { lit: n, of: c.width, h }; })()`);
  check('animation: at 125% no line of light piles up at the bottom', edge.h % 1 !== 0 && edge.lit < edge.of * 0.02, JSON.stringify(edge));
  await page.send('Emulation.clearDeviceMetricsOverride');
  // Opening the page: the dots come from all of it, not from a block in the middle. Counted per fifth of the width.
  await page.navigate(`${instance.base}/new-project`);
  await page.waitFor(`!!${canvas}`);
  await sleep(450);
  const spread = await page.evaluate(`(() => {
    const c = ${canvas}, x = c.getContext('2d'), W = c.width, H = c.height, n = (l, t, w, h) => { const d = x.getImageData(l, t, w, h).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 80) k++; return k; };
    return { columns: [0, 1, 2, 3, 4].map((i) => n(W * i / 5, 0, W / 5, H)), rows: [0, 1, 2].map((i) => n(0, H * i / 3, W, H / 3)) };
  })()`);
  await page.send('Page.captureScreenshot', { format: 'png' }).then(({ data }) => writeFileSync(join(shots, 'd-1-open.png'), Buffer.from(data, 'base64')));
  check('animation: on opening, the dots are spread over the whole page', [spread.columns, spread.rows].every((l) => Math.min(...l) > 20 && Math.max(...l) < Math.min(...l) * 2), JSON.stringify(spread));
  check('animation: behind the content, no pointer events, hidden from readers', await page.evaluate(`(() => { const s = getComputedStyle(${canvas}); return s.pointerEvents === 'none' && s.zIndex === '-10' && ${canvas}.getAttribute('aria-hidden') === 'true'; })()`));
  check('animation: covers the page and adds no scroll', await page.evaluate(`(() => { const m = document.querySelector('main'), r = ${canvas}.getBoundingClientRect(); return Math.abs(r.width - m.clientWidth) < 2 && Math.abs(r.height - m.clientHeight) < 2 && m.scrollHeight <= m.clientHeight; })()`), await page.evaluate(`(() => { const m = document.querySelector('main'); return m.scrollHeight + ' in ' + m.clientHeight; })()`));
  // The empty field writes examples of different themes by itself.
  const hint = `document.querySelector('#new-project-description').placeholder`;
  const themes = ['marcar aulas no ginásio', 'gerir as encomendas da loja'];
  check('examples: the field writes one', await page.waitFor(`${hint} === 'Uma app para ${themes[0]}'`, 6000), await page.evaluate(hint));
  check('examples: … and then another theme', await page.waitFor(`${hint} === 'Uma app para ${themes[1]}'`, 9000), await page.evaluate(hint));
  await page.waitFor(`!!${canvas}`);
  for (const [i, name] of ['bulb', 'window', 'phone'].entries()) {
    await sleep(i === 0 ? 2600 : 5500);
    await shot(`d-1-start-${name}`);
  }
  const shape = await lights();
  await sleep(300);
  check('animation: a shape over the question, moving', shape.above.n > 1500 && (await lights()).above.sum !== shape.above.sum, JSON.stringify(shape));
  const spot = JSON.parse(await page.evaluate(`(() => { const r = document.querySelector('#new-project-description').getBoundingClientRect(); return JSON.stringify({ x: r.left + 200, y: r.top + 30 }); })()`));
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...spot, button: 'left', clickCount: 1 });
  check('animation: a click on the field starts the writing state', await page.waitFor(`${state} === 'writing'`, 2000));
  // Mid-fall: full-brightness pixels inside the text box.
  const boxed = () => page.evaluate(`(() => { const c = ${canvas}, o = c.getBoundingClientRect(), k = c.width / o.width, r = document.querySelector('#new-project-description').getBoundingClientRect(); const d = c.getContext('2d').getImageData((r.left - o.left) * k, (r.top - o.top) * k, r.width * k, (r.height - 14) * k).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 180) n++; return n; })()`);
  let bright = 0;
  for (let i = 0; i < 16; i++) {
    bright = Math.max(bright, await boxed());
    await sleep(60);
  }
  await page.send('Page.captureScreenshot', { format: 'png' }).then(({ data }) => writeFileSync(join(shots, 'd-1-write-falling.png'), Buffer.from(data, 'base64')));
  await sleep(700);
  await sleep(1200);
  const fallen = await lights();
  check('animation: the dots keep their brightness behind the text', bright > 60, String(bright));
  check('animation: … the shape has fallen into the line', fallen.above.n < shape.above.n * 0.1 && fallen.line.n > shape.line.n + 300, JSON.stringify({ shape, fallen }));
  await shot('d-1-write-line');
  const words = 'Uma app para o ginásio marcar aulas, com lista de espera. ';
  await page.type('#new-project-description', words);
  await sleep(1600);
  const some = await lights();
  await shot('d-1-write-some');
  await page.type('#new-project-description', words + words);
  await sleep(1600);
  const whole = await lights();
  const typed = await page.evaluate(hint);
  await shot('d-1-write-whole');
  // The field grows line by line. A resize wipes a canvas, and it comes after the frame's drawing: what a second observer
  // sees right after the app's own is what reaches the screen.
  await page.evaluate(`(() => {
    const c = ${canvas}, h2 = document.querySelector('[data-start-form] h2');
    const lit = () => { const k = c.width / c.getBoundingClientRect().width, d = c.getContext('2d').getImageData(0, 0, c.width, (h2.getBoundingClientRect().top - c.getBoundingClientRect().top - 40) * k).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 110) n++; return n; };
    window.__grow = { start: { n: lit(), x: h2.getBoundingClientRect().left, w: c.width, h: c.height }, frames: [] };
    const seen = () => window.__grow.frames.push({ n: lit(), x: h2.getBoundingClientRect().left, w: c.width, h: c.height });
    window.__growObserver = new ResizeObserver(seen);
    window.__growObserver.observe(c);
    const each = () => { if (!window.__grow.done) { seen(); requestAnimationFrame(each); } };
    requestAnimationFrame(each);
  })()`);
  // The same reading with the field still: Chrome draws a canvas that is read every frame a little differently.
  await sleep(700);
  const steady = await page.evaluate(`(() => { const g = window.__grow, ns = g.frames.map((f) => f.n); g.frames.length = 0; return { first: ns[0], least: Math.min(...ns), last: ns.at(-1), count: ns.length }; })()`);
  for (let i = 0; i < 4; i++) {
    await page.type('#new-project-description', words + words);
    await sleep(350);
  }
  await shot('d-1-write-grown');
  const grow = await page.evaluate(`(() => { const g = window.__grow; g.done = true; window.__growObserver.disconnect(); return { start: g.start, end: g.frames.at(-1), least: Math.min(...g.frames.map((f) => f.n)), xs: [...new Set(g.frames.map((f) => Math.round(f.x)))], ws: [...new Set(g.frames.map((f) => f.w))], count: g.frames.length }; })()`);
  check('animation: the field grew, and the page with it', grow.end.h > grow.start.h + 40, JSON.stringify(grow));
  check('animation: … the window never blinks nor rebuilds', grow.least > steady.least * 0.95, JSON.stringify({ least: grow.least, steady }));
  check('animation: … and nothing shifts sideways when the scrollbar appears', grow.xs.length === 1 && grow.ws.length === 1, JSON.stringify([grow.xs, grow.ws]));
  check('animation: writing builds the window, piece by piece', some.above.n > fallen.above.n + 300 && whole.above.n > some.above.n + 300, JSON.stringify([fallen.above.n, some.above.n, whole.above.n]));
  check('animation: … with the particles of the line', whole.line.n < fallen.line.n, JSON.stringify([fallen.line.n, whole.line.n]));
  await page.key('a', 'KeyA', 2, 65);
  await page.key('Backspace', 'Backspace', 0, 8);
  await page.waitFor(`document.querySelector('#new-project-description').value === ''`, 2000);
  await sleep(1600);
  const erased = await lights();
  check('animation: erasing sends them back to the line', erased.above.n < whole.above.n * 0.15 && (await page.evaluate(state)) === 'writing', JSON.stringify(erased));
  check('examples: they stop while there is text', typed === 'Uma app para…', typed);
  await page.evaluate(`document.activeElement.blur()`);
  await sleep(250);
  const leaving = await lights();
  await shot('d-1-write-back');
  await sleep(2200);
  const back = await lights();
  check('animation: the light comes with the dots, not before them', leaving.glow < erased.glow + (back.glow - erased.glow) * 0.15 && back.glow > erased.glow * 1.5, JSON.stringify([erased.glow, leaving.glow, back.glow]));
  check('animation: leaving the empty field goes back to the shapes', await page.waitFor(`${state} === 'idle'`, 2000));
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(500);
  const stillShape = await lights();
  await sleep(500);
  check('animation: reduced motion shows a shape, still', stillShape.above.n > 1500 && (await lights()).above.sum === stillShape.above.sum, JSON.stringify(stillShape));
  await page.send('Emulation.setEmulatedMedia', { features: [] });
  await page.evaluate(`document.querySelector('#new-project-description').focus()`);
  await page.key('Enter', 'Enter', 2, 13);
  check('start: Ctrl+Enter empty shows the error, sends nothing', (await page.waitFor(`${bodyText}.includes('Descreve a app que queres criar.')`)) && sent.length === 0);
  await page.type('#new-project-description', 'Uma app para o ginásio marcar aulas, com lista de espera.');
  await shot('d-1-start-typed');
  await page.key('Enter', 'Enter', 2, 13);
  check('start: Ctrl+Enter starts the creation', await page.waitFor(`${bodyText}.includes('A criar o projeto')`, 6000), JSON.stringify(sent));
  check('start: with the description', sent[0]?.[0] === 'start' && sent[0][1].description.startsWith('Uma app para o ginásio'));

  check('animation: gone after starting', await page.waitFor(`!${canvas}`, 3000));

  // 2. Working: the breathing dot, the progress, the timeline.
  check('working: the breathing card', await page.waitFor(`!!document.querySelector('[data-focus-working] .focus-breathe')`, 6000));
  check('working: the timeline has the request and the answered question', await page.waitFor(`document.querySelectorAll('[data-timeline-step]').length === 2 && document.querySelector('[data-timeline-step="q1"]').textContent.includes('Forma') && document.querySelector('[data-timeline-step="q1"]').textContent.includes('Web')`));
  check('working: the current step says so', await page.evaluate(`document.querySelector('[data-timeline-current]').textContent.includes('A trabalhar')`));
  check('working: what the Claude just said, without the whole conversation', await page.evaluate(`document.querySelector('[data-focus-said]').textContent.includes('Falta decidir quem gere as aulas.') && !document.querySelector('[role="log"]')`));
  check('working: the progress moved with the answer (20%)', await page.evaluate(`document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') === '20'`));
  await shot('d-2-working');

  // 3. The question alone.
  await set({ status: 'question', pending: QUESTION });
  check('question: the focus card, numbered "03 · Papéis"', await page.waitFor(`!!document.querySelector('[data-question-variant="focus"]') && document.querySelector('[data-question-variant="focus"]').textContent.includes('03 · Papéis')`));
  check('question: it slides in', await page.evaluate(`getComputedStyle(document.querySelector('[data-focus-panel="question"]')).animationName === 'wfa-focus-in'`));
  check('question: keys 1, 2, 3 (Outro) on the options', await page.evaluate(`[...document.querySelectorAll('.option-key')].map((k) => k.textContent).join() === '1,2,3'`));
  check('question: the hint names the keys', await page.evaluate(`${bodyText}.includes('Teclas 1–3 escolhem, Enter responde.')`));
  check('question: the current step is the question', await page.evaluate(`document.querySelector('[data-timeline-current]').textContent.includes('Papéis')`));
  await page.evaluate(`document.activeElement?.blur()`);
  await keyDigit(2);
  check('question: 2 picks the second', await page.waitFor(`${option(1)}.classList.contains('is-selected') && !${option(0)}.classList.contains('is-selected')`));
  await keyDigit(1);
  check('question: 1 picks the first', await page.waitFor(`${option(0)}.classList.contains('is-selected')`));
  await shot('d-3-question');
  await keyDigit(3);
  check('question: 3 opens "Outro"', await page.waitFor(`!!document.querySelector('[data-question-variant="focus"] textarea')`));
  await page.evaluate(`document.querySelector('[data-question-variant="focus"] textarea').focus()`);
  await keyDigit(1);
  await sleep(200);
  check('question: a digit typed in "Outro" picks nothing', await page.evaluate(`!${option(0)}.classList.contains('is-selected')`));
  await page.evaluate(`document.activeElement?.blur()`);
  await keyDigit(1);
  await page.waitFor(`${option(0)}.classList.contains('is-selected')`);
  await page.key('Enter', 'Enter', 0, 13);
  check('question: Enter answers with the label as it came', await (async () => { for (let i = 0; i < 30 && !sent.some((s) => s[0] === 'answer'); i++) await sleep(100); const a = sent.find((s) => s[0] === 'answer'); return a?.[1].requestId === 'q-roles' && a[1].answers['Quem cria e edita as aulas?'] === 'Só o administrador (Recomendado)'; })(), JSON.stringify(sent));

  // 4. The permission.
  await set({ status: 'permission', pending: { requestId: 'p-mkdir', type: 'permission', tool: 'Bash', summary: 'mkdir C:\\projetos\\GinasioAulas' } });
  check('permission: the card, sliding in', await page.waitFor(`!!document.querySelector('[data-focus-panel="permission"] [aria-label="Pedido de permissão"]')`));
  await shot('d-4-permission');
  await page.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Permitir').click()`);
  check('permission: Permitir sends allow', await (async () => { for (let i = 0; i < 30 && !sent.some((s) => s[0] === 'permission'); i++) await sleep(100); return sent.find((s) => s[0] === 'permission')?.[1].decision === 'allow'; })());

  // 5. Waiting for text: the reply box.
  await set({ status: 'waiting-text', pending: null });
  check('waiting-text: the reply box', await page.waitFor(`!!document.querySelector('[data-reply-dock] textarea')`));

  // 6. Done.
  await set({ status: 'done', result: { version: 1, status: 'done', projectPath: 'C:\\projetos\\GinasioAulas', projectName: 'GinasioAulas', summary: 'Backend e frontend com reservas e lista de espera.', openDecisions: ['Fornecedor de SMS'], nextStep: 'implementar a primeira tarefa', error: null } });
  check('done: PRONTO and the name in large type', await page.waitFor(`!!document.querySelector('[data-created]') && ${bodyText}.includes('PRONTO') && ${bodyText}.includes('GinasioAulas')`));
  check('done: the check draws itself', await page.evaluate(`getComputedStyle(document.querySelector('.focus-check')).animationName === 'wfa-draw'`));
  check('done: open decisions, next step, Abrir projeto and Fechar', await page.evaluate(`${bodyText}.includes('Fornecedor de SMS') && ${bodyText}.includes('implementar a primeira tarefa') && [...document.querySelectorAll('[data-created] button')].map((b) => b.textContent.trim()).join() === 'Abrir projeto,Fechar'`));
  check('done: the progress is full, the timeline ends in "Projeto criado"', await page.evaluate(`document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') === '100' && document.querySelector('[data-timeline-current]').textContent.includes('Projeto criado')`));
  await shot('d-5-done');

  // 7. Reduced motion: nothing slides or breathes.
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const reduced = await page.evaluate(`parseFloat(getComputedStyle(document.querySelector('.focus-check')).animationDuration) < 0.01`);
  check('reduced motion: the animations collapse', reduced);

  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
process.exit(finish());
