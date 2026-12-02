// The option sketch of a guided question (AskUserQuestion `preview`, as /create sends it for the interface
// structure): on /_guided (dev only), the "Navegação" card. The sketch follows the option under the mouse or the
// keyboard; without one, the chosen option; without a choice, the first option with a sketch. An option without a
// sketch ("Decidir depois") never blanks it. The sketch scrolls inside its own box, never widening the card.
//
//   (cd frontend && npx vite --port 7499)        ← in the background; 7401 is the owner's
//   node scripts/verify/guided-question-preview.mjs [--preview http://localhost:7499]
import { checker, openBrowser, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const previewAt = args.indexOf('--preview');
const base = previewAt >= 0 ? args[previewAt + 1] : 'http://localhost:7499';
const { check, finish } = checker();
const page = await openBrowser({ width: 1280, height: 900 });
const q = (value) => JSON.stringify(value);

const CARD = `[...document.querySelectorAll('section[aria-label="Pergunta do Claude"]')].find((s) => s.textContent.includes('Como se navega'))`;
const option = (label) => `[...(${CARD}).querySelectorAll('.option-card')].find((b) => b.textContent.includes(${q(label)}))`;
const sketch = () => page.evaluate(`(() => { const pre = (${CARD}).querySelector('pre.option-preview'); return pre ? { text: pre.textContent, caption: pre.parentElement.querySelector('figcaption').textContent } : null; })()`);

/** The fake feed on /_guided scrolls the window to its end after the load: wait until scrollY holds still. */
async function scrollSettled() {
  let last = -1;
  for (let still = 0; still < 4; ) {
    const now = await page.evaluate('scrollY');
    still = now === last ? still + 1 : 0;
    last = now;
    await sleep(250);
  }
}

async function mouseTo(expression) {
  await page.evaluate(`(${expression}).scrollIntoView({ block: 'center' })`);
  const box = await page.evaluate(`(() => { const r = (${expression}).getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; })()`);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
  return box;
}
async function click(expression) {
  const box = await mouseTo(expression);
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
}
const mouseAway = () => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

try {
  await page.navigate(`${base}/_guided`);
  check('the Navegação card is on /_guided', await page.waitFor(`!!(${CARD})`));
  await scrollSettled();
  await page.evaluate(`(${CARD}).scrollIntoView({ block: 'center' })`);

  let shown = await sketch();
  check('no choice, no focus: the first sketch (Menu lateral)', shown?.caption.includes('Menu lateral') && shown.text.includes('▸Encomen.'), shown?.caption);
  check('the caption drops the "(Recommended)" suffix', shown && !shown.caption.includes('Recommended'), shown?.caption);
  check('the other questions, without sketches, show none', (await page.evaluate(`document.querySelectorAll('pre.option-preview').length`)) === 1);

  await mouseTo(option('Barra no topo'));
  shown = await sketch();
  check('hover: the hovered option\'s sketch', shown?.caption.includes('Barra no topo') && shown.text.includes('Gestão  Encomendas  Clientes'), shown?.caption);

  await mouseAway();
  shown = await sketch();
  check('mouse away, nothing chosen: back to the first', shown?.caption.includes('Menu lateral'), shown?.caption);

  await click(option('Barra no topo'));
  await mouseAway();
  shown = await sketch();
  check('chosen, mouse away: the chosen option\'s sketch stays', shown?.caption.includes('Barra no topo'), shown?.caption);

  await mouseTo(option('Decidir depois'));
  shown = await sketch();
  check('hovering an option without a sketch keeps the chosen one', shown?.caption.includes('Barra no topo'), shown?.caption);
  await mouseAway();

  await page.evaluate(`(${option('Menu lateral')}).focus()`);
  shown = await sketch();
  check('keyboard focus: the focused option\'s sketch', shown?.caption.includes('Menu lateral'), shown?.caption);
  await page.evaluate(`document.activeElement.blur()`);
  shown = await sketch();
  check('blur: back to the chosen one', shown?.caption.includes('Barra no topo'), shown?.caption);

  const layout = await page.evaluate(`(() => {
    const card = (${CARD}).getBoundingClientRect(); const pre = (${CARD}).querySelector('pre.option-preview');
    const style = getComputedStyle(pre);
    return { inside: pre.getBoundingClientRect().right <= card.right + 0.5, whiteSpace: style.whiteSpace, mono: style.fontFamily, pageScroll: document.documentElement.scrollWidth <= innerWidth };
  })()`);
  check('the sketch stays inside the card, no page-wide horizontal scroll', layout.inside && layout.pageScroll, JSON.stringify(layout));
  check('monospaced, lines never wrapped', layout.whiteSpace === 'pre' && /mono/i.test(layout.mono), layout.mono);

  // Every line of a box sketch has the same number of columns, so all must end at the same pixel — also the lines
  // with ▸ and ◯, which Geist Mono lacks (another font's width, ◯ almost two columns, before the 1ch cells).
  for (const label of ['Menu lateral', 'Barra no topo']) {
    await mouseTo(option(label));
    const rights = await page.evaluate(`(() => {
      const pre = (${CARD}).querySelector('pre.option-preview'); const range = document.createRange(); range.selectNodeContents(pre);
      const lines = new Map();
      for (const r of range.getClientRects()) { if (r.width === 0) continue; const top = Math.round(r.top); lines.set(top, Math.max(lines.get(top) ?? 0, r.right)); }
      return [...lines.values()].map((x) => +x.toFixed(1));
    })()`);
    const spread = Math.max(...rights) - Math.min(...rights);
    check(`${label}: every line ends at the same pixel (box borders aligned)`, rights.length >= 7 && spread < 0.6, `${rights.length} lines, spread ${spread.toFixed(2)}px`);
  }
  await mouseAway();

  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.evaluate(`(${CARD}).scrollIntoView({ block: 'center' })`);
  const narrow = await page.evaluate(`(() => {
    const card = (${CARD}).getBoundingClientRect(); const pre = (${CARD}).querySelector('pre.option-preview');
    return { inside: pre.getBoundingClientRect().right <= card.right + 0.5, scrolls: pre.scrollWidth > pre.clientWidth, pageScroll: document.documentElement.scrollWidth <= innerWidth };
  })()`);
  check('on a phone: the sketch scrolls in its box, the page does not', narrow.inside && narrow.scrolls && narrow.pageScroll, JSON.stringify(narrow));
  await page.send('Emulation.clearDeviceMetricsOverride');

  await click(`[...(${CARD}).querySelectorAll('button')].find((b) => b.textContent.trim() === 'Responder')`);
  const action = await page.evaluate(`document.body.textContent.match(/answer-sketch [^\\n]*?\\}/)?.[0] ?? ''`);
  check('Responder sends the chosen label', action.includes('"Como se navega entre as secções da app?":"Barra no topo"'), action);

  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} finally {
  await page.close();
}
process.exit(finish());
