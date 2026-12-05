---
tags: [adr]
status: aceite
data: 2026-12-05
---

# 0045 — Artefactos publicados pelo MCP `claude-artifacts`: o conteúdo inline lê-se do transcript

**Data**: 2026-12-05 · **Estado**: `aceite` · **Decidido com**: o dono, no `/implement-todo` (Fase 1 da spec
[[../features/artefactos-por-projeto]]), depois do teste ao vivo.

Complementa o [[0044-artefactos-por-projeto]] (que se mantém): o mesmo hook, a mesma cópia em
`DATA_DIR/artifacts/<artifactId>/`, a mesma regra de nunca pôr texto do artefacto no registo do hook. Lê o transcript
como o [[0039-acao-ao-vivo-dos-agentes|ADR 0039]] (só dentro das pastas de config do Claude, [[0027-varias-contas-do-claude]]).

## Contexto

O 0044 foi desenhado sobre a ferramenta **`Artifact`** dos transcripts de 2026-11 (`{file_path, files, root}` →
`{url, artifact_id, …}`). No teste ao vivo de 2026-12-05 (Claude Code 2.1.337), o Claude publicou pelo servidor MCP
**`claude-artifacts`**, com três ferramentas:

| Ferramenta | Input (medido) | Onde está a página |
|---|---|---|
| `mcp__claude-artifacts__publish_files` | `{title, icon, files: [{as, path}], slug?, base_version?, mode?: 'patch' \| 'replace', remove?}` | No disco (`path`), como no 0044. `index.html` é a página. `patch` (omissão) só muda os ficheiros nomeados |
| `mcp__claude-artifacts__publish_version` | `{content, title, slug?, base_version?}` | **Inline**: o HTML inteiro no input, sem ficheiro |
| `mcp__claude-artifacts__edit_version` | `{slug, base_version, edits: [{old_text, new_text}], path?}` | Em lado nenhum: só as substituições |

O resultado vem como texto JSON num bloco MCP: `{slug, url, title, version, …}` (`slug` = o UUID, o `artifact_id` do
0044). Para os dois últimos, o 0044 não tem de onde copiar.

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. O hook regista o caminho do transcript e o id da chamada; o backend lê o `content` desse `tool_use` no `.jsonl` e aplica os `edits` à cópia anterior (escolhida)** | Cobre as três; o registo do hook continua sem texto; o backend já lê transcripts (feed guiado, ADR 0039) | Depende da forma do `.jsonl` (versão do Claude Code); um `edit_version` sem cópia anterior fica só com o link |
| B. Só o link para `publish_version`/`edit_version` | Nada novo | Os relatórios gerados (o caso mais comum) não se veem na app — o pedido do dono |
| C. O hook escreve o `content` num ficheiro | Sem ler o transcript | É a opção C rejeitada no 0044 (texto e até 16 MB no hook); o `edit_version` continua sem cobertura |

## Decisão

1. **O hook** reconhece, além da `Artifact`, as ferramentas `mcp__<servidor>__publish_files`, `publish_version` e
   `edit_version` cujo servidor termina em `artifacts`. Para elas o registo leva também `source` (qual das quatro),
   `transcript` (o `transcript_path` do evento), `toolUseId` (se o evento o trouxer), `mode` e `remove` (do
   `publish_files`) e `editPath` (do `edit_version`). Continua **sem** `content`, `edits` nem texto da página: o id
   vem de `slug` (ou `artifact_id`), o link de `url`.
2. **`publish_files`**: copia-se dos caminhos, como no 0044; `index.html` é a página. Em `patch`, os ficheiros da cópia
   anterior que não foram nomeados ficam (menos os de `remove`); em `replace`, só os nomeados.
3. **`publish_version`**: o backend lê o `content` do `tool_use` no transcript (pelo `toolUseId`; sem ele, o último
   `tool_use` dessa ferramenta) e grava-o como `index.html`; os outros ficheiros da cópia anterior ficam.
4. **`edit_version`**: o backend aplica os `edits` (lidos do transcript, pela ordem; cada `old_text` tem de aparecer
   uma vez, como no servidor) ao ficheiro da cópia anterior (`editPath` ou `index.html`). Sem cópia anterior, ou um
   `edit` que não se aplica → a cópia fica como estava e o log diz porquê.
5. **O transcript só se lê** se o caminho for absoluto, acabar em `.jsonl` e estiver dentro de uma das pastas de
   config do Claude (`AccountDirs.roots()`). Lê-se do fim para o princípio; o `tool_use` pode ainda não estar escrito
   quando o hook corre, por isso o backend tenta outra vez durante alguns segundos antes de desistir.
6. A `Artifact` antiga continua suportada como no 0044.

## Consequências

- Os artefactos publicados pelas três ferramentas do MCP ficam copiados e veem-se na app, como os da `Artifact`.
- Uma mudança na forma do transcript ou das ferramentas do MCP parte a cópia (não a app): o registo é apagado e o
  log diz porquê. A spec fica com o desvio datado.
