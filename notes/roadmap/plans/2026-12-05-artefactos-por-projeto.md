# Plano — 2026-12-05 artefactos-por-projeto

**Estado**: em curso
**Âmbito escolhido**: secção "Artefactos por projeto" do ToDo (spec [[../../../docs/features/artefactos-por-projeto]], ADR 0044), fases 1-3
**Orçamento da sessão**: sem limite
**Modelo**: tarefas 1-2 `opus` · 3 `sonnet` (sessão em Opus; mudar com `/model` antes da 3, ou retomar noutra sessão)

## Esclarecimentos já obtidos
- Referências `file:line` da spec confirmadas por grep a 2026-12-05; nenhum commit nesses ficheiros desde 2026-12-02 → sem agentes de investigação.
- A 7400 (arrancada pelo `/run` desta sessão) **para-se** durante o trabalho; desenvolve-se e testa-se numa instância descartável (outra porta, `DATA_DIR` temporário). No fim, volta a arrancar a 7400 com o código novo.
- O teste ao vivo da Fase 1 faz-o o Claude pelo browser, na instância de teste: um artefacto pequeno marcado como teste; apaga-se a cópia local no fim; o artefacto no claude.ai **não** se apaga sem o dono pedir.
- Pergunta aberta da spec (§6): o `tool_response` que chega ao hook = o `toolUseResult` dos transcripts? Confirma-se no teste ao vivo da Fase 1.

## Ordem confirmada
1. [x] `opus` Fase 1 — publicados guardados + grupo "Artefactos" na lateral — concluída 2026-12-05 (715/715, artifacts-sidebar 23/23, artifacts-live 15/15; ADR 0045 para o MCP claude-artifacts)
2. [x] `opus` Fase 2 — visualizador dentro da app (token, `/artifact-view`) — concluída 2026-12-05 (720/720, artifacts-viewer 28/28, sem regressões em smoke/grid-slots/pane-header/terminal-menu/artifacts-sidebar)
3. [ ] `sonnet` Fase 3 — relatórios de `<projeto>/artifacts/` — por começar

- 2026-12-05, na Fase 1: o Claude Code publica pelo MCP `claude-artifacts`, não pela ferramenta `Artifact` → **ler o `content`/`edits` do transcript** (decisão do dono, ADR 0045). O cenário ao vivo é `scripts/verify/artifacts-live.mjs` (instância `--real-claude`); a confiança da pasta tem "No, exit" por omissão (ArrowDown antes do Enter).

## Próximo passo
Fases 1 (`2730a58`) e 2 concluídas. A seguir vem a tarefa 3 (Fase 3, `sonnet`): os relatórios em `<projeto>/artifacts/`, `GET /api/artifacts/report`, `kind: 'report'` no `view` (o token já tem o `ViewTarget` pronto para isso) e o Markdown no `ArtifactViewer`. A 7400 continua parada.
