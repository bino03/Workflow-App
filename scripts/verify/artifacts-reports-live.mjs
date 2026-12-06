// Artefactos por projeto, Fase 3 live ("Aceite quando"): the owner's real Claude Code, in a normal terminal of a
// throwaway instance, writes artifacts/relatorio.md; the real hook leaves artifacts-touch.json and the row shows in
// Alfa's ARTEFACTOS without a reload. It opens formatted; a second edit shows the new version. Then the report is
// deleted from the app (ADR 0046) and the file is gone. Publishes nothing on claude.ai; spends a little quota.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh --workflow <Workflow> --real-claude
//   node scripts/verify/artifacts-reports-live.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();
const ALFA = instance.projects.Alfa;

const PROMPT =
  'Isto é um teste de verificação da Workflow App. Escreve um relatório curto em artifacts/relatorio.md (cria a pasta ' +
  'artifacts se não existir): um título "# Relatório de teste wfa" e dois pontos numa lista. Não faças mais nada e não ' +
  'leias outros ficheiros.';
const PROMPT_2 = 'Agora edita artifacts/relatorio.md e muda o título para "# Relatório de teste wfa v2". Não faças mais nada.';

const screen = (id) => `(document.querySelector('[data-terminal-pane="${id}"] .xterm-rows')?.innerText ?? '')`;
const ROW = `document.querySelector('[data-artifact-item="report:relatorio.md"]')`;
const TOGGLE = `document.querySelector('[data-artifacts-toggle]')`;
const DOT = `${TOGGLE}?.querySelector('[data-artifacts-unseen]')`;
const markdown = `document.querySelector('[data-artifact-markdown]')`;

async function focusTerminal(id) {
  await page.evaluate(`document.querySelector('[data-terminal-pane="${id}"] .xterm-helper-textarea').focus()`);
}

let documents = 0;
page.on('Network.requestWillBeSent', ({ type }) => {
  if (type === 'Document') documents++;
});

try {
  await page.send('Network.enable');
  check('login', await login(page, instance));
  const created = await page.api('POST', '/terminals', { cwd: ALFA, mode: 'new', label: 'Relatório ao vivo', cols: 120, rows: 36 });
  check('a real terminal in Alfa', created.status === 201, JSON.stringify(created.body).slice(0, 200));
  const id = created.body.id;
  await page.navigate(`${instance.base}/terminals`);
  check('open Alfa', await openProject(page, ALFA));
  await page.waitFor(`!!document.querySelector('[data-terminal-pane="${id}"] .xterm-rows')`, 15000);

  // The trust prompt of a new folder ("❯ No, exit" is the default: Down first), then the input box.
  const deadlineReady = Date.now() + 60_000;
  while (Date.now() < deadlineReady) {
    const text = await page.evaluate(screen(id));
    if (/Yes, I trust this folder/.test(text)) {
      await focusTerminal(id);
      if (/❯\s*No, exit/.test(text)) await page.key('ArrowDown', 'ArrowDown', 0, 40);
      await sleep(300);
      if (!/❯\s*Yes, I trust this folder/.test(await page.evaluate(screen(id)))) continue;
      await page.key('Enter', 'Enter', 0, 13);
      await sleep(1500);
      continue;
    }
    if (/\? for shortcuts|bypass|accept edits|>\s*$/m.test(text) || /╭|│ >/.test(text)) break;
    await sleep(500);
  }
  await sleep(1500);

  let approvals = 0;
  async function ask(prompt, done) {
    await focusTerminal(id);
    await page.send('Input.insertText', { text: prompt });
    await sleep(500);
    await page.key('Enter', 'Enter', 0, 13);
    const from = Date.now();
    while (Date.now() - from < 300_000) {
      if (typeof done === 'function' ? done() : await page.evaluate(done)) return Date.now() - from;
      const text = await page.evaluate(screen(id));
      if (/Do you want to|Queres|❯\s*1\.\s*Yes/.test(text)) {
        await focusTerminal(id);
        await page.key('Enter', 'Enter', 0, 13);
        approvals++;
        await sleep(1500);
        continue;
      }
      await sleep(400);
    }
    return null;
  }

  documents = 0;
  const shownIn = await ask(PROMPT, `${TOGGLE}?.textContent.trim() === '1' && !!${DOT}`);
  check('the report written by Claude reaches the artifacts button (1 + dot), no reload', shownIn !== null && documents === 0, `${approvals} approvals, ${shownIn === null ? '-' : Math.round(shownIn / 1000)} s after the prompt`);
  check('the file is in Alfa/artifacts/', existsSync(join(ALFA, 'artifacts', 'relatorio.md')));
  await page.evaluate(`${TOGGLE}.click()`);
  await page.waitFor(`!!${ROW}`, 5000);
  await page.evaluate(`${ROW}.click()`);
  check('it opens formatted', await page.waitFor(`${markdown}?.querySelector('h1')?.textContent === 'Relatório de teste wfa' && ${markdown}.querySelectorAll('li').length >= 2`, 5000));

  // To write to the Claude, back to the terminals (viewer → gallery → grid); the dot lights when the hook sees the edit.
  await page.evaluate(`document.querySelector('[data-artifact-back]').click()`);
  await page.waitFor(`!!document.querySelector('[data-artifacts-close]')`, 3000);
  await page.evaluate(`document.querySelector('[data-artifacts-close]').click()`);
  await page.waitFor(`!${DOT}`, 3000);
  const v2In = await ask(PROMPT_2, () => readFileSync(join(ALFA, 'artifacts', 'relatorio.md'), 'utf8').includes('v2'));
  check('Claude edited the report', v2In !== null, `${v2In === null ? '-' : Math.round(v2In / 1000)} s`);
  check('the button lit again without a reload', (await page.waitFor(`!!${DOT}`, 5000)) && documents === 0);
  await page.evaluate(`${TOGGLE}.click()`);
  await page.waitFor(`!!${ROW}`, 5000);
  await page.evaluate(`${ROW}.click()`);
  check('it opens with the new version', await page.waitFor(`${markdown}?.querySelector('h1')?.textContent === 'Relatório de teste wfa v2'`, 5000));

  // Delete it from the app: the file goes (ADR 0046).
  await page.evaluate(`document.querySelector('[data-artifact-viewer] button[aria-label="Apagar ficheiro"]').click()`);
  await page.waitFor(`!!document.querySelector('.ant-modal')`, 3000);
  await page.evaluate(`[...document.querySelectorAll('.ant-modal button')].find((b) => b.textContent.trim() === 'Apagar ficheiro').click()`);
  check('deleted from the app: the row and the file go', (await page.waitFor(`!${ROW}`, 5000)) && !existsSync(join(ALFA, 'artifacts', 'relatorio.md')));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
finish();
