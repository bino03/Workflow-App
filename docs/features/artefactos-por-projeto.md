# Feature: Artefactos por projeto

| | |
|---|---|
| **Estado** | ✅ Implementada (2026-12-05) |
| **Criada** | 2026-12-02 |

> Escrita para uma sessão que **não viu a conversa que a originou**. Se algo só faz sentido com contexto
> externo, falta escrevê-lo.

> 📌 Desenhada via `/plan-feature` a 2026-12-02, a pedido do dono. Não substitui nenhuma entrada do ToDo nem de
> `ideas.md`. As fases estão no ToDo, um bullet cada; **o porquê de cada decisão vive aqui** e no
> [[../adr/0044-artefactos-por-projeto|ADR 0044]]. O progresso não: é do plano do `/implement-todo`.

---

## 1. O que é e porquê

Nas sessões do Claude Code, o Claude publica artefactos (páginas HTML com a ferramenta **Artifact**: relatórios,
protótipos, explicações). Hoje ficam só no claude.ai, num link solto na conversa: para os voltar a ver é preciso
encontrar o link, e abrem num browser à parte. O dono quer os artefactos **arrumados por projeto, na lateral desse
projeto, e vistos dentro da Workflow App**. Nas palavras dele: *"guardar os artefactos por projeto e para aceder a eles
ia pelo sidebar menu e lá tinha os artefactos apenas daquele projeto (…) a visualização ia ser dentro da mesma app (…)
não de um browser exterior"*.

**Como sei que está bem feito:** o dono pede ao Claude, num terminal do projeto X, "publica um artefacto com o
relatório". Segundos depois, o artefacto aparece na lateral do projeto X em "Artefactos". Clica nele e a página abre
na área principal, interativa, com os terminais a continuar a correr por trás. No dia seguinte, depois de reiniciar o
PC (o scratchpad apagou-se), continua lá e abre igual.

## 2. Âmbito

### Dentro
- **Publicados**: cada publicação da ferramenta Artifact num **terminal normal da app** fica guardada sozinha (sem
  botão), no projeto do terminal. Uma republicação do mesmo artefacto (o mesmo link) substitui a cópia: só a última
  versão.
- **Relatórios**: os ficheiros `.html` e `.md` no primeiro nível de `<projeto>/artifacts/` aparecem sozinhos, sempre a
  versão atual do disco (sem cópia).
- Lateral dos Terminais: um grupo **"Artefactos"** com os artefactos do **projeto ativo**, mais recentes primeiro.
- Visualizador na **área principal**, no lugar da grelha, com um botão para voltar aos terminais (que continuam a
  correr). HTML num iframe isolado **com scripts e rede**; Markdown com o componente `Markdown` da app.
- Ações: abrir no claude.ai (publicados), recarregar, apagar (só a cópia de um publicado; o claude.ai não é tocado).
- Artefactos feitos a partir de um **tipo** (decks, canvas do Claude Design): aparecem na lista, mas só com "Abrir no
  claude.ai" (a página é do tipo e não existe no disco).

### ⛔ Fora — não implementar nesta feature
- **Embeber o claude.ai** (`X-Frame-Options: SAMEORIGIN`, e precisaria da sessão do claude.ai na app).
- Artefactos publicados **fora de um terminal normal da app**: o chat do claude.ai, um `claude` aberto à mão, as
  sessões guiadas (criação, Upwork, importações), e os publicados antes desta feature (nada de ler transcripts
  antigos).
- **Histórico de versões** (o claude.ai já o tem). Só a última cópia.
- O que depende do runtime do claude.ai dentro da página: dados partilhados, conectores, `window.claude`, comentários.
  Na cópia isso fica partido, e é aceite.
- Renomear, mover entre projetos, pastas, etiquetas ou pesquisa nos artefactos.
- Subpastas de `<projeto>/artifacts/` e outros formatos (PDF, imagens soltas). Só `.html`/`.md` no primeiro nível.
- Editar um relatório na app; apagar outros ficheiros do projeto (só um relatório, ver §7 e o ADR 0046).
- Ver artefactos pelo bot do Telegram ou noutra página da app (Projetos, Biblioteca).
- Um limite global de espaço em `DATA_DIR/artifacts/`.

> Esta lista impede uma sessão futura de expandir o âmbito sozinha.

### Segunda fase (se houver)
- Subpastas de `artifacts/` e PDFs/imagens; mover um artefacto para outro projeto; o artefacto num painel da grelha,
  ao lado de um terminal (o dono preferiu a área principal, mas falou-se nisto).

## 3. O ponto de partida e as decisões

**O que existe hoje** (medido a 2026-12-02):
- **O hook das sessões**: `backend/src/terminals/sessionState.ts`. O `hookScript()` (l. 39) gera o
  `DATA_DIR/session-hook.cjs`, que corre em **todos** os `PostToolUse` (`sessionStateHooks()`, l. 142-155) dos terminais
  normais, ligado ao terminal por `WFA_TERMINAL_ID`. Já tem dois gravadores por evento, que são o molde do novo:
  `recordPush` (l. 79, o PUSH do Bash → `push.json`) e `recordAgent` (l. 89, um ficheiro por agente). Escreve em
  `DATA_DIR/session-state/<terminal>/`, que é **apagado antes de cada lançamento e ao fechar** (`docs/database.md` →
  "O que vive onde"). Por isso o backend tem de copiar logo.
- **O watcher**: `backend/src/terminals/sessionStateWatcher.ts` (`SessionStateChange = {terminalId, path}`, l. 9),
  criado em `backend/src/app.ts:164` e partilhado com o `DeployTrigger` (`backend/src/projectInfo/deployTrigger.ts:43`)
  e com o canal de eventos.
- **O canal de eventos**: `GET /api/terminals/events/ws` (`backend/src/terminals/events.gateway.ts:17`, ADR 0038). Hoje
  só envia `{type:'terminal', id, activity, agents}` (`backend/src/terminals/terminalEvents.ts:85`, tipo em
  `protocol.ts:41`).
- **O que o hook recebe**, medido nos transcripts locais (`toolUseResult` = o `tool_response` do `PostToolUse`):
  - Página a partir de um HTML: input `{file_path, files?, root?, url?, title?}`; resultado
    `{url, artifact_id, path, title, seq, version, icon, owned, updated, audience, contract, liveSubscription}`, sem `type`.
  - A partir de um tipo: o resultado traz `type: {url, …}` e `type_files`; na criação, o input tem `type_url` e não tem
    `file_path`. Os `file_path` seguintes são dados (`canvas.json`, `.dc.html`), não uma página.
  - `artifact_id` é um UUID estável entre republicações; o `url` também.
- **Projeto de um terminal**: `frontend/src/components/terminals/projects.ts:38` junta os terminais por
  `terminal.cwd === project.path`, sem normalizar.
- **A lateral**: `frontend/src/components/terminals/TerminalSidebar.tsx` (291 linhas). O grupo `TERMINAIS` está na l. 216
  (`SidebarGroup`, de `SidebarGroup.tsx`). A página é `frontend/src/pages/TerminalsPage.tsx` (1038 linhas): a grelha
  na l. 969, a `<main>` na l. 995.
- **O molde "por projeto"**: as tarefas (ADR 0037). `backend/src/projectTasks/` (4 rotas: GET com `projectPath`, POST,
  PATCH, DELETE), `frontend/src/hooks/useProjectTasks.ts`, `docs/database.md` → "Tarefa por projeto".
- **O molde do iframe isolado**: `frontend/src/components/library/StructureMockup.tsx` (ADR 0043). Aqui é outro caso
  (scripts permitidos, ficheiros de apoio), por isso servido por URL e não por `srcdoc`.
- **Cookie de sessão** `SameSite=strict`, `httpOnly` (`backend/src/auth/auth.routes.ts:33-34`). **A guarda isenta tudo
  fora de `/api`** (`backend/src/common/authGuard.ts:35`, `docs/security.md`).

| Decisão | Escolha | Porquê | Alternativa rejeitada |
|---|---|---|---|
| Como ver dentro da app | Cópia local num iframe isolado | O claude.ai recusa iframes e pede a sua sessão | Abrir o claude.ai (não é "dentro da app") |
| O que é um artefacto | Publicados nas sessões da app + `.html`/`.md` em `<projeto>/artifacts/` | Escolha do dono | Carregar à mão (o dono não escolheu) |
| Quando se guarda | Sempre, sozinho | Escolha do dono: nada a lembrar; apaga-se o que não se quer | Botão "Guardar" |
| Versões | Só a última | Escolha do dono; o claude.ai tem o histórico | Todas as versões |
| Quem copia | O hook regista, o backend copia | O hook não atrasa o Claude; a lógica (limites, caminhos) fica testável no backend | O hook copia (ADR 0044, opção C) |
| Relatórios | Pasta fixa `artifacts/`, lida ao vivo | Escolha do dono: basta pedir ao Claude que escreva lá | Botão "Juntar ficheiro" |
| Onde se vê | Área principal, grelha escondida mas montada | Escolha do dono; com a grelha montada, os xterm não se refazem | Painel na grelha; drawer |
| Scripts e rede | Permitidos, origem opaca | Escolha do dono: gráficos e bibliotecas de CDN têm de funcionar | Só estáticos |
| Como chegam os ficheiros ao iframe | Link com token fora de `/api` | Com o cookie `strict`, os pedidos da origem opaca iam sem sessão (401) | `srcdoc` com sessão (os ficheiros de apoio não carregam) |
| Artefacto de um tipo | Só o link | A página é a do tipo; os ficheiros locais são dados | Tentar mostrar o `.dc.html` (sai partido) |

**ADRs gerados:** [[../adr/0044-artefactos-por-projeto|ADR 0044]] (o hook guarda parte do input da Artifact; a cópia em
`DATA_DIR/artifacts/`; a rota `/artifact-view/<token>/`).

## 4. Desenho técnico

### 4.1 Dados

Fora do `state.json`, como as importações e as sessões guiadas (ficheiros por registo). **Passa pelo
`/design-database` em modo "evoluir"** antes da Fase 1 (regra 4 do `CLAUDE.md`), que acrescenta a entidade
**Artefacto** ao `docs/database.md` (secção e linha em "O que vive onde") com esta forma:

```
DATA_DIR/artifacts/<artifactId>/            artifactId = o artifact_id do claude.ai (UUID, validado)
  meta.json   { version: 1, artifactId, url, title, projectPath, terminalId,
                typed, viewable, page: 'index.html' | null,
                files: [{ path, size }], sizeBytes,
                firstPublishedAt, publishedAt, claudeVersion }
  files/      index.html (a página) + os ficheiros de apoio nos caminhos publicados
```

- `projectPath` = o `cwd` do terminal (do backend, pelo `terminalId`; o `cwd` do hook só se o terminal já não existir).
- `viewable` = `!typed && page termina em .html/.htm`.
- Escrita atómica: copia para `<artifactId>.tmp-<rand>/` e faz `rename` sobre a pasta antiga.
- **Registo do hook** (transitório): `DATA_DIR/session-state/<terminal>/artifacts/<at>-<rand>.json` =
  `{at, url, artifactId, title, version, path, files: {publicado: origem}, root, cwd, typed}`. Apaga-se depois de
  copiado. Um registo inválido apaga-se e regista-se no log.
- **Relatórios**: nada guardado. Lê-se `<projectPath>/artifacts/*.html|*.md` (primeiro nível; ficheiros regulares;
  `realpath` dentro do projeto e de `ALLOWED_ROOTS`).
- **Tokens de visualização**: só em memória, `Map<token, {target, expiresAt}>`, 12 h, máx. 200 (os mais antigos saem).

### 4.2 Endpoints

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/api/artifacts?projectPath=` | sessão | Os artefactos do projeto (publicados + relatórios), mais recentes primeiro. `projectPath` dentro de `ALLOWED_ROOTS` (`FOLDER_001`) |
| DELETE | `/api/artifacts/:artifactId` | sessão | Apaga a cópia de um publicado (a pasta). `204` |
| POST | `/api/artifacts/view` | sessão | `{kind:'published', artifactId}` ou `{kind:'report', projectPath, name}` → `{url: '/artifact-view/<token>/<página>'}` |
| GET | `/api/artifacts/report?projectPath=&name=` | sessão | O texto de um relatório `.md` (`text/plain`, até 2 MB) |
| GET | `/artifact-view/:token/*` | **token** (fora de `/api`) | Os ficheiros desse artefacto. Cabeçalhos: `Content-Security-Policy: sandbox allow-scripts allow-popups allow-forms allow-modals allow-downloads`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`. Token inválido ou expirado → 404; caminho fora da pasta → 404 |

Canal de eventos (`/api/terminals/events/ws`): mensagem nova `{type: 'artifacts', projectPath}`, enviada depois de
copiar ou apagar um publicado e quando o hook vê uma escrita em `artifacts/` (Fase 3).

### 4.3 Tipos / DTOs

```ts
// backend/src/artifacts/artifacts.schemas.ts — espelho em frontend/src/types/artifacts.ts
type ArtifactView = {
  id: string;                 // publicado: o artifactId · relatório: 'report:' + name
  kind: 'published' | 'report';
  title: string;              // publicado: o título · relatório: o nome do ficheiro sem extensão
  format: 'html' | 'md';
  viewable: boolean;          // false = só "Abrir no claude.ai"
  url: string | null;         // o link do claude.ai (só publicados)
  name: string | null;        // relatório: o nome do ficheiro
  sizeBytes: number;
  updatedAt: string;          // publicado: publishedAt · relatório: mtime
};
```

Schemas zod: o registo do hook (`hookRecordSchema`), o `meta.json` (`artifactMetaSchema`), a query do GET, o corpo do
POST `view` (união por `kind`).

### 4.4 Interface
- **Onde vive**: a lateral dos Terminais (`TerminalSidebar.tsx`): um `SidebarGroup id="artifacts" title="ARTEFACTOS"`
  por baixo de `TERMINAIS`, com a contagem. Linha: ícone (página / Markdown / link para os de um tipo), título
  truncado, data relativa; um menu de contexto com "Abrir no claude.ai" e "Apagar cópia" (este com `useConfirm()`).
- **Como se chega lá**: escolher o projeto (seletor); o grupo mostra os desse projeto. Clicar numa linha abre o
  **`ArtifactViewer`** na área principal (`TerminalsPage.tsx`, no lugar da `TerminalGrid`, que fica montada com
  `hidden`). Cabeçalho do visualizador: título, tipo, data; botões **Terminais** (voltar; também `Esc` fora do
  iframe), **Recarregar**, **Abrir no claude.ai** (se houver link) e **Apagar cópia** (publicados).
- **Ficheiros novos**: `frontend/src/types/artifacts.ts`, `services/artifactsService.ts`, `hooks/useProjectArtifacts.ts`,
  `components/artifacts/{ArtifactsGroup,ArtifactViewer,ArtifactFrame}.tsx`.
- **Estado vazio** do grupo: "Ainda sem artefactos. Pede ao Claude para publicar um, ou para escrever em
  `artifacts/`."
- **Sem projeto ativo**: o grupo não aparece.
- **Visibilidade por role**: não há roles (utilizador único, ADR 0003).
- Convenções visuais: [[../skills/references/frontend-visual-consistency]]; o grupo imita o `TERMINAIS`.

### 4.5 Códigos de erro novos
| Código | HTTP | Mensagem no frontend |
|---|---|---|
| `ARTIFACT_001` | 404 | "Este artefacto já não existe." |
| `ARTIFACT_002` | 409 | "Este artefacto vem de um tipo do claude.ai e só se abre lá." |
| `ARTIFACT_003` | 404 | "Este relatório já não está na pasta artifacts/ do projeto." |

`FOLDER_001` (já existe) para um `projectPath` fora de `ALLOWED_ROOTS`.

## 5. As fases, na ordem das dependências

Cada fase **entra em uso sozinha**. Tiers: `opus` (ainda há uma decisão, ou mexe em permissões, schema
partilhado, segurança — na dúvida, `opus`) · `sonnet` (o desenho está fechado aqui).

**Sessões**: fases 1-2 em `opus` (hook partilhado, dados novos, uma rota fora de `/api`) · fase 3 em `sonnet`.

> ⚠️ Todas mexem no backend: **nunca a partir de um terminal servido pela 7400 em `npm run dev`** (regra 8 do
> `CLAUDE.md`). Um hook novo só vale para terminais **lançados depois** de o backend reescrever o `session-hook.cjs`.

### Fase 1 — Os artefactos publicados ficam guardados e aparecem na lateral
- **Ficheiros**: `/design-database` (evoluir) → `docs/database.md`; `backend/src/terminals/sessionState.ts`
  (`recordArtifact` no `hookScript`, ao lado do `recordPush`); `backend/src/artifacts/{artifacts.schemas.ts,
  artifactStore.ts, artifactIngest.ts, artifacts.routes.ts}` (GET e DELETE); `backend/src/app.ts` (registo, ingestão
  ligada ao `SessionStateWatcher`); `backend/src/terminals/{protocol.ts,terminalEvents.ts}` (mensagem
  `artifacts`); `backend/src/common/errors.ts` + `frontend/src/errors/errorMessages.ts` (`ARTIFACT_001`);
  `frontend/src/{types/artifacts.ts,services/artifactsService.ts,hooks/useProjectArtifacts.ts}`;
  `frontend/src/components/artifacts/ArtifactsGroup.tsx`; `TerminalSidebar.tsx`. Nesta fase, clicar abre o claude.ai
  num separador novo (a Fase 2 troca isso pelo visualizador). Testes: `backend/test/artifacts.test.ts` (ingestão: página
  + ficheiros, republicação substitui, tipo → só meta, caminhos com `..`/absolutos recusados, limites, registo
  inválido apagado; rotas: 401 sem sessão, `FOLDER_001`, DELETE) e o teste do hook em `backend/test/sessionState.test.ts`
  (um `PostToolUse` Artifact grava o registo **sem** `edits`; outras ferramentas não).
- **Skill**: `/design-database` (evoluir), depois `skill-add-backend-feature` e `skill-frontend-design-system`.
- **Tier**: `opus`
- **Aceite quando**: os testes passam e, ao vivo, num terminal novo da app, o Claude publica um artefacto HTML com um
  ficheiro de apoio. Em menos de 2 s aparece em "Artefactos" na lateral desse projeto (e não noutro), com
  `DATA_DIR/artifacts/<id>/files/` completo. Uma republicação não duplica a linha. "Apagar cópia" tira-a.

### Fase 2 — Ver um artefacto dentro da app
- **Ficheiros**: `backend/src/artifacts/{artifactViewTokens.ts,artifactView.routes.ts}` (POST `/api/artifacts/view` e
  GET `/artifact-view/:token/*`, registado **fora** de `/api`, com os cabeçalhos da secção 4.2); `ARTIFACT_002`;
  `frontend/src/components/artifacts/{ArtifactViewer,ArtifactFrame}.tsx`; `TerminalsPage.tsx` (área principal: o
  visualizador no lugar da grelha, a grelha `hidden`); `ArtifactsGroup.tsx` (clicar abre o visualizador);
  `docs/security.md` (a rota por token), `docs/api.md`. Testes: tokens (expiram, um token só abre o seu artefacto,
  `..` → 404, cabeçalhos presentes) e `scripts/verify/artifacts-viewer.mjs` (cenário CDP numa instância nova).
- **Skill**: `skill-add-backend-feature` + `skill-frontend-design-system`; segurança: [[../security]] e o
  [[../adr/0004-exposicao-e-modelo-de-ameaca|ADR 0004]].
- **Tier**: `opus`
- **Aceite quando**: no cenário, um artefacto com um `<script>` e um CSS de apoio abre na área principal. O script
  corre (escreve no DOM) e o CSS carrega. Um `fetch('/api/terminals')` feito pela página não devolve a lista
  (origem opaca, sem cookie). A resposta traz o `sandbox` na CSP e `no-referrer`. "Terminais" volta à grelha sem
  refazer os terminais. Um artefacto de um tipo só oferece "Abrir no claude.ai".

### Fase 3 — Relatórios da pasta `artifacts/` do projeto
- **Ficheiros**: `backend/src/artifacts/projectReports.ts` (listar `.html`/`.md` do primeiro nível, `realpath`
  contido); GET `/api/artifacts` passa a juntar os relatórios; GET `/api/artifacts/report`; POST `view` com
  `kind:'report'`; `ARTIFACT_003`; no `hookScript`, um `PostToolUse` `Write`/`Edit` cujo `file_path` esteja em
  `<cwd>/artifacts/` grava `artifacts-touch.json`, para o evento `artifacts`; `ArtifactViewer.tsx` (Markdown com
  `components/common/Markdown.tsx`). Testes do backend + o cenário da Fase 2 alargado.
- **Skill**: `skill-add-backend-feature` + `skill-frontend-design-system`.
- **Tier**: `sonnet`
- **Aceite quando**: pedir ao Claude "escreve um relatório em artifacts/relatorio.md" faz aparecer a linha na lateral
  sem recarregar a página. Abre formatado e mostra a versão nova depois de outra edição. Um `.html` em `artifacts/`
  abre no mesmo visualizador. Um ficheiro em `artifacts/sub/` e um `.pdf` não aparecem.

## 6. Perguntas em aberto

| Pergunta | Bloqueia | Notas |
|---|---|---|
| ~~O `tool_response` que chega ao **hook** é igual ao `toolUseResult` dos transcripts?~~ | — | ✅ Respondida a 2026-12-05 no teste ao vivo: o Claude Code 2.1.337 publica pelo MCP `claude-artifacts`, cujo resultado chega como blocos de texto com JSON (`{slug, url, title, version}`); o hook lê os dois formatos. Ver "Desvios" abaixo |
| Um artefacto sem `file_path` local (publicado só com `files`, ou criado a partir de um tipo) | Não | Tipo → só meta (decidido). Sem página → `viewable: false` |
| Quanto espaço vai ocupar | Não | Sem limite global (fora do âmbito); a lateral mostra o tamanho. Rever se `DATA_DIR/artifacts/` passar de ~1 GB |

## 7. Desvios ao desenho

- **2026-12-05 — Publicações pelo MCP `claude-artifacts`** ([[../adr/0045-artefactos-publicados-pelo-mcp|ADR 0045]], com o
  dono). As secções 3 e 4 descrevem só a ferramenta `Artifact`. Ao vivo, o Claude publica com `publish_files` (caminhos no
  disco), `publish_version` (HTML inline) e `edit_version` (só substituições). O hook reconhece as três e regista o
  caminho do transcript e o id da chamada, sem texto. O backend lê o `content`/`edits` do `.jsonl` e um `publish_files`
  em `patch` mantém os ficheiros não nomeados. O registo do hook ganhou `source`, `transcript`, `toolUseId`, `mode`,
  `remove` e `editPath` ([[../database]]).
- **2026-12-05 — A página com `root`** (ferramenta `Artifact`): fica no seu caminho sob o `root` (ex.:
  `project/Main.html`) e não como `index.html`, senão os links relativos para os ficheiros de apoio partiam. `meta.page`
  guarda esse caminho.
- **2026-12-05 — Fase 2, pormenores que a spec não fixava**: o link do `view` aponta para a página (`…/<token>/<meta.page>`)
  e não para a pasta, para os caminhos relativos resolverem. O visualizador segue a lista do grupo: uma republicação
  recarrega-o com um token novo, e se a cópia sair, ele fecha. Também fecha ao escolher um terminal ou ao mudar de
  projeto. O `TerminalsHeader` fica escondido com a grelha (o visualizador tem o seu cabeçalho). Um URL sob
  `/artifact-view` que o router nem casa (p. ex. `%2e%2e`) recebe o mesmo 404 simples, pelo not-found global.
- **2026-12-05 — Apagar relatórios** ([[../adr/0046-apagar-relatorios-do-projeto|ADR 0046]], com o dono, antes da Fase 3):
  um relatório também se apaga na app, e isso apaga o ficheiro de `artifacts/` (confirmação; só um `.html`/`.md` do
  primeiro nível). `DELETE /api/artifacts/report?projectPath=&name=`. Apagar no claude.ai continua de fora.
- **2026-12-06 — Galeria em vez do grupo da lateral** (com o dono, depois de ver 8 propostas num canvas do claude.ai; a
  escolhida foi a "F · botão na lateral", mas a ocupar a área dos terminais). A §4.4 descrevia um grupo ARTEFACTOS na
  lista da lateral; o dono não gostou de o ver misturado com os terminais e os ramos. Agora: um botão na linha do
  projeto (ao lado das tarefas) com a contagem e um ponto quando há artefactos novos; clicar abre a **galeria**
  (`ArtifactsGallery.tsx`), cartões com filtros Todos / Publicados / Relatórios, no lugar da grelha (que fica
  `hidden`). Um cartão abre o visualizador; o voltar dele ("Artefactos", ou `Esc`) regressa à galeria, e a galeria
  volta aos terminais ("Terminais", `Esc`, ou o mesmo botão). O menu de cada cartão ("⋯" ou clique direito) é o de
  antes. O "visto" fica no `localStorage` ([[../database]]). O atalho é a ação `toggleArtifacts` ("Abrir / fechar os
  artefactos do projeto"), **sem tecla por omissão**, por pedido do dono: fica nas Definições → Atalhos para a pôr
  quando quiser. Com tecla, o botão mostra-a no título e a barra de estado também.
- **2026-12-06 — A galeria por dia** (pedido do dono): os cartões agrupam-se pelo dia do `updatedAt` (hora local),
  mais recentes primeiro, cada dia com um título — "Hoje", "Ontem", ou "quinta, 3 dez" (com o ano, se for outro) —
  e a contagem ("2 artefactos"). No cartão fica só a hora. Um filtro que deixa um dia vazio não mostra esse dia.
- **2026-12-06 — Canvas dentro da app e resumo** ([[../adr/0047-canvas-dentro-da-app-e-resumo-dos-artefactos]]):
  o dono quer ver tudo na app. Os ficheiros de um tipo passam a copiar-se; um canvas do tipo Design vê-se quadro a quadro
  (`ArtifactCanvas.tsx`, cada `.dc.html` num iframe sem scripts). Todos os artefactos têm um resumo lido do conteúdo, no
  cartão e no topo do visualizador. Os outros tipos continuam só com o link.

## Relacionado

[[../adr/0044-artefactos-por-projeto]] · [[../adr/0031-estado-das-sessoes-por-hooks]] ·
[[../adr/0038-canal-de-eventos-das-sessoes]] · [[../adr/0043-maquetas-das-estruturas-num-iframe-isolado]] ·
[[../adr/0037-tarefas-por-projeto]] · [[skill-plan-feature]] · [[skill-implement-todo]] · [[../adr/README]]
