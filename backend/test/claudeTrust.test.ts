import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { claudeJsonPath, isTrustedFolder, trustFolder } from '../src/sessions/claudeTrust.js';

const configDir = mkdtempSync(join(tmpdir(), 'wfa-trust-'));
afterAll(() => rmSync(configDir, { recursive: true, force: true }));

const slash = (path: string) => path.replace(/\\/g, '/');
const trustedRoot = join(configDir, 'projetos', 'WorkFlow App');
const untrusted = join(configDir, 'projetos', 'Outro');
const lowerOnly = join(configDir, 'projetos', 'BizManager');
mkdirSync(join(trustedRoot, 'backend'), { recursive: true });

function writeClaudeJson(projects: Record<string, unknown>) {
  writeFileSync(claudeJsonPath(configDir), JSON.stringify({ numStartups: 3, projects }));
}

describe('isTrustedFolder', () => {
  it('reads <CLAUDE_CONFIG_DIR>/.claude.json, else ~/.claude.json', () => {
    expect(claudeJsonPath(configDir)).toBe(join(configDir, '.claude.json'));
    expect(claudeJsonPath(undefined)).toMatch(/[\\/]\.claude\.json$/);
  });

  it('a trusted folder, and any folder under it, is trusted; others are not', async () => {
    writeClaudeJson({
      [slash(trustedRoot)]: { hasTrustDialogAccepted: true },
      [slash(untrusted)]: { hasTrustDialogAccepted: false },
    });
    expect(await isTrustedFolder(trustedRoot, configDir)).toBe(true);
    expect(await isTrustedFolder(join(trustedRoot, 'backend'), configDir)).toBe(true);
    expect(await isTrustedFolder(untrusted, configDir)).toBe(false);
    expect(await isTrustedFolder(join(configDir, 'projetos'), configDir)).toBe(false); // a parent of a trusted one is not
  });

  it.runIf(process.platform === 'win32')('Windows: any entry differing only in case counts, and a false twin does not win', async () => {
    const key = slash(lowerOnly);
    writeClaudeJson({
      [key.toLowerCase()]: { hasTrustDialogAccepted: false },
      [key.toUpperCase()]: { hasTrustDialogAccepted: true },
    });
    expect(await isTrustedFolder(lowerOnly, configDir)).toBe(true);
  });

  it('a missing, unreadable or odd file means not trusted — never throws', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'wfa-trust-empty-'));
    expect(await isTrustedFolder(trustedRoot, empty)).toBe(false);
    writeFileSync(claudeJsonPath(empty), '{ not json');
    expect(await isTrustedFolder(trustedRoot, empty)).toBe(false);
    writeFileSync(claudeJsonPath(empty), JSON.stringify({ projects: [1, 2] }));
    expect(await isTrustedFolder(trustedRoot, empty)).toBe(false);
    rmSync(empty, { recursive: true, force: true });
  });
});

describe('trustFolder (ADR 0049: only for the app\'s DATA_DIR)', () => {
  const account = mkdtempSync(join(tmpdir(), 'wfa-trust-write-'));
  afterAll(() => rmSync(account, { recursive: true, force: true }));
  const dataDir = join(account, '.workflow-app');
  const read = () => JSON.parse(readFileSync(claudeJsonPath(account), 'utf8'));

  it('adds the entry Claude Code writes, keeps every other key, and the folder (and what is under it) is then trusted', async () => {
    writeFileSync(
      claudeJsonPath(account),
      JSON.stringify({ numStartups: 7, oauthAccount: { emailAddress: 'x' }, projects: { 'C:/a': { hasTrustDialogAccepted: true, allowedTools: ['Bash'] } } }),
    );
    expect(await isTrustedFolder(join(dataDir, 'guided', 'g1'), account)).toBe(false);
    expect(await trustFolder(dataDir, account)).toBe(true);
    const config = read();
    expect(config.numStartups).toBe(7);
    expect(config.oauthAccount).toEqual({ emailAddress: 'x' });
    expect(config.projects['C:/a']).toEqual({ hasTrustDialogAccepted: true, allowedTools: ['Bash'] });
    expect(config.projects[slash(dataDir)]).toEqual({ hasTrustDialogAccepted: true });
    expect(await isTrustedFolder(join(dataDir, 'guided', 'g1'), account)).toBe(true);
    expect(readdirSync(account).filter((name) => name.endsWith('.tmp'))).toEqual([]); // the temp file was renamed
  });

  it('turns a false entry true, keeping its other keys; twice changes nothing', async () => {
    writeFileSync(claudeJsonPath(account), JSON.stringify({ projects: { [slash(dataDir)]: { hasTrustDialogAccepted: false, history: [1] } } }));
    expect(await trustFolder(dataDir, account)).toBe(true);
    expect(await trustFolder(dataDir, account)).toBe(true);
    expect(read().projects).toEqual({ [slash(dataDir)]: { hasTrustDialogAccepted: true, history: [1] } });
  });

  it('a file without projects gets them', async () => {
    writeFileSync(claudeJsonPath(account), JSON.stringify({ numStartups: 1 }));
    expect(await trustFolder(dataDir, account)).toBe(true);
    expect(read()).toEqual({ numStartups: 1, projects: { [slash(dataDir)]: { hasTrustDialogAccepted: true } } });
  });

  it('never creates the file, and never touches one it cannot parse', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'wfa-trust-none-'));
    expect(await trustFolder(dataDir, empty)).toBe(false);
    expect(existsSync(claudeJsonPath(empty))).toBe(false);
    rmSync(empty, { recursive: true, force: true });

    writeFileSync(claudeJsonPath(account), '{ "projects": ');
    expect(await trustFolder(dataDir, account)).toBe(false);
    expect(readFileSync(claudeJsonPath(account), 'utf8')).toBe('{ "projects": ');
  });
});
