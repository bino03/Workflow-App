// The design preview in the Library (ADR 0040): the Designs tab shows a colour strip per design, the drawer of a
// design shows the mini-screen painted with its tokens + the palette (missing tokens marked "não definido"), the
// design's Google font is loaded, and a design without tokens.md says there is no preview. The API is read back too.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/library-theme-preview.mjs [run dir] [screenshot.png]
//   node scripts/verify/instance.mjs stop --clean
import { writeFileSync } from 'node:fs';
import { checker, login, openBrowser, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2] || undefined);
const shot = process.argv[3];
const { check, finish } = checker();
const page = await openBrowser();

const drawer = `document.querySelector('.ant-drawer-open')`;
const rowOf = (id) => `[...document.querySelectorAll('.ant-table-row')].find((r) => r.textContent.includes(${JSON.stringify(id)}))`;
const openDesign = async (id) => {
  await page.evaluate(`${rowOf(id)}.click()`);
  return page.waitFor(`!!${drawer} && ${drawer}.textContent.includes(${JSON.stringify(id)})`, 4000);
};
const closeDrawer = async () => {
  await page.evaluate(`${drawer}.querySelector('.ant-drawer-close').click()`);
  await page.waitFor(`!${drawer}`, 3000);
};
const capture = async (suffix) => {
  if (!shot) return;
  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(shot.replace(/\.png$/, `-${suffix}.png`), Buffer.from(data, 'base64'));
};

try {
  check('login', await login(page, instance));

  const { status, body } = await page.api('GET', '/library/themes');
  const byId = Object.fromEntries((body?.entries ?? []).map((t) => [t.id, t]));
  check('API: 200 with the three seeded designs', status === 200 && ['industry', 'noite', 'sem-tokens'].every((id) => id in byId), JSON.stringify(Object.keys(byId)));
  check('API: Industry tokens read off-template (prefix, accent, mirror semantics)', byId.industry?.tokens?.prefix === 'ind' && byId.industry.tokens.base.accent === '#5980a6' && byId.industry.tokens.semantic.error === '#b53333');
  check('API: the incomplete one has nulls, never derived', byId.noite?.tokens?.base.text2 === null && byId.noite.tokens.neutral.every((v) => v === null));
  check('API: no tokens.md → tokens null, still listed', byId['sem-tokens']?.tokens === null);
  check('API: no design invalid because of tokens', (body?.invalid ?? []).length === 0, JSON.stringify(body?.invalid));

  await page.evaluate(`document.querySelector('nav[aria-label="Navegação principal"] a[href="/library"]').click()`);
  await page.waitFor(`location.pathname === '/library'`);
  const designsTab = `[...document.querySelectorAll('.ant-tabs-tab-btn')].find((t) => t.textContent.includes('Designs'))`;
  await page.waitFor(`!!${designsTab}`, 5000);
  await page.evaluate(`${designsTab}.click()`);
  check('the Designs tab lists the designs', await page.waitFor(`!!${rowOf('industry')} && !!${rowOf('noite')}`, 4000));

  const strip = await page.evaluate(`[...${rowOf('industry')}.querySelectorAll('[data-theme-swatches] > span')].map((s) => getComputedStyle(s).backgroundColor)`);
  check('the Industry row has a 5-colour strip with its background and accent', strip?.length === 5 && strip[0] === 'rgb(242, 242, 243)' && strip[3] === 'rgb(89, 128, 166)', JSON.stringify(strip));
  check('a design without tokens shows "—" instead of a strip', await page.evaluate(`!${rowOf('sem-tokens')}.querySelector('[data-theme-swatches]')`));

  check('opening Industry shows its drawer', await openDesign('industry'));
  check('the drawer has the preview', await page.waitFor(`!!${drawer}.querySelector('[data-theme-preview] [data-mini-screen]')`, 3000));
  const mini = await page.evaluate(`(() => { const m = ${drawer}.querySelector('[data-mini-screen]'); const s = getComputedStyle(m);
    const button = [...m.querySelectorAll('span')].find((e) => e.textContent.trim() === 'Nova'); const b = getComputedStyle(button);
    return { bg: s.backgroundColor, radius: s.borderTopLeftRadius, button: b.backgroundColor, font: s.fontFamily }; })()`);
  check('the mini-screen is painted with the design (bg, square corners, accent button, Barlow)',
    mini.bg === 'rgb(242, 242, 243)' && mini.radius === '0px' && mini.button === 'rgb(89, 128, 166)' && mini.font.includes('Barlow'), JSON.stringify(mini));
  check('the design font stylesheet is loaded from Google Fonts', await page.waitFor(`[...document.querySelectorAll('link[data-design-font]')].some((l) => l.href.startsWith('https://fonts.googleapis.com/css2?family=Barlow'))`, 3000));
  const fontReady = await page.waitFor(`document.fonts.check('16px "Barlow Condensed"')`, 6000);
  check('Barlow Condensed is actually available', fontReady);
  const missing = await page.evaluate(`[...${drawer}.querySelectorAll('[data-swatch][data-defined="false"]')].map((s) => s.dataset.swatch)`);
  check('missing Industry tokens are marked (Texto 2, Info), defined ones are not', missing.includes('Texto 2') && missing.includes('Info') && !missing.includes('Acento') && !missing.includes('Erro'), JSON.stringify(missing));
  check('the app frame is untouched (the design CSS is never injected)', await page.evaluate(`getComputedStyle(document.body).fontFamily.includes('Geist')`));
  await sleep(800);
  await capture('industry');
  await closeDrawer();

  check('opening Noite shows its drawer', await openDesign('noite'));
  const noite = await page.evaluate(`(() => { const m = ${drawer}.querySelector('[data-mini-screen]'); return { bg: getComputedStyle(m).backgroundColor, radius: getComputedStyle(m).borderTopLeftRadius,
    undefinedSteps: ${drawer}.querySelectorAll('[data-swatch][data-defined="false"]').length }; })()`);
  check('Noite: dark background and its own 10px radius', noite.bg === 'rgb(16, 21, 34)' && noite.radius === '10px', JSON.stringify(noite));
  check('Noite: the 18 scale steps and the rest show "não definido"', noite.undefinedSteps >= 18 + 4, String(noite.undefinedSteps));
  await sleep(800);
  await capture('noite');
  await closeDrawer();

  check('opening Sem tokens shows its drawer', await openDesign('sem-tokens'));
  check('it says there is no preview', await page.waitFor(`!!${drawer}.querySelector('[data-theme-no-tokens]') && !${drawer}.querySelector('[data-theme-preview]')`, 3000));
  await closeDrawer();

  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, String(error?.stack ?? error));
} finally {
  await page.close();
  finish();
}
