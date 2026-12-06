import { readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/**
 * Whether Claude Code already trusts a folder. A `claude` launched for Remote Control, or hidden, has nobody at
 * the PTY to answer the trust dialog (ADR 0017), so those launches need a trusted folder. Read-only, except for
 * `trustFolder`, which only ever writes the app's own DATA_DIR (ADR 0049) — the owner's folders stay his call.
 *
 * Where Claude Code keeps it (confirmed in the remote-control spike, 2026-10-22): `.claude.json` in the config
 * dir (`<CLAUDE_CONFIG_DIR>/.claude.json`, else `~/.claude.json`) → `projects["C:/…"].hasTrustDialogAccepted`.
 * A trusted parent counts (a subfolder is not written down on its own). Keys use `/`, and the same folder may
 * appear twice with only the drive letter's case changed (one of them `false`): any `true` wins.
 */
export function claudeJsonPath(claudeConfigDir: string | undefined): string {
  return claudeConfigDir ? join(claudeConfigDir, '.claude.json') : join(homedir(), '.claude.json');
}

const keyOf = (path: string) => {
  const slashed = resolve(path).replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? slashed.toLowerCase() : slashed;
};

/** The folder and each of its parents, as comparable keys. */
function selfAndParents(cwd: string): string[] {
  const keys: string[] = [];
  let current = resolve(cwd);
  for (;;) {
    keys.push(keyOf(current));
    const parent = dirname(current);
    if (parent === current) return keys;
    current = parent;
  }
}

export function trustedFolders(claudeJson: unknown): Set<string> {
  const trusted = new Set<string>();
  const projects = (claudeJson as { projects?: unknown } | null)?.projects;
  if (!projects || typeof projects !== 'object') return trusted;
  for (const [path, entry] of Object.entries(projects)) {
    if ((entry as { hasTrustDialogAccepted?: unknown } | null)?.hasTrustDialogAccepted === true) trusted.add(keyOf(path));
  }
  return trusted;
}

/**
 * Marks a folder as trusted in the account's `.claude.json` — what accepting Claude Code's dialog writes:
 * `projects["C:/…"].hasTrustDialogAccepted = true`, every other key kept. Only for the app's DATA_DIR (ADR 0049).
 *
 * Never creates the file (an account that never ran `claude` is not logged in either) and never touches one it
 * cannot parse. Claude Code rewrites this file while it runs, so the read is right before the write, and the write
 * is a temp file renamed over it: a reader never sees half a file. A running `claude` may still save a stale copy
 * over it; the entry is then just written again at the next launch. Never throws: `false` = not written.
 */
export async function trustFolder(folder: string, claudeConfigDir: string | undefined): Promise<boolean> {
  const file = claudeJsonPath(claudeConfigDir);
  try {
    const config = JSON.parse(await readFile(file, 'utf8')) as { projects?: Record<string, Record<string, unknown>> } | null;
    if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
    const key = resolve(folder).replace(/\\/g, '/').replace(/\/+$/, '');
    const projects = config.projects && typeof config.projects === 'object' ? config.projects : {};
    projects[key] = { ...(projects[key] ?? {}), hasTrustDialogAccepted: true };
    config.projects = projects;
    const temp = `${file}.wfa-${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(config, null, 2), 'utf8');
    await rename(temp, file);
    return true;
  } catch {
    return false;
  }
}

/** Never throws: a missing or unreadable file means "not trusted". */
export async function isTrustedFolder(cwd: string, claudeConfigDir: string | undefined): Promise<boolean> {
  let trusted: Set<string>;
  try {
    trusted = trustedFolders(JSON.parse(await readFile(claudeJsonPath(claudeConfigDir), 'utf8')));
  } catch {
    return false;
  }
  return selfAndParents(cwd).some((key) => trusted.has(key));
}
