# 🗄️ Base de dados — estado persistido

> ✅ **Modelo decidido a 2026-09-28** (`/design-database`, [[adr/0009-estado-em-ficheiro-json]]) — **sem base
> de dados**: um ficheiro `state.json` escrito só pelo backend. **`StateStore` ✅** (`backend/src/state/`: ler, validar, limites, fila de
> escrita); as coleções ainda não têm quem lhes escreva — chegam com a feature Terminais.
> Migrações: nenhuma — o schema tem `version`; mudanças de schema são funções `migrate(vN → vN+1)` no
> código que o lê, nunca edição à mão de ficheiros antigos.

## O que vive onde

| Dado | Onde | Sobrevive a um reinício? |
|---|---|---|
| Terminais abertos (para reabrir), histórico de fechados, pastas recentes/favoritas, atalhos alterados, ficha de cada projeto (hosting, URLs, deploys) | `state.json` em `DATA_DIR` | ✅ |
| Terminal a correr (PTY, estado, código de saída) | memória do backend (`TerminalManager`) | ❌ — o processo morre com o backend |
| Pré-visualização de um terminal (porta de dev, porta HTTPS, link) | memória do backend (`PreviewService`, [[adr/0018-pre-visualizacao-por-tailscale-serve]]) — o `serve` em si fica no daemon do Tailscale | ❌ — e no arranque o backend desliga as portas da gama `PREVIEW_HTTPS_PORTS` que tenham ficado servidas |
| Scrollback | memória do backend | ❌ — de propósito: é conteúdo sensível, e a conversa já está no `.jsonl` do Claude Code |
| Sessão de login | memória do backend | ❌ — [[adr/0003-auth-utilizador-unico]] |
| Passkeys (só a parte pública: id, chave pública, contador, nome, datas) | `DATA_DIR/passkeys.json` — `{version: 1, passkeys: []}`, máx. 20, escrito só pelo `PasskeyStore` (`backend/src/auth/passkeyStore.ts`), escrita atómica, e **só fica em memória depois de estar no disco**. À parte do `state.json` de propósito: credenciais não se misturam com estado de terminais ([[adr/0015-passkeys-webauthn]]). Inválido → o backend não arranca | ✅ |
| Challenges WebAuthn por usar | memória do backend (uso único, 5 min, máx. 100) | ❌ — um reinício só obriga a recomeçar a cerimónia |
| Modo de layout (foco dividido / grelha) | `localStorage` do browser | ✅ por dispositivo |
| Lateral dos Terminais escondida | `localStorage` do browser, chave `workflow-app.sidebar-collapsed`: `'1'` escondida, `'0'` visível (`pages/TerminalsPage.tsx`) | ✅ por dispositivo |
| Painel de tarefas por projeto aberto | `localStorage` do browser, chave `workflow-app.tasks-panel-open`: `'1'` aberto, `'0'` ou ausente fechado (o protótipo abre fechado). É global e não por projeto ([[adr/0037-tarefas-por-projeto]]) | ✅ por dispositivo |
| Lista de candidaturas da Upwork escondida | `localStorage` do browser, chave `workflow-app.upwork-list-collapsed`: `'1'` escondida, `'0'` visível (`pages/UpworkPage.tsx`). À parte da dos Terminais: esconder uma não esconde a outra; ambas respondem ao `AltGr+.` na sua página | ✅ por dispositivo |
| Filtro de ciclo de vida da página Projetos | `localStorage` do browser, chave `workflow-app.projects-lifecycle-filter`: lista JSON dos ciclos de vida escolhidos (ex.: `["production","maintenance"]`); `[]` = Todos (`pages/ProjectsPage.tsx`). Um valor estragado ou um ciclo de vida desconhecido ignora-se, para nunca esconder projetos | ✅ por dispositivo |
| Estilo da quota na barra de título | `localStorage` do browser, chave `workflow-app.quota-style`: `rings` (dois anéis, por omissão), `concentric`, `bars` ou `pill` (`hooks/useQuotaStyle.ts`). Um valor desconhecido lê-se como `rings` | ✅ por dispositivo |
| Artefactos já vistos, por projeto | `localStorage` do browser, chave `workflow-app.artifacts-seen`: `{<caminho do projeto>: <ISO>}`, o `updatedAt` do artefacto mais recente visto na galeria (`hooks/useArtifactsSeen.ts`). Na primeira leitura de um projeto, o que já lá está conta como visto. O botão da lateral acende com os mais recentes do que isso; abrir a galeria marca-os como vistos | ✅ por dispositivo |
| Avisos de limite da quota já vistos | `localStorage` do browser, chave `workflow-app.usage-warnings`: `{<accountId>: {fiveHour90?, fiveHour100?, weekly90?}}` (`primary` ou o UUID da conta). Cada aviso guarda o `resetsAt` (ISO) da janela em que levou OK e vale até essa hora passar; ao guardar um OK, poda os já expirados de qualquer conta. O formato antigo, sem conta (`{fiveHour90?, …}`), lê-se como o da `primary` (`components/usage/usageLimits.ts`) | ✅ por dispositivo e por conta: cada browser avisa uma vez por janela de cada conta |
| Sessões gravadas (`ClaudeSession`) | `~/.claude/projects/` — do Claude Code, **só leitura** | apagadas pelo Claude Code ao fim de 30 dias (`cleanupPeriodDays`) |
| Biblioteca (`LibraryEntry`) | `WORKFLOW_PATH/library` — só leitura ([[adr/0019-importar-pelas-skills-do-workflow]]) | — |
| Estado de um terminal normal (`activity`) | `DATA_DIR/session-state/<terminal id>/state.json` — `{activity, event, at}`, o último evento que conta, escrito pelo `session-hook.cjs` ([[adr/0031-estado-das-sessoes-por-hooks]]); nunca o prompt nem a mensagem. Os agentes em `agents/<agentId>.{start,info,stop}.json` (um ficheiro por evento: `{type, at}` · `{description, type, model, at}` · `{at}`); os `done` apagam-se na mensagem seguinte do dono. Uma publicação (a ferramenta Artifact, ou `publish_files`/`publish_version`/`edit_version` do MCP `claude-artifacts`) em `artifacts/<ms>-<rand>.json` (`{at, source, url, artifactId, title, version, path, files: {publicado: origem}, root, cwd, typed, transcript, toolUseId, mode, remove, editPath}`, nunca o `content`, o `edits` nem texto do artefacto — [[adr/0044-artefactos-por-projeto]], [[adr/0045-artefactos-publicados-pelo-mcp]]), apagado pelo backend depois de copiar; e `artifacts-touch.json` = `{at}` depois de um `Write`/`Edit` em `<cwd>/artifacts/` (só para avisar a lista; os relatórios não se guardam, lêem-se do disco do projeto) | apagado antes de cada lançamento e ao fechar |
| Importação | `DATA_DIR/imports/<id>/` — `meta.json` (o terminal e a sessão), `request.json` (o pedido, contrato v1 do Workflow), `files/` (os ficheiros enviados), `result.json` (escrito pela skill). Existe da criação até aceitar/descartar; o estado deriva-se, nunca se guarda. O último hook de cada sessão em `DATA_DIR/import-events/<session_id>.json` ([[adr/0019-importar-pelas-skills-do-workflow]]) | — |
| Sessão guiada | `DATA_DIR/guided/<id>/` — `meta.json` (propósito, terminal, sessão), o ficheiro de entrada (`brief.md`, o texto do dono), `pending-<requestId>.json` (escrito pelo hook enquanto uma pergunta/permissão espera, com o `pid` do hook), `answer-<requestId>.json` (a resposta, lida e apagada pelo hook), `event.json` (o último evento: `Stop` · `UserPromptSubmit` · `Notification` · `Answered` · `SessionStart` — este marca o arranque do TUI depois de um `--resume`), `result.json` (escrito pela skill). `DATA_DIR/guided/by-session/<session_id>` tem o id — é como o hook encontra a pasta. Existe do arranque até Cancelar/Fechar; o estado deriva-se, nunca se guarda ([[adr/0020-sessoes-guiadas]]) | ✅ — e um reinício deixa-a `stopped`, com Retomar |
| Controlo de uma sessão guiada | `DATA_DIR/guided-control/<id>.json` — `{version: 1, mode: 'ask'\|'auto', startedAt, purpose?}`, escrito **só pelo backend** (ao começar e no seletor Permissões); o hook lê o modo, o início (a regra do destino novo) e o propósito (a regra `upwork` do [[adr/0022-seccao-upwork]]; sem `purpose` nas sessões de antes). Sem ficheiro (sessões de antes) = `ask`. Na pasta da sessão, `destination.json` (`{version: 1, projectPath}`) é escrito pelo `/create` depois do "Gerar" ([[adr/0021-permissoes-das-sessoes-guiadas]]) | ✅ — apagado com a sessão |
| Perfil de freelancer (Upwork) | `DATA_DIR/upwork/profile.md` — Markdown ≤ 20 000, escrito pelo backend (`PUT /api/upwork/profile`, escrita atómica). Fora dos dois repositórios: dados pessoais. Cada candidatura leva uma **cópia** para a pasta da sua sessão ao começar ([[adr/0022-seccao-upwork]]) | ✅ |
| Candidatura (Upwork) | `DATA_DIR/upwork/applications/<id>/application.json` — `{version: 1, id, title, url, clientName, status, history, connectsSpent, notes, guidedId, agreement, creationGuidedId, projectPath, archived, createdAt, updatedAt}` (zod em `backend/src/upwork/upwork.schemas.ts`), escrito **só pelo backend**, escrita atómica, com o anúncio ao lado em `job.md` (o da sessão vai-se ao arquivar; é dele que sai o brief do projeto). Uma pasta sem registo válido não conta. A sessão guiada da candidatura é a linha "Sessão guiada" acima, com `job.md` e `profile.md` como entrada; o pacote da skill (`package.json` + 5 `.md`) vive lá. **Preparar anexos** escreve as cópias dos prints em `applications/<id>/anexos/` (esvaziada a cada preparação — [[adr/0025-preparar-anexos-numa-pasta]]). **Ao arquivar**, o pacote (e o `attachments.json`) copia-se para `applications/<id>/package/` e a sessão apaga-se ([[adr/0022-seccao-upwork]]) | ✅ |
| Artefacto publicado (`PublishedArtifact`) | `DATA_DIR/artifacts/<artifactId>/` — `meta.json` + `files/` (ver "Artefacto publicado" abaixo), escrito **só pelo backend**, a partir do registo do hook ([[adr/0044-artefactos-por-projeto]]). Só a última versão | ✅ — até o dono apagar a cópia |
| Quota (`UsageSnapshot`) | `DATA_DIR/usage.json` — só o último `rate_limits` visto pela status line de qualquer terminal da conta principal, com `fetchedAt` ([[adr/0012-argumentos-do-claude-e-status-line]]). Cada conta extra tem o seu `DATA_DIR/usage-<id>.json`: o script escolhe o ficheiro pelo `CLAUDE_CONFIG_DIR` do `claude` que o corre ([[adr/0027-varias-contas-do-claude]]). Escrito pelo `statusline.cjs`, não pelo `StateStore` | ✅ — mas pode estar velho (sem atividade não se atualiza) |

## O ficheiro

- **Caminho**: `DATA_DIR/state.json`, `DATA_DIR` com omissão `~/.workflow-app/` — **fora do repositório**,
  para nunca ser commitado (tem pastas e resumos de trabalho).
- **Um só escritor**: o backend. Nenhum outro processo o altera (editar à mão só com o backend parado).
- **Ler**: no arranque, validado com zod. Ficheiro inexistente → estado vazio. Ficheiro inválido → o
  backend **não arranca** e diz porquê (nunca o sobrescreve com um estado vazio — perdia-se o histórico).
- **Escrever**: todas as escritas passam por **uma fila** (uma de cada vez, pela ordem); cada uma é
  atómica — escrever `state.json.tmp` e fazer `rename` por cima. No Windows o `rename` pode falhar com
  `EPERM`/`EBUSY` (antivírus, indexador com o ficheiro aberto) → **retry com backoff** curto (ou
  `write-file-atomic`, que já o faz).
- **Formato**:

```json
{
  "version": 2,
  "terminals": [],
  "closedTerminals": [],
  "folders": [],
  "keybindings": {},
  "accounts": [],
  "activeAccountId": "primary",
  "primaryAccountLabel": null,
  "projectInfos": []
}
```

- **Versões**: `STATE_VERSION` em `backend/src/state/state.schema.ts`. Um ficheiro mais velho passa por
  `migrate` ao carregar (em memória — só é reescrito na próxima alteração); um mais novo é recusado.
  **v1 → v2** (2026-10-20, [[adr/0016-atalhos-editaveis-no-state]]): acrescenta `keybindings: {}`. Depois de
  escrito como v2, uma app anterior a esta mudança já não o abre.

```mermaid
erDiagram
  SAVED_TERMINAL ||--o| RUNTIME_TERMINAL : "reaberto como (memória)"
  SAVED_TERMINAL }o..o| CLAUDE_SESSION : "claudeSessionId (--session-id / --resume)"
  CLOSED_TERMINAL }o..o| CLAUDE_SESSION : "claudeSessionId"
  SAVED_TERMINAL ||..o| CLOSED_TERMINAL : "ao fechar, passa a"
  FOLDER
  ACCOUNT ||..o{ SAVED_TERMINAL : "accountId (omissão primary)"
  ACCOUNT ||..o{ CLOSED_TERMINAL : "accountId"
  PROJECT_INFO ||--o{ ENVIRONMENT : "contém (até 5)"
  ENVIRONMENT ||--o{ DEPLOY : "contém (até 20)"
  PROJECT_INFO }o..o| PROJECT_ENTRY : "projectPath (registo do Workflow)"
  PROJECT_TASK }o..o| PROJECT_ENTRY : "projectPath (ou uma pasta fora do registo)"
  PUBLISHED_ARTIFACT }o..o| PROJECT_ENTRY : "projectPath (cwd do terminal; ficheiros, não state.json)"
```

## Coleções

### Terminal guardado — `SavedTerminal` (`terminals`)

O que representa: um terminal que o utilizador abriu e ainda não fechou — a correr agora, ou **parado**
porque o backend reiniciou.

| Campo | Tipo | Obrigatório | Nota |
|---|---|---|---|
| `id` | uuid | ✅ | Gerado pelo backend; é o mesmo `id` do terminal em memória, e mantém-se ao reabrir |
| `label` | texto ≤ 80 | — | `null` → a UI mostra o nome da pasta |
| `cwd` | texto | ✅ | `realpath`, dentro de `ALLOWED_ROOTS` (revalidado ao reabrir — as raízes podem ter mudado) |
| `claudeSessionId` | uuid | ✅ | Terminal novo: gerado pelo backend e passado com `claude --session-id <uuid>`. Retoma: o uuid da sessão gravada |
| `createdAt` · `updatedAt` · `lastOpenedAt` | instante ISO-8601 | ✅ | `lastOpenedAt` muda a cada Reabrir |
| `remoteControl` | booleano | — (omissão `false`) | Lançado com `--remote-control` e reaberto com ele ([[adr/0017-bot-telegram-e-remote-control]]). Ficheiros antigos sem o campo leem-se com `false` — sem subir o `STATE_VERSION` |
| `importId` | UUID \| null | — (omissão `null`) | Terminal lançado por uma importação ([[adr/0019-importar-pelas-skills-do-workflow]]); liga-o à pasta `DATA_DIR/imports/<id>/` |
| `hidden` | booleano | — (omissão `false`) | Fora da grelha e do bot (`GET /api/terminals`) até ser revelado ("Ver terminal") |
| `addDirs` | texto[] (≤ 4) | — (omissão `[]`) | Pastas passadas com `--add-dir`, para o reabrir igual (a da importação e, se a origem é um projeto, a do projeto). Os três campos novos leem-se com a omissão em ficheiros antigos — sem subir o `STATE_VERSION` |
| `guidedId` | UUID \| null | — (omissão `null`) | Terminal lançado por uma sessão guiada ([[adr/0020-sessoes-guiadas]]); liga-o à pasta `DATA_DIR/guided/<id>/`, e reabre-se com o `--settings` das sessões guiadas e `--permission-mode default`. Ficheiros antigos → `null`, sem subir o `STATE_VERSION` |
| `accountId` | `'primary'` \| UUID | — (omissão `'primary'`) | A conta do Claude em que corre ([[adr/0027-varias-contas-do-claude]]). Um id de uma conta que já não existe lê-se como `primary`. Ficheiros antigos → `'primary'`, sem subir o `STATE_VERSION` |
| `appRun` | booleano | — (omissão `false`) | O terminal escondido que corre o `/run` de um projeto ([[adr/0030-correr-e-parar-a-app-de-um-projeto]]): não é um login, não deixa histórico nem pasta recente ao fechar, e o arranque do backend apaga-o (a app morreu com o PTY). Ficheiros antigos → `false`, sem subir o `STATE_VERSION` |

- **Ciclo**: abrir → guardado. Backend reinicia → aparece como **parado**, com **Reabrir** (`claude --resume
  <claudeSessionId>`) e **Reabrir todos**. Nada reabre sozinho (não gasta quota sem pedido).
- **Fechar** → sai de `terminals` e entra em `closedTerminals` (mesmo `id`).
- **Estado a correr/terminado** não se guarda — é da memória (`TerminalManager`); o que não está em memória está parado.

### Terminal fechado — `ClosedTerminal` (`closedTerminals`)

O que representa: o histórico — um terminal que o utilizador fechou, com quando e um resumo curto.

| Campo | Tipo | Obrigatório | Nota |
|---|---|---|---|
| `id` · `label` · `cwd` · `claudeSessionId` | — | como em `SavedTerminal` | Copiados ao fechar |
| `openedAt` | instante | ✅ | O `createdAt` do terminal guardado |
| `closedAt` | instante | ✅ | |
| `summary` | texto ≤ 600 | — | Copiado do `.jsonl` da sessão **no momento de fechar** (o Claude Code apaga-o ao fim de 30 dias) |
| `summarySource` | `ai-title` \| `last-message` \| `null` | — | `ai-title`: o título que o Claude Code gerou; `last-message`: a última mensagem do assistente, cortada; `null`: sessão sem conteúdo ou ilegível |
| `accountId` | `'primary'` \| UUID | — (omissão `'primary'`) | A conta do terminal guardado, copiada ao fechar |

- **Limite**: os **200 mais recentes** (por `closedAt`); ao entrar o 201.º, sai o mais antigo (hard delete).
- **Ordem**: `closedAt` descendente.
- O resumo **nunca** se obtém escrevendo um prompt no PTY (sujava a conversa gravada, podia interferir
  com uma tarefa ou permissão a meio, e tornava o fecho lento e frágil) — ver ADR 0009.

### Pasta — `Folder` (`folders`)

O que representa: uma pasta usada para abrir terminais, para as sugerir no drawer **Novo terminal**.

| Campo | Tipo | Obrigatório | Nota |
|---|---|---|---|
| `path` | texto | ✅ | `realpath`; **único** |
| `favorite` | bool | ✅ | default `false` |
| `lastUsedAt` | instante | — | Atualizado sempre que se abre um terminal nesta pasta |

- **Recentes**: as não-favoritas, por `lastUsedAt` descendente — ficam as **10** mais recentes; as outras
  saem.
- **Favoritas**: nunca saem nem contam para o limite; desmarcar uma devolve-a às recentes (e ao limite).

### Atalhos — `keybindings` (desde a v2)

O que representa: as binds de teclado que o dono **mudou** ([[adr/0016-atalhos-editaveis-no-state]],
[[features/atalhos-editaveis]]). Não é uma lista: um mapa `id da ação → bind`.

| Chave / valor | Tipo | Nota |
|---|---|---|
| chave | texto ≤ 64 | id da ação do catálogo (`backend/src/keybindings/catalog.ts`), ex.: `newTerminal`, `jump1`, `goLibrary` |
| valor | `{modifier: 'alt' \| 'altGraph', code}` ou `null` | `code` = `KeyboardEvent.code` (tecla física); `null` = sem atalho |

- **Só alterações**: uma ação ausente usa o predefinido do catálogo; voltar a pôr o predefinido apaga a
  chave. "Repor predefinidos" deixa `{}`.
- O esquema só valida a **forma**. Que teclas são permitidas e as colisões decide o `KeybindingsService`
  ao gravar. Um id que o catálogo já não tem fica no ficheiro, mas é ignorado (nunca impede o arranque).

### Contas do Claude — `accounts`, `activeAccountId`, `primaryAccountLabel`

O que representa: as contas do Claude além da principal, e a que está ativa ([[adr/0027-varias-contas-do-claude]],
[[features/contas-do-claude]]). Os três campos chegaram com `.default()`, sem subir o `STATE_VERSION`.

| Campo | Tipo | Nota |
|---|---|---|
| `accounts` | `{id: uuid, label: texto 1-40, createdAt}[]`, **máx. 4**, `id` único | Só as extra. A principal é implícita (id `primary`, a pasta de hoje). A pasta de cada extra é `DATA_DIR/accounts/<id>` e deriva só do id |
| `activeAccountId` | `'primary'` \| UUID | A omissão de tudo o que se cria. Um id que já não existe lê-se como `primary` |
| `primaryAccountLabel` | texto 1-40 \| `null` | `null` → a UI mostra "Principal" |

### Informação dos projetos — `projectInfos`

O que representa: a ficha de cada projeto do registo — ciclo de vida, ambientes com os seus deploys, código e infra,
notas ([[adr/0028-informacao-de-deploy-por-projeto]], [[adr/0034-deploy-automatico-a-partir-do-git]], [[features/informacao-dos-projetos]]). Chegou com
`.default([])`, sem subir o `STATE_VERSION`: um ficheiro anterior lê-se com `projectInfos: []`. Schemas em
`backend/src/state/state.schema.ts` (`projectInfoSchema`, `environmentSchema`, `deploySchema`).

| Campo | Tipo | Nota |
|---|---|---|
| `projectPath` | texto, **único** | O `path` do `ProjectEntry` do registo (referência fraca: um projeto que sai do registo deixa a ficha no ficheiro, escondida) |
| `lifecycle` | `development` \| `production` \| `maintenance` \| `paused` \| `archived` \| `null` | |
| `client`, `database`, `ci` | texto ≤ 80/120/120 \| `null` | |
| `environments` | `Environment[]`, **máx. 5** | `{id: uuid, kind: production/staging/development/other, name ≤ 40, url, hosting ≤ 80, version ≤ 80, dashboardUrl, logsUrl, healthUrl, monthlyCostEur 0-100000, deployBranch, lastGitCommit, deploys}`; os URLs são `http(s)` ≤ 500 ou `null` (`healthUrl` só guardado, nunca chamado) |
| `environments[].deployBranch` | nome de branch ≤ 100 (`BRANCH_NAME`) \| `null` | ADR 0034: o topo de `origin/<branch>` é o deploy; `null` = só à mão. O `version` ("Branch / versão") continua texto livre |
| `environments[].lastGitCommit` | hash (40 ou 64 hex) \| `null` | O último topo visto; só o backend o escreve. Só entra deploy do git quando o topo muda — um deploy do git apagado não volta |
| `environments[].deploys` | `{id: uuid, at: ISO, version ≤ 80 \| null, note ≤ 280 \| null, source: manual \| git, commit: hash \| null}[]`, **máx. 20** | Mais recente primeiro; ao exceder sai o mais antigo. O "último deploy" deriva-se, não se guarda. `source`/`commit` chegaram com omissões (`manual`/`null`, sem subir o `STATE_VERSION`) |
| `repoUrl` | URL `http(s)` \| `null` | |
| `domain` | `{name ≤ 120, registrar ≤ 80 \| null, renewsAt: data \| null}` \| `null` | |
| `links` | `{label ≤ 60, url}[]`, **máx. 10** | |
| `notes` | texto ≤ 4000 | Nunca segredos (a UI avisa) |
| `updatedAt` | ISO | |

### Tarefa por projeto — `ProjectTask` (`projectTasks`)

O que representa: uma linha da lista pessoal de tarefas de um projeto, no painel à direita dos Terminais
([[adr/0037-tarefas-por-projeto]]). **Não tem nada a ver com o vault**: a app nunca lê nem escreve o
`notes/ToDo.md` de um projeto. Entrou com `.default([])` e o `STATE_VERSION` não mudou.

| Campo | Tipo | Obrigatório | Nota |
|---|---|---|---|
| `id` | uuid | ✅ | Gerado pelo backend. O "Desfazer" de um apagar recria a tarefa com o mesmo `id` |
| `projectPath` | texto | ✅ | O `path` do projeto como a lateral o usa (`resolveAllowedPath`, dentro de `ALLOWED_ROOTS`). É uma referência fraca, como nas `projectInfos` |
| `text` | texto 1-200, sem espaços nas pontas | ✅ | |
| `done` | bool | ✅ (omissão `false`) | |
| `doneAt` | instante \| `null` | — | Preenchido ao marcar e posto a `null` ao desmarcar |
| `createdAt` | instante | ✅ | Define a ordem |

- **Ordem**: `createdAt` ascendente, por isso uma tarefa nova fica no fundo. Não se reordena, e marcar como
  feita não muda o sítio.
- **Limite**: **200 por projeto**, contando as feitas. A 201.ª é recusada e nada sai sozinho.
- **Apagar**: hard delete. O "Desfazer" volta a criar a tarefa com o `id`, o `createdAt`, o `done` e o `doneAt`
  originais.
- **Unicidade**: só o `id` (texto repetido é permitido).
- Painel aberto/fechado: **não vive aqui**, vive no `localStorage` (ver "O que vive onde").

### Artefacto publicado — `PublishedArtifact` (`DATA_DIR/artifacts/<artifactId>/`, fora do `state.json`)

O que representa: a cópia local da **última versão** de um artefacto publicado com a ferramenta Artifact num terminal
normal da app ([[adr/0044-artefactos-por-projeto]], spec [[features/artefactos-por-projeto]]). Ficheiros por registo,
como as importações: não toca no `state.json` nem no `STATE_VERSION`. Modelo confirmado no `/design-database`
(evoluir) a 2026-12-05.

`meta.json` (zod `artifactMetaSchema`, `backend/src/artifacts/artifacts.schemas.ts`):

| Campo | Tipo | Obrigatório | Nota |
|---|---|---|---|
| `version` | `1` | ✅ | Versão do formato do ficheiro |
| `artifactId` | UUID | ✅ | O `artifact_id` do claude.ai, estável entre republicações. É o nome da pasta: validado antes de qualquer caminho |
| `url` | texto (`https://claude.ai/…`) | ✅ | O link do claude.ai |
| `title` | texto | ✅ | O título publicado (ou o nome do ficheiro, se não houver) |
| `projectPath` | texto | ✅ | O `cwd` do terminal no backend (o `cwd` do hook só se o terminal já não existir). Referência fraca, como `ProjectTask` |
| `terminalId` | texto | ✅ | O terminal onde foi publicado (só informativo) |
| `typed` | bool | ✅ | Feito a partir de um **tipo** (`tool_response.type`). Desde o [[adr/0047-canvas-dentro-da-app-e-resumo-dos-artefactos]] os ficheiros copiam-se também (antes, só `meta.json`); uma republicação mantém os que não manda |
| `viewable` | bool | ✅ | `!typed` e a página termina em `.html`/`.htm`. Não guarda o canvas: uma cópia com `files/project/canvas.json` é um canvas e vê-se na mesma (calculado na leitura, como o resumo, que fica só em memória) |
| `page` | caminho publicado \| `null` | ✅ | A página dentro de `files/`: `index.html`, ou o caminho dela sob o `root` da ferramenta Artifact (os links relativos resolvem-se dali); `null` = sem página local |
| `files` | `[{path, size}]` | ✅ | Os ficheiros copiados (caminhos publicados, relativos) |
| `sizeBytes` | inteiro | ✅ | Soma de `files` |
| `firstPublishedAt` | instante | ✅ | Mantém-se nas republicações |
| `publishedAt` | instante | ✅ | A última publicação; define a ordem (descendente) |
| `claudeVersion` | texto \| `null` | — | Versão do registo/`claude`, para diagnóstico |

- **`files/`**: a página como `index.html` mais 0..N ficheiros de apoio nos seus caminhos publicados (por isso
  pasta, e não campo).
- **Escrita**: só o backend, a partir do registo do hook (ver "Estado de um terminal normal"). Atómica: copia para
  `<artifactId>.tmp-<rand>/` e faz `rename` sobre a pasta antiga. O registo apaga-se depois de copiado; um registo
  inválido apaga-se e fica no log.
- **Limites** (os da ferramenta): 255 ficheiros, 15 MB cada, 64 MB no total; um caminho publicado absoluto ou com
  `..` recusa-se; só ficheiros regulares. **Sem limite global** da pasta (fora do âmbito; rever se passar de ~1 GB).
- **Histórico**: nenhum — uma republicação substitui (o claude.ai tem as versões). Com o MCP ([[adr/0045-artefactos-publicados-pelo-mcp]]):
  `publish_files` em `patch` mantém os ficheiros não nomeados (menos os de `remove`), em `replace` só os nomeados;
  `publish_version` troca o `index.html` (lido do transcript); `edit_version` aplica os `edits` à cópia anterior.
- **Apagar**: hard delete da pasta ("Apagar cópia"). O claude.ai nunca é tocado.
- **Unicidade**: o `artifactId`.
- **Listas**: por `projectPath`, `publishedAt` descendente; lê-se pasta a pasta (sem índice — o volume é pequeno).
- Uma pasta sem `meta.json` válido não conta (e não se apaga sozinha).

## Relações

| De | Para | Cardinalidade | Obrigatória? | Se o "Para" desaparece | Nota |
|---|---|---|---|---|---|
| `SavedTerminal` | terminal em memória | 1:0..1 | não | fica parado | mesmo `id` |
| `SavedTerminal` / `ClosedTerminal` | `ClaudeSession` (`.jsonl`) | N:0..1 | não | Reabrir falha com erro próprio; o histórico fica com o `summary` já copiado | referência fraca a um ficheiro do Claude Code |
| `SavedTerminal` | `Folder` | — | — | — | sem ligação: `cwd` é texto; abrir atualiza a pasta |
| `ProjectTask` | projeto (`path`) | N:1 | sim | as tarefas ficam no ficheiro, escondidas | referência fraca, como `projectInfos` |
| `PublishedArtifact` | projeto (`path`) | N:1 | sim | as cópias ficam no disco, escondidas | referência fraca; o `cwd` do terminal na publicação |

## Entidades futuras

- **`Project`** — painel de projetos (ideia, não MVP).
- **Resumo feito pelo Claude** — botão explícito **Resumir** com o terminal vivo, nunca automático
  ([[../notes/ideas|ideas]]). Acrescentaria `summarySource: "claude"`.

## Deixado de fora (deliberadamente)

- **Base de dados (SQLite/Postgres)** — três coleções pequenas e um mapa de atalhos, um escritor, sem pesquisa; ver ADR 0009.
  Se o histórico passar a ser ilimitado ou pesquisável, reabrir a decisão (`node:sqlite`, sem binário nativo).
- **Scrollback em disco** — conteúdo sensível; a conversa já fica no `.jsonl`.
- **Preferência de layout no backend** — é do dispositivo; `localStorage`. (Os atalhos, ao contrário,
  ficam no `state.json`, por decisão do dono — [[adr/0016-atalhos-editaveis-no-state]].)
- **Apagar entradas do histórico à mão** — não pedido; o limite de 200 chega.
- **Histórico da quota** — só se guarda o último valor (`usage.json`), para o indicador ter o que mostrar depois de um reinício.

## Relacionado

[[architecture]] · [[api]] · [[security]] · [[product/domain-brief]]
