# Grid Styles

> 🚧 Código verificado por tipo/lint; **sem verificação visual no browser ainda** — ver
> [[../../../../notes/verificacao-browser-pendente|verificacao-browser-pendente]]. Baseado em
> `frontend/src/components/terminals/{gridStyle.ts,GridStylePicker.tsx,TerminalGrid.tsx}`, escrito na spec
> [[../../../features/estilos-de-grelha|estilos de grelha]] (2026-09-29). Sem protótipo do Claude
> Design — desenhado só com tokens.

> Parte de [[../frontend-visual-consistency]].

## Quando usar

Um modo Grelha com vários arranjos escolhíveis por quem usa — cada arranjo com um número fixo de
"lugares", um lugar vazio mostra um "+" para criar/ocupar ali mesmo, e um item a mais do que lugares
disponíveis fica de fora (continua a existir, só não aparece na grelha).

## Estrutura

O botão de escolha é um `Dropdown` do antd (mesmo padrão do menu de utilizador, `AppLayout.tsx`), com a
opção atual marcada:

```tsx
<Dropdown trigger={['click']} menu={{ items, selectedKeys: [activeKey], onClick }}>
  <button className="h-8 flex items-center gap-1.5 px-2.5 rounded-md border border-border bg-surface-1 text-text-2 text-[13px] hover:bg-surface-2 hover:text-text-1">
    <AppstoreOutlined /> {activeLabel} <DownOutlined style={{ fontSize: 9 }} />
  </button>
</Dropdown>
```

O contentor da grelha muda de `className`/`style` por arranjo, mas **nunca muda quem é filho de quem** —
todos os lugares (mosaicos + "+" vazios) são filhos diretos do mesmo contentor plano, posicionados só por
CSS (`order`, ou `grid-column`/`grid-row` explícito quando os lugares não são todos do mesmo tamanho):

```tsx
// columns (N iguais lado a lado): flex + order
<div className="flex-1 min-h-0 flex gap-3">…</div>
// cada filho: style={{ order: index }}

// quad (2×2): grid + order (auto-placement em ordem respeita `order`)
<div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-3">…</div>

// spotlight (1 grande + 2 pequenos empilhados): grid + posição explícita — não cabe só com `order`
<div className="flex-1 min-h-0 grid gap-3" style={{ gridTemplateColumns: '2fr 1fr', gridTemplateRows: '1fr 1fr' }}>…</div>
// lugar 0: { gridColumn: 1, gridRow: '1 / span 2' } · lugar 1: { gridColumn: 2, gridRow: 1 } · lugar 2: { gridColumn: 2, gridRow: 2 }
```

Um lugar vazio (`slotIds[i] === null`):

```tsx
<button aria-label="Abrir terminal aqui" style={slotPlacement(style, index)}
        className="min-h-0 min-w-0 flex items-center justify-center rounded-lg border border-dashed border-border-strong text-text-3 hover:bg-surface-2 hover:text-text-1">
  <PlusOutlined style={{ fontSize: 20 }} />
</button>
```

- **Nunca aninhar o DOM por estilo** (ex.: uma coluna lateral com dois filhos dentro dela): mesmo quando o
  resultado visual "parece" pedir aninhamento (o `spotlight`), resolve-se com posição CSS explícita sobre
  o contentor plano — reestruturar o DOM por trocar de estilo desmontaria e remontaria o que já lá estava
  montado (aqui, um WebSocket ligado), e é exatamente isso que este padrão evita.
- **`order` chega** para lugares todos do mesmo tamanho (`columns`, `quad`); só faz falta
  `grid-column`/`grid-row` explícito quando um lugar é maior do que os outros (`spotlight`).
- **Lugar vazio**: mesma borda tracejada + "+" ao centro, do tamanho do lugar (não da página toda).

**Densidade (2026-11-21, ADR 0036 fase 3)**: os exemplos acima com `gap-3` e `px-5 pb-4` são da primeira versão;
hoje o contentor não tem margem e usa `gap-px bg-bg`, e cada mosaico traz o seu anel de 1 px `border` — os painéis
ficam colados como num IDE. O lugar vazio perdeu o raio (fundo `bg`, borda tracejada). Ver [[cards]] → "Painel de
terminal".

### Cabeçalho comum (2026-11-13)

A barra dos Terminais é o `TerminalsHeader.tsx` (desde 2026-11-21 uma linha de
`--wfa-header-height` em `surface-1`, como o `PageHeader`; controlos a `CONTROL_HEIGHT`; sem "Terminais · N abertos" nem contagens desde 2026-12-11: cada terminal tem o seu ícone de estado), desenhado pela página por cima da grelha
**e** do foco dividido (o `TerminalGrid` é só o contentor) — trocar de modo não mexe no layout. À esquerda, o **nome do projeto ativo** (2026-11-22), **só com a lateral fechada** (2026-12-11; aberta, já o diz ela): um `<button>` sem caixa nem fundo — o ícone do estado mais urgente do projeto (`summarizeActivity` + `StateIcon`, o mesmo do nome na lateral; sem activity, nenhum), o nome em `text-1` com elipse (máx. 260 px) e um `▾` em `text-2`. Igual no foco e na grelha; abre o seletor de projeto, como o `Alt+B` e o nome na lateral (`aria-label` e `title` "Mudar de projeto (Alt+B)", com a bind real); sem projeto ativo não aparece. A barra fica montada mesmo vazia (foco com a lateral aberta), para abrir e fechar a lateral não mudar a altura dos terminais. À direita, o
seletor de grelha (só na grelha, e não com um ampliado). O Correr/Parar (`AppRunControl`) saiu daqui a 2026-11-30
para as **"Ações rápidas"** da lateral, por cima do "Novo terminal": kicker em `text-3` com o estado à direita (formas
do [[tokens-and-colors]] §3, mono 11 px; `--wfa-state-err` num erro) e mosaicos de 52 px (a correr, só dois: Parar, que pede `useConfirm()`, e Abrir a porta do frontend — ADR 0042; ícone por cima do rótulo,
`surface-2` + `border`, `radius-md`); a ação em curso (Parar a correr) em `accent-subtle` + `accent-border`, Ver terminal
com `--wfa-state-err-border`. Com a lateral escondida, botões de ícone de 28 px em coluna, com o estado no tooltip. ✅ verificado no browser
(`scripts/verify/app-run-ui.mjs`, `terminal-menu.mjs`).

## Drift encontrado — não copiar

_Nenhum ainda._

## Relacionado

[[tokens-and-colors]] · [[buttons-and-icons]] · [[browser-tabs]] · [[../../../features/estilos-de-grelha]]
