// Artefactos por projeto, live (spec artefactos-por-projeto, Fase 1 "Aceite quando"): the owner's real Claude Code, in
// a normal terminal of a throwaway instance, publishes a small HTML artifact with a supporting CSS file. The real hook
// records it, the backend copies it, and the row shows in that project's ARTEFACTOS (and not in another). Answers the
// spec's open question: is the hook's tool_response the transcripts' toolUseResult? Spends a little quota and leaves a
// PRIVATE artifact on claude.ai (titled "TESTE wfa — pode apagar"); the local copy is deleted at the end.
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh --workflow <Workflow> --real-claude
//   node scripts/verify/artifacts-live.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();
const ALFA = instance.projects.Alfa;
const BETA = instance.projects.Beta;

const PROMPT =
  'Isto é um teste de verificação da Workflow App. Cria a pasta teste-wfa na pasta atual com dois ficheiros: ' +
  'teste-wfa/report.html (uma página mínima com <title>TESTE wfa — pode apagar</title>, um <h1> com o mesmo texto e ' +
  '<link rel="stylesheet" href="site.css">) e teste-wfa/site.css (h1 { color: crimson; }). Depois publica-os como um ' +
  'artefacto (a página é o report.html, com o site.css ao lado), com o título "TESTE wfa — pode apagar". Não faças ' +
  'mais nada e não leias outros ficheiros.';
const PROMPT_2 = 'Agora muda o texto do <h1> desse artefacto para "TESTE wfa v2" e republica o mesmo artefacto. Não faças mais nada.';

const screen = (id) => `(document.querySelector('[data-terminal-pane="${id}"] .xterm-rows')?.innerText ?? '')`;
const rows = `[...document.querySelectorAll('[data-artifact-item]')].map((e) => ({ id: e.dataset.artifactItem, text: e.textContent }))`;

async function focusTerminal(id) {
  await page.evaluate(`document.querySelector('[data-terminal-pane="${id}"] .xterm-helper-textarea').focus()`);
}

try {
  check('login', await login(page, instance));
  const created = await page.api('POST', '/terminals', { cwd: ALFA, mode: 'new', label: 'Artefacto ao vivo', cols: 120, rows: 36 });
  check('a real terminal in Alfa', created.status === 201, JSON.stringify(created.body));
  const id = created.body.id;
  // Beta also needs a terminal to be in the switcher; never asked anything.
  const beta = await page.api('POST', '/terminals', { cwd: BETA, mode: 'new', label: 'Beta parado', cols: 80, rows: 24 });
  await page.navigate(`${instance.base}/terminals`);
  check('open Alfa', await openProject(page, ALFA));
  await page.waitFor(`!!document.querySelector('[data-terminal-pane="${id}"] .xterm-rows')`, 15000);

  // The TUI: a trust prompt for this new folder first (Enter = yes), then the input box.
  const deadlineReady = Date.now() + 60_000;
  while (Date.now() < deadlineReady) {
    const text = await page.evaluate(screen(id));
    // "❯ No, exit" is the default: Enter alone would quit. Down to "Yes, I trust this folder" first.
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
  await focusTerminal(id);
  await page.send('Input.insertText', { text: PROMPT });
  await sleep(500);
  await page.key('Enter', 'Enter', 0, 13);
  const sent = Date.now();

  // Approve what the terminal asks (Write, the publishing tool) until `done()` — or 5 min. Returns the time, or null.
  let approvals = 0;
  async function until(done, from) {
    while (Date.now() - from < 300_000) {
      if (await done()) return Date.now();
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
  const shownAt = await until(async () => (await page.evaluate(rows)).some((r) => r.text.includes('TESTE wfa')), sent);
  check('the published artifact shows in Alfa\'s ARTEFACTOS', shownAt !== null, `${approvals} approvals, ${shownAt ? Math.round((shownAt - sent) / 1000) : '-'} s after the prompt`);
  const row = (await page.evaluate(rows)).find((r) => r.text.includes('TESTE wfa'));
  const copy = row ? join(instance.dataDir, 'artifacts', row.id) : null;
  if (copy) {
    const meta = JSON.parse(readFileSync(join(copy, 'meta.json'), 'utf8'));
    const files = meta.files.map((f) => f.path).sort();
    check('the copy has the page and the css', files.includes('index.html') && files.includes('site.css'), JSON.stringify(files));
    check('…byte for byte the css Claude wrote', readFileSync(join(copy, 'files', 'site.css'), 'utf8').includes('crimson'));
    check('meta: Alfa, viewable, the claude.ai link', meta.projectPath.toLowerCase() === ALFA.toLowerCase() && meta.viewable && meta.url.startsWith('https://claude.ai/artifact/'), JSON.stringify({ projectPath: meta.projectPath, url: meta.url, title: meta.title }));
    const pending = join(instance.dataDir, 'session-state', id, 'artifacts');
    check('the hook record was consumed', !existsSync(pending) || readdirSync(pending).filter((n) => n.endsWith('.json')).length === 0);
    const log = readFileSync(join(instance.runDir, 'backend.log'), 'utf8');
    check('the backend logged the copy, no refusal', log.includes('artifacts: copy saved') && !log.includes('publication not copied'));

    // ── A republication through whatever tool Claude picks (publish_files, publish_version or edit_version) ──
    await sleep(2000);
    await focusTerminal(id);
    await page.send('Input.insertText', { text: PROMPT_2 });
    await sleep(500);
    await page.key('Enter', 'Enter', 0, 13);
    const page2 = join(copy, 'files', meta.page ?? 'index.html');
    const v2At = await until(() => existsSync(page2) && readFileSync(page2, 'utf8').includes('v2'), Date.now());
    const sources = [...readFileSync(join(instance.runDir, 'backend.log'), 'utf8').matchAll(/"source":"(\w+)"[^\n]*artifacts: copy saved/g)].map((m) => m[1]);
    check('the republication reaches the copy (the page now says v2)', v2At !== null, `tools seen: ${sources.join(', ')}`);
    check('…still one row for it, title kept', (await page.evaluate(rows)).filter((r) => r.text.includes('TESTE wfa')).length === 1);
    const log2 = readFileSync(join(instance.runDir, 'backend.log'), 'utf8');
    check('no refused publication in the log', !log2.includes('publication not copied'), log2.split('\n').filter((l) => l.includes('publication not copied')).join(' | ').slice(0, 400));
  }

  if (beta.status === 201) {
    check('open Beta', await openProject(page, BETA));
    check('Beta does not list it', await page.waitFor(`!![...document.querySelectorAll('[data-sidebar-group="artifacts"]')].length && ![...document.querySelectorAll('[data-artifact-item]')].some((e) => e.textContent.includes('TESTE wfa'))`, 5000));
    await openProject(page, ALFA);
  }

  // Clean the local copy (the claude.ai artifact stays: never deleted without the owner).
  if (row) {
    const removed = await page.api('DELETE', `/artifacts/${row.id}`);
    check('local copy deleted (204)', removed.status === 204 && !existsSync(copy));
  }
  await page.api('DELETE', `/terminals/${id}`).catch(() => {});
  if (beta.status === 201) await page.api('DELETE', `/terminals/${beta.body.id}`).catch(() => {});
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
process.exit(finish());
