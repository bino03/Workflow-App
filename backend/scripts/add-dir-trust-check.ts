/**
 * ADR 0049 check, with the real `claude`: once `trustFolder(DATA_DIR)` wrote the entry, an --add-dir folder under
 * DATA_DIR starts straight to the prompt, while an untrusted folder elsewhere (the control) still opens Claude
 * Code's "Adding a new directory" dialog — so the check can tell the two apart.
 *
 * Writes the trust of DATA_DIR into the account's .claude.json — what the app itself does at the first guided
 * session. Sends nothing to Claude (no message, no quota): it reads the screen and kills the PTY. The account must
 * already trust WORKFLOW_PATH (the cwd), or its own dialog comes first and the run is inconclusive.
 *
 *   cd backend && npx tsx scripts/add-dir-trust-check.ts        (CLAUDE_CONFIG_DIR=<dir> for an extra account)
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import * as pty from 'node-pty';
import { isTrustedFolder, trustFolder } from '../src/sessions/claudeTrust.js';

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? join(homedir(), '.local', 'bin', 'claude.exe');
const WORKFLOW = process.env.WORKFLOW_PATH ?? 'C:\\Users\\jlalv\\Desktop\\Workflow\\Workflow';
const DATA_DIR = process.env.DATA_DIR ?? join(homedir(), '.workflow-app');
const configDir = process.env.CLAUDE_CONFIG_DIR || undefined;

// The TUI moves the cursor instead of printing spaces: compare without any whitespace.
// eslint-disable-next-line no-control-regex -- terminal escape sequences
const flat = (text: string) => text.replace(/\x1b\][^\x07]*\x07/g, '').replace(/\x1b\[[0-9;?>]*[ -/]*[@-~]/g, '').replace(/\s+/g, '').toLowerCase();
const ADD_DIR_DIALOG = /addinganewdirectory|workedherebefore/;
const FOLDER_DIALOG = /quicksafetycheck|itrustthisfolder/;

function screenWith(addDir: string, seconds = 12): Promise<string> {
  const env = { ...process.env } as Record<string, string>;
  delete env.ANTHROPIC_API_KEY; // the engine is the subscription (ADR 0002)
  const term = pty.spawn(CLAUDE_BIN, ['--add-dir', addDir], { name: 'xterm-256color', cols: 120, rows: 40, cwd: WORKFLOW, env });
  let out = '';
  term.onData((data) => (out += data));
  return new Promise((done) =>
    setTimeout(() => {
      term.kill();
      done(flat(out));
    }, seconds * 1000),
  );
}

const probe = join(DATA_DIR, 'guided', '_add-dir-trust-check');
const control = mkdtempSync(join(tmpdir(), 'wfa-add-dir-control-'));
mkdirSync(probe, { recursive: true });
try {
  if (!(await isTrustedFolder(WORKFLOW, configDir))) {
    console.log('INCONCLUSIVE: this account does not trust the Workflow folder (the cwd) yet');
    process.exit(2);
  }
  console.log('trustFolder(DATA_DIR):', await trustFolder(DATA_DIR, configDir));

  const controlScreen = await screenWith(control);
  const controlDialog = ADD_DIR_DIALOG.test(controlScreen);
  console.log('control (untrusted folder) → "Adding a new directory":', controlDialog);

  const dataScreen = await screenWith(probe);
  const dataDialog = ADD_DIR_DIALOG.test(dataScreen) || FOLDER_DIALOG.test(dataScreen);
  console.log('DATA_DIR/guided/… → any trust dialog:', dataDialog);
  if (dataDialog) console.log(dataScreen.slice(-1200));

  const ok = controlDialog && !dataDialog;
  console.log(ok ? 'PASS' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
} finally {
  rmSync(probe, { recursive: true, force: true });
  rmSync(control, { recursive: true, force: true });
}
