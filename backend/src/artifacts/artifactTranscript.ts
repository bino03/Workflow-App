import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';

/** How much of the end of a transcript is read: a publication is the session's latest tool call. */
const TAIL_BYTES = 48 * 1024 * 1024;

/** The transcript, if it is an absolute `.jsonl` inside one of the Claude config folders (ADR 0045 point 5). */
export function allowedTranscript(path: string | null, roots: readonly string[]): string | null {
  if (!path || !path.endsWith('.jsonl') || !isAbsolute(path)) return null;
  const file = resolve(path);
  const inside = roots.some((root) => {
    const rel = relative(resolve(root), file);
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
  });
  return inside ? file : null;
}

function readTail(file: string): string {
  const size = statSync(file).size;
  const start = Math.max(0, size - TAIL_BYTES);
  const buffer = Buffer.alloc(size - start);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, buffer, 0, buffer.length, start);
  } finally {
    closeSync(fd);
  }
  return buffer.toString('utf8');
}

type ToolUse = { type?: unknown; id?: unknown; name?: unknown; input?: unknown };

/**
 * The input of a tool call, read from the end of the transcript: the `tool_use` with `toolUseId` or, without one, the
 * last whose name is `artifact`'s tool (`Artifact`) or ends in `__<source>` (an MCP tool). Null = not written yet, or
 * not there. Never throws.
 */
export function findToolInput(transcript: string, match: { toolUseId: string | null; nameSuffix: string }): Record<string, unknown> | null {
  let text: string;
  try {
    text = readTail(transcript);
  } catch {
    return null;
  }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (!line.includes('"tool_use"')) continue;
    let row: { message?: { content?: unknown } };
    try {
      row = JSON.parse(line) as typeof row;
    } catch {
      continue;
    }
    const content = row.message?.content;
    if (!Array.isArray(content)) continue;
    for (const part of [...(content as ToolUse[])].reverse()) {
      if (part?.type !== 'tool_use' || typeof part.name !== 'string') continue;
      const hit = match.toolUseId ? part.id === match.toolUseId : part.name === match.nameSuffix || part.name.endsWith(`__${match.nameSuffix}`);
      if (hit) return part.input && typeof part.input === 'object' ? (part.input as Record<string, unknown>) : null;
    }
  }
  return null;
}

/** `edit_version`'s edits, in order: each `old_text` must occur exactly once in the text as it stands. Null = one does not. */
export function applyEdits(text: string, edits: unknown): string | null {
  if (!Array.isArray(edits) || edits.length === 0) return null;
  let current = text;
  for (const edit of edits as { old_text?: unknown; new_text?: unknown }[]) {
    if (typeof edit?.old_text !== 'string' || typeof edit.new_text !== 'string' || edit.old_text === '') return null;
    const first = current.indexOf(edit.old_text);
    if (first === -1 || current.indexOf(edit.old_text, first + 1) !== -1) return null;
    current = current.slice(0, first) + edit.new_text + current.slice(first + edit.old_text.length);
  }
  return current;
}
