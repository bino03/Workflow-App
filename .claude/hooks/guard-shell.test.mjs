// node --test .claude/hooks/guard-shell.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check } from './guard-shell.mjs';

const noPython = { pythonWorks: () => false };
const withPython = { pythonWorks: () => true };
const BS = String.fromCharCode(92); // a backslash, kept out of literals on purpose
const BT = String.fromCharCode(96); // a backtick

// Each blocked case is a command that actually failed in a past session (notes/learning.md).
const blocked = [
  ['python heredoc', "python - <<'EOF'\nprint(1)\nEOF"],
  ['python3 after &&', 'cd x && python3 script.py'],
  ['node heredoc with template literal', `node - <<'EOF'\nconst a = ${BT}x${BT};\nEOF`],
  ['node heredoc, plain', "node <<'EOF'\nconsole.log(1)\nEOF"],
  ['heredoc with a Windows path', `cat > f.txt <<'EOF'\nC:${BS}Users${BS}me\nEOF`],
  ['heredoc with escaped quote', `cat > t.ts <<'XEOF'\nconst s = 'the terminal${BS}'s';\nXEOF`],
  ['node -e with backticks', `node -e "const x = ${BT}activity${BT}; console.log(x)"`],
  ['perl -0pi on markdown', "perl -0pi -e 's|a|b|g' docs/api.md"],
  ['sed -i on markdown', "sed -i 's/:8080\\|:5173/x/' docs/commands.md"],
];

const allowed = [
  ['plain git', 'git status --short'],
  ['grep for the word python', 'grep -n -i python notes/learning.md'],
  ['grep alternation with python', 'grep -E "python|heredoc" x.md'],
  ['node on a file', 'node C:/tmp/script.cjs'],
  ['append markdown with backticks, no backslash', "cat >> notes/learning.md <<'EOF'\n- **2026** use `node`, not `python`.\nEOF"],
  ['node -e with single quotes', "node -e 'console.log(1)'"],
  ['node -e without backticks', 'node -e "console.log(process.version)"'],
  ['sed read-only on markdown', "sed -n 1,20p docs/api.md"],
  ['sed -i on a ts file', "sed -i 's/a/b/' src/x.ts"],
  ['file name ending in .py as argument', 'ls tools/render.py'],
  // False positive caught live on 2026-12-01: a work-log entry that talks about `python3` and `node -e`.
  ['heredoc body that mentions python and node -e', `cat >> notes/log.md <<'EOF'\n- (${BT}python${BT} inexistente, ${BT}node -e "x ${BT}y${BT}"${BT})\nEOF\ngit status`],
  ['heredoc body that mentions sed -i on a .md', "cat >> notes/log.md <<'EOF'\n- never sed -i on docs/api.md\nEOF"],
];

test('a command after the heredoc is still checked', () => {
  assert.ok(check("cat >> x.md <<'EOF'\nhello\nEOF\npython3 x.py", noPython));
});

for (const [name, cmd] of blocked) test(`blocks: ${name}`, () => assert.ok(check(cmd, noPython), cmd));
for (const [name, cmd] of allowed) test(`allows: ${name}`, () => assert.equal(check(cmd, noPython), null, cmd));

test('python is allowed where a real Python exists', () => {
  assert.equal(check('python3 script.py', withPython), null);
});

test('empty or missing command is allowed', () => {
  assert.equal(check(''), null);
  assert.equal(check(undefined), null);
});

test('the hook speaks the PreToolUse protocol end to end', () => {
  const script = fileURLToPath(new URL('./guard-shell.mjs', import.meta.url));
  const run = (command) => spawnSync(process.execPath, [script], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8' });
  const denied = run(`node -e "x ${BT}y${BT}"`);
  assert.equal(denied.status, 0);
  const out = JSON.parse(denied.stdout);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /^guard-shell: /);
  const ok = run('git status');
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout, '');
  const broken = spawnSync(process.execPath, [script], { input: 'not json', encoding: 'utf8' });
  assert.equal(broken.status, 0, 'fails open on bad input');
});
