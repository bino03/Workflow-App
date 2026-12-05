---
tags: [adr]
status: aceite
data: 2026-12-05
---

# 0046 — Apagar um relatório de `<projeto>/artifacts/` a partir da app

**Data**: 2026-12-05 · **Estado**: `aceite` · **Decidido com**: o dono, no `/implement-todo`, antes da Fase 3 da spec
[[../features/artefactos-por-projeto]].

Complementa o [[0044-artefactos-por-projeto]] (que se mantém). A spec punha "apagar ficheiros do projeto" de fora:
a app só lia `artifacts/`.

## Contexto

O dono quer poder apagar os artefactos de que já não precisa, e não só esquecer a cópia de um publicado. Um relatório
não tem cópia: é o ficheiro em `<projeto>/artifacts/`. Escondê-lo na app sem o apagar deixava o disco e a lista em
desacordo. Apagá-lo é a primeira escrita da app numa pasta de projeto fora de um terminal. Até aqui só escrevia em
`DATA_DIR` ou pelo `git` com formas fixas ([[0034-deploy-automatico-a-partir-do-git]]).

Apagar no claude.ai **não** entra aqui. A app não fala com o claude.ai (motor pela subscrição,
[[0002-motor-via-pty-sobre-subscricao]]); só o Claude o faria, num terminal, com a ferramenta `delete_artifact`. O
dono escolheu não o fazer agora.

## Opções

| Opção | A favor | Contra |
|---|---|---|
| **A. `DELETE` de um relatório: apaga o ficheiro, com confirmação (escolhida)** | Faz o que o dono pede; a lista e o disco ficam iguais | Uma escrita nova numa pasta de projeto; não se desfaz pela app (o git do projeto, se houver, guarda-o) |
| B. Esconder o relatório na app (lista de ocultos em `DATA_DIR`) | Não toca no projeto | O ficheiro fica; mais um estado a guardar e a explicar |
| C. Mover para a reciclagem do sistema | Desfaz-se | No Windows precisa de um processo à parte (PowerShell/COM) por ficheiro; mais superfície do que o ganho |

## Decisão

1. `DELETE /api/artifacts/report?projectPath=&name=` (sessão) apaga **um** ficheiro: `projectPath` passa por
   `resolveAllowedPath`; `name` é só um nome (sem `/`, `\`, `..`, nem unidade) que acaba em `.html` ou `.md`; o
   ficheiro tem de estar no **primeiro nível** de `<projeto>/artifacts/`, ser um ficheiro regular (não um link nem uma
   pasta), e o `realpath` da pasta tem de ficar dentro do projeto. Qualquer falha → `ARTIFACT_003` (404). Nada
   recursivo, nunca a pasta `artifacts/`.
2. Apaga de vez (`unlink`). A confirmação diz-o ("apaga `artifacts/<nome>` do disco").
3. Depois de apagar, o evento `artifacts` desse projeto, como no `DELETE` de um publicado.
4. Os publicados continuam como estavam: "Apagar cópia" só tira a cópia local.

## Consequências

- O dono limpa relatórios sem sair da app; o que apagar só volta pelo git do projeto.
- `docs/security.md` passa a listar esta escrita entre as permitidas.
- Se um dia quiser apagar também no claude.ai, é outra decisão (provavelmente um prompt fixo num terminal, que o
  dono confirma na ferramenta).

## Relacionado

[[0044-artefactos-por-projeto]] · [[0045-artefactos-publicados-pelo-mcp]] · [[0004-exposicao-e-modelo-de-ameaca]] ·
[[../features/artefactos-por-projeto]]
