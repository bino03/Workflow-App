---
tags: [adr]
status: aceite
data: 2026-11-28
---

# 0040 — Tokens dos designs na Biblioteca: ler o `tokens.md` para os pré-visualizar

**Data**: 2026-11-28 · **Estado**: `aceite` · **Decidido com**: o dono, no `/refine-idea` e no `/implement-todo`
de 2026-11-28 (plano `2026-11-28-pre-visualizacao-de-designs`). **Complementa** [[0005-biblioteca-lida-do-disco]]
(que só lia o frontmatter): para os designs passa a ler-se também o `tokens.md`, sempre só leitura.

## Contexto

O drawer de um design na Biblioteca mostra só o frontmatter do `THEME.md` (nome, modo, densidade, fontes), e
isso não chega para perceber como é o design. O dono quer ver uma pré-visualização: um mini-ecrã pintado com as
cores, as fontes e os raios do design, com a paleta por baixo, e uma faixa de cores na linha da lista.

Os valores estão no `tokens.md` de cada módulo (`library/frontend/themes/<id>/`). O molde (`_TEMPLATE/tokens.md`)
tem secções fixas e nomes por sufixo (`--<prefixo>-color-bg`, `neutral-100…900`, `accent-100…900`,
`color-success|warning|error|info`, `radius-*`, `shadow-*`). O prefixo é livre: `--tk-` no molde, `--ind-` no
Industry. **O único design real (Industry) não segue o molde:** é um bloco ```css único (`@import` do Google Fonts,
`:root`, regras globais), com várias variáveis por linha e `color-mix()` no divider e nas sombras. Não tem
`text-2`, `info`, `font-mono` nem `radius-*`. As semânticas e o raio só existem no espelho AntD em TypeScript
(`colorError: "#b53333"`, `borderRadius: 0`).

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. Varrer todos os blocos ```css pelas variáveis com sufixo conhecido, mais as chaves conhecidas do espelho AntD para as semânticas e o raio em falta (escolhida)** | Lê o Industry como está; tolera ficheiros fora do molde; o Industry mostra erro/aviso/ok reais | Duas fontes no mesmo ficheiro; o espelho TS lê-se por regex de chaves fixas, não como código |
| B. Só os blocos ```css | Mais simples | O Industry fica sem semânticas nem raio |
| C. Exigir as secções do `_TEMPLATE` | Contrato estrito | O único design real ficaria inválido até ser migrado no Workflow (fora desta app) |
| D. Injetar o CSS do design num `<iframe srcdoc>` | Fiel ao CSS original, isolamento total | Regras globais e `@import "tailwindcss"` não funcionam fora de um build; sem precedente na app; mais pesado |

## Decisão

1. **Onde:** no `themes()` do `libraryService`, por cada `THEME.md` lê-se o `tokens.md` da mesma pasta. Cada
   `ThemeEntry` de `GET /api/library/themes` ganha **`tokens: ThemeTokens | null`**. Não há rota nova: os
   ficheiros são pequenos, e a faixa da lista e o drawer usam o mesmo pedido.
2. **Leitura (parser puro, `themeTokens.ts`):**
   - Juntam-se todos os blocos ```css do ficheiro, sem comentários (`/* … */`). Cada declaração
     `--<nome>: <valor>;` conta, mesmo que haja várias na mesma linha.
   - **Prefixo:** o da primeira variável que acaba em `-color-bg`. Sem ela, `tokens: null`.
   - **Nomes reconhecidos** (sempre `--<prefixo>-…`): `color-bg`, `color-surface`, `color-text`, `color-text-2`,
     `color-divider`, `color-accent`, `color-accent-2`; `neutral-100…900`; `accent-100…900`;
     `color-success|warning|error|info`; `font-heading` (ou `font-display`), `font-body` (ou `font-sans`),
     `font-mono`; `radius-sm|md|lg`; `shadow-sm|md|lg`. **O resto é ignorado** (ex.: `accent-2-*` e `space-*`
     do Industry).
   - **Espelho AntD, só para o que falta:** nos blocos ```ts, por regex de chave fixa: `colorSuccess`,
     `colorWarning`, `colorError`, `colorInfo` (string `#hex`) e `borderRadius` (número → `Npx` nos três raios).
     Nunca se avalia código.
   - **Fontes:** a URL do primeiro `@import url(…)` só entra (`fontImport`) se for `https://fonts.googleapis.com/…`.
     Qualquer outra URL é ignorada.
3. **Valores validados antes de sair do backend:** no máximo 200 caracteres, sem `;{}<>\` nem `url(`/`expression(`/
   `@`. Um valor que falhe passa a `null`, como se faltasse. `color-mix()`, `rgb()`/`hsl()`, nomes e `#hex` passam
   como string, e quem resolve é o browser.
4. **Em falta = `null`, nunca erro.** O design nunca sai da lista nem vai para `invalid[]` por causa dos tokens.
   Sem `tokens.md`, ou sem prefixo detetável, fica `tokens: null` e o drawer avisa. No frontend, um `null` pinta-se
   com um neutro da própria app e a paleta marca a amostra como "não definido". Não se deriva nenhum valor que o
   design não define.
5. **Isolamento no frontend:** o CSS do design **nunca se injeta**. A pré-visualização é JSX próprio: as cores
   entram como variáveis `--pv-*` no `style` de um contentor e os elementos lêem `var(--pv-*)`. Os controlos do
   mini-ecrã são HTML simples, não antd, para não herdarem o tema da app. A única coisa que vai para o `<head>` é o
   `<link>` do `fontImport` (um por URL, sem duplicar).
6. **`preview/` (screenshots, HTML do Claude Design) fica de fora.** Servir ficheiros do Workflow é outra
   superfície e decide-se noutro ADR, quando houver designs com essa pasta.

## Consequências

- O 0005 continua válido: só leitura, um ficheiro mau nunca derruba o pedido. O que muda é que, para os designs,
  já não se lê só o frontmatter.
- O contrato `ThemeTokens` é partilhado (`library.schemas.ts` ↔ `types/library.ts`) e fica em [[../api]].
- Um design novo importado pelo `/import` que siga o molde funciona sem mudanças. Um que use outros sufixos aparece
  com amostras "não definido", e isso também serve de sinal de que o módulo está fora do molde.
- Uma CSP futura ([[0010-spa-servida-pelo-backend]] adiou-a) terá de permitir `fonts.googleapis.com` e
  `fonts.gstatic.com`, o que a Geist da app já exigia.
- Se o Workflow mudar a forma do `tokens.md`, o parser muda com ele, como o 0005 já previa para os manifestos.

## Estado

`aceite`
