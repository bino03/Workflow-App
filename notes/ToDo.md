# ✅ ToDo

**Próximas implementações — fonte de verdade para o que está pronto a ser implementado.**

Usa `/implement-todo` para analisar, priorizar e implementar os itens daqui.

---

## MVP — a detalhar

Da entrevista. ⚠️ = ainda por especificar — o `/implement-todo` pergunta os detalhes (ou `/plan-feature`,
quando levar várias sessões).

- [ ] ⏳ Spec [[../docs/features/pre-visualizacao|pré-visualização remota]] — **7/8 passos feitos (2026-10-23)**, código com push; falta só o **passo 8, comigo**: instalar o Tailscale no PC remoto (mesma conta), pôr um `npm run dev` a correr num terminal da app, `Alt+L` ou `/preview`, abrir o link fora de casa, medir a velocidade, e fechar o terminal para ver o aviso. Checklist em [[verificacao-browser-pendente]] → "passo 8"; o que falta documentar depois está na spec §6. `/implement-todo` → "Implementar a partir de uma spec". ([[../docs/adr/0018-pre-visualizacao-por-tailscale-serve|ADR 0018]]; veio de `ideas.md`: "Botão Pré-visualizar num terminal")

- [ ] Spec [[../docs/features/upwork|Upwork]] (11 passos, **10 feitos — 2026-10-26**; falta o 11, comigo: uma candidatura real) — secção **Upwork**: colo um anúncio e uma skill nova do Workflow (`/upwork-proposal`, sessão guiada) gera análise "vale a pena?", carta, respostas de triagem, plano técnico e perguntas ao cliente; a candidatura fica com estado (enviada → entrevista → oferta → ganha/perdida), a mesma conversa ajuda nas mensagens do cliente, e **só quando ganha** passa a projeto pelo `/create` guiado. A app nunca toca na Upwork (ToS). Começa pelos ADRs (app 0022, Workflow 0012). `/implement-todo` → "Implementar a partir de uma spec". (pedido direto do dono, 2026-10-26)

- [ ] `opus` "Continuar no Claude app" — **pôr na 7400 e verificar a sério, comigo**: reinicia o backend e mata os terminais (combinar o momento). Criação real → botão → a sessão no Claude app → pergunta com opções e permissão respondidas lá (e uma **recusa**, para ver o formato) → a página mostra-as no feed ("Manter aberto") ou só o aviso ("Esconder aqui").


---

## Estruturas de interface no /create

Lado da app de um item do ToDo do **Workflow** ("Pré-visualização da estrutura da interface no `/create`", secção
"Frontend sem cara de IA"), onde estão as decisões. O catálogo vive em `library/frontend/structures/` do Workflow
(passo 1 de lá) e esta parte depende dele.

- [x] `sonnet` **Esboço nas perguntas da criação guiada** — **feito (2026-12-02)**, ver `whatIveDone`: o `questionSchema` (`backend/src/guided/guided.schemas.ts:14`)
  e o tipo `Question` do frontend não têm o campo `preview` das opções da `AskUserQuestion`, por isso a app deita-o
  fora. Aceitá-lo (opcional, texto) e mostrá-lo no `QuestionCard` como bloco monoespaçado da opção em foco ou
  escolhida, como faz o terminal. Teste de rotas + cenário no browser. (pedido do dono, 2026-12-01)
- [x] `opus` **Biblioteca → Designs com "Identidades" e "Estruturas"** — **feito (2026-12-02)**, ADR 0043, ver `whatIveDone`. Decidido pelo dono: iframe com o HTML do catálogo; o botão é um link "Ver desenhadas" no cartão da pergunta. (o dono: *"dentro de biblioteca já existe a
  parte dos designs, talvez fosse melhor criar algo dentro dos design, que separasse o que já tenho da nova parte
  estruturas"*): o ecrã Designs divide-se nos temas de hoje e nas estruturas do catálogo, com a maqueta de cada
  opção desenhada; durante uma criação guiada, um botão abre as Estruturas ao lado das perguntas. Backend lê o
  catálogo como lê os temas (só leitura, ADR 0005). ⚠️ Por decidir quando o catálogo existir: como se desenha a
  maqueta (iframe isolado com o HTML do catálogo, ou componentes React) e onde fica o botão na criação guiada.

---

## Artefactos por projeto

Spec: [[../docs/features/artefactos-por-projeto]] (decisões no [[../docs/adr/0044-artefactos-por-projeto|ADR 0044]]). **Ler a spec antes de implementar qualquer fase.** Nenhuma fase a partir de um terminal servido pela 7400 em `npm run dev`. (pedido do dono, 2026-12-02)

- [ ] `opus` Fase 1 — Os artefactos publicados ficam guardados e aparecem na lateral — um artefacto publicado num terminal da app aparece em "Artefactos" desse projeto em < 2 s, com a cópia completa em `DATA_DIR/artifacts/` · [[../docs/features/artefactos-por-projeto]] → "Fase 1"
- [ ] `opus` Fase 2 — Ver um artefacto dentro da app — abre na área principal com scripts e CSS de apoio, sem chegar à API da app (origem opaca, token) · [[../docs/features/artefactos-por-projeto]] → "Fase 2"
- [ ] `sonnet` Fase 3 — Relatórios da pasta `artifacts/` do projeto — um `.md`/`.html` escrito pelo Claude em `artifacts/` aparece e abre sem recarregar · [[../docs/features/artefactos-por-projeto]] → "Fase 3"

---

## Manutenção

- [ ] `sonnet` Vigiar o node-pty 1.2.0-beta.18 ([[../docs/adr/0029-node-pty-beta-1-2|ADR 0029]], `proposto`): (1) quando sair a **1.2 estável**, subir (`npm view node-pty dist-tags`), correr a suite e passar o ADR a `aceite`; (2) confirmar no uso real (dias de terminais a abrir/fechar) que o backend não morre sem erro JS — se morrer, procurar no stderr a asserção `uv_fs_close` ([[../docs/backend-conventions]] → node-pty). Resta um SIGABRT raro só em `--pool=threads` (2/24; forks 4/4). Investigação completa em `notes/roadmap/plans/archive/2026-11-08-teste-worker-intermitente.md`. (encontrado pelo /implement-todo, 2026-11-01; reduzido a vigiar a 2026-11-12) · **Verificado 2026-12-02: ainda beta** (`latest` 1.1.0; saiu a **1.2.0-beta.19** a 2026-12-01 — não se sobe a outra beta sem razão, só à estável; antes verificado a 2026-11-21 e 2026-11-19).

---

## How to Use

- Tens uma ideia? `/refine-idea` — lê o vault, pergunta o que falta e escreve o item aqui (ou em [[ideas]])
- Novos itens na secção temática certa (criar uma secção se nenhuma encaixa)
- Itens incompletos/ambíguos com ⚠️ — o `/implement-todo` pergunta os detalhes antes de implementar
- **Tier de modelo** no início de cada item: `opus` (há uma decisão, contrato, schema, segurança) ou
  `sonnet` (sabe-se o quê, onde e como se verifica). Abre a sessão no modelo dos itens que vais fazer;
  um item sem tier recebe-o do `/implement-todo` depois da investigação. Critérios em
  [[ai-workflow]] → "Tiers de modelo"
- **O feito sai daqui no mesmo momento**: apaga-se o bullet (e o `> Decidido` por baixo) e escreve-se a
  entrada em [[whatIveDone]]. Nada de `[x]`, `~~riscado~~` ou blocos "✅ concluído": cada linha daqui é
  lida em todas as invocações. Se falta só o browser, a pendência vai para o ficheiro de verificação
  pendente, não fica aqui
- Item feito em parte: reescreve-se para dizer só o que falta. Uma secção sem itens por fazer apaga-se
