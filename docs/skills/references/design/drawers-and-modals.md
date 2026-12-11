# Drawers & Modals

> 🚧 Parcialmente validada: o drawer de detalhe baseia-se em `components/library/LibraryEntryDrawer.tsx`, verificado em Chrome headless a 2026-09-28 (600 px, kicker + título mono, `Esc` em `.kbd`, rodapé). Confirmações em código desde 2026-09-28 (`ConfirmDialogContext.tsx`); Modal "seletor" desde 2026-09-29 (`ResumeSessionModal.tsx`, exemplo abaixo) — nenhum dos dois verificado no browser ainda.

> Parte de [[../frontend-visual-consistency]]. Porquê: [[../../../../frontend/ux-patterns]] §1.

## Drawers

**Larguras por escala** — constante partilhada (`config/drawer.ts`), nunca um número por domínio:

| Tamanho | Largura | Uso |
|---|---|---|
| Small | `540` | Formulário simples: Novo terminal, Definições |
| Medium | `600` | Ver uma entrada: detalhe da Biblioteca (manifesto) · formulário com texto longo colado: Perfil e Nova candidatura da Upwork |
| Large | `900` | Visualização completa (nenhum ainda) |

Valores do handoff de 2026-09-27 (Small e Medium vêm dos protótipos; Large é derivado).

- Visual: `surface-1` + `shadow-overlay`, máscara `--wfa-color-mask`, desliza em `--wfa-dur-slow`
  (só opacidade com `prefers-reduced-motion`). Cabeçalho e rodapé com hairline `border`, padding 24.
- O cabeçalho mostra `Esc` em `.kbd` ao lado do ✕.
- `maskClosable`: o valor por omissão do AntD — não o definir explicitamente.
- Título: kicker (`<h6>`, `var(--wfa-color-accent)`) + `<h2>` title 20/26. Nomes técnicos (stack,
  pasta) no título em mono.
- O rodapé pode ter, à esquerda, um resumo do que a ação vai fazer ("Retoma 26 set · 18:42 em
  D:\projetos\api-faturas") em caption `text-3`.
- Rodapé: `<Space>` alinhado à direita; cancelar/fechar primeiro, ação primária mais à direita.
- Drawer de detalhe carrega por `id` (`open={!!id}`), mostra `<Spin>` enquanto carrega. **Exceção**: se a lista já
  traz a entrada inteira e não há rota de detalhe (Biblioteca), o drawer recebe a entrada (`selected={…}`,
  `open={!!selected}`) — sem segundo pedido.
- antd 6: largura por `size={DRAWER_WIDTH.medium}` (`width` está obsoleto); o `Esc` vai em `extra`.
- Metadados em `<dl>` com grelha `96px 1fr`, 12.5px, rótulo `text-3`, valor `text-2` (mono para caminhos e ids).

```tsx
export function OrderViewDrawer({ id, onClose }: Props) {
  const [item, setItem] = useState<Order | null>(null);
  useEffect(() => {
    if (!id) return;
    getOrderById(id).then(setItem).catch((e) => ErrorHandler.handle(e));
  }, [id]);
  return (
    <Drawer open={!!id} onClose={onClose} width={DRAWER_WIDTH.large}
            title={<><h6>Encomenda</h6><h2>{item?.name}</h2></>}>
      {item ? <OrderDetails item={item} /> : <Spin />}
    </Drawer>
  );
}
```

## Modals — só utilitários curtos

- **Drawer**: criar/editar/ver uma entidade (padrão dominante). Um drawer que recebe **ficheiros**
  (zona de arrastar, erro do backend mostrado lá dentro) segue [[forms-and-validation]] §4.1 —
  `components/library/ImportDrawer.tsx` é o exemplo. Pedir uma importação é um formulário (campos que mudam
  com o tipo e a origem), por isso é Drawer, apesar de "importar" aparecer na lista dos Modals abaixo — esse
  é o importar em passos de um ficheiro de dados.
- **Modal**: seletor de pesquisa, visualizador de documento, histórico, reordenar, importar,
  exportar em passos (`Steps size="small"` no topo, rodapé troca Cancelar/Continuar por
  Voltar/Descarregar). Largura típica `min(640px, 94vw)`, `max-height: 88vh`, cabeçalho e rodapé fixos
  com lista a fazer scroll no meio.
- **Nunca** um formulário completo de entidade num Modal.
- Seletor sobre uma árvore grande: navegar **um nível de cada vez** (pai → filhos → netos), com
  pesquisa em todo o ramo aberto — achatar a árvore numa lista de centenas de linhas confunde.

**Exemplo: seletor de lista** (`components/terminals/new/ResumeSessionModal.tsx`, 2026-09-29) — escolher
uma sessão gravada para retomar, com a pasta já conhecida (nenhum campo de pasta, nome, ou modo, só a
lista):

```tsx
<Modal open={path !== null} onCancel={onClose} width="min(640px, 94vw)"
       title={<>Retomar sessão — <span className="font-mono">{folderName(path)}</span></>}
       footer={<div className="flex justify-end gap-2">
         <Button onClick={onClose}>Cancelar</Button>
         <Button type="primary" disabled={!selected} loading={submitting} onClick={submit}>Retomar sessão</Button>
       </div>}>
  <div className="border border-border rounded-md overflow-hidden max-h-[420px] overflow-y-auto" role="listbox">
    {items.map((item) => (
      <button role="option" aria-selected={item.id === selected} onClick={() => setSelected(item.id)}
              className={`w-full text-left px-3 py-2.5 border-0 border-b border-border last:border-b-0 ${
                item.id === selected ? 'bg-surface-3 shadow-[inset_0_0_0_1px_var(--wfa-color-accent-border)]' : 'hover:bg-surface-2'
              }`}>
        {/* … */}
      </button>
    ))}
  </div>
</Modal>
```

- Cabeçalho e rodapé fixos (o `Modal` do antd já faz isto); só a lista faz scroll (`max-h-[…] overflow-y-auto`).
- Linha selecionada: `bg-surface-3` + contorno interior `shadow-[inset_0_0_0_1px_var(--wfa-color-accent-border)]`
  (nunca `border` a mais — mudava o tamanho da linha).
- `Modal.titleFontSize: 18` já vem do tema (`theme.ts` → `components.Modal`) — não repetir a escala
  20/26 do título do Drawer aqui.
- Nasceu de substituir um Drawer partilhado (pasta + modo + sessão + nome) que só tinha um entry point
  real (o ícone "Retomar" de um projeto já escolhido) — um seletor centrado, sem os campos que esse
  entry point nunca precisava, é menos bloat do que um formulário completo com metade desligada
  ([[../../../features/terminais|terminais]] passo 13, "Substituído 2026-09-29").

**Exemplo: utilitário de um campo** (`components/upwork/CreateProjectModal.tsx`, 2026-10-26, Chrome headless) — colar o
acordo e criar o projeto: um `TextArea` só, RHF + Zod, `min(640px, 94vw)`, rodapé com o que a ação faz à esquerda
(caption `text-3`) e Cancelar · **Criar projeto** à direita. Um Modal e não um Drawer: não edita a entidade, dispara uma
ação com um dado.

**Variante: seletor de um clique** (`components/terminals/PreviewPortsModal.tsx`, 2026-10-23, verificado em Chrome
headless) — quando a escolha é uma só, curta (2-5 linhas) e fácil de desfazer, cada linha é a ação: sem estado
"selecionado" nem botão de confirmar, só Cancelar no rodapé; a linha clicada mostra "a ligar…" e as outras ficam
`disabled` até a resposta chegar. Largura `min(520px, 94vw)`. Com consequências (apagar, sobrescrever), não: aí é
selecionar + confirmar, como no `ResumeSessionModal`.

**Variante: aviso que só fecha com OK** (`components/usage/UsageLimitModal.tsx`, 2026-11-01, verificado em Chrome
headless): para um aviso que não pode passar despercebido (o limite da quota). Usa `closable={false}`,
`mask={{ closable: false }}` e `keyboard={false}`, ou seja, sem ✕, sem clicar fora e sem Esc. O rodapé é um único
botão primário **OK**, que recebe o foco ao abrir (`afterOpenChange`). Largura 440, como as confirmações. O texto
explica a consequência e o número vai numa caixa `state-wait-subtle` com borda `state-wait-border` e texto `warning`.
Enquanto o modal anima a fechar, o conteúdo mostra o último aviso; sem isso, o título ficava vazio durante a animação.
Nunca usar esta variante numa ação: é só para informar. Para escolher, usa-se `useConfirm()`.

**Variante: terminal numa janela** (`components/accounts/AccountLoginModal.tsx`, 2026-11-05, verificado em Chrome headless):
um terminal que não pertence a nenhum projeto, para um gesto único. Largura `min(1000px, 94vw)`, terminal com `h-[60vh]`.
`keyboard={false}` e `mask={{ closable: false }}`, porque o Esc pertence ao `claude`. O `TerminalView` só monta depois do
`afterOpenChange`, senão a janela tira-lhe o foco ao abrir, e leva `autoFocus`, porque o `focused` chega antes de o xterm.js existir. `stopPropagation` no `onKeyDown` à volta dele, para os atalhos
da app não atuarem na página por trás. `zIndex={900}`, para ficar por baixo do `useConfirm()`, cujo portal pode já existir
antes dela no `<body>`. Rodapé com o estado à esquerda (caption `text-3`) e a ação à direita.

## Drawer com uma lista de escolha única e ações por linha (2026-11-03)

`components/accounts/AccountsDrawer.tsx`, verificado em Chrome headless. Parte do rádio das Definições, mas cada linha
também tem dados e ações, e um `<button>` não pode conter outros. Por isso a linha é um `<div>` com a moldura
(`border-accent-border bg-accent-subtle` quando selecionada), e só o cabeçalho dela é o `<button role="radio">`. Os dados
e as ações (`type="text" size="small"`) ficam por baixo. Renomear troca as ações pelo formulário, dentro da linha.

## Drawer de ficha: leitura e edição no mesmo drawer (2026-11-08)

**Abre-se em qualquer página** (2026-12-11): vive no `AppLayout` (`contexts/ProjectInfosContext.tsx`) e chama-se com
`useSharedProjectInfos().openProjectInfo(project)`; nunca se navega para `/projects` só para o abrir. Enquanto a ficha não foi
lida mostra um `Spin` (ou o erro com "Tentar de novo") e **Editar** fica desativado, para uma ficha vazia não substituir a gravada.

`components/projects/ProjectInfoDrawer.tsx` (a ficha de um projeto, spec informacao-dos-projetos), verificado em Chrome
headless (`scripts/verify/project-drawer.mjs`, 33/33). **Large** (900): a ficha tem ambientes com muitos campos. Um
registo que se lê muitas vezes e se edita poucas não precisa de dois drawers:

- **Leitura por omissão**, rodapé **Apagar ficha** (`type="text" danger`, com `useConfirm()`) à esquerda e Fechar ·
  **Editar** (`primary`) à direita. **Editar** troca o corpo pelo formulário *no mesmo drawer*; o rodapé passa a Cancelar ·
  **Guardar**, com a nota "Fica só nesta máquina…" à esquerda. Cancelar volta à leitura sem fechar.
- O `useForm` vive **no drawer**, não no formulário: o rodapé precisa do `handleSubmit`, do `isValid` e do `isDirty`. O formulário
  recebe o `form` e só desenha campos. `values` mantém-no igual à ficha gravada (sem efeito nenhum); ao gravar, a ficha nova entra e o
  formulário limpa-se sozinho. **Guardar** desativado enquanto nada mudou.
- Quem abre decide o modo: o pai muda a `key` do drawer a cada abertura (recomeça em leitura, ou em edição com `startEditing` —
  o botão **Adicionar informação** do cartão) e guarda o caminho do projeto sem o limpar ao fechar, para o conteúdo não esvaziar
  durante a animação.
- Secções com `h3` 16/600 e hairline por baixo; um grupo repetido (ambiente) é uma `fieldset` em `surface-2` com borda `border`.
- O `useFieldArray` usa `id` como chave: um campo de dados que se chama `id` colide — chamou-se `envId` no formulário e volta a `id`
  na conversão para o corpo do pedido.
- Um **cartão que abre um drawer** (`ProjectCard.tsx`): o cartão inteiro tem `onClick` (rato), mas o nome é um `<button>` — é por
  ele que o teclado chega lá, porque um cartão com links e botões lá dentro não pode ser ele próprio um botão. Os links e botões
  internos fazem `stopPropagation`.

## Pré-visualização de um design no drawer (2026-11-28)

`components/library/ThemePreview.tsx` ([[../../../adr/0040-tokens-dos-designs-na-biblioteca|ADR 0040]]), no topo do drawer de
um design, antes das tags. É a **única exceção** à regra "toda a cor vem dos tokens `--wfa-*`": mostra as cores de
**outro** design. Mesmo assim, o hex nunca é escrito no código. Os valores chegam do backend já validados, entram como
`--pv-*` no `style` de um contentor (`themePreviewStyle.ts`), e os elementos só leem `var(--pv-*)`.

- O CSS do design nunca entra na página. O mini-ecrã é JSX próprio com HTML simples, não antd, para não herdar o tema
  da app. Só o `<link>` do Google Fonts do design vai para o `<head>`.
- Um token em falta pinta-se com um neutro da app e a amostra fica **tracejada** (`surface-2`/`surface-3`), com
  "não definido". Nunca se deriva um valor.
- Sem tokens: uma linha `text-3` no lugar do mini-ecrã. Na lista, a faixa `ThemeSwatches` (5 quadrados de 14 px)
  dá lugar a "—".
- **Vista em cards** (2026-11-28, `ThemeCardGrid.tsx`): na tab Designs, ao lado dos chips de maturidade, há dois
  `filter-chip` só com ícone, Tabela e Cards. A escolha fica no `localStorage` (`workflow-app.library-theme-view`) e o
  omisso é a tabela. Cada card (`.theme-card` + `.card`) mostra o **mesmo `MiniScreen`** do drawer, que manda no card,
  e por baixo só o id em mono, o modo e a densidade em `text-3`, e a tag de maturidade. Sem descrição nem "serve
  para". A grelha é `auto-fill` com cards de 380 px no mínimo. O card inteiro abre **o mesmo drawer**: é um
  `role="button"` com Enter e Espaço, porque não tem nada clicável lá dentro (o mini-ecrã tem `pointer-events: none`).
  Hover e o design aberto têm fundo `surface-2`; o aberto leva também a borda `accent-border`. Um design sem tokens mostra
  "Sem pré-visualização" no lugar do mini-ecrã.

## Drawer de revisão com diff (2026-10-25)

`components/library/ImportReviewDrawer.tsx` — rever o que uma importação mudou antes de aceitar (verificado em
Chrome headless, com capturas). **Large** (900): os diffs precisam de largura.

- Secções em coluna, `gap-6`, cada uma com rótulo `text-3` 12.5: resumo (texto do backend com quebras de linha
  preservadas), triagem (lista ✓ `success` / ✕ `error` + critério + nota — forma e cor), ficheiros.
- Ficheiros num `Collapse size="small"`, abertos por omissão até 3; o cabeçalho de cada um é uma tag de mudança
  (`.tag-work` "Novo", `.tag-wait` "Alterado", `.tag-err` "Apagado") + o caminho em mono, `truncate`.
- O diff em `.diff-block` (`index.css`): mono 12/18, `surface-1`, borda `border`, raio `sm`, `max-height: 420px`
  com scroll, `white-space: pre`. Linhas `.diff-add` (`success` sobre `state-work-subtle`), `.diff-del` (`error`
  sobre `state-err-subtle`), `.diff-hunk` (`info`). Começa no primeiro `@@` — o cabeçalho do `git diff` é ruído.
  Diff vazio (o git marca o ficheiro só por fins de linha ou permissões) → uma frase em `text-3`, nunca uma caixa
  vazia. Cortado → "Cortado a 200 KB" por baixo.
- O que o contrato não permite (um ficheiro fora de `library/` e `docs/provenance.md`) ganha uma segunda tag
  `.tag-err` "Fora da biblioteca" no cabeçalho do ficheiro e um `Alert type="warning"` por cima da lista — o dono
  vê-o antes de Aceitar, não depois.
- Rodapé: à esquerda, o que a ação principal vai fazer (a mensagem do commit, mono `text-3`); à direita Fechar ·
  Descartar (`danger`, contornado, com confirmação) · **Aceitar** (`primary`).

## Confirmações

`useConfirm()` — nunca `Popconfirm`. `Modal.confirm` só quando a confirmação precisa de mais
contexto do que o diálogo partilhado permite. Ver [[buttons-and-icons]].

Visual do diálogo (protótipo "Fechar terminal"): 440 px, `surface-2`, raio `lg`, `shadow-overlay`;
título "Fechar `<nome>`?" 18/24; o texto explica a consequência ("A conversa fica gravada e podes
retomá-la…"); um aviso de contexto opcional em caixa `state-*-subtle` ("Está a trabalhar agora — o
passo em curso é interrompido"); botões Cancelar (contornado) + ação real (`danger`).

**Confirmação com um custo, não um perigo (2026-11-05)**: `useConfirm()` com `danger: false` e um componente em `message`.
`ContextSizeNotice.tsx` é o exemplo ("Continuar noutra conta", verificado em Chrome headless): frase simples em `text-2`
abaixo dos 50 mil tokens; acima, numa caixa `state-wait-subtle` com borda `state-wait-border` e texto `warning`, como no
aviso de limite. Os dados pedem-se **antes** de abrir o diálogo, para ele nunca aparecer vazio.

**Navegação por teclado (2026-09-29)**: ao abrir, o foco vai para "Cancelar" (a ação mais segura); `←`/`→`
trocam o foco entre os dois botões; `Enter` ativa o que estiver focado (comportamento nativo do
`<button>`, sem código extra). Implementado em `ConfirmDialogContext.tsx` com `afterOpenChange` + `refs`
nos dois botões — vale para **todo** diálogo aberto por `useConfirm()`, não só o de fechar terminal.

## Drift encontrado — não copiar

_Nenhum ainda._ Vigiar: um formulário de entidade dentro de um Modal; larguras soltas por domínio.

## Relacionado

[[cards]] · [[buttons-and-icons]] · [[forms-and-validation]]
