---
tags: [adr]
status: aceite
data: 2026-11-25
---

# 0039 — Ação ao vivo de cada agente: ler só o fim do `.jsonl` do subagente, em memória

**Data**: 2026-11-25 · **Estado**: `aceite` · **Decidido com**: o dono, no `/implement-todo` de 2026-11-25 (plano
`2026-11-25-acao-ao-vivo-dos-agentes`). **Altera** [[0031-estado-das-sessoes-por-hooks]] (o ponto 7, "sem ler
transcripts", e a opção D, rejeitada) e [[0038-canal-de-eventos-das-sessoes]] (a mensagem ganha um campo).
**Cumpre** [[0004-exposicao-e-modelo-de-ameaca]] (só leitura, caminhos validados).

## Contexto

Cada agente de um terminal mostra descrição, tipo, modelo e duração ([[0031-estado-das-sessoes-por-hooks]]), mas
não **o que está a fazer agora**. Os hooks não dizem: `PostToolUse` é do agente principal. A única fonte é o
`.jsonl` do subagente, que o 0031 rejeitou ("lento, frágil, e o dono pediu para não ler transcripts"). O dono
reabriu a decisão com um limite: ler o mínimo, mostrar o mínimo, não guardar nada.

**Medido num spike (2026-11-25, `backend/scripts/agent-action-spike.ts`, agente haiku com Read/Grep/Glob/Bash):**

- O `SubagentStart` **não** traz `agent_transcript_path` (só o `SubagentStop`, tarde demais). Traz `session_id`,
  `agent_id` e o `transcript_path` da sessão principal (`…/<session_id>.jsonl`).
- O ficheiro do subagente fica em `<transcript_path sem ".jsonl">/subagents/agent-<agent_id>.jsonl`. Existe logo
  no Start, com ~175 KB de cabeçalho (prompt e `api-request-blob`), e **cresce ao vivo**, em degraus de ~1 s.
- Uma ação é uma linha `type:"assistant"` com `message.content[0] = {type:"tool_use", name, input}`. Chaves de
  `input`: Read `file_path` · Grep `pattern,path,…` · Glob `pattern,path` · Bash `command,description`.
- `SubagentStop` também chega de agentes internos sem `SubagentStart`; `agents()` já os ignora.

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. Ler o fim do `.jsonl` dos agentes `running`, em sondagem, só em memória (escolhida)** | Funciona com o formato medido; nada novo no disco; só trabalha quando há agentes a correr | Lê um ficheiro que o 0031 recusava; formato do Claude pode mudar |
| B. `fs.watch` das pastas `subagents/` | Mais instantâneo | Pastas criadas depois, por conta, fora do `DATA_DIR`: frágil no Windows; o degrau de ~1 s não o justifica |
| C. Pedir ao Claude uma linha de estado (prompt/modelo) | Texto bonito | Gasta quota e suja a conversa; contra o 0002 e o 0031 |
| D. Não mostrar | Nada a proteger | O dono perde a visão do que cada agente faz |

## Decisão

1. **O hook grava um caminho a mais.** O `.start.json` de cada agente ganha `transcript` (o `transcript_path`
   do payload, uma string de caminho — nunca conteúdo). Nada mais muda no hook: continua sem bloquear nem fazer rede.
2. **Leitor novo, só leitura** (`agentActivity`): o ficheiro é `<transcript sem ".jsonl">/subagents/agent-<id>.jsonl`.
   Só se abre se o `id` casar `^[A-Za-z0-9_-]{1,64}$`, o caminho resolvido ficar **dentro de uma pasta de
   configuração do Claude conhecida** (a principal ou a de uma conta, [[0027-varias-contas-do-claude]]), terminar em
   `.jsonl` e for um ficheiro regular. Falhar (não existe, ilegível, formato inesperado) dá `null`, nunca um erro.
3. **O que se lê:** só os **últimos 64 KB** do ficheiro, a primeira linha cortada descartada. Dentro dele, só
   linhas `type:"assistant"` e, nelas, só os blocos `tool_use`; fica a **última**. Nunca se olha para linhas `user`
   (o prompt e os `tool_result`), `thinking`, `text`, `attachment` nem `api-request-*`.
4. **O que se mostra** (`lastAction`, `string | null`, ≤ 60 caracteres): o nome da ferramenta e um alvo curto —
   Read/Edit/Write/NotebookEdit → o **nome do ficheiro** (basename, nunca o caminho); Grep/Glob → o `pattern`;
   **Bash → só `Bash`, nunca o comando**; qualquer outra (incluindo MCP) → só o nome. Texto cortado com `…`,
   caracteres de controlo removidos. O nome tem de casar `^[A-Za-z0-9_.:-]{1,64}$`, senão a ação é `null`.
5. **Quando se lê:** uma sondagem de ~1,5 s que só corre enquanto houver um cliente no canal de eventos e pelo
   menos um agente `running` num terminal visível e normal; entre agentes, só se relê o que mudou de tamanho.
6. **Onde vive:** **só em memória**, por `terminalId` + `agentId`. Nunca se escreve em disco nem em
   `state.json`. Quando o agente passa a `done` (ou o terminal acaba), o valor desaparece (`null`).
7. **Contrato:** `TerminalAgent` ganha `lastAction: string | null` — no `GET /api/terminals` e na mensagem do canal
   do 0038 (`agents[].lastAction`). A chave de comparação "mudou?" do canal passa a incluí-lo; a sondagem de 1,5 s
   já limita a no máximo uma mensagem por terminal por tick.
8. **Continua proibido (0031 ponto 5):** guardar ou enviar o prompt, o resultado ou o texto de um agente. Esta
   decisão abre uma exceção ao "sem ler transcripts" e só para o que está nos pontos 2-4.

## Consequências

- A grelha e a lateral mostram "Read terminalManager.ts", "Grep beta", "Bash"… por agente, em ~1-2 s.
- Um ficheiro de dezenas de MB lê-se sempre só no fim (64 KB): custo constante por agente a correr, nada sem agentes.
- Depende do formato interno do `.jsonl` do Claude Code (não documentado). Se mudar, o leitor devolve `null` e a
  UI simplesmente não mostra a ação — o resto do estado dos agentes não se perde.
- Os nomes de ficheiro e padrões de pesquisa passam a viajar no canal, à vista de quem tem sessão; é por isso que
  Bash não mostra o comando e os caminhos não vão inteiros.
- O 0031 continua válido em tudo o resto; só o ponto 7 e a opção D deixam de ser absolutos.

## Relacionado

[[0031-estado-das-sessoes-por-hooks]] · [[0038-canal-de-eventos-das-sessoes]] · [[0027-varias-contas-do-claude]] ·
[[0004-exposicao-e-modelo-de-ameaca]] · [[../features/terminais|Terminais]] · [[../api]]
