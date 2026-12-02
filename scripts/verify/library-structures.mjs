// Biblioteca → Designs → "Identidades | Estruturas" and the guided "Ver desenhadas" (ADR 0043).
//
// Part 1, on a throwaway instance reading the real Workflow (read-only): the switch, the catalog's parts in /create
// order with every option drawn in a sandboxed iframe, the isolation itself (no script runs inside, nothing loads
// from the network), search and maturity, the drawer, and back to Identidades.
// Part 2, on /_guided (dev only): the Navegação question gets a "Ver desenhadas" link; the drawer shows that part's
// options, the offered ones first. The page's /api/library/structures is answered with part 1's real catalog.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh --workflow <the real Workflow>
//   (cd frontend && npx vite --port 7499)        ← in the background; 7401 is the owner's
//   node scripts/verify/library-structures.mjs [run dir] [--preview http://localhost:7499]
//   node scripts/verify/instance.mjs stop --clean
import { checker, login, openBrowser, readInstance, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const previewAt = args.indexOf('--preview');
const previewBase = previewAt >= 0 ? args[previewAt + 1] : 'http://localhost:7499';
const runDir = args.find((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--preview');
const instance = readInstance(runDir);
const { check, finish } = checker();
const page = await openBrowser({ width: 1440, height: 900 });
const q = (value) => JSON.stringify(value);

const chip = (label) => `[...document.querySelectorAll('[data-design-part] button')].find((b) => b.textContent.startsWith(${q(label)}))`;
const frames = `[...document.querySelectorAll('[data-structure-grid] iframe')]`;
const drawer = `document.querySelector('.ant-drawer-open')`;

async function clickTab(label) {
  await page.evaluate(`[...document.querySelectorAll('.ant-tabs-tab')].find((t) => t.textContent.startsWith(${q(label)})).click()`);
}
/** Every iframe measured (height set by the app), or false after the timeout. */
const allMeasured = (selector) => page.waitFor(`(() => { const f = ${selector}; return f.length > 0 && f.every((e) => e.style.height && parseFloat(e.style.height) > 40); })()`, 15000);

let catalog;
try {
  // ── Part 1: the Library ──────────────────────────────────────────────────────────────────────────────
  check('login', await login(page, instance));
  catalog = (await page.api('GET', '/library/structures')).body;
  const optionCount = catalog.entries.reduce((n, a) => n + a.options.length, 0);
  check('the real catalog reads with no invalid option', catalog.invalid.length === 0 && catalog.entries.length >= 7 && optionCount >= 19, `${catalog.entries.length} parts, ${optionCount} options, ${catalog.invalid.length} invalid`);

  await page.navigate(`${instance.base}/library`);
  await page.waitFor(`!!document.querySelector('.ant-tabs-tab')`);
  await clickTab('Designs');
  check('Designs opens on Identidades', await page.waitFor(`${chip('Identidades')}?.getAttribute('aria-pressed') === 'true'`));
  const themesCount = (await page.api('GET', '/library/themes')).body.entries.length;
  await page.waitFor(`document.querySelectorAll('[data-structure-card], .ant-table-row, [data-theme-card]').length > 0`);
  const tabCount = await page.evaluate(`[...document.querySelectorAll('.ant-tabs-tab')].find((t) => t.textContent.startsWith('Designs')).textContent.replace('Designs', '').trim()`);
  check('the Designs tab counts identities + structures', Number(tabCount) === themesCount + optionCount, `${tabCount} = ${themesCount} + ${optionCount}`);
  check('Identidades: the table/cards toggle is there', await page.evaluate(`!!document.querySelector('[aria-label="Vista dos designs"]')`));

  await page.evaluate(`${chip('Estruturas')}.click()`);
  check('Estruturas: the parts appear', await page.waitFor(`document.querySelectorAll('[data-structure-axis]').length === ${catalog.entries.length}`));
  const order = await page.evaluate(`[...document.querySelectorAll('[data-structure-axis]')].map((s) => s.dataset.structureAxis)`);
  check('the parts in /create order', q(order) === q(catalog.entries.map((a) => a.id)), order.join(', '));
  check('one card per option', (await page.evaluate(`document.querySelectorAll('[data-structure-card]').length`)) === optionCount);
  check('the view toggle is gone (only for Identidades)', await page.evaluate(`!document.querySelector('[aria-label="Vista dos designs"]')`));
  check('the footer counts parts and structures', await page.evaluate(`document.body.innerText.includes(${q(`${catalog.entries.length} partes · ${optionCount} estruturas`)})`));

  // The isolation (ADR 0043).
  check('every mockup measured to its content', await allMeasured(frames));
  const sandbox = await page.evaluate(`[...new Set(${frames}.map((f) => f.getAttribute('sandbox')))]`);
  check('every iframe: sandbox="allow-same-origin", never allow-scripts', q(sandbox) === q(['allow-same-origin']), q(sandbox));
  const phone = await page.evaluate(`(() => { const f = document.querySelector('[data-structure-card="navegacao/barra-inferior"] iframe'); return f ? { w: f.clientWidth, h: f.clientHeight } : null; })()`);
  check('the phone mockup is measured taller than wide', phone && phone.h > phone.w, q(phone));
  const inside = await page.evaluate(`(async () => {
    const doc = ${frames}[0].contentDocument;
    const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content ?? '';
    const s = doc.createElement('script'); s.textContent = 'parent.__mockupRan = true'; doc.body.append(s);
    const blocked = await new Promise((done) => {
      doc.addEventListener('securitypolicyviolation', () => done(true), { once: true });
      const img = doc.createElement('img'); img.src = 'https://example.com/x.png'; doc.body.append(img);
      setTimeout(() => done(false), 1500);
    });
    const scheme = doc.querySelector('meta[name="color-scheme"]')?.content;
    return { scheme, csp, ran: window.__mockupRan === true, blocked, mq: !!doc.querySelector('.mq'), styled: getComputedStyle(doc.querySelector('.mq')).borderRadius };
  })()`);
  check('the mockup draws with _maqueta.css', inside.mq && inside.styled === '6px', q(inside.styled));
  check('the mockup has the app\x27s color scheme (else an opaque white backdrop around the phone)', inside.scheme === 'dark', inside.scheme);
  check('a script inside the mockup never runs (no allow-scripts)', inside.ran === false);
  check("the mockup's CSP blocks the network", inside.csp.startsWith("default-src 'none'") && inside.blocked, inside.csp);
  check("the app's own styles do not reach the mockup", await page.evaluate(`getComputedStyle(${frames}[0].contentDocument.body).fontFamily !== getComputedStyle(document.body).fontFamily`));

  await page.type('input[aria-label="Pesquisar"]', 'Menu lateral');
  check('search: only the matching option and its part', await page.waitFor(`document.querySelectorAll('[data-structure-card]').length === 1 && !!document.querySelector('[data-structure-card="navegacao/lateral"]')`));
  await page.evaluate(`document.querySelector('[data-structure-card="navegacao/lateral"]').click()`);
  check('the drawer opens on the option', await page.waitFor(`${drawer}?.textContent.includes('Estrutura · Navegação')`));
  const sections = await page.evaluate(`(() => { const t = ${drawer}.innerText; return ['Menu lateral', 'Quando escolher', 'Quando não', 'Esboço na pergunta', 'No projeto', 'navegacao/lateral'].filter((s) => !t.includes(s)); })()`);
  check('drawer: mockup, lists, sketch, what the project gets, id', sections.length === 0 && (await allMeasured(`[...${drawer}.querySelectorAll('iframe')]`)), sections.join(', '));
  await page.key('Escape', 'Escape', 0, 27);
  check('Esc closes it', await page.waitFor(`!${drawer}`));

  await page.evaluate(`document.querySelector('input[aria-label="Pesquisar"]').closest('.ant-input-affix-wrapper').querySelector('.ant-input-clear-icon')?.click()`);
  await page.waitFor(`document.querySelectorAll('[data-structure-card]').length === ${optionCount}`);
  await page.evaluate(`[...document.querySelectorAll('[aria-label="Filtrar por maturidade"] button')].find((b) => b.textContent.includes('Rascunho')).click()`);
  const drafts = catalog.entries.flatMap((a) => a.options).filter((o) => o.maturity === 'draft').length;
  check('maturity filter: only the draft options', await page.waitFor(`document.querySelectorAll('[data-structure-card]').length === ${drafts}`), `${drafts} draft`);
  await page.evaluate(`document.querySelector('[aria-label="Filtrar por maturidade"] button').click()`);

  await page.evaluate(`${chip('Identidades')}.click()`);
  check('back to Identidades: the themes and the toggle', await page.waitFor(`!document.querySelector('[data-structure-grid]') && !!document.querySelector('[aria-label="Vista dos designs"]')`));

  // ── Part 2: /_guided ─────────────────────────────────────────────────────────────────────────────────
  const body = Buffer.from(JSON.stringify(catalog)).toString('base64');
  page.on('Fetch.requestPaused', ({ requestId, request }) => {
    if (new URL(request.url).pathname === '/api/library/structures') {
      return void page.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body });
    }
    return void page.send('Fetch.continueRequest', { requestId });
  });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/library/structures*', requestStage: 'Request' }] });
  await page.navigate(`${previewBase}/_guided`);
  const card = `[...document.querySelectorAll('section[aria-label="Pergunta do Claude"]')].find((s) => s.textContent.includes('Como se navega'))`;
  const link = `[...(${card}).querySelectorAll('button')].find((b) => b.textContent === 'Ver desenhadas')`;
  check('/_guided: "Ver desenhadas" on the Navegação question', await page.waitFor(`!!(${link})`));
  check('only there: the questions without sketches have no link', (await page.evaluate(`[...document.querySelectorAll('button')].filter((b) => b.textContent === 'Ver desenhadas').length`)) === 1);
  await page.evaluate(`(${link}).click()`);
  const guidedDrawerShown = `(document.querySelector('[data-structures-drawer="navegacao"]')?.getClientRects().length ?? 0) > 0`;
  check('the drawer opens on that part', await page.waitFor(guidedDrawerShown));
  const listed = await page.evaluate(`[...document.querySelectorAll('[data-structures-drawer="navegacao"] h3[id^="structure-"]')].map((h) => h.textContent)`);
  const expectedAll = catalog.entries.find((a) => a.id === 'navegacao').options.length;
  check('every option of the part, the two offered first', listed.length === expectedAll && listed.slice(0, 2).sort().join() === ['Barra no topo', 'Menu lateral'].join(), listed.join(', '));
  const outside = await page.evaluate(`[...document.querySelectorAll('[data-structures-drawer="navegacao"] section')].filter((s) => s.innerText.includes('Fora desta pergunta')).map((s) => s.querySelector('h3').textContent)`);
  check('the ones the question left out are marked', q(outside) === q(listed.slice(2)), outside.join(', '));
  check('each drawn and measured', await allMeasured(`[...document.querySelectorAll('[data-structures-drawer] iframe')]`));
  check('the question stays answerable beside it (no mask)', await page.evaluate(`!document.querySelector('.ant-drawer-mask')`));
  await page.key('Escape', 'Escape', 0, 27);
  check('Esc closes it', await page.waitFor(`!(${guidedDrawerShown})`));
  await sleep(200);

  const errors = page.errors.filter((e) => !/Failed to load resource|ERR_CONNECTION_REFUSED|Content Security Policy|example\.com/.test(e));
  check('no console errors', errors.length === 0, errors.join(' | '));
} finally {
  await page.close();
}
process.exit(finish());
