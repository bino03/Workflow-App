#!/usr/bin/env node
// PreToolUse hook (matcher: Bash). Blocks shell forms that have repeatedly broken scripted edits on this
// machine, and tells Claude the form that works instead. Each rule comes from a lesson that was written
// down and then repeated anyway; a hook is the only thing that sits in the path at the moment of the error.
//
// Fails open: any error inside the hook lets the command run (a broken guard must not block every command).

import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ALT = 'Escreve o script num ficheiro com a ferramenta Write (um .cjs/.mjs no scratchpad) e corre `node <ficheiro>`.';

/** True when a working Python 3 answers. The Microsoft Store alias exits non-zero without printing a version. */
export function pythonWorks(name) {
  try {
    // `name` is only ever python | python3 | py (from the regex below), so one command string is safe.
    const r = spawnSync(`${name} --version`, { shell: true, timeout: 4000, encoding: 'utf8', windowsHide: true });
    return r.status === 0 && /Python 3/.test(`${r.stdout}${r.stderr}`);
  } catch {
    return false;
  }
}

/**
 * @param {string} command the Bash command about to run
 * @param {{pythonWorks?: (name: string) => boolean}} deps
 * @returns {string | null} the reason to deny, or null to let it run
 */
/** The command without heredoc bodies: text inside a body is data, not commands (rules 1, 4 and 5 skip it). */
export function withoutHeredocBodies(command) {
  const lines = command.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const m = lines[i].match(/<<(-?)\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\2/);
    if (!m) continue;
    const end = (l) => (m[1] ? l.replace(/^\t+/, '') : l) === m[3];
    while (i + 1 < lines.length && !end(lines[i + 1])) i++;
  }
  return out.join('\n');
}

export function check(command, deps = {}) {
  if (typeof command !== 'string' || command.length === 0) return null;
  const hasPython = deps.pythonWorks ?? pythonWorks;
  const code = withoutHeredocBodies(command);

  // 1. python/python3/py in command position, when no working Python exists.
  const py = code.match(/(?:^|[;&|(`]|\$\()\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(python3?|py)(?:\.exe)?(?=\s|$|;|\))/m);
  if (py && !hasPython(py[1])) {
    return `\`${py[1]}\` não funciona nesta máquina (é o alias da Microsoft Store: imprime a mensagem de instalar e sai). ${ALT}`;
  }

  // 2. A heredoc fed to an interpreter. Template literals, \' and regexes break the bash parse ("unexpected EOF").
  if (/\b(node|python3?|py|perl|ruby|deno|bun)\b[^\n;&|]*<<-?\s*['"]?[A-Za-z_]+/.test(code)) {
    return `Heredoc para um interpretador: com backticks, \${…}, \\' ou regex a bash parte o comando ou come as barras. ${ALT}`;
  }

  // 3. Any heredoc whose body has a backslash: the Bash tool loses them, even with a quoted delimiter.
  const here = command.match(/<<-?\s*(['"]?)([A-Za-z_]+)\1[^\n]*\n([\s\S]*)/);
  if (here && here[3].includes('\\')) {
    return 'O corpo deste heredoc tem barras invertidas (`\\`): a ferramenta Bash perde-as (caminhos `C:\\…` viram `C:…`, regex perdem os escapes). Escreve o ficheiro com a ferramenta Write, ou edita com Edit.';
  }

  // 4. node -e/-p "…" with a backtick inside double quotes: bash runs it as command substitution.
  if (/\bnode\s+(?:-e|--eval|-p|--print)\s+"(?:[^"\\]|\\.)*`/.test(code)) {
    return `\`node -e "…"\` com backticks: dentro de aspas duplas a bash faz substituição de comando a cada par. ${ALT}`;
  }

  // 5. In-place sed/perl on Markdown: tables (\| and |) and multi-line patterns have corrupted vault files.
  // The pattern itself often holds `|`, so look at whole lines (split only on newlines and &&), not on pipes.
  const inPlace = /\b(?:sed\s+(?:-[A-Za-z]+\s+)*-[A-Za-z]*i|perl\s+(?:-[A-Za-z0-9]+\s+)*-[A-Za-z0-9]*i)/;
  if (code.split(/\n|&&/).some((part) => inPlace.test(part) && /\.md\b/.test(part))) {
    return '`sed -i`/`perl -pi` num `.md`: em tabelas Markdown o `|` e o `\\|` partem o padrão, e já corromperam ficheiros do vault. Usa a ferramenta Edit.';
  }

  return null;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let reason = null;
  try {
    const input = JSON.parse(raw);
    reason = check(input?.tool_input?.command);
  } catch {
    process.exit(0);
  }
  if (reason) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `guard-shell: ${reason}` },
    }));
  }
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
