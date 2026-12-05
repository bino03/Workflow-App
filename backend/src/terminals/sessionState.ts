import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * What a normal terminal's `claude` is doing, from its hooks (ADR 0031): a non-blocking hook in the common
 * claude-settings.json records the last event that matters, per terminal, in DATA_DIR/session-state/<id>/.
 * The terminal is named by WFA_TERMINAL_ID, set on the PTY only for normal terminals — it survives /clear and
 * /resume inside the TUI, which change the session_id.
 */
export const SESSION_STATE_FILES = {
  hook: 'session-hook.cjs',
  /** `<terminal id>/state.json` = `{ activity, event, at }`. */
  dir: 'session-state',
  state: 'state.json',
  /** `<terminal id>/push.json` = `{ at }` after a `git push` / `gh pr merge` (ADR 0035) — never the command. */
  push: 'push.json',
  /** `<terminal id>/artifacts/<ms>-<rand>.json` = one Artifact publication to copy (ADR 0044), deleted once copied. */
  artifacts: 'artifacts',
  /** `<terminal id>/artifacts-touch.json` = `{ at }` after a Write/Edit in `<cwd>/artifacts/` (ADR 0044, phase 3). */
  artifactsTouch: 'artifacts-touch.json',
} as const;

/** The env var that ties a hook to a terminal. Never inherited from the backend (spawnClaude.ts denylist). */
export const TERMINAL_ID_ENV = 'WFA_TERMINAL_ID';

export const TERMINAL_ACTIVITIES = ['working', 'needs-you', 'waiting'] as const;
export type TerminalActivity = (typeof TERMINAL_ACTIVITIES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs inside Claude Code at every hook of a normal terminal. It must never fail, never be slow, never print and
 * never decide: output can hold the turn or answer a permission. Without a UUID in WFA_TERMINAL_ID (a login, an
 * app run, a claude started by hand) it does nothing. Only the event, the activity and the time are kept — and, for
 * agents, the id, type, model, a cut description and — at SubagentStart — the path of the session's transcript (a path, never
 * its content: ADR 0039 derives the subagent's file from it); never a prompt, a message or a tool input otherwise. A Bash
 * command is only tested against PUSH (ADR 0035): a push or a merge leaves `push.json` = `{at}`, nothing of the command.
 * An Artifact publication (ADR 0044) leaves its link, ids, title and file paths — never `edits` nor the page's text.
 * A Write/Edit inside `<cwd>/artifacts/` leaves `artifacts-touch.json` = `{at}` (the reports changed), nothing else.
 *
 * Mapping (ADR 0031 point 3): SessionStart/Stop → waiting · UserPromptSubmit/PostToolUse → working ·
 * PermissionRequest, PreToolUse(AskUserQuestion), Notification other than idle_prompt → needs-you. A Notification
 * without notification_type (older CLIs) right after a Stop is the idle one, as in the guided hook.
 */
function hookScript(stateDir: string): string {
  return `// Written by the Workflow App backend at startup (backend/src/terminals/sessionState.ts). Do not edit.
const fs = require('node:fs');
const path = require('node:path');
const STATE_DIR = ${JSON.stringify(stateDir)};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = process.env.${TERMINAL_ID_ENV};
function writeAtomic(file, body) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}
function activityOf(data, dir) {
  switch (data.hook_event_name) {
    case 'SessionStart':
    case 'Stop':
      return 'waiting';
    case 'UserPromptSubmit':
    case 'PostToolUse':
      return 'working';
    case 'PermissionRequest':
      return 'needs-you';
    case 'PreToolUse':
      return data.tool_name === 'AskUserQuestion' ? 'needs-you' : null;
    case 'Notification': {
      if (data.notification_type === 'idle_prompt') return null;
      if (!data.notification_type) {
        try {
          if (JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).event === 'Stop') return null;
        } catch {}
      }
      return 'needs-you';
    }
    default:
      return null;
  }
}
const AGENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
// ADR 0035: a push or a PR merge may have moved a deploy branch. No branch parsing: ls-remote tells.
const PUSH = /\\bgit\\b[^\\n;&|]*\\bpush\\b|\\bgh\\s+pr\\s+merge\\b/;
function recordPush(data, dir, at) {
  if (data.hook_event_name !== 'PostToolUse' || data.tool_name !== 'Bash') return;
  const command = data.tool_input && data.tool_input.command;
  if (typeof command !== 'string' || !PUSH.test(command)) return;
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, 'push.json'), JSON.stringify({ at }));
}
// ADR 0044, phase 3: a Write/Edit of a file in <cwd>/artifacts/ leaves artifacts-touch.json = {at}, so the backend
// tells the open pages to reread that project's list. Only the time: never the path nor the text.
const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);
function recordReportTouch(data, dir, at) {
  if (data.hook_event_name !== 'PostToolUse' || !FILE_TOOLS.has(data.tool_name)) return;
  const file = data.tool_input && data.tool_input.file_path;
  if (typeof file !== 'string' || typeof data.cwd !== 'string') return;
  const rel = path.relative(path.join(data.cwd, 'artifacts'), path.resolve(data.cwd, file));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return;
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, 'artifacts-touch.json'), JSON.stringify({ at }));
}
const AGENT_TOOLS = new Set(['Agent', 'Task']);
const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
// ADR 0044: a publication of the Artifact tool leaves artifacts/<ms>-<rand>.json for the backend to copy. Only the
// link, the ids, the title and the PATHS of the files (published → origin): never edits nor any text of the page.
const MAX_ARTIFACT_FILES = 255;
// The tool's answer: an object (Artifact), or MCP text blocks / a string holding JSON (claude-artifacts, ADR 0045).
function artifactResult(response) {
  if (response && typeof response === 'object' && !Array.isArray(response) && !Array.isArray(response.content)) return response;
  const blocks = Array.isArray(response) ? response : response && Array.isArray(response.content) ? response.content : [response];
  const texts = blocks.map((part) => (typeof part === 'string' ? part : part && typeof part.text === 'string' ? part.text : ''));
  for (const raw of texts) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && (parsed.url || parsed.slug || parsed.artifact_id)) return parsed;
    } catch {}
  }
  const raw = texts.join('\\n');
  const id = /"(?:artifact_id|slug)"\\s*:\\s*"([0-9a-fA-F-]{36})"/.exec(raw);
  const url = /https:\\/\\/claude\\.ai\\/artifact\\/[A-Za-z0-9]+/.exec(raw);
  return { artifact_id: id ? id[1] : undefined, url: url ? url[0] : undefined };
}
// ADR 0045: the claude-artifacts MCP server's publishing tools (server name ending in "artifacts").
const MCP_ARTIFACT = /^mcp__[A-Za-z0-9_-]*artifacts__(publish_files|publish_version|edit_version)$/;
function artifactSource(toolName) {
  if (toolName === 'Artifact') return 'artifact';
  const match = MCP_ARTIFACT.exec(String(toolName || ''));
  return match ? match[1] : null;
}
function recordArtifact(data, dir, at) {
  if (data.hook_event_name !== 'PostToolUse') return;
  const source = artifactSource(data.tool_name);
  if (!source) return;
  const input = data.tool_input || {};
  if (source === 'artifact' && ((input.action !== undefined && input.action !== 'publish') || input.asset !== undefined)) return;
  const result = artifactResult(data.tool_response);
  const rawId = typeof result.artifact_id === 'string' ? result.artifact_id : typeof result.slug === 'string' ? result.slug : '';
  const artifactId = UUID.test(rawId) ? rawId.toLowerCase() : null;
  const url = text(result.url, 300);
  if (!artifactId || !url || !url.startsWith('https://claude.ai/')) return;
  const files = {};
  const put = (published, origin) => {
    if (Object.keys(files).length < MAX_ARTIFACT_FILES && typeof published === 'string' && typeof origin === 'string' && published.length <= 1000 && origin.length <= 1000) files[published] = origin;
  };
  if (source === 'publish_files' && Array.isArray(input.files)) {
    for (const file of input.files) if (file && typeof file === 'object') put(file.as, file.path);
  } else if (source === 'artifact' && input.files && typeof input.files === 'object' && !Array.isArray(input.files)) {
    for (const [published, origin] of Object.entries(input.files)) put(published, origin);
  }
  const remove = Array.isArray(input.remove) ? input.remove.filter((p) => typeof p === 'string' && p.length <= 1000).slice(0, MAX_ARTIFACT_FILES) : [];
  const version = typeof result.version === 'string' || typeof result.version === 'number' ? String(result.version).slice(0, 80) : null;
  const record = {
    at,
    source,
    url,
    artifactId,
    title: text(result.title, 300) || text(input.title, 300),
    version,
    path: source === 'artifact' ? text(input.file_path, 1000) || text(result.path, 1000) : null,
    files,
    root: source === 'artifact' ? text(input.root, 1000) : null,
    cwd: text(data.cwd, 1000),
    typed: Boolean(result.type) || typeof input.type_url === 'string',
    transcript: text(data.transcript_path, 1000),
    toolUseId: text(data.tool_use_id, 200),
    mode: input.mode === 'replace' ? 'replace' : source === 'publish_files' ? 'patch' : null,
    remove,
    editPath: source === 'edit_version' ? text(input.path, 1000) : null,
  };
  const folder = path.join(dir, 'artifacts');
  fs.mkdirSync(folder, { recursive: true });
  writeAtomic(path.join(folder, Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.json'), JSON.stringify(record));
}
// One file per event and per agent (ADR 0031 point 5): hooks run in parallel and never write the same file.
function recordAgent(data, dir, at) {
  const agents = path.join(dir, 'agents');
  const put = (agentId, kind, body) => {
    if (typeof agentId !== 'string' || !AGENT_ID.test(agentId)) return;
    fs.mkdirSync(agents, { recursive: true });
    writeAtomic(path.join(agents, agentId + '.' + kind + '.json'), JSON.stringify({ ...body, at }));
  };
  const event = data.hook_event_name;
  if (event === 'SubagentStart') put(data.agent_id, 'start', { type: text(data.agent_type, 80), transcript: text(data.transcript_path, 1000) });
  else if (event === 'SubagentStop') put(data.agent_id, 'stop', {});
  else if (event === 'PostToolUse' && AGENT_TOOLS.has(data.tool_name) && data.tool_response) {
    const input = data.tool_input || {};
    put(data.tool_response.agentId, 'info', {
      description: text(input.description, 120),
      type: text(input.subagent_type, 80),
      model: text(data.tool_response.resolvedModel, 80) || text(input.model, 80),
    });
  } else if (event === 'UserPromptSubmit' && !String(data.prompt || '').trimStart().startsWith('<task-notification>')) {
    // The owner's next message: the agents that already ended leave the list; the running ones stay.
    let names = [];
    try { names = fs.readdirSync(agents); } catch {}
    for (const name of names) {
      if (!name.endsWith('.stop.json')) continue;
      const agentId = name.slice(0, -'.stop.json'.length);
      for (const kind of ['start', 'info', 'stop']) {
        try { fs.unlinkSync(path.join(agents, agentId + '.' + kind + '.json')); } catch {}
      }
    }
  }
}
if (typeof id === 'string' && UUID.test(id)) {
  let input = '';
  process.stdin.on('data', (chunk) => (input += chunk));
  process.stdin.on('end', () => {
    try {
      const data = JSON.parse(input);
      const dir = path.join(STATE_DIR, id.toLowerCase());
      const at = new Date().toISOString();
      try { recordAgent(data, dir, at); } catch {}
      try { recordPush(data, dir, at); } catch {}
      try { recordArtifact(data, dir, at); } catch {}
      try { recordReportTouch(data, dir, at); } catch {}
      const activity = activityOf(data, dir);
      if (!activity) return;
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(path.join(dir, 'state.json'), JSON.stringify({ activity, event: data.hook_event_name, at }));
    } catch {}
  });
} else {
  process.stdin.resume();
}
`;
}

/** The `hooks` entry of claude-settings.json: every event the hook reads, all pointing at the same command. */
export function sessionStateHooks(dataDir: string) {
  const command = { type: 'command', command: `"${process.execPath}" "${join(dataDir, SESSION_STATE_FILES.hook)}"` };
  const all = [{ hooks: [command] }];
  return {
    SessionStart: all,
    UserPromptSubmit: all,
    PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [command] }],
    PostToolUse: all,
    PermissionRequest: all,
    Notification: all,
    Stop: all,
    SubagentStart: all,
    SubagentStop: all,
  };
}

/** One agent a terminal's claude launched (ADR 0031 point 5) — only what the hooks carry, never the prompt. */
export type TerminalAgent = {
  id: string;
  description: string | null;
  type: string | null;
  model: string | null;
  status: 'running' | 'done';
  startedAt: string;
  endedAt: string | null;
  /** What it is doing now, e.g. "Read app.ts" (ADR 0039): from memory, null once done or when unknown. Never stored. */
  lastAction: string | null;
};

/** A running agent whose subagent file may be read (ADR 0039). */
export type RunningAgentFile = { terminalId: string; agentId: string; transcript: string };

const MAX_AGENTS = 50;

function readJson(file: string): Record<string, unknown> | null {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const str = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

/** Writes the hook into DATA_DIR (every start: it is ours). */
export function writeSessionHook(dataDir: string): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, SESSION_STATE_FILES.hook), hookScript(join(dataDir, SESSION_STATE_FILES.dir)));
}

/** Reads and clears what the hook wrote. Never throws. */
export class SessionStateStore {
  /** "<terminal id>/<agent id>" → its last action (ADR 0039). Memory only: a restart forgets it, the next poll rebuilds it. */
  private readonly actions = new Map<string, string>();

  constructor(private readonly dataDir: string) {}

  private dir(terminalId: string): string | null {
    return UUID.test(terminalId) ? join(this.dataDir, SESSION_STATE_FILES.dir, terminalId.toLowerCase()) : null;
  }

  /** The terminal's activity; `waiting` when nothing was recorded yet (the TUI just opened). */
  activity(terminalId: string): TerminalActivity {
    const dir = this.dir(terminalId);
    if (!dir) return 'waiting';
    try {
      const { activity } = JSON.parse(readFileSync(join(dir, SESSION_STATE_FILES.state), 'utf8')) as { activity?: unknown };
      return TERMINAL_ACTIVITIES.includes(activity as TerminalActivity) ? (activity as TerminalActivity) : 'waiting';
    } catch {
      return 'waiting';
    }
  }

  /**
   * The agents of the current batch, oldest first (the last MAX_AGENTS): an agent shows from its first file
   * (start or info) and is `done` once its stop file exists. Odd files are skipped.
   */
  agents(terminalId: string): TerminalAgent[] {
    const dir = this.dir(terminalId);
    if (!dir) return [];
    const agentsDir = join(dir, 'agents');
    let names: string[];
    try {
      names = readdirSync(agentsDir);
    } catch {
      return [];
    }
    const ids = new Set(names.map((name) => /^([A-Za-z0-9_-]{1,64})\.(start|info|stop)\.json$/.exec(name)?.[1]).filter((id) => id !== undefined));
    const agents: TerminalAgent[] = [];
    for (const id of ids) {
      const start = readJson(join(agentsDir, `${id}.start.json`));
      const info = readJson(join(agentsDir, `${id}.info.json`));
      const stop = readJson(join(agentsDir, `${id}.stop.json`));
      const startedAt = str(start?.at) ?? str(info?.at);
      if (!startedAt) continue;
      agents.push({
        id,
        description: str(info?.description),
        type: str(start?.type) ?? str(info?.type),
        model: str(info?.model),
        status: stop ? 'done' : 'running',
        startedAt,
        endedAt: str(stop?.at),
        lastAction: stop ? null : (this.actions.get(`${terminalId.toLowerCase()}/${id}`) ?? null),
      });
    }
    return agents.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id)).slice(-MAX_AGENTS);
  }

  /**
   * The agents with a start file and no stop file, with the transcript path the hook kept (ADR 0039) — what the poller
   * reads. Also forgets the action of every agent that is no longer running. Never throws.
   */
  runningAgentFiles(): RunningAgentFile[] {
    const root = join(this.dataDir, SESSION_STATE_FILES.dir);
    const running: RunningAgentFile[] = [];
    let terminals: string[] = [];
    try {
      terminals = readdirSync(root);
    } catch {
      // No session state yet.
    }
    for (const terminalId of terminals) {
      if (!UUID.test(terminalId)) continue;
      const agentsDir = join(root, terminalId, 'agents');
      let names: string[];
      try {
        names = readdirSync(agentsDir);
      } catch {
        continue;
      }
      const stopped = new Set(names.filter((n) => n.endsWith('.stop.json')).map((n) => n.slice(0, -'.stop.json'.length)));
      for (const name of names) {
        const agentId = /^([A-Za-z0-9_-]{1,64})\.start\.json$/.exec(name)?.[1];
        if (!agentId || stopped.has(agentId)) continue;
        const transcript = str(readJson(join(agentsDir, name))?.transcript);
        if (transcript) running.push({ terminalId, agentId, transcript });
      }
    }
    const alive = new Set(running.map((r) => `${r.terminalId}/${r.agentId}`));
    for (const key of this.actions.keys()) if (!alive.has(key)) this.actions.delete(key);
    return running;
  }

  /** Sets a running agent's last action; null keeps the previous one (a read that found nothing must not blink). True when it changed. */
  setAction(terminalId: string, agentId: string, action: string | null): boolean {
    if (action === null) return false;
    const key = `${terminalId.toLowerCase()}/${agentId}`;
    if (this.actions.get(key) === action) return false;
    this.actions.set(key, action);
    return true;
  }

  /** Before a launch (an old run's events must not show) and when the terminal goes away. */
  clear(terminalId: string): void {
    const dir = this.dir(terminalId);
    if (!dir) return;
    for (const key of this.actions.keys()) if (key.startsWith(`${terminalId.toLowerCase()}/`)) this.actions.delete(key);
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // A file held open on Windows: the next launch clears it again.
    }
  }
}
