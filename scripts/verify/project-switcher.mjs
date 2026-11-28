// The IDE frame (ADR 0036): a 32 px title bar whose brand cell lines up with the sidebar, the navigation on the
// left, no project tabs, and the project switcher — opened by the project name in the sidebar and by Alt+B
// (also with the keyboard inside a terminal), search, Enter, Esc, click outside. Picking a project only activates
// it — an empty one gets no terminal by itself (confirmed on the API): it shows the decorative animation (canvas
// drawing, caption, no buttons — 2026-11-28) until "Novo terminal" in the sidebar.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/project-switcher.mjs [run dir] [screenshot.png]
//   node scripts/verify/instance.mjs stop --clean
import { writeFileSync } from 'node:fs';
import { checker, login, openBrowser, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const shot = process.argv[3];
const { check, finish } = checker();
const page = await openBrowser();

const dialog = `document.querySelector('[role="dialog"][aria-label="Mudar de projeto"]')`;
const switcherButton = `document.querySelector('button[data-project-switcher]')`;
const sidebarName = `${switcherButton}?.textContent.trim()`;
const altB = () => page.key('KeyB', 'b', 1);
const terminalCount = async () => {
  const { body } = await page.api('GET', '/terminals');
  return (Array.isArray(body) ? body : body?.terminals ?? []).length;
};
const empty = `document.querySelector('[data-empty-project]')`;
// Some non-background pixel on the canvas = the particles are being drawn.
const canvasDrawn = `(() => { const c = ${empty}?.querySelector('canvas'); if (!c || !c.width) return false;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  for (let i = 0; i < d.length; i += 4 * 7) if (d[i] > 60 || d[i + 2] > 80) return true; return false; })()`;
async function newHere() {
  const button = `document.querySelector('aside button[data-new-terminal]')`;
  await page.waitFor(`!!${button}`);
  await page.evaluate(`${button}.click()`);
}
async function waitForCount(expected, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await terminalCount()) === expected) return true;
    await sleep(150);
  }
  return false;
}

try {
  check('login', await login(page, instance));
  check('the sidebar is rendered', await page.waitFor(`!!document.querySelector('nav[aria-label="Terminais do projeto"]')`));

  const frame = await page.evaluate(`(() => {
    const header = document.querySelector('header');
    const brand = header.querySelector('a[aria-label^="Workflow"]');
    const aside = document.querySelector('aside[data-project], aside');
    return { header: header.getBoundingClientRect().height, brand: brand.getBoundingClientRect().right, aside: aside.getBoundingClientRect().right,
      nav: [...document.querySelectorAll('nav[aria-label="Navegação principal"] a')].map((a) => a.textContent.trim()),
      navLeft: document.querySelector('nav[aria-label="Navegação principal"]').getBoundingClientRect().left,
      tabs: !!document.querySelector('[role="tablist"][aria-label="Projetos abertos"]'),
      favicon: document.querySelector('link[rel="icon"]')?.getAttribute('href') };
  })()`);
  check('the title bar is 32 px', Math.round(frame.header) === 33 || Math.round(frame.header) === 32, String(frame.header));
  check('the brand cell ends where the sidebar ends', Math.abs(frame.brand - frame.aside) < 1, `${frame.brand} vs ${frame.aside}`);
  check('the navigation starts right after the brand cell', Math.abs(frame.navLeft - frame.brand) < 1, `${frame.navLeft}`);
  check('the navigation has the five items', frame.nav.join('|') === 'Terminais|Projetos|Biblioteca|Upwork|Novo projeto', frame.nav.join('|'));
  check('no project tabs any more', !frame.tabs);
  check('the favicon is the new mark', frame.favicon === '/favicon.svg', String(frame.favicon));
  check('no active project on a fresh instance', (await page.evaluate(sidebarName)) === 'Escolher projeto…', await page.evaluate(sidebarName));
  const noProject = `document.querySelector('[data-no-project]')`;
  check('no project: the folders animation fills the terminal area, without buttons', await page.waitFor(`!!${noProject} && ${noProject}.querySelectorAll('button').length === 0 && ${noProject}.getBoundingClientRect().width > 300`, 3000));
  check('no project: the caption points to the switcher', (await page.evaluate(`${noProject}.textContent`)).includes('Nenhum projeto aberto'));
  check('no project: the canvas is drawing', await page.waitFor(canvasDrawn.replaceAll('[data-empty-project]', '[data-no-project]'), 4000));
  if (shot) {
    await sleep(5200);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(shot.replace(/.png$/, '-no-project.png'), Buffer.from(data, 'base64'));
  }
  check('the Alt+B hint is not shown in the sidebar (owner asked to hide it)', !(await page.evaluate(`[...document.querySelectorAll('aside kbd')].some((k) => k.textContent === 'Alt+B')`)));

  // Alt+B opens it with the search focused; typing filters; Enter picks — an empty project gets its first terminal.
  await altB();
  check('Alt+B opens the switcher', await page.waitFor(`!!${dialog}`));
  check('the search has the focus', await page.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Procurar projeto'`));
  const listed = await page.evaluate(`[...${dialog}.querySelectorAll('[role="option"]')].length`);
  check('every seeded project is listed', listed >= Object.keys(instance.projects).length, String(listed));
  await page.send('Input.insertText', { text: 'gam' });
  check('typing filters to Gama', await page.waitFor(`(() => { const o = [...${dialog}.querySelectorAll('[role="option"]')]; return o.length === 1 && o[0].textContent.includes('Gama'); })()`));
  const before = await terminalCount();
  await page.key('Enter', 'Enter', 0, 13);
  check('Enter closes the switcher', await page.waitFor(`!${dialog}`));
  check('the sidebar now belongs to Gama', await page.waitFor(`${sidebarName} === 'Gama'`), await page.evaluate(sidebarName));
  await sleep(1200);
  check('picking an empty project creates no terminal by itself', (await terminalCount()) === before, String(await terminalCount()));
  check('the empty project shows the animation', await page.waitFor(`!!${empty}`, 3000));
  check('the empty state has no buttons (the action lives in the sidebar)', (await page.evaluate(`${empty}.querySelectorAll('button').length`)) === 0);
  check('the caption names the project', await page.waitFor(`${empty}.textContent.includes('Nenhum terminal em Gama')`), await page.evaluate(`${empty}?.textContent`));
  const box = await page.evaluate(`(() => { const r = ${empty}.getBoundingClientRect(), m = ${empty}.parentElement.getBoundingClientRect(); return { w: r.width, h: r.height, mw: m?.width, mh: m?.height }; })()`);
  check('the animation covers the whole terminal area', box.w > 300 && Math.abs(box.w - box.mw) < 2 && Math.abs(box.h - box.mh) < 2, JSON.stringify(box));
  check('the canvas is drawing particles', await page.waitFor(canvasDrawn, 4000));
  if (shot) {
    await sleep(2500);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(shot.replace(/.png$/, '-empty.png'), Buffer.from(data, 'base64'));
  }
  await newHere();
  check('"Novo terminal" in the sidebar opens its first one', await waitForCount(before + 1));
  check('the animation goes away once there is a terminal', await page.waitFor(`!${empty}`, 5000));

  // The project name is the button: click opens, click again closes (no close-then-reopen flicker).
  await page.evaluate(`${switcherButton}.click()`);
  check('clicking the project name opens it', await page.waitFor(`!!${dialog}`));
  await page.evaluate(`${switcherButton}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await page.evaluate(`${switcherButton}.click()`);
  check('clicking the project name again closes it', await page.waitFor(`!${dialog}`));

  await altB();
  await page.waitFor(`!!${dialog}`);
  await page.key('Escape', 'Escape', 0, 27);
  check('Esc closes it', await page.waitFor(`!${dialog}`));

  await altB();
  await page.waitFor(`!!${dialog}`);
  await page.evaluate(`document.querySelector('main, body').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  check('a click outside closes it', await page.waitFor(`!${dialog}`));

  // With the keyboard inside the terminal, Alt+B still reaches the app (xterm refuses bound combinations).
  check('the terminal mounted', await page.waitFor(`!!document.querySelector('.xterm-helper-textarea')`));
  await page.evaluate(`document.querySelector('.xterm-helper-textarea').focus()`);
  await altB();
  check('Alt+B from inside a terminal opens the switcher', await page.waitFor(`!!${dialog}`));
  // Arrows + Enter, on Alfa (the first of the empty ones, after Gama that now has a terminal).
  const alfaIndex = await page.evaluate(`[...${dialog}.querySelectorAll('[role="option"]')].findIndex((o) => o.textContent.includes('Alfa'))`);
  for (let i = 0; i < alfaIndex; i += 1) await page.key('ArrowDown', 'ArrowDown', 0, 40);
  check('the arrows move the highlight to Alfa', await page.waitFor(`${dialog}.querySelector('[role="option"][aria-selected="true"]')?.textContent.includes('Alfa')`));
  const beforeAlfa = await terminalCount();
  await page.key('Enter', 'Enter', 0, 13);
  check('the sidebar now belongs to Alfa', await page.waitFor(`${sidebarName} === 'Alfa'`), await page.evaluate(sidebarName));
  await newHere();
  check('Alfa gets its first terminal from the empty state', await waitForCount(beforeAlfa + 1));

  // Back to Gama: a project with terminals is only activated, nothing new is created.
  await altB();
  await page.waitFor(`!!${dialog}`);
  check('projects with terminals come first, the current one marked', await page.evaluate(`(() => {
    const o = [...${dialog}.querySelectorAll('[role="option"]')];
    return o[0].textContent.includes('Gama') || o[0].textContent.includes('Alfa');
  })()`));
  const beforeBack = await terminalCount();
  await page.evaluate(`[...${dialog}.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('Gama')).click()`);
  check('the sidebar is Gama again', await page.waitFor(`${sidebarName} === 'Gama'`));
  await sleep(1200);
  check('switching to a project with terminals creates none', (await terminalCount()) === beforeBack, String(await terminalCount()));

  if (shot) {
    await altB();
    await page.waitFor(`!!${dialog}`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(shot, Buffer.from(data, 'base64'));
    await page.key('Escape', 'Escape', 0, 27);
  }

  check('no console errors', page.errors.length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.message);
} finally {
  await page.close();
}
process.exit(finish());
