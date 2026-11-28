/**
 * Manual spike (ToDo → Terminais, "Ação ao vivo de cada agente"): what does a subagent that USES TOOLS leave in its
 * `.jsonl`, and does a hook tell us where that file is before the agent ends?
 *
 *   (a) keys of the SubagentStart / SubagentStop payloads (is `agent_transcript_path` already in Start?);
 *   (b) the file appears and GROWS while the agent runs (sampled every 500 ms: size + line count);
 *   (c) the shape of each line — `type`, content block types, and for `tool_use` the tool name and the KEYS of its
 *       input (never the values: they hold commands and paths).
 *
 * Prints structure only. Runs in a fresh temporary folder. Spends a little quota (one prompt, one haiku agent).
 *
 *   npx tsx scripts/agent-action-spike.ts
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as pty from 'node-pty';
import { launchEnv, resolveClaudeBin } from '../src/terminals/spawnClaude.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (line: string) => console.log(line);

const root = mkdtempSync(join(tmpdir(), 'wfa-agent-action-'));
const cwd = join(root, 'project');
mkdirSync(cwd, { recursive: true });
writeFileSync(join(cwd, 'a.txt'), 'alpha\n');
writeFileSync(join(cwd, 'b.txt'), 'beta\n');
const events = join(root, 'events.jsonl');
const hook = join(root, 'hook.cjs');
const settings = join(root, 'claude-settings.json');

// Logs the KEYS of every payload plus the two path fields (paths only, no prompts).
writeFileSync(
  hook,
  `const fs = require('node:fs');
let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  try {
    const d = JSON.parse(input);
    fs.appendFileSync(${JSON.stringify(events)}, JSON.stringify({ at: Date.now(), event: d.hook_event_name, keys: Object.keys(d), agent_id: d.agent_id || null, agent_transcript_path: d.agent_transcript_path || null, session_id: d.session_id || null, transcript_path: d.transcript_path || null }) + '\\n');
  } catch (e) { fs.appendFileSync(${JSON.stringify(events)}, JSON.stringify({ error: String(e) }) + '\\n'); }
});
`,
);
const command = { type: 'command', command: `"${process.execPath}" "${hook}"` };
const EVENTS = ['SessionStart', 'Stop', 'SubagentStart', 'SubagentStop'];
writeFileSync(settings, JSON.stringify({ hooks: Object.fromEntries(EVENTS.map((e) => [e, [{ hooks: [command] }]])) }, null, 2));

type Seen = { at: number; event: string; keys: string[]; agent_id: string | null; agent_transcript_path: string | null; session_id: string | null; transcript_path: string | null };
const seen = (): Seen[] =>
  existsSync(events)
    ? readFileSync(events, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Seen)
    : [];

/** Structure of one transcript line: no strings from the content, only types, names and key lists. */
function shape(line: string): string {
  try {
    const o = JSON.parse(line) as Record<string, unknown>;
    const msg = o.message as { content?: unknown } | undefined;
    let blocks = '';
    if (msg && Array.isArray(msg.content)) {
      blocks = (msg.content as Record<string, unknown>[])
        .map((b) => {
          if (b.type === 'tool_use') {
            const input = (b.input ?? {}) as Record<string, unknown>;
            return `tool_use(${String(b.name)} input-keys=[${Object.keys(input).join(',')}])`;
          }
          if (b.type === 'tool_result') return `tool_result(keys=[${Object.keys(b).join(',')}])`;
          return String(b.type);
        })
        .join(' + ');
    } else if (msg) blocks = `content:${typeof msg.content}`;
    const desc = (v: unknown, d = 0): string => Array.isArray(v) ? `array(${v.length})${d < 2 && v.length ? '<' + desc(v[v.length - 1], d + 1) + '>' : ''}` : v && typeof v === 'object' ? `{${Object.keys(v as object).map((k) => (d < 2 ? k + ':' + desc((v as Record<string, unknown>)[k], d + 1) : k)).join(',')}}` : typeof v;
    const extra = o.type === 'api-request' ? ` tail=${desc(o.tail)} keep=${desc(o.keep)}` : o.type === 'assistant' || o.type === 'user' ? ` msg=${desc(o.message)}` : '';
    return `${String(o.type)} keys=[${Object.keys(o).join(',')}] ${blocks}${extra}`;
  } catch {
    return 'unparseable line';
  }
}

async function main() {
  log(`spike root: ${root}`);
  const bin = resolveClaudeBin(process.env.CLAUDE_BIN ?? 'claude');
  const args = ['--session-id', randomUUID(), '--settings', settings, '--permission-mode', 'bypassPermissions'];
  const p = pty.spawn(bin, args, { name: 'xterm-256color', cwd, cols: 140, rows: 40, env: { ...launchEnv(undefined), WFA_TERMINAL_ID: randomUUID() } });
  let screen = '';
  let exited = false;
  p.onData((d) => (screen += d));
  p.onExit(() => (exited = true));
  const type = async (text: string) => {
    p.write(`\x1b[200~${text}\x1b[201~`);
    await sleep(400);
    p.write('\r');
  };
  const waitFor = async (pred: (all: Seen[]) => boolean, ms: number, label: string) => {
    const until = Date.now() + ms;
    while (Date.now() < until && !exited) {
      if (pred(seen())) return true;
      await sleep(250);
    }
    log(`  (timeout waiting for ${label})`);
    return false;
  };

  // Dialogs: folder trust (Down, Enter as in the other spikes), then the bypass-permissions warning (Down = "Yes, I accept").
  // eslint-disable-next-line no-control-regex -- terminal escape sequences
  const strip = (s: string) => s.replace(/\x1b\[[0-9;?>]*[a-zA-Z]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '');
  let trusted = false;
  let accepted = false;
  const dialogsUntil = Date.now() + 45_000;
  while (Date.now() < dialogsUntil && !seen().some((e) => e.event === 'SessionStart')) {
    const text = strip(screen);
    if (!trusted && /trust\s*this\s*folder/i.test(text)) {
      trusted = true;
      await sleep(500);
      p.write('\x1b[B');
      await sleep(300);
      p.write('\r');
      screen = '';
    } else if (!accepted && /Bypass\s*Permissions\s*mode/i.test(text) && /accept/i.test(text)) {
      accepted = true;
      await sleep(500);
      p.write('\x1b[B');
      await sleep(300);
      p.write('\r');
      screen = '';
    }
    await sleep(250);
  }
  await waitFor((all) => all.some((e) => e.event === 'SessionStart'), 30_000, 'SessionStart');
  await sleep(2000);

  log('--- launching an agent that uses tools');
  await type(
    'Launch one agent with the Agent tool: subagent_type "general-purpose", model "haiku", description "spike tools", ' +
      'prompt "Do these steps ONE tool call at a time, never in parallel: Bash sleep 6; Read a.txt; Bash sleep 6; Grep beta; Bash sleep 6; Glob *.txt. Then reply with the single word done." Then answer only "launched".',
  );

  // Sample the subagent file every 500 ms while the agent runs.
  const start = await (async () => {
    await waitFor((all) => all.some((e) => e.event === 'SubagentStart'), 90_000, 'SubagentStart');
    return seen().find((e) => e.event === 'SubagentStart');
  })();
  if (!start) {
    log('no SubagentStart: aborting');
  } else {
    log(`SubagentStart payload keys: [${start.keys.join(',')}]`);
    log(`(a) agent_transcript_path in SubagentStart: ${Boolean(start.agent_transcript_path)}`);
    const sessionId = start.session_id;
    // Guess the file when Start has no path: search under ~/.claude/projects for the folder of this session.
    let file: string | null = start.agent_transcript_path ?? (start.transcript_path && start.agent_id ? join(start.transcript_path.replace(/.jsonl$/, ''), 'subagents', `agent-${start.agent_id}.jsonl`) : null);
    const samples: string[] = [];
    const until = Date.now() + 40_000;
    let stopLogged = false;
    while (Date.now() < until && !exited) {
      const st = seen().find((e) => e.event === 'SubagentStop');
      if (st && !stopLogged) {
        stopLogged = true;
        samples.push(`${st.at - start.at}ms >>> SubagentStop hook fired`);
      }
      if (file && existsSync(file)) {
        const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean).length;
        const line = `${Date.now() - start.at}ms size=${statSync(file).size} lines=${lines}`;
        const prev = [...samples].reverse().find((x) => x.includes('size='));
        if (!prev || prev.split(' ').slice(1).join(' ') !== line.split(' ').slice(1).join(' ')) samples.push(line);
      }
      await sleep(500);
    }
    const stop = seen().find((e) => e.event === 'SubagentStop');
    log(`SubagentStop payload keys: [${stop?.keys.join(',') ?? 'none'}]`);
    await sleep(4000);
    file = file ?? stop?.agent_transcript_path ?? null;
    log(`session_id (Start): ${sessionId?.slice(0, 8)} · file: ${file ?? 'unknown'}`);
    log(`(b) growth samples while running (${samples.length}):`);
    for (const s of samples.slice(0, 30)) log(`   ${s}`);
    if (file && existsSync(file)) {
      log('(c) line shapes:');
      readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .forEach((l, i) => /tool_use/.test(shape(l)) && log(`   ${String(i).padStart(2)} ${shape(l).replace(/ msg=.*/, '')}`));
    }
  }

  writeFileSync(join(root, 'screen.txt'), screen);
  p.write('\x03');
  await sleep(400);
  p.write('\x03');
  const exitBy = Date.now() + 8000;
  while (!exited && Date.now() < exitBy) await sleep(100);
  if (!exited) p.kill();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
