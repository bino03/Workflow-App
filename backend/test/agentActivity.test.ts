import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentActivity, describeToolUse, lastActionOf, subagentFile } from '../src/terminals/agentActivity.js';
import { removeDir } from './helpers.js';

const TERMINAL = '6f1f2a7e-3b0c-4c8e-9a51-2d7f0e4b9c11';
const SESSION = '118f54da-0c1d-4b6a-9f0e-1a2b3c4d5e6f';
const AGENT = 'a4929e97046083aa9';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wfa-agent-activity-'));
});
afterEach(() => removeDir(root));

/** The lines as the 2026-11-25 spike saw them (ADR 0039); the secrets must never come out. */
const assistant = (...blocks: object[]) => JSON.stringify({ type: 'assistant', agentId: AGENT, message: { role: 'assistant', content: blocks } });
const toolUse = (name: string, input: object) => ({ type: 'tool_use', id: 'toolu_1', name, input });
const resultLine = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'SEGREDO do resultado' }] } });
const promptLine = JSON.stringify({ type: 'user', message: { role: 'user', content: 'SEGREDO do prompt' } });
const blobLine = JSON.stringify({ type: 'api-request-blob', message: { content: [toolUse('Bash', { command: 'SEGREDO blob' })] } });

describe('describeToolUse (ADR 0039 point 4)', () => {
  it('shows the tool and a short target: a file name, a pattern — never a path or a Bash command', () => {
    expect(describeToolUse('Read', { file_path: 'C:\\Users\\me\\proj\\src\\app.ts' })).toBe('Read app.ts');
    expect(describeToolUse('Edit', { file_path: '/home/me/proj/a.txt' })).toBe('Edit a.txt');
    expect(describeToolUse('NotebookEdit', { notebook_path: '/n/book.ipynb' })).toBe('NotebookEdit book.ipynb');
    expect(describeToolUse('Grep', { pattern: 'beta', path: '/secret/dir' })).toBe('Grep beta');
    expect(describeToolUse('Glob', { pattern: '**/*.ts' })).toBe('Glob **/*.ts');
    expect(describeToolUse('Bash', { command: 'cat ~/.ssh/id_rsa', description: 'x' })).toBe('Bash');
    expect(describeToolUse('mcp__notion__search', { query: 'segredo' })).toBe('mcp__notion__search');
    expect(describeToolUse('WebFetch', { url: 'https://x.test/?token=1' })).toBe('WebFetch');
  });

  it('cuts to 60 characters, drops control characters, and refuses odd tool names', () => {
    const long = describeToolUse('Grep', { pattern: 'x'.repeat(200) })!;
    expect(long).toHaveLength(60);
    expect(long.endsWith('…')).toBe(true);
    expect(describeToolUse('Grep', { pattern: 'a\nb\u001b[31mc' })).toBe('Grep a b [31mc');
    expect(describeToolUse('Read; rm -rf', {})).toBeNull();
    expect(describeToolUse(42, {})).toBeNull();
    expect(describeToolUse('Read', null)).toBe('Read');
  });
});

describe('lastActionOf (ADR 0039 point 3)', () => {
  it('takes the last tool_use of an assistant line, ignoring prompts, results, blobs and thinking', () => {
    const text = [
      promptLine,
      assistant(toolUse('Read', { file_path: '/p/a.txt' })),
      resultLine,
      blobLine,
      assistant({ type: 'thinking', thinking: 'SEGREDO pensamento' }),
      assistant(toolUse('Grep', { pattern: 'beta' })),
      resultLine,
      assistant({ type: 'thinking', thinking: 'SEGREDO pensamento' }),
      '',
    ].join('\n');
    expect(lastActionOf(text)).toBe('Grep beta');
  });

  it('a block with several tool_use takes the last one; no tool_use gives null; garbage never throws', () => {
    expect(lastActionOf(assistant(toolUse('Read', { file_path: '/a.ts' }), toolUse('Glob', { pattern: '*.md' })))).toBe('Glob *.md');
    expect(lastActionOf([promptLine, assistant({ type: 'text', text: 'done' })].join('\n'))).toBeNull();
    expect(lastActionOf(['{"type":"assistant","tool_use', 'not json "tool_use" "assistant"', ''].join('\n'))).toBeNull();
    expect(lastActionOf('')).toBeNull();
  });
});

describe('subagentFile (ADR 0039 point 2)', () => {
  it('derives <session>/subagents/agent-<id>.jsonl from the transcript path, only inside a config folder', () => {
    const config = join(root, '.claude');
    const transcript = join(config, 'projects', 'p', `${SESSION}.jsonl`);
    expect(subagentFile(transcript, AGENT, [config])).toBe(join(config, 'projects', 'p', SESSION, 'subagents', `agent-${AGENT}.jsonl`));
    // An account's folder is a root too.
    const account = join(root, 'accounts');
    expect(subagentFile(join(account, 'u', 'projects', 'p', `${SESSION}.jsonl`), AGENT, [config, account])).not.toBeNull();
  });

  it('refuses a path outside the roots, a ".." escape, a bad id, a relative or non-jsonl path', () => {
    const config = join(root, '.claude');
    expect(subagentFile(join(root, 'elsewhere', `${SESSION}.jsonl`), AGENT, [config])).toBeNull();
    expect(subagentFile(join(config, '..', 'elsewhere', `${SESSION}.jsonl`), AGENT, [config])).toBeNull();
    expect(subagentFile(join(config, 'projects', `${SESSION}.jsonl`), '../../etc/passwd', [config])).toBeNull();
    expect(subagentFile(join(config, 'projects', `${SESSION}.jsonl`), '', [config])).toBeNull();
    expect(subagentFile(`projects/${SESSION}.jsonl`, AGENT, [config])).toBeNull();
    expect(subagentFile(join(config, 'projects', SESSION), AGENT, [config])).toBeNull();
  });
});

describe('AgentActivity.tick (ADR 0039 points 5-6)', () => {
  function setup() {
    const config = join(root, '.claude');
    const transcript = join(config, 'projects', 'p', `${SESSION}.jsonl`);
    const file = join(config, 'projects', 'p', SESSION, 'subagents', `agent-${AGENT}.jsonl`);
    mkdirSync(join(config, 'projects', 'p', SESSION, 'subagents'), { recursive: true });
    const actions = new Map<string, string>();
    const changed: string[] = [];
    let listening = true;
    const activity = new AgentActivity({
      roots: [config],
      running: () => [{ terminalId: TERMINAL, agentId: AGENT, transcript }],
      setAction: (t, a, action) => {
        if (action === null || actions.get(`${t}/${a}`) === action) return false;
        actions.set(`${t}/${a}`, action);
        return true;
      },
      onChange: (t) => changed.push(t),
      shouldRun: () => listening,
    });
    return { activity, file, actions, changed, listen: (v: boolean) => (listening = v) };
  }

  it('reads the growing file: reports a change only when the last action changes, and not at all while nobody listens', () => {
    const { activity, file, actions, changed, listen } = setup();
    activity.tick(); // no file yet: nothing, no error
    expect(changed).toEqual([]);

    // A big header first (the prompt and request blobs), then the first tool call.
    writeFileSync(file, `${promptLine}\n${blobLine}\n${'x'.repeat(200_000)}\n${assistant(toolUse('Read', { file_path: '/p/a.txt' }))}\n`);
    activity.tick();
    expect(actions.get(`${TERMINAL}/${AGENT}`)).toBe('Read a.txt');
    expect(changed).toEqual([TERMINAL]);

    // The same size is not read again; growth with the same last tool does not report.
    activity.tick();
    appendFileSync(file, `${resultLine}\n`);
    activity.tick();
    expect(changed).toHaveLength(1);

    appendFileSync(file, `${assistant(toolUse('Bash', { command: 'SEGREDO' }))}\n`);
    listen(false);
    activity.tick();
    expect(actions.get(`${TERMINAL}/${AGENT}`)).toBe('Read a.txt'); // nobody listens: not read
    listen(true);
    activity.tick();
    expect(actions.get(`${TERMINAL}/${AGENT}`)).toBe('Bash');
    expect(changed).toHaveLength(2);
    expect(JSON.stringify([...actions])).not.toContain('SEGREDO');
  });

  it('a file that cannot be read, or whose path is refused, never throws', () => {
    const throwing = new AgentActivity({
      roots: [join(root, '.claude')],
      running: () => {
        throw new Error('boom');
      },
      setAction: () => false,
      onChange: () => {},
      shouldRun: () => true,
    });
    expect(() => throwing.tick()).not.toThrow();
    const refused = new AgentActivity({
      roots: [join(root, '.claude')],
      running: () => [{ terminalId: TERMINAL, agentId: AGENT, transcript: join(root, 'fora', `${SESSION}.jsonl`) }],
      setAction: () => {
        throw new Error('must not be called');
      },
      onChange: () => {},
      shouldRun: () => true,
    });
    expect(() => refused.tick()).not.toThrow();
  });

  it('start() polls on a timer and stop() ends it', () => {
    vi.useFakeTimers();
    try {
      const running = vi.fn(() => []);
      const activity = new AgentActivity({ roots: [], running, setAction: () => false, onChange: () => {}, shouldRun: () => true, intervalMs: 100 });
      activity.start();
      activity.start();
      vi.advanceTimersByTime(350);
      expect(running).toHaveBeenCalledTimes(3);
      activity.stop();
      vi.advanceTimersByTime(500);
      expect(running).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
