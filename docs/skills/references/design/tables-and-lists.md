# Tables & Lists

> 🚧 Parcialmente validada: `components/common/ListActions.tsx` verificado a 2026-09-28 (`stopPropagation`, `minWidth` 110, `Danger` em `accent` .75); cabeçalho, tabela só de leitura, pesquisa com `/` e chips de filtro baseados em `pages/LibraryPage.tsx`, verificado em Chrome headless a 2026-09-28. Paginação ainda sem código.

> Parte de [[../frontend-visual-consistency]]. Porquê: [[../../../../frontend/ux-patterns]] §3-4.

## Colunas

Array inline no próprio ficheiro (dentro de `useMemo` quando depende de `t`/estado), tipado
`ColumnsType<T>`. Não extrair para um `columns.ts` separado.

## 1. Coluna de ações — `components/common/ListActions.tsx`

```tsx
import { ListActions, ListActionPrimary, ListActionSecondary, ListActionDanger } from "@/components/common/ListActions";

{
  title: "", key: "actions", width: 170,
  render: (_, record) => (
    <ListActions>
      <ListActionPrimary onClick={() => onView(record)}>Ver detalhes</ListActionPrimary>
      {canEdit(record) && <ListActionSecondary onClick={() => onEdit(record)}>Editar</ListActionSecondary>}
      <ListActionDanger onClick={() => confirmDelete(record)}>Eliminar</ListActionDanger>
    </ListActions>
  ),
}
```

| Componente | AntD | Uso |
|---|---|---|
| `ListActionPrimary` | `<Button size="small">` | "Ver detalhes" |
| `ListActionSecondary` | `<Button type="text" size="small">` | "Editar" |
| `ListActionDanger` | `type="text" size="small"` + `opacity .75` + `color: var(--wfa-color-accent)` | "Eliminar" |

O componente já resolve: botões empilhados, alinhados à esquerda, `minWidth: 110`,
**`stopPropagation` no contentor**, hover pelo tema.

## 2. Cabeçalho da página — `PageHeader`

✅ 2026-11-21 (densidade da moldura, [[../../../adr/0036-moldura-tipo-ide-e-seletor-de-projeto|ADR 0036]]). Toda a
página de topo começa por `components/common/PageHeader.tsx` — nunca um kicker + título escritos à mão:

```tsx
<div className="flex flex-col">
  <PageHeader
    kicker="Biblioteca"
    title="Workflow"
    description="Stacks, designs e skills do teu registo."   // opcional, cortado com reticências
    actions={<Input className="w-[280px]" … />}                // à direita, já a 28 px
  />
  <div className="px-[var(--wfa-page-gutter)] pt-3 pb-6 flex flex-col gap-3">{/* conteúdo */}</div>
</div>
```

- Uma linha de 36 px (`--wfa-header-height`) em `surface-1` com borda de baixo, **fixa no topo** do `<main>`
  (`sticky`): kicker 11/600 `accent` → título 13/600 `text-1` → descrição 12.5 `text-3` → à direita as ações. O kicker
  fica a 14 px (`--wfa-page-gutter`), alinhado com a marca da barra de título. Medidas em [[tokens-and-colors]] §5.
- Os controlos em `actions` ficam com 28 px (um `ConfigProvider` local com `CONTROL_HEIGHT`); pesquisa com 280 px.
- O conteúdo usa a mesma margem lateral (`--wfa-page-gutter`) e começa 12 px abaixo; cartões com `gap-3`.
- Kicker: **não** `accent-700`, que no tema escuro é quase preto ([[tokens-and-colors]] §2).
- Uma página com o cabeçalho dentro de uma coluna estreita (o Novo projeto, 760 px) desenha-o por um portal para
  uma faixa a toda a largura (`HeaderSlot` em `NewProjectPage.tsx`) — o título e as ações dependem do estado.
- Páginas aninhadas: `<Breadcrumb>` no lugar da descrição; o kicker leva o nome do pai.

## 3. Tabela — moldura e estados

```tsx
<div style={{ borderTop: "1px solid var(--wfa-color-border)" }}>
  <Table rowKey="id" columns={columns} dataSource={items} loading={loading} pagination={false}
         locale={{ emptyText: <Empty description="Sem encomendas" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }} />
</div>
```

- Célula identificadora: nomes técnicos (stack, skill, pasta) em `var(--wfa-font-mono)` 13/500 `text-1`;
  nomes em prosa em `var(--wfa-font-display)` 600.
- Célula vazia: `"—"`.
- Estado/categoria: `<span className={`tag ${cls}`}>` com um mapa `STATUS_MAP` no ficheiro. Não `<Badge>`.
  Maturidade: `.tag-ok` / `.tag-mid` / `.tag-draft` (forma + cor, [[tokens-and-colors]] §3).
- Numa lista só de leitura (Biblioteca), a coluna de ações é um link de texto "Ver" em `accent` 13/600,
  alinhado à direita.

## 3.1 Chips de filtro e pesquisa (lista só de leitura)

- **Chips** (`.filter-chip` em `index.css`): `<button aria-pressed>` — o selecionado leva `accent-subtle` +
  `accent-border` + `text-1`. Na Biblioteca ficam em `tabBarExtraContent` das `Tabs`: Todas / Provado / Parcial /
  Rascunho, cada um com `<span className="mat-glyph is-ok|is-mid|is-draft">` (a mesma forma das tags `.tag-*`).
- **Pesquisa**: `Input` com `max-w-[320px]`, `SearchOutlined` a .5, `suffix={<span className="kbd">/</span>}`, `allowClear`.
  O atalho `/` foca-a com `preventDefault` (o `/` não fica escrito) e é ignorado se o foco já está num campo.
- Filtro por agrupamento (camada, categoria): `Select allowClear` de 200 px à esquerda da pesquisa, só na tab onde
  o campo existe; limpa-se ao mudar de tab.
- Rodapé: contagens do total da tab (`6 stacks · 3 provados · …`) + ` · a mostrar N` quando há filtro.
- Linhas clicáveis (`onRow` → abre o drawer) e `rowClassName` com `ant-table-row-selected` para a linha aberta.

## 4. Rodapé de contagem e paginação

```tsx
<div style={{ marginTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
  <p style={{ fontSize: 12, opacity: 0.6, margin: 0 }}>{total} resultado(s)</p>
  <Pagination current={page + 1} total={total} pageSize={pageSize} onChange={(p) => onPageChange(p - 1)} />
</div>
```

`DEFAULT_PAGE_SIZE`/`PAGE_SIZE_OPTIONS` de `config/pagination.ts`. Atenção ao `+1`/`-1` (0-based no servidor).

## 5. Barra de pesquisa/filtros

`<Input prefix={<SearchOutlined style={{opacity:.5}}/>} style={{maxWidth: 320}} allowClear />` + filtros +
botão "Limpar". Pesquisa avançada com muitos filtros → Modal de filtros com contagem no ícone e "Limpar filtros".

## 6. Mestre-detalhe (sem tabela)

Coluna de cards clicáveis à esquerda + painel de detalhe à direita, quando o registo tem corpo longo
e o volume é baixo. Card selecionado com `border: 1px solid var(--wfa-color-accent)`.
Markdown com `react-markdown` + `remark-gfm`, **sem `rehype-raw`**.

Primeiro em código: `components/upwork/ApplicationList.tsx` (2026-10-26, Chrome headless) — `<ul>` de `<button>`
com `aria-current` no selecionado, `rounded-md`, `bg-surface-1`, borda `border` → `border-strong` no hover →
`accent` selecionado; título 13.5/600 em 2 linhas no máximo, por baixo as tags (estado, veredicto) e, à direita,
cliente e data em `text-3`. Coluna de 380 px; filtro `Select allowClear` + chip **Arquivadas** por cima (trocar de
lista limpa o filtro, como o agrupamento da Biblioteca ao mudar de separador).

### 6.1 Menu de contexto num card

Primeiro em código: `components/upwork/ApplicationContextMenu.tsx` (2026-10-27, Chrome headless 26/26) — o card fica
dentro de um `Dropdown trigger={['contextMenu']}` do antd (o mesmo `Dropdown` do menu de utilizador e da grelha). O
botão direito abre-o junto ao rato; **Shift+F10 / tecla de menu** num card focado também (o browser dispara o mesmo
`contextmenu`). Regras:

- **Age sobre esse card sem o selecionar** — o painel de detalhe não muda. Se o card alterado é o aberto, o detalhe
  relê-se (`refreshSignal`), porque guarda a sua cópia.
- **Só o que faz sentido no estado do registo**: os itens calculam-se a partir dele; grupos separados por `divider`,
  nunca um divisor no início, no fim ou dois seguidos; menu vazio → sem menu.
- **Mesmas ações que os botões do detalhe**, num hook partilhado (`hooks/useApplicationActions.ts`), com a mesma
  confirmação `useConfirm()` (título "Marcar como X?", `actionLabel` próprio, `danger: false` no que não destrói) — nunca
  `Popconfirm`: o menu fecha ao clicar e o `Popconfirm` ficava sem âncora.
- **Copiar a partir do menu** confirma com uma notificação (`notificationService.success`): não há botão que mude
  para "Copiado".
- O que destrói (`Apagar`) vai em último, com `danger: true`.

**Num terminal** (`components/terminals/{TerminalContextMenu.tsx,terminalMenu.ts}`, 2026-11-05, Chrome headless 42/42): na
lateral e no cabeçalho, **nunca na área de texto**, onde o botão direito continua a ser o do browser, para copiar e colar.
Desliga-se enquanto se edita o nome, pela mesma razão. Age sobre o terminal clicado, não sobre o que tem o foco. Ao contrário
do card, um terminal fora do ecrã **vem para o ecrã** quando a ação precisa dele (Renomear, Reabrir), porque o campo ou o
terminal vivem no painel.

**Num separador da navegação** (`components/navigation/NavContextMenu.tsx`, 2026-12-11, Chrome headless): atalhos para o que a
página já faz, a partir de qualquer sítio. Regras próprias: traz **sempre "Abrir em separador novo"**, porque substitui o menu
do browser num link; os dados leem-se ao abrir, nunca antes; um submenu sem nada dentro fica desativado; o que é da página vai
como pedido em `location.state.request` (`types/navigation.ts`) e ela cumpre-o uma vez com `useNavRequest`. O `Dropdown` envolve
um `<span>`, não o `NavLink`: junta classes ao filho, e o `className` do `NavLink` é uma função.

## Drift encontrado — não copiar

_Nenhum ainda._ Vigiar: ações horizontais só-ícone; estilos de botão repetidos por ficheiro; `padding` a duplicar o do layout.

## Relacionado

[[buttons-and-icons]] · [[tokens-and-colors]] · [[services-and-error-handling]]
