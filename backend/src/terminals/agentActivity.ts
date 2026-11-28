import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import type { RunningAgentFile } from './sessionState.js';

/**
 * ADR 0039: what a running subagent is doing now, read from the END of its `.jsonl` — the only place that says, since
 * the hooks only report the main agent's tools. Read-only and narrow on purpose: only the last 64 KB, only
 * `assistant` lines, only their `tool_use` blocks, and of those only the tool name plus a short target (a file's base
 * name, a search pattern; a Bash command is never shown). Prompts, results, thinking and text are never looked at.
 * Nothing here throws: whatever is odd gives `null`.
 */
const TAIL_BYTES = 64 * 1024;
const MAX_ACTION = 60;
const INTERVAL_MS = 1500;
const AGENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const TOOL_NAME = /^[A-Za-z0-9_.:-]{1,64}$/;
/** Tools whose target is a file: only its base name is shown. */
const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
/** Tools whose target is a search pattern. */
const PATTERN_TOOLS = new Set(['Grep', 'Glob']);

/**
 * `<transcript without ".jsonl">/subagents/agent-<id>.jsonl` (measured in the 2026-11-25 spike), if the agent id is
 * well formed and the path stays inside one of the Claude config folders (the primary's, the accounts' — ADR 0027).
 */
export function subagentFile(transcript: string, agentId: string, roots: string[]): string | null {
  if (!AGENT_ID.test(agentId) || !transcript.endsWith('.jsonl') || !isAbsolute(transcript)) return null;
  const file = resolve(transcript.slice(0, -'.jsonl'.length), 'subagents', `agent-${agentId}.jsonl`);
  const inside = roots.some((root) => {
    const rel = relative(resolve(root), file);
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
  });
  return inside ? file : null;
}

/** Control characters (a newline, an escape sequence) become one space: the target is shown on one line. */
const clean = (text: string) =>
  Array.from(text, (char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char))
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? '';

/** "Read app.ts", "Grep beta", "Bash" — or `null` when the tool name is not one we would show. */
export function describeToolUse(name: unknown, input: unknown): string | null {
  if (typeof name !== 'string' || !TOOL_NAME.test(name)) return null;
  const fields = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  let target = '';
  if (FILE_TOOLS.has(name)) {
    const path = fields.file_path ?? fields.notebook_path;
    if (typeof path === 'string') target = baseName(path);
  } else if (PATTERN_TOOLS.has(name) && typeof fields.pattern === 'string') {
    target = fields.pattern;
  }
  target = clean(target);
  return cut(target ? `${name} ${target}` : name, MAX_ACTION);
}

/** The last `tool_use` of the last `assistant` line that has one, in a block of `.jsonl` text. */
export function lastActionOf(text: string): string | null {
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? '';
    // Cheap filter before parsing: the request blobs also carry tool_use, but are not `assistant` lines.
    if (!line.includes('"tool_use"') || !line.includes('"assistant"')) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const entry = parsed as { type?: unknown; message?: { content?: unknown } };
    if (entry.type !== 'assistant' || !Array.isArray(entry.message?.content)) continue;
    const blocks = entry.message.content as { type?: unknown; name?: unknown; input?: unknown }[];
    for (let b = blocks.length - 1; b >= 0; b--) {
      const block = blocks[b];
      if (block?.type === 'tool_use') return describeToolUse(block.name, block.input);
    }
  }
  return null;
}

/** The tail of a file, without the first line when it starts mid-file. */
function readTail(file: string, size: number): string {
  const start = Math.max(0, size - TAIL_BYTES);
  const buffer = Buffer.alloc(size - start);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, buffer, 0, buffer.length, start);
  } finally {
    closeSync(fd);
  }
  const text = buffer.toString('utf8');
  if (start === 0) return text;
  const newline = text.indexOf('\n');
  return newline === -1 ? '' : text.slice(newline + 1);
}

export type AgentActivityOptions = {
  /** The Claude config folders a subagent file may be under. */
  roots: string[];
  running: () => RunningAgentFile[];
  /** Returns true when the action changed. */
  setAction: (terminalId: string, agentId: string, action: string | null) => boolean;
  /** A terminal's agents changed: tell whoever pushes them. */
  onChange: (terminalId: string) => void;
  /** Poll only while somebody listens. */
  shouldRun: () => boolean;
  intervalMs?: number;
};

/** Polls the running agents' files (~1.5 s, ADR 0039) and reports the terminals whose last action changed. */
export class AgentActivity {
  private timer: NodeJS.Timeout | null = null;
  /** Size seen at the last read, per file: a file that did not grow is not read again. */
  private readonly sizes = new Map<string, number>();

  constructor(private readonly options: AgentActivityOptions) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.options.intervalMs ?? INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.sizes.clear();
  }

  /** One round. Public for tests. */
  tick(): void {
    if (!this.options.shouldRun()) return;
    try {
      const changed = new Set<string>();
      const seen = new Set<string>();
      for (const { terminalId, agentId, transcript } of this.options.running()) {
        const file = subagentFile(transcript, agentId, this.options.roots);
        if (!file) continue;
        seen.add(file);
        let size: number;
        try {
          size = statSync(file).size;
        } catch {
          continue;
        }
        if (this.sizes.get(file) === size) continue;
        this.sizes.set(file, size);
        let action: string | null = null;
        try {
          action = lastActionOf(readTail(file, size));
        } catch {
          continue;
        }
        if (this.options.setAction(terminalId, agentId, action)) changed.add(terminalId);
      }
      for (const file of this.sizes.keys()) if (!seen.has(file)) this.sizes.delete(file);
      for (const terminalId of changed) this.options.onChange(terminalId);
    } catch {
      // Never takes the backend down: the next round tries again.
    }
  }
}
