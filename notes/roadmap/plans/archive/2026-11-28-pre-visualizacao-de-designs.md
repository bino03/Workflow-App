# Plano — 2026-11-28 pre-visualizacao-de-designs

**Estado**: concluído
**Âmbito escolhido**: só o tema "Pré-visualização de designs na Biblioteca" (2 bullets do ToDo, MVP)
**Orçamento da sessão**: sem limite
**Modelo**: tarefa 1 `opus` · tarefa 2 `sonnet` (feitas na mesma sessão Opus)

## Esclarecimentos já obtidos
- Conteúdo → mini-ecrã (lateral, cabeçalho + botão, card kicker/tag/linhas, tabela curta) + paleta (neutros, acento, semânticas, fontes) (refine-idea)
- Onde → topo do drawer do design + faixa de 4-5 cores na linha da lista (refine-idea)
- `preview/` (imagens) → fora da v1 (refine-idea)
- Leitura → varrer todos os blocos ```css por `--<prefixo>-<nome>:` (prefixo detetado pelo `--X-color-bg`); só para semânticas e raio em falta, ler as chaves conhecidas do espelho AntD (`colorSuccess/Warning/Error/Info`, `borderRadius`)
- Em falta → `null` no contrato; o frontend usa um neutro e marca "não definido"; sem `tokens.md` → `tokens: null` e aviso no drawer; o design nunca sai da lista
- API → `tokens` dentro de cada entrada de `GET /api/library/themes`
- Fontes → carregar a URL do `@import` do `tokens.md`, só se o host for `fonts.googleapis.com`
- Decidido por quem orquestra: `color-mix()` passa como string crua (o browser resolve); `accent-2-*`/`space-*` ignorados na v1; isolamento por variáveis inline num contentor + JSX próprio (sem injetar o CSS do design); cenário semeia um design falso no `instance.mjs`

## Ordem confirmada
1. [x] `opus` ADR 0040 — tokens dos designs na Biblioteca (complementa o 0005) — concluída
2. [x] `sonnet` Pré-visualização: parse + testes, `tokens` na API, mini-ecrã + paleta no drawer, faixa na lista, cenário no browser, docs — concluída

## Próximo passo
Nada — as duas tarefas ficaram feitas e testadas (2026-11-28).
