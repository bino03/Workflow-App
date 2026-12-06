// The quota in the title bar, in the 5 styles of the 2026-12-06 canvas: two rings by default, the others chosen in
// Settings (localStorage, this browser). Hovering opens the details panel; each style has its own glance and panel.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/quota-styles.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, readInstance } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();
const shots = process.env.SHOTS_DIR;
if (shots) mkdirSync(shots, { recursive: true });

// 5 h at 42%, resetting in 2 h (60% of the window gone: under the pace); weekly at 81%, resetting in 3 days
// (57% gone: over the pace, full before the reset).
const inHours = (hours) => Math.floor(Date.now() / 1000 + hours * 3600);
writeFileSync(
  join(instance.dataDir, 'usage.json'),
  JSON.stringify({
    rate_limits: { five_hour: { used_percentage: 42, resets_at: inHours(2) }, seven_day: { used_percentage: 81, resets_at: inHours(72) } },
    fetchedAt: new Date().toISOString(),
  }),
);

const bar = `document.querySelector('[data-quota="titlebar"]')`;
const details = `document.querySelector('[data-quota-details]')`;

async function shot(name) {
  if (!shots) return;
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
}

async function hover(expression) {
  const box = await page.evaluate(`(() => { const r = (${expression}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
}
const leave = () => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800, y: 600 });

try {
  check('login', await login(page, instance));
  await page.navigate(`${instance.base}/terminals`);

  check('default style: two rings', await page.waitFor(`${bar}?.dataset.quotaStyle === 'rings'`, 8000));
  check('ring cells carry the values', await page.waitFor(`${bar}.querySelector('[data-quota-cell="fiveHour"]')?.dataset.pct === '42' && ${bar}.querySelector('[data-quota-cell="weekly"]')?.dataset.pct === '81'`, 8000));
  check('two rings drawn', (await page.evaluate(`${bar}.querySelectorAll('svg').length`)) === 2);
  check('weekly in amber', await page.evaluate(`[...${bar}.querySelectorAll('.text-warning')].some((s) => s.textContent === '81%')`));
  check('the bar fits the 32 px title bar', (await page.evaluate(`${bar}.getBoundingClientRect().height`)) <= 32);

  await hover(bar);
  check('hover opens the details', await page.waitFor(`${details}?.dataset.quotaDetails === 'rings' && ${details}.offsetParent !== null`, 3000));
  const ringsText = await page.evaluate(`${details}.innerText`);
  check('details: both windows, reset and remaining', /Sessão \(5 h\)/.test(ringsText) && /Semana/.test(ringsText) && /repõe às \d{2}:\d{2}/.test(ringsText) && /daqui a 1 h|daqui a 2 h/.test(ringsText) && /daqui a [23] d/.test(ringsText), ringsText.replace(/\n/g, ' | '));
  await shot('quota-rings');
  await leave();
  check('leaving closes it', await page.waitFor(`!${details} || ${details}.offsetParent === null`, 3000));

  // Settings: the section, one radio per style with its own preview.
  await page.navigate(`${instance.base}/settings`);
  check('settings section', await page.waitFor(`document.querySelectorAll('[data-quota-style-option]').length === 5`, 5000));
  check('rings checked by default', await page.evaluate(`document.querySelector('[data-quota-style-option="rings"]').getAttribute('aria-checked') === 'true'`));
  check('each option has a preview', await page.evaluate(`[...document.querySelectorAll('[data-quota-style-option]')].every((o) => o.querySelector('[data-quota-cell]'))`));
  await shot('quota-settings');

  const expected = {
    concentric: { glance: `${bar}.querySelectorAll('svg circle').length === 4`, text: [/dentro: a sessão/] },
    bars: { glance: `${bar}.querySelectorAll('[data-quota-cell]').length === 2`, text: [/do tempo passou/, /abaixo do ritmo/, /acima do ritmo/], extra: `${details}.querySelectorAll('[data-quota-tick]').length === 2` },
    gauge: { glance: `${bar}.querySelectorAll('svg path').length >= 4`, text: [/Semana: ao ritmo atual chega a 100%/], extra: `!!${details}.querySelector('[data-quota-projection]')` },
    pill: { glance: `${bar}.querySelectorAll('[data-quota-cell]').length === 1 && ${bar}.querySelector('[data-quota-cell]').dataset.quotaCell === 'weekly'`, text: [/mais perto do limite/] },
  };
  for (const [style, want] of Object.entries(expected)) {
    await page.evaluate(`document.querySelector('[data-quota-style-option="${style}"]').click()`);
    check(`${style}: chosen`, await page.waitFor(`document.querySelector('[data-quota-style-option="${style}"]').getAttribute('aria-checked') === 'true'`, 2000));
    await page.navigate(`${instance.base}/terminals`);
    check(`${style}: the title bar follows`, await page.waitFor(`${bar}?.dataset.quotaStyle === '${style}'`, 5000));
    check(`${style}: glance`, await page.waitFor(want.glance, 3000), await page.evaluate(`${bar}.innerText`));
    check(`${style}: fits 32 px`, (await page.evaluate(`${bar}.getBoundingClientRect().height`)) <= 32);
    await hover(bar);
    check(`${style}: hover opens its panel`, await page.waitFor(`${details}?.dataset.quotaDetails === '${style}' && ${details}.offsetParent !== null`, 3000));
    const body = await page.evaluate(`${details}.innerText`);
    for (const pattern of want.text) check(`${style}: panel says ${pattern}`, pattern.test(body), body.replace(/\n/g, ' | '));
    if (want.extra) check(`${style}: panel detail`, await page.evaluate(want.extra));
    await shot(`quota-${style}`);
    await leave();
    await page.waitFor(`!${details} || ${details}.offsetParent === null`, 3000);
    await page.navigate(`${instance.base}/settings`);
    await page.waitFor(`document.querySelectorAll('[data-quota-style-option]').length === 5`, 5000);
  }

  // The choice survives a reload and lives in localStorage.
  check('stored in localStorage', (await page.evaluate(`localStorage.getItem('workflow-app.quota-style')`)) === 'pill');
  await page.evaluate(`document.querySelector('[data-quota-style-option="rings"]').click()`);
  await page.navigate(`${instance.base}/terminals`);
  check('back to rings', await page.waitFor(`${bar}?.dataset.quotaStyle === 'rings'`, 5000));
  check('no page errors', page.errors.length === 0, page.errors.join(' | '));
} finally {
  await page.close();
}
finish();
