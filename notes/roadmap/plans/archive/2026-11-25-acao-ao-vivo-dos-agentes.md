# Plano — 2026-11-25 acao-ao-vivo-dos-agentes

**Estado**: concluído
**Âmbito escolhido**: um item — Terminais: "Ação ao vivo de cada agente (`lastAction`, do `.jsonl` de cada subagente)"
**Orçamento da sessão**: sem limite
**Modelo**: tarefas 1-3 `opus` · 4 `sonnet` (mudar com `/model` na fronteira, ou retomar a 4 noutra sessão)

## Esclarecimentos já obtidos
- Aceitas um ADR novo que altere o 0031 (que rejeitou ler o `.jsonl`)? → Sim, lendo só o fim do `.jsonl` de cada subagente a correr, em memória.
- O que mostra a ação? → Ferramenta + alvo curto (basename/padrão, ~60 caracteres); Bash mostra só "Bash", sem o comando. Nunca prompts nem resultados.
- Deteção de mudanças? → Poll de 1-2 s só dos agentes `running`, com throttle antes do WS.
- Spike antes do código? → Sim: o formato real de `tool_use` num subagente com ferramentas está só inferido (os exemplos locais eram de um só turno); confirmar também se `SubagentStart` traz `agent_transcript_path`.

## Notas da investigação (hipóteses a confirmar no spike)
- Hook: `backend/src/terminals/sessionState.ts:75-126` não grava `agent_transcript_path` nem `session_id`.
- `.jsonl`: `~/.claude/projects/<cwd codificado>/<session_id>/subagents/agent-<id>.jsonl` (+ `.meta.json` com `finished`); `projectsDir` por conta (ADR 0027), `claudeSessions.ts:132-139`.
- WS: `terminalEvents.ts` (debounce 150 ms, deduplica por `[activity, agents]`), `protocol.ts:37`, `docs/api.md:165`.
- UI: `AgentsBadge.tsx`, `AgentSublines.tsx`, `terminalDisplay.ts`.

## Resultados do spike (2026-11-25, medidos num agente haiku real com Read/Grep/Glob/Bash)
- `SubagentStart` **não traz** `agent_transcript_path` (só o `SubagentStop`). Traz `session_id`, `agent_id`, `transcript_path` (o da sessão principal). O ficheiro do subagente deriva-se: `<transcript_path sem ".jsonl">/subagents/agent-<agent_id>.jsonl` — sem codificar o cwd nem conhecer o `projectsDir` por conta. O hook só precisa de gravar o `transcript_path` no `.start.json`.
- O ficheiro **existe logo no Start** (15 linhas, ~175 KB de cabeçalho: prompt, `api-request-blob`) e **cresce ao vivo**, em degraus de ~1 s. Poll do fim chega; `fs.watch` desnecessário. Como o cabeçalho é grande, ler só os últimos ~64 KB e descartar a primeira linha (cortada).
- Uma ação é uma linha `type:'assistant'` com `message.content[0] = {type:'tool_use', name, input}` (uma por linha, também há linhas só `thinking`). Chaves de `input`: Read `file_path` · Grep `pattern,path,output_mode,-i` · Glob `pattern,path` · Bash `command,description`. O resultado vem na linha `user` seguinte (`tool_result`) — não é preciso.
- Há linhas `api-request-blob` com cópias dos `tool_use` (mesmo `name`/`input`): ignorar, só contar `assistant`.
- `SubagentStop` chega também de agentes internos **sem** `SubagentStart` (vistos 2 numa corrida); `agents()` já os ignora (`sessionState.ts:227`).
- Limite de privacidade a fixar no ADR: o `input` tem comandos e caminhos; mostrar só `name` + basename/padrão cortado, Bash sem o comando (decisão já tomada).

## Ordem confirmada
1. [x] `opus` Spike (`backend/scripts/agent-action-spike.ts`, 2026-11-25) — feito, resultados abaixo
2. [x] `opus` ADR 0039 (altera 0031 pt. 7 / opção D e a mensagem WS do 0038) — feito
3. [x] `opus` Backend (agentActivity.ts, sessionState.ts, terminalEvents.ts, app.ts; 654 testes a passar, lint limpo) — feito; falta a chamada real ponta-a-ponta, que vai com a verificação da tarefa 4
4. [x] `sonnet` UI (AgentsBadge, AgentSublines; agent-action.mjs 13/13, terminal-agents.mjs 42/42) — feito

## Próximo passo
Nenhum. Falta só a verificação com um claude real na 7400 (notes/verificacao-browser-pendente.md).
