// Live action of each agent (ADR 0039): what a running subagent does now reaches the page — hook files + the end of the
// subagent's `.jsonl` → AgentActivity poll (~1.5 s) → TerminalEvents → /api/terminals/events/ws → the list and the
// sidebar sub-line. The instance's `claude` has no login, so the scenario writes what the session hook would
// (`agents/<id>.start.json` with `transcript`) and a subagent file in the shape the 2026-11-25 spike measured
// (backend/scripts/agent-action-spike.ts); everything after that is the real code. Proof by DOM, by the API and by the
// files on disk (the action is never stored; no prompt or result ever shows).
//
//   cd frontend && npm run build && cd ..
//   node scripts/verify/instance.mjs start --fresh
//   node scripts/verify/agent-action.mjs [run dir]
//   node scripts/verify/instance.mjs stop --clean
import { appendFileSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker, login, openBrowser, openProject, readInstance, sleep } from './cdp.mjs';

const instance = readInstance(process.argv[2]);
const { check, finish } = checker();
const page = await openBrowser();

const ALFA = instance.projects.Alfa;
const size = { cols: 80, rows: 24 };
const create = async (cwd, label) => (await page.api('POST', '/terminals', { cwd, mode: 'new', label, ...size })).body;
const item = (id) => `document.querySelector('[data-terminal-item="${id}"]')`;
const subActions = (id) => `[...${item(id)}.parentElement.querySelectorAll('[data-agent-subline]')].map((s) => s.querySelector('[data-agent-action]')?.textContent.trim() ?? null)`;
const subCount = (id) => `${item(id)}.parentElement.querySelectorAll('[data-agent-subline]').length`;

const stateDir = (id) => join(instance.dataDir, 'session-state', id);
function writeAtomic(file, body) {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(`${file}.999.tmp`, JSON.stringify(body));
  renameSync(`${file}.999.tmp`, file);
}
const hookAgent = (id, agentId, kind, body = {}) => writeAtomic(join(stateDir(id), 'agents', `${agentId}.${kind}.json`), { ...body, at: new Date().toISOString() });

// The lines of a subagent file, as measured (types and keys only; the strings are ours, with secrets that must not show).
const SESSION = '118f54da-0c1d-4b6a-9f0e-1a2b3c4d5e6f';
const assistant = (...blocks) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: blocks } }) + '\n';
const toolUse = (name, input) => ({ type: 'tool_use', id: 'toolu_1', name, input });
const header = () =>
  JSON.stringify({ type: 'user', message: { role: 'user', content: 'SEGREDO do prompt' } }) + '\n' +
  JSON.stringify({ type: 'api-request-blob', message: { content: [toolUse('Bash', { command: 'SEGREDO blob' })] } }) + '\n' +
  'x'.repeat(150_000) + '\n';
const result = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'SEGREDO do resultado' }] } }) + '\n';

function subagent(configDir, agentId) {
  const transcript = join(configDir, 'projects', 'p', `${SESSION}.jsonl`);
  const dir = join(configDir, 'projects', 'p', SESSION, 'subagents');
  mkdirSync(dir, { recursive: true });
  return { transcript, file: join(dir, `agent-${agentId}.jsonl`) };
}

try {
  await page.send('Network.enable');
  check('login', await login(page, instance));
  const a1 = await create(ALFA, 'Alfa um');
  await page.navigate(`${instance.base}/terminals`);
  await page.waitFor(`!!document.querySelector('[data-terminal-pane]')`, 15000);
  await openProject(page, ALFA);
  await page.waitFor(`!!${item(a1.id)}`, 8000);
  await sleep(1500);

  // ── 1. A running agent whose file does not exist yet: shown, no action ──
  const mine = subagent(instance.claudeDir, 'agent-a1');
  hookAgent(a1.id, 'agent-a1', 'start', { type: 'Explore', transcript: mine.transcript });
  hookAgent(a1.id, 'agent-a1', 'info', { description: 'Procurar o gateway', type: 'Explore', model: 'claude-haiku-5-5' });
  check('the agent shows as a sub-line, without an action while its file does not exist', await page.waitFor(`${subCount(a1.id)} === 1`, 4000) && (await page.evaluate(subActions(a1.id)))[0] === null);

  // ── 2. The file appears and grows: the action follows ──
  writeFileSync(mine.file, header() + assistant({ type: 'thinking', thinking: 'SEGREDO pensamento' }) + assistant(toolUse('Read', { file_path: 'C:\\Users\\dono\\proj\\backend\\src\\terminals\\terminalManager.ts' })));
  let t = Date.now();
  check('Read → "Read terminalManager.ts" in the sub-line (base name only), under 4 s', (await page.waitFor(`${subActions(a1.id)}[0] === 'Read terminalManager.ts'`, 4000)), `${Date.now() - t} ms`);
  appendFileSync(mine.file, result + assistant(toolUse('Bash', { command: 'cat ~/.ssh/SEGREDO', description: 'SEGREDO' })));
  t = Date.now();
  check('Bash → just "Bash": the command never shows, under 4 s', await page.waitFor(`${subActions(a1.id)}[0] === 'Bash'`, 4000), `${Date.now() - t} ms`);
  appendFileSync(mine.file, result + assistant(toolUse('Grep', { pattern: 'lastAction', path: '/segredo/dir' })));
  check('Grep → "Grep lastAction"', await page.waitFor(`${subActions(a1.id)}[0] === 'Grep lastAction'`, 4000));

  // ── 3. The list (popover) and the API say the same ──
  const api = (await page.api('GET', '/terminals')).body.find((t) => t.id === a1.id);
  check('GET /api/terminals: lastAction on the running agent', api.agents.length === 1 && api.agents[0].lastAction === 'Grep lastAction', JSON.stringify(api.agents));
  await page.evaluate(`document.querySelector('[data-terminal-pane="${a1.id}"] [data-agents-count]').click()`);
  check(
    'the list shows it under the title, in mono',
    await page.waitFor(`[...document.querySelectorAll('[data-agent-row]')].some((r) => r.checkVisibility() && r.querySelector('[data-agent-action]')?.textContent === 'Grep lastAction' && r.querySelector('[data-agent-title]').textContent === 'Procurar o gateway')`, 3000),
  );
  const dom = await page.evaluate(`document.body.innerText`);
  check('no prompt, result, thinking, command or full path anywhere on the page', !/SEGREDO|segredo|C:\\\\Users\\\\dono|\\.ssh/.test(dom));
  await page.key('Escape', 'Escape');

  // ── 4. Never stored ──
  const files = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) (e.isDirectory() ? walk(join(dir, e.name)) : files.push(join(dir, e.name))); };
  walk(stateDir(a1.id));
  const leaked = files.filter((f) => /Grep lastAction|terminalManager|SEGREDO/.test(readFileSync(f, 'utf8')));
  check('the action is not in any file of the terminal\'s session state (memory only)', leaked.length === 0, leaked.join(', '));

  // ── 5. A transcript outside the Claude config folders is never read ──
  const outside = subagent(join(tmpdir(), 'wfa-agent-action-outside'), 'agent-b1');
  writeFileSync(outside.file, header() + assistant(toolUse('Read', { file_path: '/x/forbidden.ts' })));
  hookAgent(a1.id, 'agent-b1', 'start', { type: 'Explore', transcript: outside.transcript });
  await page.waitFor(`${subCount(a1.id)} === 2`, 4000);
  await sleep(4000);
  const acts = await page.evaluate(subActions(a1.id));
  check('an agent whose transcript is outside the config folders: shown, never read (no action)', acts.length === 2 && acts[1] === null && !acts.includes('Read forbidden.ts'), JSON.stringify(acts));

  // ── 6. The agent ends: the action goes with it ──
  hookAgent(a1.id, 'agent-a1', 'stop');
  hookAgent(a1.id, 'agent-b1', 'stop');
  check('both stopped → sub-lines gone, and the badge', await page.waitFor(`${subCount(a1.id)} === 0 && !document.querySelector('[data-terminal-pane="${a1.id}"] [data-agents-count]')`, 4000));
  const done = (await page.api('GET', '/terminals')).body.find((x) => x.id === a1.id);
  check('GET: done agents carry lastAction null', done.agents.every((a) => a.status === 'done' && a.lastAction === null), JSON.stringify(done.agents));

  check('no console errors', page.errors.filter((e) => !/40[49]|500/.test(e)).length === 0, page.errors.join(' | '));
} catch (error) {
  check('scenario ran to the end', false, error.stack ?? error.message);
} finally {
  await page.close();
}
process.exit(finish());
