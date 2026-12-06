# 📡 Referência da API

> 🚧 Implementado: **Auth e saúde** (✅, no fim). O resto são as rotas **propostas** na criação do projeto.
> Cada endpoint entra (ou é corrigido) aqui no mesmo commit; o hook avisa quando um ficheiro de rotas muda.

Base: `http://localhost:7400/api`. Todas as rotas exigem sessão, exceto as listadas
como públicas em [[security]].

## Formato de erro

```json
{ "errorCode": "MODULE_NNN", "message": "…", "fieldErrors": [ { "field": "…", "message": "…" } ] }
```

Ver [[error-model]]. Um só handler (`backend/src/common/errors.ts`) formata todos os erros, incluindo os do
próprio Fastify (JSON mal formado, content-type errado → `COMMON_001`) e as rotas inexistentes.

### Códigos de erro

| Código | HTTP | Quando |
|---|---|---|
| `COMMON_001` | 400 | Validação falhou (`fieldErrors` por campo) ou pedido mal formado |
| `COMMON_002` | 500 | Erro inesperado — o `message` é sempre genérico, o detalhe só vai para o log |
| `COMMON_003` | 404 | Rota inexistente |
| `AUTH_001` | 401 | Nome de utilizador ou password errados — nunca diz qual |
| `AUTH_002` | 401 | Sem sessão, ou sessão expirada |
| `AUTH_003` | 403 | `Origin` fora de `CORS_ALLOWED_ORIGINS` (upgrade do WebSocket) |
| `AUTH_004` | 429 | Demasiadas tentativas de login (password, passkey e password pedida ao registar uma passkey partilham o contador) |
| `AUTH_005` | 401 | Login com passkey recusado — passkey desconhecida, assinatura errada, origem/`rpID` errados, challenge expirado ou repetido; nunca diz qual |
| `AUTH_006` | 403 | Password errada ao pedir para registar uma passkey (403, não 401: a sessão continua válida) |
| `AUTH_007` | 409 | Já há 20 passkeys registadas |
| `AUTH_008` | 400 | O registo da passkey não verificou (challenge de outra sessão ou expirado, origem/`rpID` errados, sem verificação do utilizador, passkey já registada) |
| `AUTH_009` | 404 | A passkey a revogar não existe |
| `LIBRARY_001` | 500 | A pasta `WORKFLOW_PATH/library` não existe |
| `TERMINAL_001` | 404 | O terminal não existe |
| `TERMINAL_002` | 409 | `MAX_TERMINALS` atingido (só contam os vivos) |
| `TERMINAL_003` | 409 | A sessão já está aberta noutro terminal |
| `TERMINAL_004` | 404 | A sessão gravada (`.jsonl`) já não existe |
| `TERMINAL_005` | 503 | O binário `claude` (`CLAUDE_BIN`) não foi encontrado |
| `TERMINAL_006` | 409 | Reabrir um terminal que já está a correr |
| `TERMINAL_007` | 409 | Lançar com Remote Control (ou uma importação, no Workflow) numa pasta que o Claude Code ainda não aceitou como de confiança (nem ela nem uma pasta-mãe, em `.claude.json`) — [[adr/0017-bot-telegram-e-remote-control]], [[adr/0019-importar-pelas-skills-do-workflow]] |
| `TERMINAL_008` | 409 | Uma pasta do `--add-dir` de um terminal escondido (a pasta de dados `DATA_DIR/…` de uma importação ou sessão guiada, ou o projeto de uma importação) ainda não é de confiança na conta. Desde o CLI 2.1.327, cada uma abre o diálogo "Adding a new directory", com "No, exit" por omissão e ninguém no PTY. **O `DATA_DIR` a app confia-o sozinha**, na conta, antes de lançar ([[adr/0049-a-app-confia-na-propria-pasta-de-dados]]): o erro só fica para outra pasta (o projeto de uma importação) ou se o `.claude.json` não puder ser escrito. Resolve-se abrindo essa pasta uma vez num terminal da app |
| `FOLDER_001` | 403 | Pasta inexistente, não é pasta, relativa, ou fora de `ALLOWED_ROOTS` (depois de resolver `..`, symlinks e junctions) — nunca diz qual |
| `SESSION_001` | 404 | "Continuar a última" numa pasta sem sessões gravadas |
| `KEYBIND_001` | 400 | Tecla não permitida para esse modificador (Esc, setas, F-keys, AltGr sem ser com `.`, código não canónico) |
| `KEYBIND_002` | 409 | A combinação já é a bind em vigor de outra ação (o frontend mostra qual antes de enviar) |
| `KEYBIND_003` | 404 | Id de ação que o catálogo não tem |
| `IMPORT_001` | 404 | A importação não existe (ou o id nem é um UUID) |
| `IMPORT_002` | 409 | Já há uma importação aberta (a correr ou por rever) |
| `IMPORT_003` | 409 | O repositório do Workflow tem alterações por gravar |
| `IMPORT_004` | 400 | Ficheiros a mais (> 200), grandes demais (> 10 MiB no total), que não batem com `source.paths`, ou com um caminho que o Windows não guarda tal como vem |
| `IMPORT_005` | 409 | A importação não está no estado que a ação pede (ex. aceitar enquanto corre) |
| `IMPORT_006` | 500 | O git do Workflow falhou ou recusou — o `message` traz o fim do stderr |
| `GUIDED_001` | 404 | A sessão guiada não existe (ou o id nem é um UUID) |
| `GUIDED_002` | 409 | O `requestId` não é o da pergunta/permissão que está à espera (já respondida, de outro tipo, ou o hook morreu) — a UI recarrega |
| `GUIDED_003` | 409 | Escrever numa sessão guiada parada ou terminada — retomar primeiro |
| `GUIDED_004` | 409 | Escrever enquanto o Claude trabalha ou espera um cartão (só em `waiting-text`/`needs-you`) |
| `CREATE_001` | 409 | Já há uma criação aberta (a correr, ou terminada e ainda não fechada) |
| `CREATE_002` | 409 | "Abrir projeto" sem `result.json` `done`, sem `projectPath`, ou com uma pasta que não existe |
| `UPWORK_001` | 404 | A candidatura não existe (ou o id nem é um UUID) |
| `UPWORK_002` | 409 | Nova candidatura sem perfil de freelancer guardado |
| `UPWORK_003` | 409 | Criar projeto a partir de uma candidatura que não está `won` |
| `UPWORK_004` | 409 | Alterar uma candidatura arquivada |
| `UPWORK_005` | 409 | Escrever na conversa de uma candidatura sem sessão (arquivada) |
| `PROJECT_001` | 404 | O `projectPath` não está na lista de `GET /api/projects` (saiu do registo, foi descartado ou está fora de `ALLOWED_ROOTS`) |
| `PROJECT_002` | 404 | O ambiente não existe na ficha (ou o projeto ainda não tem ficha) |
| `PROJECT_003` | 404 | O deploy não existe nesse ambiente |
| `TASK_001` | 404 | A tarefa não existe (já apagada) |
| `TASK_002` | 409 | O projeto já tem 200 tarefas ([[adr/0037-tarefas-por-projeto]]) |
| `TASK_003` | 409 | Repor ("Desfazer") com um `id` que já existe |
| `ARTIFACT_001` | 404 | O artefacto (a cópia local) já não existe ([[adr/0044-artefactos-por-projeto]]) |
| `ARTIFACT_002` | 409 | O artefacto vem de um tipo do claude.ai que não é um canvas: não há nada para ver na app, só o link |
| `ARTIFACT_003` | 404 | O relatório não está (ou não pode estar) no primeiro nível de `<projeto>/artifacts/`: nome com separadores, `..`, escondido, outro formato, link, pasta, ou o `.md` com mais de 2 MB ([[adr/0046-apagar-relatorios-do-projeto]]) |
| `APPRUN_001` | 409 | Correr um projeto cuja app já está a correr (ou a arrancar, ou a parar) |
| `APPRUN_002` | 422 | O projeto não tem `.claude/skills/run/SKILL.md` **e** `.claude/skills/stop/SKILL.md` |
| `APPRUN_003` | 404 | Parar ou Ver terminal num projeto sem execução |
| `APPRUN_004` | 422 | A pasta é a própria Workflow App (ou está dentro dela) — nunca se corre a partir dela própria |

O frontend espelha esta tabela em `frontend/src/errors/errorMessages.ts`, pela mesma ordem — os dois
mudam no mesmo commit.

## Paginação

Sem paginação no MVP — as listas (terminais abertos, sessões de uma pasta, entradas da biblioteca) são
pequenas e vêm inteiras. Se uma lista crescer, a forma decide-se com [[api-design]] e entra aqui.

---

## Terminais (`terminals/`, `/api/terminals`) — ✅

Todas com sessão (`AUTH_002`). Corpos validados com zod (`terminals/terminal.schemas.ts`); um id que não é
UUID dá o mesmo `TERMINAL_001` que um id desconhecido.

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/terminals` | — | `TerminalView[]` (os gravados, por `createdAt`, sem os `hidden`) | — |
| POST | `/api/terminals` | `{cwd, mode: 'new'\|'resume'\|'continue', sessionId?, label?, accountId?, cols, rows}` — `sessionId` (UUID) obrigatório em `resume`; `accountId` (`'primary'` ou UUID) omitido = a conta ativa | `201 TerminalView` | `COMMON_001` · `FOLDER_001` · `TERMINAL_002` · `TERMINAL_003` · `TERMINAL_004` · `TERMINAL_005` · `SESSION_001` · `ACCOUNT_001` · `ACCOUNT_005` |
| POST | `/api/terminals/:id/reopen` | `{cols, rows, accountId?}` | `200 TerminalView & {freshSession}` — `--resume` da sessão; sem `.jsonl` (o `claude` não grava sessões sem mensagens) começa uma conversa nova no mesmo terminal e `freshSession: true`. Um terminal com `remoteControl` volta com `--remote-control`. Volta na sua conta; `accountId` reabre-o noutra ("Continuar noutra conta": a conversa é partilhada) e grava-a | `TERMINAL_001` · `TERMINAL_002` · `TERMINAL_005` · `TERMINAL_006` · `TERMINAL_007` · `TERMINAL_008` · `FOLDER_001` · `ACCOUNT_001` · `ACCOUNT_005` |
| GET | `/api/terminals/:id/context` | — | `200 {tokens: number \| null}`: o tamanho da conversa do terminal (como `contextTokens` em Sessões gravadas). É o que "Continuar noutra conta" vai contar na primeira mensagem. Lido do fim do `.jsonl`; leva poucos ms numa conversa de 30 MB | `TERMINAL_001` |
| PATCH | `/api/terminals/:id` | `{label: string \| null}` | `200 TerminalView` | `COMMON_001` · `TERMINAL_001` |
| DELETE | `/api/terminals/:id` | — | `204` | `TERMINAL_001` |
| POST | `/api/terminals/:id/preview` | `{devPort?}` (inteiro 1-65535; nenhum outro campo) | `200 {preview}` — a porta de dev foi servida (ou já estava); `200 {ports: DevPort[]}` — há várias, escolher uma e repetir com `devPort` | `TERMINAL_001` · `COMMON_001` · `PREVIEW_001`–`007` |
| DELETE | `/api/terminals/:id/preview` | — | `204` (idempotente) | `TERMINAL_001` · `PREVIEW_005` · `PREVIEW_006` |

- `TerminalView = {id, label, cwd, claudeSessionId, status: 'running'|'exited'|'stopped', exitCode, createdAt, lastOpenedAt, remoteControl, preview, importId, guidedId, hidden, accountId, branch, activity, agents}`. `branch` — o branch do git em que está a pasta do terminal, para o
cabeçalho do painel ([[adr/0036-moldura-tipo-ide-e-seletor-de-projeto]], fase 3): lido do `.git/HEAD` (ou do
`gitdir:` de um worktree) a subir da pasta, **nunca acima da raiz de `ALLOWED_ROOTS`** e sem correr o git;
`null` fora de um repositório, com o HEAD solto ou com um nome que não passa o `BRANCH_NAME`. Em cache 3 s por
pasta (`terminals/gitBranch.ts`). `activity: 'working'|'needs-you'|'waiting'|null` — o que o `claude` de um **terminal normal** a correr está a fazer, pelos hooks de sessão ([[adr/0031-estado-das-sessoes-por-hooks]]): A trabalhar / Precisa de ti (permissão ou pergunta) / À tua espera (acabou o turno, ou acabado de abrir); `null` se não corre ("Terminada" é o `status`) ou se é de uma importação, sessão guiada, `/run` ou login. Chega na hora pelo [WebSocket de eventos](#websocket-de-eventos-das-sessões) ([[adr/0038-canal-de-eventos-das-sessoes]]); o `GET` é a rede (60 s, e ao voltar à janela). `agents: {id, description, type, model, status: 'running'|'done', startedAt, endedAt, lastAction}[]` — os agentes que esse `claude` lançou (mais antigos primeiro, até 50; `[]` quando `activity` é `null`); só o que vem nos hooks, nunca o prompt nem o resultado, **com uma exceção estreita**: `lastAction: string | null` (≤ 60) é o que o agente está a fazer agora — a ferramenta e um alvo curto (`Read app.ts`, `Grep beta`; **`Bash` nunca mostra o comando**), lida do fim do `.jsonl` do subagente enquanto corre, só em memória, `null` quando acaba ou ainda não se sabe ([[adr/0039-acao-ao-vivo-dos-agentes]]); os `done` saem na mensagem seguinte do dono, os que ainda correm ficam. `accountId` é a conta do Claude em que o terminal corre ([[adr/0027-varias-contas-do-claude]]). Se essa conta tiver sido removida, lê-se `'primary'`. As importações, as sessões guiadas, o Upwork e o bot lançam na conta ativa.
  `importId`/`hidden` — o terminal escondido de uma importação ([[adr/0019-importar-pelas-skills-do-workflow]]): não
  aparece no `GET` (nem no bot) até ser revelado; reaberto, mantém o `--settings` das importações e as `--add-dir`.
  `preview: {url, devPort, httpsPort, startedAt} | null` — pré-visualização viva na tailnet
  ([[adr/0018-pre-visualizacao-por-tailscale-serve]], `preview/preview.routes.ts`). `DevPort = {port, pid, process}`.
  As portas vêm do sistema operativo (descendentes do `claude` do terminal — ou, sem nenhuma, um processo da pasta do
  terminal criado depois de ele abrir, [[adr/0032-servidores-de-dev-orfaos]] —, só loopback/*any*, sem a `PORT` do
  backend nem `9229`); o cliente só escolhe uma das oferecidas. Desliga-se sozinha quando o terminal sai/fecha/é reaberto ou a
  porta deixa de escutar (verificação a cada 15 s). Sem `TAILSCALE_BIN` as rotas existem e dão `404 PREVIEW_006`.
  `PREVIEW_007` (Serve por ativar na tailnet) traz o link de ativação na `message`.
  `remoteControl: true` = lançado com `--remote-control` (só o bot de Telegram o liga; o `POST` não tem esse campo —
  [[adr/0017-bot-telegram-e-remote-control]]).
  `stopped` = gravado no `state.json` mas sem processo (o backend reiniciou) → só `reopen` ou `DELETE`.
- `mode: 'new'` → `claude --session-id <uuid do backend>`; `'resume'` → `--resume <sessionId>`; `'continue'` →
  `--resume` da sessão mais recente da pasta ([[adr/0012-argumentos-do-claude-e-status-line]]).
- `label`: ≤ 80, só letras, dígitos, espaço e `. _ - ( )`; vazio ou `null` → a UI mostra o nome da pasta.
- `DELETE` fecha o `claude` como uma pessoa (Ctrl+C ×2; `taskkill /T /F` só se não sair em 3 s), mata o resto
  da árvore, e passa o terminal a `closedTerminals` com o resumo do `.jsonl`. Demora ~1-3 s (ver
  [[backend-conventions]] → Armadilhas: o canary do fullscreen)
  ([[database]]); o resumo nunca faz o fecho falhar.
- Só os terminais **a correr** contam para `MAX_TERMINALS`.

### Protocolo do WebSocket

> ✅ Fixado no spike do PTY (2026-09-28); gateway em `backend/src/terminals/terminals.gateway.ts` (2026-09-28).
> Tipos e schemas em `backend/src/terminals/protocol.ts`, espelhados em `frontend/src/types/terminal.ts`.
> `WS /api/terminals/:id/ws` — sessão **e** `Origin` verificados pela guarda antes do upgrade (401 / 403).

**A regra: o tipo do frame diz o que é.** Frames **binários** são bytes do terminal (nos dois sentidos);
frames de **texto** são sempre JSON de controlo. Assim uma colagem que por acaso seja JSON nunca é
confundida com uma mensagem de controlo.

| Direção | Frame | Mensagem | Nota |
|---|---|---|---|
| servidor → cliente | texto | `{"type":"ready","status":"running"\|"exited","exitCode":N\|null}` | Sempre a primeira, ao ligar. O cliente faz `term.reset()` — evita o scrollback duplicado ao religar |
| servidor → cliente | binário | output do PTY, UTF-8 | Primeiro o scrollback guardado (até `SCROLLBACK_BYTES`), depois em tempo real |
| servidor → cliente | texto | `{"type":"exit","code":N}` | O processo terminou; o terminal fica listado como `exited` |
| cliente → servidor | binário | input (teclado, colagens), UTF-8 | Escrito tal e qual no PTY. Ctrl+C = `0x03` (dois seguidos fecham o `claude`) |
| cliente → servidor | texto | `{"type":"resize","cols":N,"rows":M}` | Validado com zod: `cols` 2–1000, `rows` 1–500. Fora disso → a mensagem é ignorada |

Os tamanhos iniciais vão no `POST` de criação (`cols`, `rows`), para a TUI não arrancar em 80×24 e
redesenhar logo a seguir.

- **Códigos de fecho**: `4404` — o terminal não está a correr em memória (parado, fechado, ou reaberto:
  o cliente liga um socket novo); `4401` — a sessão de login acabou (logout, expiração, novo login).
- Vários clientes no mesmo terminal recebem todos o output; o último `resize` ganha.
- Um frame tem no máximo **1 MiB** (`maxPayload`).
- O conteúdo do terminal **nunca** vai para os logs — só ids e eventos (testado em `terminals.gateway.test.ts`).

### WebSocket de eventos das sessões

> ✅ 2026-11-23, [[adr/0038-canal-de-eventos-das-sessoes]]. Gateway em `backend/src/terminals/events.gateway.ts`, mensagens
> em `terminalEvents.ts`; tipo `TerminalEventMessage` em `protocol.ts`, espelhado em `frontend/src/types/terminal.ts`.
> `WS /api/terminals/events/ws` — sessão **e** `Origin` verificados pela guarda antes do upgrade (401 / 403), como o de cada terminal.

Um por separador (o `useTerminals`). Só servidor → cliente; o que o cliente envia é ignorado.

| Direção | Frame | Mensagem | Nota |
|---|---|---|---|
| servidor → cliente | texto | `{"type":"terminal","id":"<uuid>","activity":"working"|"needs-you"|"waiting","agents":[…]}` | O estado de sessão de um terminal **normal e visível** mudou — os mesmos campos do `TerminalView`. ~150 ms depois do hook escrever; só quando `activity`/`agents` (incluindo cada `lastAction`, sondada a ~1,5 s e só com este canal aberto) diferem do último envio desse terminal |
| servidor → cliente | texto | `{"type":"artifacts","projectPath":"<pasta>"}` | A lista de artefactos desse projeto mudou: uma publicação copiada ou uma cópia apagada ([[adr/0044-artefactos-por-projeto]]). O cliente relê `GET /api/artifacts` se é o projeto que mostra. Tipo `ArtifactsEventMessage`; a união é `EventsMessage` |

- Nada é enviado ao ligar: o cliente lê a lista com o `GET` e, ao **religar**, lê-a de novo (pode ter perdido eventos).
- Abrir, fechar e terminar terminais **não** vêm por aqui (o `exit` vem no WS do terminal; o resto nas respostas e na sondagem).
- **Fecho**: `4401` — a sessão de login acabou (o cliente não religa). Qualquer outro fecho → religar com espera de 1 s a 30 s.
- Testado em `backend/test/terminalEvents.test.ts`; no browser, `scripts/verify/session-events.mjs`.

## Sessões gravadas e pastas (`sessions/`, `folders/`) — ✅

Todas com sessão (`AUTH_002`). Qualquer pasta passa por `resolveAllowedPath` (`FOLDER_001` fora de `ALLOWED_ROOTS`).

| Método | Rota | Corpo / query | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/sessions?cwd=` | `cwd` | `SavedSession[]`, a mais recente primeiro | `COMMON_001` · `FOLDER_001` |
| GET | `/api/folders` | — | `{roots, favorites: FolderView[], recents: FolderView[]}` | — |
| GET | `/api/folders/browse?path=` | `path` | `{path, parent, entries: [{name, path, sessionCount}]}` | `COMMON_001` · `FOLDER_001` |
| PUT | `/api/folders/favorite` | `{path, favorite: boolean}` | `204` | `COMMON_001` · `FOLDER_001` |
| GET | `/api/branches?path=` | `path` | `{current: string \| null, branches: string[]}`: os branches locais do repositório que contém a pasta (`refs/heads` + `packed-refs`, no common dir de um worktree), **lidos como ficheiros, sem correr o git**, e nunca acima da raiz das `ALLOWED_ROOTS`. Primeiro o atual, depois por nome; no máximo 50; só nomes de branch simples (`BRANCH_NAME`). Fora de um repositório: `{current: null, branches: []}`. Para a lateral (proposta C do ADR 0036) | `COMMON_001` · `FOLDER_001` |

- `SavedSession = {id, startedAt, updatedAt, messageCount, preview, contextTokens, closed, openIn, accountId}` — lido de
  `<CLAUDE_CONFIG_DIR ou ~/.claude>/projects/<pasta codificada>/<uuid>.jsonl` (formato em [[features/terminais]] §4.1).
  `closed` = `{label, summary, closedAt}` do terminal fechado na app que usou a sessão (o histórico só aparece
  aqui); `openIn` = o terminal gravado que a usa (retomá-la dá `TERMINAL_003`).
- `contextTokens` = o tamanho do último pedido, em tokens: o `usage` da última resposta do assistente,
  `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`. Não contam as respostas de subagentes
  (`isSidechain`) nem as sintéticas a zero; `null` sem resposta. `accountId` = a conta do Claude onde a conversa
  correu da última vez na app (a do terminal aberto, senão a do fechado); `null` se a app nunca a correu
  ([[adr/0027-varias-contas-do-claude]]).
- `FolderView = {path, favorite, lastUsedAt}`. Favoritas e recentes que já não existem ou saíram das raízes
  não aparecem. Desmarcar uma favorita nunca usada esquece-a.
- `browse`: um nível; pastas começadas por `.` e links/junctions ficam de fora; `parent` é `null` na raiz
  (nunca se sobe acima dela); `sessionCount` conta os `.jsonl` sem os ler.

## Atalhos (`keybindings/`, `/api/keybindings`) — ✅

Todas com sessão (`AUTH_002`); todas devolvem a vista inteira, `KeybindingsView`
([[adr/0016-atalhos-editaveis-no-state]], [[features/atalhos-editaveis]]).

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/keybindings` | — | `KeybindingsView` | — |
| PUT | `/api/keybindings/:actionId` | `{binding: {modifier: 'alt'\|'altGraph', code} \| null}` | `KeybindingsView` | `COMMON_001` (ex.: `modifier: 'ctrl'`) · `KEYBIND_001` · `KEYBIND_002` · `KEYBIND_003` |
| DELETE | `/api/keybindings/:actionId` | — | `KeybindingsView` (essa ação no predefinido) | `KEYBIND_003` |
| POST | `/api/keybindings/reset` | — | `KeybindingsView` (todas no predefinido) | — |

- `KeybindingsView = {actions: [{id, label, group, default, binding}], warnings: [{modifier, code, reason}]}`.
  `binding` é a bind em vigor (alteração ou predefinido), `null` = sem atalho. `group` é
  `terminals`/`jump`/`projects`/`navigation`. O catálogo (rótulos, predefinidos, teclas permitidas, avisos) só
  existe em `backend/src/keybindings/catalog.ts` — o frontend lê-o daqui.
- `code` canónico: o frontend converte o teclado numérico e o `\` do teclado PT (`Backquote`/`IntlBackslash` →
  `Backslash`) antes de enviar.
- `warnings`: combinações que funcionam mas tiram a tecla ao shell ou ao browser — o servidor aceita-as; a UI
  avisa e pede confirmação.
- Gravar o predefinido de volta apaga a alteração do `state.json` (fica só o que mudou).

## Biblioteca (`library/`, `/api/library`) — ✅

Lida do disco a cada pedido, só leitura ([[adr/0005-biblioteca-lida-do-disco]]; para os designs também o `tokens.md`, [[adr/0040-tokens-dos-designs-na-biblioteca]]). As três rotas `GET` devolvem
`{entries, invalid}`, com `entries` ordenadas por `name`:

| Método | Rota | Acesso | Lê | Cada entrada | Erros |
|---|---|---|---|---|---|
| GET | `/api/library/stacks` | sessão | `library/stacks/<id>/STACK.md` | `{id, name, layer, technologies, pairsWith, providesSkills, …comum}` | `AUTH_002` · `LIBRARY_001` |
| GET | `/api/library/themes` | sessão | `library/frontend/themes/<id>/THEME.md` + `tokens.md` | `{id, name, mode, density, suits, frontendStacks, fonts, tokens, …comum}` | `AUTH_002` · `LIBRARY_001` |
| GET | `/api/library/structures` | sessão | `library/frontend/structures/<parte>/AXIS.md` + `<opção>.md` + `_maqueta.css` | `{entries: StructureAxis[], invalid, mockupCss}` — abaixo | `AUTH_002` · `LIBRARY_001` |
| GET | `/api/library/skills` | sessão | `library/skills/**` e `library/stacks/<id>/skills/**` | `{name, category, appliesWhen, description, stack, …comum}` | `AUTH_002` · `LIBRARY_001` |

- **Estruturas** ([[adr/0043-maquetas-das-estruturas-num-iframe-isolado]]): `StructureAxis` = `{id, name, header, question, order, updated, path, options}`, pela ordem do `/create`; cada opção = `{id, axis, name, summary, suits, notSuits, sketch, mockup, whenToChoose, whenNot, inProject, …comum}` — `sketch` (o ```text de `## Esboço`), `mockup` (o ```html de `## Maqueta`, **só** para um iframe isolado), `inProject` (Markdown de `## No projeto`); uma secção em falta é `null`/`[]`. `mockupCss` = o texto de `_maqueta.css` ou `null`. Sem pasta `structures/` → listas vazias, não um erro. Um `AXIS.md` partido leva as opções da parte para `invalid`; uma opção partida, ou com `axis` ≠ pasta, vai sozinha.
- **Comum**: `maturity` (`proven`/`partial`/`draft`: os três chips do ecrã), `maturityRaw` (o valor escrito
  no manifesto, mostrado na tag), `updated` (string ou `null`), `path` (caminho absoluto do manifesto).
- **Maturidade normalizada**: stacks `proven`/`partial`/`planned`, designs `proven`/`adapted`/`draft`,
  skills `proven`/`adapted`/`prospective` → `adapted` conta como `partial`; `planned`/`prospective` como
  `draft`.
- **`tokens`** (designs, [[adr/0040-tokens-dos-designs-na-biblioteca]]): `ThemeTokens | null` =
  `{prefix, base: {bg, surface, text, text2, divider, accent, accent2}, neutral[9], accent[9] (100…900),
  semantic: {success, warning, error, info}, fonts: {heading, body, mono}, fontImport, radius: {sm, md, lg},
  shadow: {sm, md, lg}}`. Cada valor é uma string CSS validada (≤ 200, sem `;{}<>\@` nem `url(`) ou `null` quando o
  design não o define. Nada é derivado. Semânticas e raio em falta vêm das chaves fixas do espelho AntD; `fontImport` só
  se for `https://fonts.googleapis.com/…`. Sem `tokens.md` ou sem `--<prefixo>-color-bg` → `tokens: null`. Nunca vai
  para `invalid[]` por causa dos tokens.
- `technologies` são as chaves de `versions`; `stack` só vem preenchido nas skills de dentro de uma stack.
- Pastas começadas por `_` ou `.` são ignoradas; agentes não entram.
- **Um manifesto inválido nunca é fatal**: vai para `invalid[]` como `{path, message}` (caminho relativo +
  razão do zod/YAML), e o resto da lista vem na mesma. Só a falta da pasta `library/` dá `500 LIBRARY_001`.

`LIBRARY_002`–`LIBRARY_005` eram do upload direto de uma skill ([[adr/0014-escrita-controlada-biblioteca]]),
que saiu com o [[adr/0019-importar-pelas-skills-do-workflow]] — retirados, não se reutilizam. Acrescentar à
biblioteca é pelas **Importações**, abaixo.

## Importações (`imports/`, `/api/library/imports`) — 🚧

[[adr/0019-importar-pelas-skills-do-workflow]] · spec [[features/importar-para-a-biblioteca]]. A app não escreve
na biblioteca: lança o `/import` do Workflow num terminal escondido e segue-o; no fim o dono revê o diff e aceita
(commit no Workflow) ou descarta. Uma importação de cada vez.

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| POST | `/api/library/imports` | `multipart/form-data`: um campo `request` (JSON, abaixo) e, com `source.type: 'files'`, uma parte `files` por entrada de `source.paths`, **pela mesma ordem** (o nome do ficheiro enviado é ignorado) | `201 ImportView` | `COMMON_001` · `AUTH_002` · `FOLDER_001` · `IMPORT_002` · `IMPORT_003` · `IMPORT_004` · `IMPORT_006` · `TERMINAL_002` · `TERMINAL_005` · `TERMINAL_007` · `TERMINAL_008` |
| GET | `/api/library/imports/current` | — | `200 ImportView \| null` | `AUTH_002` · `IMPORT_006` |
| POST | `/api/library/imports/:id/reveal` | — | `200 TerminalView` (agora `hidden: false`) | `AUTH_002` · `IMPORT_001` |
| GET | `/api/library/imports/:id/diff` | — | `200 {files: [{path, change: 'added'\|'modified'\|'deleted', diff, truncated}]}` — `git diff` para o que o HEAD tem, o ficheiro inteiro (linhas `+`) para o que é novo; binário → `(ficheiro binário, N bytes)`; acima de 200 KB por ficheiro, cortado | `AUTH_002` · `IMPORT_001` · `IMPORT_005` (não está em `review`) · `IMPORT_006` |
| POST | `/api/library/imports/:id/accept` | — | `200 {commit}` (sha) — `git add -- <os caminhos do git status>` + `git commit`, com o `commitMessage` do `result.json` se for uma linha `feat\|docs\|fix\|chore: …` (≤ 100), senão `feat: importa <kind> <id> para a biblioteca`; os hooks do Workflow correm; depois fecha o terminal e apaga a importação | `AUTH_002` · `IMPORT_001` · `IMPORT_005` · `IMPORT_006` (commit recusado — nada fica staged, a importação continua em `review`) |
| POST | `/api/library/imports/:id/discard` | — | `204` — fecha o terminal **primeiro**, `git checkout --` dos modificados/apagados, apaga os novos (e as pastas que ficam vazias), apaga a importação. Qualquer estado | `AUTH_002` · `IMPORT_001` · `IMPORT_006` |
| DELETE | `/api/library/imports/:id` | — | `204` — o mesmo que `discard` ("Cancelar" enquanto corre) | `AUTH_002` · `IMPORT_001` · `IMPORT_006` |

- **`request`** = `{kind: 'skill'|'design'|'stack'|'auto', source, answers}`. `source`: `{type: 'files', paths}` (1–200
  caminhos relativos com `/`) · `{type: 'url', url}` (só `http`/`https`) · `{type: 'project', path}` (dentro de
  `ALLOWED_ROOTS`) · `{type: 'text', text}` (até 8000). `answers` por `kind` — `stack`: `technology`, `layer`,
  `pairsWith[]`, `conflictsWith[]`, `whenToChoose`, `whenNot`, `versions` · `design`: `name`, `character`, `suits`,
  `notSuits` · `skill`: `target` (`'process'` ou o id de uma stack), `whenToUse` · `auto`: `notes`. Texto até 2000;
  um campo a mais é `COMMON_001`. Tudo isto vai **só** para o `request.json` — nada do cliente entra na linha de comando.
- **`ImportView`** = `{id, kind, sourceLabel, status, terminalId, createdAt, result, changedFiles, error}`. `status`:
  `running` · `needs-you` (o último hook foi `Stop`/`Notification` sem `result.json` — a skill parou à espera) ·
  `review` (há `result.json` e alterações no Workflow) · `rejected` (a triagem recusou, sem alterações) · `failed`
  (`result.json` inválido ou `status: failed`, ou o terminal acabou sem resultado — `error` diz qual). `result` é o
  `result.json` validado (contrato v1, `WORKFLOW_PATH/docs/import-contract.md`). `changedFiles` vem do `git status`
  e só se conta quando há resultado.
- Pré-condições, pela ordem: nenhuma importação aberta (`IMPORT_002`); os ficheiros batem com `source.paths` e a
  pasta do projeto está dentro de `ALLOWED_ROOTS`; o `git status` do Workflow vazio (`IMPORT_003`); o Workflow é de
  confiança para o Claude Code (`TERMINAL_007` — o diálogo de confiança tem "No, exit" por omissão e ninguém o vê).
- Nada fica a meio: um erro depois de criar a pasta apaga-a.
- **O git** (`imports/workflowGit.ts`, `GIT_BIN`, `cwd` = `WORKFLOW_PATH`, sem shell) só recebe caminhos tirados do
  próprio `git status`, e cada um é resolvido (com symlinks e junctions) e confirmado dentro do repo antes de ser lido,
  reposto ou apagado. Como a importação só começa com o repo limpo, "o que mudou" é "o que a importação fez" — mas
  se o dono mexer no Workflow à mão enquanto uma importação está aberta, isso entra no diff (e no commit).

## Novo projeto (`creation/`, `/api/creations`) — 🚧

Spec [[features/novo-projeto-guiado]]. Lança o `/create` do Workflow em modo app como uma sessão guiada (abaixo);
tudo o que vem depois do arranque passa por `/api/guided`. Uma criação de cada vez.

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| POST | `/api/creations` | `{description}` (1–8000, sem espaços nas pontas) — vai **só** para `DATA_DIR/guided/<id>/brief.md` | `201 GuidedView` | `AUTH_002` · `COMMON_001` · `CREATE_001` · `LIBRARY_001` · `FOLDER_001` · `TERMINAL_002` · `TERMINAL_005` · `TERMINAL_007` · `TERMINAL_008` (o Workflow ainda não é de confiança) |
| GET | `/api/creations/current` | — | `200 GuidedView \| null` — a mais recente aberta | `AUTH_002` |
| POST | `/api/creations/:id/open` | — | `201 TerminalView` — um terminal **visível**, novo, em `result.projectPath` | `AUTH_002` · `GUIDED_001` · `CREATE_002` · `FOLDER_001` (fora de `ALLOWED_ROOTS`) · `TERMINAL_*` |

Fechar uma criação terminada, ou cancelar uma a correr, é o `DELETE /api/guided/:id`.

## Upwork (`upwork/`, `/api/upwork`) — 🚧

[[adr/0022-seccao-upwork]] · spec [[features/upwork]]. O perfil de freelancer e as candidaturas; cada candidatura é um
registo em `DATA_DIR/upwork/applications/<id>/` mais uma sessão guiada `upwork` (o `/upwork-proposal` do Workflow).
A conversa (perguntas, permissões, feed, modo) passa por `/api/guided`. **Nenhuma rota fala com a Upwork.**

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/upwork/profile` | — | `200 {markdown, updatedAt \| null}` — o modelo inicial (`updatedAt: null`) enquanto não há perfil | `AUTH_002` |
| PUT | `/api/upwork/profile` | `{markdown}` (1–20 000, sem espaços nas pontas) | `200 {markdown, updatedAt}` | `AUTH_002` · `COMMON_001` |
| GET | `/api/upwork/applications?archived=true\|false` | — | `200 ApplicationView[]`, mais recente primeiro (omissão `false`) | `AUTH_002` · `COMMON_001` |
| POST | `/api/upwork/applications` | `{job (1–20 000), screeningQuestions?: string[] (≤ 15, cada 1–1000), url?}` — `url` só `https://www.upwork.com/…`, guardado como link e **fora** do `job.md` | `201 ApplicationView` — o registo e a sessão guiada (`job.md` + cópia do `profile.md`) | `AUTH_002` · `COMMON_001` · `UPWORK_002` · `LIBRARY_001` · `TERMINAL_002` · `TERMINAL_005` · `TERMINAL_007` · `TERMINAL_008` |
| GET | `/api/upwork/applications/:id` | — | `200 ApplicationView` | `AUTH_002` · `UPWORK_001` |
| PATCH | `/api/upwork/applications/:id` | `{status?, clientName?, connectsSpent? (0–500), notes? (≤ 8000), url?}` — pelo menos um | `200 ApplicationView` — um `status` diferente junta-se ao `history`; passar a `sent` **pausa** a sessão | `AUTH_002` · `COMMON_001` · `UPWORK_001` · `UPWORK_004` |
| POST | `/api/upwork/applications/:id/pause` | — | `200 ApplicationView` — fecha o terminal, a sessão fica (`stopped`); já parada não é erro | `AUTH_002` · `UPWORK_001` · `UPWORK_004` · `UPWORK_005` (sem sessão) |
| POST | `/api/upwork/applications/:id/message` | `{text}` (1–8000) | `204` — numa sessão `stopped` **acorda-a** primeiro (`--resume`, espera pelo `SessionStart` e por 1 s de ecrã quieto — 3–6 s) e só depois cola; senão igual a `/api/guided/:id/message` | `AUTH_002` · `COMMON_001` · `UPWORK_001` · `UPWORK_005` · `GUIDED_004` (a trabalhar, ou não ficou pronta em 60 s — tentar de novo) · `TERMINAL_*` |
| GET | `/api/upwork/applications/:id/attachments/:index?download=1` | — | `200` a imagem (`image/png`, `image/jpeg` ou `image/webp`, `nosniff`) — o print na posição `index` (0–9) do `attachments.json`, lido de `PORTFOLIO_PATH/public/images/projects/<slug>/<file>`; `Content-Disposition` `inline` ou, com `download=1`, `attachment`, sempre com `filename="<uploadName>"` ([[adr/0024-prints-do-portfolio-nas-candidaturas]]) | `AUTH_002` · `COMMON_001` (índice ou `download` inválidos) · `UPWORK_001` · `UPWORK_006` (sem lista, índice fora dela, ficheiro em falta ou fora da pasta, sem `PORTFOLIO_PATH`) |
| POST | `/api/upwork/applications/:id/attachments/prepare` | — | `200 {folder, files: string[], skipped: string[], opened}` — esvazia `DATA_DIR/upwork/applications/<id>/anexos/`, copia para lá cada print do `attachments.json` que está no portfólio com o `uploadName` (repetido → fica o primeiro; os outros em `skipped`) e, com `OPEN_FOLDERS` **e** o pedido vindo da própria máquina (loopback + `Origin` `localhost`/`127.0.0.1`/`[::1]`), abre a pasta no Explorador (`opened`) — de outro dispositivo só copia ([[adr/0025-preparar-anexos-numa-pasta]], [[adr/0026-anexos-a-partir-de-outro-dispositivo]]) | `AUTH_002` · `UPWORK_001` · `UPWORK_007` (nada para copiar, ou sem `PORTFOLIO_PATH`) |
| POST | `/api/upwork/applications/:id/archive` | — | `200 ApplicationView` — copia o pacote (e o `attachments.json`, se houver) para `applications/<id>/package/`, fecha e apaga a sessão (`guidedId: null`), sai da lista por omissão | `AUTH_002` · `UPWORK_001` · `UPWORK_004` |
| POST | `/api/upwork/applications/:id/project` | `{agreement?}` (0–20 000, **opcional** — vazio ou ausente → `null`) — o acordo final colado pelo dono | `201 GuidedView` (a **criação**, no ecrã Novo projeto) — só com `status: 'won'`; grava `agreement` e `creationGuidedId`; o brief do `/create` é a candidatura inteira, por esta ordem: anúncio, carta enviada, plano técnico, perguntas ao cliente, **a conversa** (as mensagens de texto do dono e do Claude, do `.jsonl`), notas, acordo. ≤ 60 000: a conversa cede primeiro (as mensagens mais antigas), depois a carta, o plano e as perguntas; o anúncio, as notas e o acordo nunca ([[adr/0023-brief-com-a-candidatura-inteira]]) | `AUTH_002` · `COMMON_001` · `UPWORK_001` · `UPWORK_003` · `UPWORK_004` · `CREATE_001` · `LIBRARY_001` · `TERMINAL_*` |
| DELETE | `/api/upwork/applications/:id` | — | `204` — o registo, o pacote arquivado e a sessão | `AUTH_002` · `UPWORK_001` |

- **`ApplicationView`** = o registo (`{id, title, url, clientName, status, history: {status, at}[], connectsSpent,
  notes, guidedId, agreement, creationGuidedId, projectPath, archived, createdAt, updatedAt}`) + `guided: GuidedView
  | null` (`null` depois de arquivada, ou se a sessão foi fechada à mão) + `package` + `packageError` + `attachments` +
  `attachmentsError`. `title` é o do
  `package.json` assim que existe (até lá, a 1.ª linha do anúncio). `status`: `draft` · `sent` · `interview` ·
  `offer` · `won` · `lost` · `withdrawn`, livre (qualquer para qualquer).
- **`AttachmentsView`** = `{updatedAt, portfolioConfigured, items: {project, slug, file, uploadName, caption,
  available}[], missing: string[]}` — do `attachments.json` que o `/upwork-proposal` escreve ao lado do pacote (forma no
  Step 2b da skill); `available` = a imagem existe dentro da pasta de imagens do portfólio. Sem ficheiro → `null`;
  inválido (um `file` com pasta, um `uploadName` fora de ASCII kebab-case, mais de 10) → `null` e `attachmentsError`.
- **`PackageView`** = `{title, language, verdict: 'apply'|'maybe'|'skip', updatedAt, analysis, coverLetter, screening,
  plan, clientQuestions}` — cada parte o Markdown do ficheiro (≤ 50 000; em falta → `null`), lido do `package.json` da
  sessão (ou da cópia arquivada). O `updatedAt` é o **mtime mais recente** do manifesto e das partes, não o que o
  `package.json` diz (o modelo não tem relógio e adivinha-o); arquivar preserva os mtimes. Um `package.json` inválido, ou que nomeie um ficheiro com pasta → `package: null` e
  `packageError` com o campo.
- **`projectPath`**: quando a criação começada por `/project` acaba com `result.projectPath`, a candidatura copia-o ao
  ser lida (GET de uma ou da lista) — antes de o dono fechar a criação. Fechada antes de alguém ler a candidatura, o
  caminho perde-se (a UI lê-a enquanto a criação corre).

## Sessões guiadas (`guided/`, `/api/guided`) — 🚧

[[adr/0020-sessoes-guiadas]] · spec [[features/novo-projeto-guiado]]. Um terminal escondido cujas perguntas
(`AskUserQuestion`) e permissões chegam à app por hooks bloqueantes, e a quem o dono responde sem ver o TUI.
Genérico: estas rotas **não começam** sessões — quem começa é a rota do propósito (`/api/creations`, passo 6).

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/guided/:id` | — | `200 GuidedView` | `AUTH_002` · `GUIDED_001` |
| GET | `/api/guided/:id/feed?after=<n>` | — | `200 {entries: FeedEntry[], cursor}` — a conversa, do `.jsonl` da sessão, com o brief como 1.ª entrada. `after` = quantas entradas o cliente já tem (omissão 0 = todas); a última dessas vem **outra vez** (só ela pode ainda mudar — uma atividade que cresce, uma pergunta que recebe a resposta) e o cliente substitui-a pelo `id`. `cursor` = o total | `AUTH_002` · `COMMON_001` · `GUIDED_001` |
| POST | `/api/guided/:id/answer` | `{requestId, answers: {<texto da pergunta>: <label \| labels separados por ", " \| texto do "Outro">}}` — uma resposta por pergunta, nenhuma a mais | `204` | `AUTH_002` · `COMMON_001` · `GUIDED_001` · `GUIDED_002` |
| POST | `/api/guided/:id/permission` | `{requestId, decision: 'allow'\|'deny'}` | `204` | `AUTH_002` · `COMMON_001` · `GUIDED_001` · `GUIDED_002` |
| PUT | `/api/guided/:id/mode` | `{mode: 'ask'\|'auto'}` — Perguntar / Automático ([[adr/0021-permissoes-das-sessoes-guiadas]]); `auto` aprova também as permissões já à espera; as perguntas nunca | `200 GuidedView` | `AUTH_002` · `COMMON_001` · `GUIDED_001` |
| POST | `/api/guided/:id/message` | `{text}` (1–8000, sem espaços nas pontas) | `204` — escrito no PTY como **um** bracketed paste, sem caracteres de controlo (exceto `\n`, `\t`; `\r\n` → `\n`), e Enter à parte | `AUTH_002` · `COMMON_001` · `GUIDED_001` · `GUIDED_003` · `GUIDED_004` |
| POST | `/api/guided/:id/remote` | `{display: 'hidden'\|'open'}` | `200 GuidedView` — **Continuar no Claude app** ([[adr/0033-continuar-no-claude-app]]): marca `remote: true` (e o `display`) no `guided-control/<id>.json` **e depois** escreve no PTY a linha fixa `/remote-control Novo projeto` (bracketed paste + Enter; nada do cliente). Só `create`, só em `waiting-text`, uma só vez. Se o paste falha, o `remote` volta atrás | `AUTH_002` · `COMMON_001` · `GUIDED_001` · `GUIDED_003` · `GUIDED_004` · `GUIDED_005` (já está no app) · `GUIDED_006` (propósito sem Claude app) · `TERMINAL_*` |
| PUT | `/api/guided/:id/display` | `{display: 'hidden'\|'open'}` — Esconder aqui ↔ Manter aberto | `200 GuidedView` | `AUTH_002` · `COMMON_001` · `GUIDED_001` · `GUIDED_004` (a sessão não está no app) |
| POST | `/api/guided/:id/resume` | `{cols, rows}` | `200 GuidedView` — o `reopen` do terminal (`--resume`, com os mesmos `--settings`, `--add-dir` e `--permission-mode default`); fica `waiting-text`. O processo novo não tem remote control: o `remote` e o `display` apagam-se e as perguntas voltam à página (ADR 0033, decidido a 2026-11-18) | `AUTH_002` · `COMMON_001` · `GUIDED_001` · `TERMINAL_*` (`TERMINAL_006` se ainda corre) |
| POST | `/api/guided/:id/reveal` | — | `200 TerminalView` (`hidden: false`) | `AUTH_002` · `GUIDED_001` |
| DELETE | `/api/guided/:id` | — | `204` — fecha o terminal (vai para o histórico), apaga a pasta e o índice; um hook à espera acaba sem decisão | `AUTH_002` · `GUIDED_001` |

- **`GuidedView`** = `{id, purpose: 'create' | 'upwork', status, terminalId, createdAt, mode, remote, display, pending, result, error}`.
  `remote` (ADR 0033) = a sessão responde também no Claude app; o `status` continua o real (uma pergunta ou permissão
  à espera no app lê-se `needs-you`, porque o hook não a apanha). `display`: `'hidden'`/`'open'` com `remote`, senão `null`. `pending`:
  `{requestId, type: 'question', questions: [{question, header, multiSelect, options: [{label, description, preview?}]}]}` (`preview`: o esboço da opção, texto, cortado a 8000 — um maior nunca deita fora a pergunta) ·
  `{requestId, type: 'permission', tool, summary}` (o comando, ou o caminho — nunca o conteúdo a escrever) · `null`.
  `result`: o `result.json` validado (contrato do Workflow, `skill-create.md` → "Modo app").
- **`FeedEntry`** (`guided/transcriptFeed.ts`): `{id, type: 'assistant-text', markdown, at}` ·
  `{id, type: 'user-text', text, at}` · `{id, type: 'question', questions, answers | null, at}` ·
  `{id, type: 'permission', summary, decision: 'allow'|'deny', at, outside?: true}` (`summary` = `<ferramenta>: <comando ou caminho>`;
  `outside` = decidida pelo dono fora da página — no Claude app, ou no terminal revelado: o `permissionDecision` com `source`
  `user…` na linha do resultado; as regras, `source: config`, ficam atividade) ·
  `{id, type: 'activity', summary, count, at}` (chamadas seguidas agrupadas: "Leu 2 ficheiros · Correu 1 comando").
  Não aparecem: linhas de sistema, o corpo das skills, resultados de ferramentas, pensamento, sub-agentes, o slash
  command inicial. Uma permissão ainda por decidir aparece como atividade até ter decisão.
- **`status`** deriva-se, por esta ordem: `done`/`failed` (há `result.json`; inválido → `failed` com o campo em
  `error`) · `stopped` (o terminal não corre) · `question`/`permission` (um pedido à espera cujo hook está vivo —
  o mais antigo) · `needs-you` (um pedido cujo hook morreu, ou o último evento é `Notification`) · `waiting-text`
  (o último evento é `Stop`) · `working`.
- **Lançamento** (`terminals/claudeArgs.ts`, `kind: 'guided'`): `--add-dir <DATA_DIR/guided/<id>>`, `--session-id`,
  `--settings <DATA_DIR/claude-guided-settings.json>`, `--permission-mode default`, e por último o comando do
  propósito — `/create --app <DATA_DIR/guided/<id>/brief.md>`, caminho validado (`<…>/<uuid>/brief.md`). `cwd` de
  confiança (`TERMINAL_007`).

## Projetos (`projects/`, `/api/projects`) — ✅

Só leitura, lida do disco a cada pedido ([[adr/0005-biblioteca-lida-do-disco]] — mesma postura da
Biblioteca, aplicada ao registo de projetos do Workflow). **Nunca falha por causa dos dados do
registo**: sem `projects/INDEX.md`, sem "Pasta base", ou uma linha mal formada da tabela → esse
projeto (ou a lista toda) sai, nunca 500.

| Método | Rota | Acesso | Lê | Resposta | Erros |
|---|---|---|---|---|---|
| GET | `/api/projects` | sessão | `WORKFLOW_PATH/projects/INDEX.md` | `ProjectEntry[]` | `AUTH_002` |

- `ProjectEntry = {name, path, type, stack, status}` — `path` é absoluto (`Pasta base` + a coluna
  "Caminho" da tabela) e já passou por `resolveAllowedPath`; `type`/`stack`/`status` vêm das colunas
  Tipo/Stack/Estado, `null` quando a célula está vazia ou é "—".
- Ficam de fora da lista: projetos com `Estado` a começar por "descartado", e projetos cujo caminho
  resolvido cai fora de `ALLOWED_ROOTS` ou não existe no disco (mesma regra das pastas favoritas/recentes
  fora das raízes, [[features/separadores-de-projetos]]).
- `projects/INDEX.md` é uma tabela Markdown para humanos, sem frontmatter — ao contrário dos manifestos
  da Biblioteca, é a única fonte que existe para o registo de projetos; o parser
  (`backend/src/projects/projectIndexParser.ts`) tolera linhas mal formadas, saltando-as.

## Informação dos projetos (`projectInfo/`, `/api/project-infos`) — ✅

A ficha de cada projeto do registo: ciclo de vida, ambientes (URL, hosting, deploys registados à mão ou vindos do git), código e
infra, notas ([[adr/0028-informacao-de-deploy-por-projeto]], [[adr/0034-deploy-automatico-a-partir-do-git]], [[features/informacao-dos-projetos]]). Guardada no
`state.json` (`projectInfos`, [[database]]). Todos os URLs são `http(s)` e **só guardados**: o backend nunca os
chama. Todas as rotas exigem sessão (`AUTH_002`) e um `projectPath` que esteja em `GET /api/projects`
(senão `PROJECT_001`), igual ao que essa rota devolve.

| Método | Rota | Corpo / query | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/project-infos` | — | `ProjectInfo[]` — só as fichas dos projetos hoje visíveis no registo (a de um projeto escondido fica no ficheiro) | `AUTH_002` |
| PUT | `/api/project-infos` | `{projectPath, info}` — `info` é a ficha **sem** `deploys`/`projectPath`/`updatedAt`; um ambiente sem `id` ganha um | `200 ProjectInfo`. Substitui a ficha mas **preserva os deploys** dos ambientes cujo `id` se mantém; um ambiente que desaparece leva os deploys consigo. Idempotente; uma ficha vazia grava na mesma | `COMMON_001` · `PROJECT_001` |
| DELETE | `/api/project-infos` | query `projectPath` | `204`. Apaga a ficha inteira (também `204` se não havia) | `COMMON_001` · `PROJECT_001` |
| POST | `/api/project-infos/deploys` | `{projectPath, environmentId, at?, version?, note?}` — `at` (ISO) omitido = agora | `200 ProjectInfo`. Mais recente primeiro; o 21.º deploy faz sair o mais antigo. Fica sempre `source: manual`, `commit: null` (o corpo não os escolhe) | `COMMON_001` · `PROJECT_001` · `PROJECT_002` |
| POST | `/api/project-infos/git-sync` | `{projectPath}` | `200 {info: ProjectInfo \| null, warnings: {environmentId, reason}[]}`. Para cada ambiente com `deployBranch`, primeiro `git ls-remote` de `refs/heads/<branch>` ([[adr/0035-sync-do-deploy-por-ls-remote-e-hook]]): topo igual ao `lastGitCommit` de todos os ambientes dessa branch → nada mais; diferente → `git fetch` + `git log -1` de `origin/<branch>`, e um topo que ainda não está no histórico entra como deploy `source: git` (`version` = hash curto, `note` = assunto, `at` = committer date). Sem intervalo: corre sempre; só um sync em curso por projeto (um segundo pedido espera pelo primeiro). O frontend chama-o ao abrir /projects, ao voltar à janela, ao abrir o drawer, ao gravar uma branch nova e no botão. Também o backend, sozinho, depois de um `git push`/`gh pr merge` num terminal normal (o marcador `push.json` do hook, lido por `fs.watch`). `reason`: `no-git` · `no-repo` · `outside-roots` · `no-remote` · `no-branch` · `fetch-failed` · `timeout` — nunca erro, e o stderr do git nunca vem na resposta. Sem ficha ou sem `deployBranch`: `{info, warnings: []}` | `COMMON_001` · `PROJECT_001` |
| DELETE | `/api/project-infos/deploys` | query `projectPath`, `environmentId`, `deployId` | `200 ProjectInfo` | `COMMON_001` · `PROJECT_001` · `PROJECT_002` · `PROJECT_003` |

- Limites: 5 ambientes, 20 deploys por ambiente, 10 links, notas ≤ 4000. Validação falhada (URL que não
  `http(s)`, texto longo) → `COMMON_001` com erro por campo.
- O "último deploy" não existe na resposta: deriva-se no frontend do `at` mais recente.
- `deployBranch` (no `PUT`) é um nome de branch validado (`BRANCH_NAME` em `state.schema.ts`: nada começado por `-` ou `/`,
  sem `..`, `//`, componente começado por `.`, `.lock`) → senão `COMMON_001`. O `lastGitCommit` só o backend escreve (o
  `PUT` não o aceita; mudar o `deployBranch` põe-no a `null`). Os momentos em que o `git-sync` corre estão na linha da
  rota, acima; o botão **Atualizar do git** faz o mesmo pedido e só notifica um erro.

## Tarefas por projeto (`projectTasks/`, `/api/project-tasks`) — ✅

A lista pessoal de tarefas de cada projeto, no painel à direita dos Terminais ([[adr/0037-tarefas-por-projeto]]).
**Não é o `notes/ToDo.md` do vault**: a app nunca lê nem escreve lá. Guardada no `state.json` (`projectTasks`,
[[database]]). Todas as rotas exigem sessão (`AUTH_002`). O `projectPath` passa por `resolveAllowedPath`
(`FOLDER_001` fora das `ALLOWED_ROOTS` ou se a pasta não existir); não precisa de estar no registo.

| Método | Rota | Corpo / query | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/project-tasks` | query `projectPath` | `ProjectTask[]` por `createdAt` ascendente (a nova no fim) | `COMMON_001` · `FOLDER_001` |
| POST | `/api/project-tasks` | `{projectPath, text, restore?}`. `text` com 1-200 caracteres depois do trim. `restore: {id, createdAt, done, doneAt}` é o "Desfazer" de um apagar: recria a tarefa igual, no mesmo sítio | `201 ProjectTask` | `COMMON_001` · `FOLDER_001` · `TASK_002` · `TASK_003` |
| PATCH | `/api/project-tasks/:id` | `{text?, done?}`, pelo menos um. Marcar põe `doneAt` = agora e desmarcar põe-no a `null` | `200 ProjectTask` | `COMMON_001` · `TASK_001` |
| DELETE | `/api/project-tasks/:id` | — | `200 ProjectTask`: a tarefa apagada (definitivo), para o cliente poder oferecer "Desfazer" | `COMMON_001` · `TASK_001` |

`ProjectTask` = `{id, projectPath, text, done, doneAt: ISO | null, createdAt: ISO}`.

## Artefactos por projeto (`artifacts/`, `/api/artifacts`, `/artifact-view`) — ✅ (ADR 0044, 0045, 0046)

Os artefactos publicados num terminal normal da app (ferramenta Artifact, ou `publish_files`/`publish_version`/
`edit_version` do MCP `claude-artifacts` — [[adr/0045-artefactos-publicados-pelo-mcp]]), copiados para
`DATA_DIR/artifacts/<artifactId>/` pelo backend a partir do registo do hook ([[adr/0044-artefactos-por-projeto]],
spec [[features/artefactos-por-projeto]], [[database]] → "Artefacto publicado"). A ingestão não tem rota: o
`ArtifactIngest` vê o registo pelo `SessionStateWatcher` e copia-o logo. As rotas de `/api` exigem sessão (`AUTH_002`);
`/artifact-view` está **fora** de `/api` e a permissão é o token.

| Método | Rota | Corpo / query | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/artifacts` | query `projectPath` (passa por `resolveAllowedPath`) | `ArtifactView[]` desse projeto — as cópias publicadas **e** os `.html`/`.md` do primeiro nível de `<projeto>/artifacts/` (lidos do disco a cada pedido) —, `updatedAt` descendente | `COMMON_001` · `FOLDER_001` |
| GET | `/api/artifacts/report` | query `projectPath`, `name` | O texto de um relatório `.md` (`text/plain`, até 2 MB, `no-store`) | `COMMON_001` · `FOLDER_001` · `ARTIFACT_003` |
| DELETE | `/api/artifacts/report` | query `projectPath`, `name` | `204`. **Apaga o ficheiro** `<projeto>/artifacts/<name>` (um `.html`/`.md` do primeiro nível, regular; nada recursivo — [[adr/0046-apagar-relatorios-do-projeto]]) e manda o evento `artifacts` | `COMMON_001` · `FOLDER_001` · `ARTIFACT_003` |
| DELETE | `/api/artifacts/:artifactId` | `artifactId` UUID | `204`. Apaga **só a cópia** local; o claude.ai nunca é tocado | `COMMON_001` · `ARTIFACT_001` |
| POST | `/api/artifacts/view` | `{kind: 'published', artifactId}` ou `{kind: 'report', projectPath, name}` | `{url}` = `/artifact-view/<token>/<página>`, relativo à origem da app; num canvas, `<página>` = `project/canvas.json` e os quadros são irmãos dele ([[adr/0047-canvas-dentro-da-app-e-resumo-dos-artefactos]]). O token: 32 bytes, só em memória (morre num reinício), um artefacto, 12 h, no máximo 200 vivos | `COMMON_001` · `ARTIFACT_001` · `ARTIFACT_002` (de um tipo que não é um canvas) · `FOLDER_001` · `ARTIFACT_003` (relatório) |
| GET | `/artifact-view/:token/*` | **sem sessão**: o token é a permissão | Publicado: um ficheiro **listado** no `meta.json` desse artefacto (sem caminho = a página). Relatório: um ficheiro regular dentro de `<projeto>/artifacts/` (subpastas incluídas, para o css/imagens do relatório; `realpath` contido). Sempre com `Content-Security-Policy: sandbox allow-scripts allow-popups allow-forms allow-modals allow-downloads`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` | Qualquer outra coisa (token desconhecido, expirado ou mal formado, `..`, ficheiro não listado, pasta, outro artefacto) → `404` em texto "Not found" com os mesmos cabeçalhos, nunca JSON nem a SPA (`artifactViewHeaders.ts`, também no not-found global) |

`ArtifactView` = `{id, kind: 'published' | 'report', title, format: 'html' | 'md', viewable, canvas, summary: string | null,
url: string | null, name: string | null, sizeBytes, updatedAt: ISO}` (`backend/src/artifacts/artifacts.schemas.ts`, espelho em
`frontend/src/types/artifacts.ts`). `viewable: false` = só "Abrir no claude.ai" (um artefacto feito a partir de um tipo que não é um canvas). `canvas: true` = uma cópia com `project/canvas.json`, vista quadro a quadro. `summary` = uma linha sobre o que tem, lida do conteúdo (ADR 0047): a `description` do autor, senão o título e o primeiro parágrafo, ou os quadros do canvas.
Um relatório tem `id` = `report:<name>`, `url: null`, `title` = o nome sem extensão. A lista muda sozinha quando o hook vê um
`Write`/`Edit` em `<cwd>/artifacts/` (`artifacts-touch.json` → evento `artifacts`). Em dev, o Vite encaminha
`/artifact-view` para a 7400 como `/api`.

## Correr e parar a app (`appRuns/`, `/api/app-runs`) — 🚧

Correr e parar a app de um projeto por um terminal **escondido** cuja primeira mensagem é `/run`; parar escreve
`/stop` nesse terminal e, ao fim de 20 s, fecha-o de qualquer maneira ([[adr/0030-correr-e-parar-a-app-de-um-projeto]],
[[features/correr-a-app]]). As `ports` são as que escutam abaixo do terminal **ou** num processo que traz o caminho do
projeto, criado depois do Correr, porque o servidor do `/run` fica órfão. O que ainda escutar ao fim dos 20 s é morto por
PID ([[adr/0032-servidores-de-dev-orfaos]]). O estado vive **em memória** (morre com o backend) e só se atualiza quando o GET é
chamado: o frontend sonda. Todas as rotas exigem sessão (`AUTH_002`). O `path` passa pela política de pastas
(`FOLDER_001` fora de `ALLOWED_ROOTS`), e nenhum outro campo é aceite (`COMMON_001`).

| Método | Rota | Corpo / query | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/app-runs` | query `path` | `200 AppRunView`. `starting` → `running` assim que há portas; `failed` aos 3 min sem portas, ou se o terminal acaba. Sem execução nossa de pé (ou com uma `failed`), `running` com `external: true` se os processos do projeto já escutam ([[adr/0041-app-ja-a-correr-fora-da-app]]) | `COMMON_001` · `FOLDER_001` |
| POST | `/api/app-runs` | `{path}` | `200 AppRunView` (`starting`). Depois de um `failed`, fecha o terminal antigo e arranca outro. Com a app já de pé fora da app, não arranca nada e devolve a vista `external`. Conta para o `MAX_TERMINALS` | `COMMON_001` · `FOLDER_001` · `APPRUN_001` · `APPRUN_002` · `APPRUN_004` · `TERMINAL_002` · `TERMINAL_005` · `TERMINAL_007` |
| POST | `/api/app-runs/stop` | `{path}` | `200 AppRunView` (`stopping`; idempotente). Volta a `idle` quando o terminal fecha: as portas fecharam e o turno acabou, ou passaram os 20 s. Num `failed`, fecha logo e devolve `idle`. Numa app `external`, mata pelo PID os processos do projeto que escutam e devolve `idle` | `COMMON_001` · `FOLDER_001` · `APPRUN_003` |
| POST | `/api/app-runs/reveal` | `{path}` | `200 {terminalId}`. O terminal passa a aparecer em `GET /api/terminals` ("Ver terminal"); a execução continua | `COMMON_001` · `FOLDER_001` · `APPRUN_003` |

- `AppRunView = {path, phase: unavailable|idle|starting|running|stopping|failed, unavailableReason: missing-skills|self|null, terminalId, startedAt, runningSince, ports: number[], frontendPort: number | null, error: no-port|exited|ports-gone|null, external: boolean}`. O `frontendPort` é a porta a abrir no browser: a primeira cujo `GET /` responde 2xx `text/html`, senão a mais baixa ([[adr/0042-so-a-porta-do-frontend]]). O `runningSince` é a primeira porta vista (numa app `external`, a criação do processo que escuta mais antigo); o `startedAt` é o clique em Correr (`null` numa `external`, que também não tem `terminalId`).
- O terminal do `/run` é um `SavedTerminal` com `appRun: true` (ver [[database]]): não aparece em `GET /api/terminals` até ao `reveal`, não deixa histórico nem pasta recente, e o arranque do backend apaga os que lá ficaram.

## Contas do Claude (`accounts/`, `/api/accounts`) — 🚧

[[adr/0027-varias-contas-do-claude]] · [[features/contas-do-claude]]. Todas com sessão. `:id` é `primary` ou um UUID;
qualquer outra coisa dá `ACCOUNT_001`, como uma conta que não existe. O nome tem 1-40 caracteres, com a mesma
lista branca dos terminais.

| Método | Rota | Corpo | Resposta | Erros |
|---|---|---|---|---|
| GET | `/api/accounts` | — | `200 AccountsView`, com a principal primeiro e as extra por criação | `AUTH_002` |
| POST | `/api/accounts` | `{label}` | `201 AccountView`. Cria `DATA_DIR/accounts/<id>` com as junctions para a principal e os ficheiros sincronizados. A conta nasce sem login | `COMMON_001` · `ACCOUNT_002` (já há 5) · `ACCOUNT_005` |
| PATCH | `/api/accounts/:id` | `{label}` | `200 AccountView`. Com `primary`, muda o nome da principal | `COMMON_001` · `ACCOUNT_001` |
| PUT | `/api/accounts/active` | `{accountId}` | `200 AccountsView`. Passa a ser a conta por omissão de tudo o que se cria a seguir, e a do `/api/usage` | `COMMON_001` · `ACCOUNT_001` |
| DELETE | `/api/accounts/:id` | — | `204`. Apaga a pasta e o login, desfazendo primeiro as junctions. Os terminais da conta (guardados e fechados) passam para a principal; se era a ativa, a ativa passa a ser a principal | `ACCOUNT_001` · `ACCOUNT_003` (a principal) · `ACCOUNT_004` (um terminal dela a correr) · `ACCOUNT_005` (uma pasta verdadeira, ou um link escondido; nada é apagado) |
| POST | `/api/accounts/:id/login` | `{cols, rows}` | `201 TerminalView`. Abre um terminal **escondido** (`hidden: true`, fora do `GET /api/terminals`) nessa conta, em `DEFAULT_CWD`, chamado `Login — <nome>`, com `/login` como primeira mensagem, e substitui um terminal de login anterior da mesma conta. Fecha-se com `DELETE /api/terminals/:id`, sem deixar histórico. Não conta em `runningTerminals` nem impede remover a conta, que o termina | `COMMON_001` · `ACCOUNT_001` · `TERMINAL_002` · `TERMINAL_005` · `ACCOUNT_005` |

- `AccountView = {id, label, isPrimary, email, loggedIn, runningTerminals, usage: UsageView}`. `label` é "Principal"
  enquanto a principal não tem nome. `loggedIn` exige `.credentials.json` e `oauthAccount` no `.claude.json`.
  `email` vem de `oauthAccount.emailAddress`. Nenhuma rota lê ou devolve tokens.
- `AccountsView = {activeAccountId, accounts: AccountView[]}`.

## Quota (`usage/`, `/api/usage`) — ✅

| Método | Rota | Acesso | Resposta |
|---|---|---|---|
| GET | `/api/usage` | sessão | `UsageView` da **conta ativa** = `{fiveHour, weekly, fetchedAt}` — cada janela `{usedPct, resetsAt}` ou `null`; `fetchedAt` ISO ou `null` |

- Fonte: a status line injetada em todo o `claude` que a app lança ([[adr/0012-argumentos-do-claude-e-status-line]]).
  O backend escreve `DATA_DIR/claude-settings.json` e `DATA_DIR/statusline.cjs` no arranque; o script grava
  `usage.json` só quando o JSON traz `rate_limits` (a partir da 1.ª resposta de uma sessão).
- Uma quota por conta ([[adr/0027-varias-contas-do-claude]]). Um `claude` cujo `CLAUDE_CONFIG_DIR` é uma pasta
  diretamente dentro de `DATA_DIR/accounts`, com nome UUID, grava `usage-<id>.json`. Qualquer outro grava
  `usage.json` (a principal, sem a variável, ou uma pasta noutro sítio). A rota lê o ficheiro da conta ativa. Uma
  conta ativa que já não existe lê-se como a principal.
- `usedPct` 0–100; `resetsAt` ISO (vem em segundos Unix); `fetchedAt` = quando foi visto. Sem ficheiro ou
  ilegível → tudo `null`, nunca erro. Um valor velho é da UI tratar (a cinzento + "há X min").

## Auth e saúde (`auth/`, `common/health.routes.ts`) — ✅

| Método | Rota | Acesso | Corpo | Resposta | Erros |
|---|---|---|---|---|---|
| POST | `/api/auth/login` | **público**, 5/min por IP | `{username, password}` (nome 1–64 depois de `trim`, password 1–1024) | `204` + `Set-Cookie: session` | `COMMON_001` corpo inválido · `AUTH_001` nome ou password errados (o mesmo para os dois, [[adr/0011-nome-de-utilizador-no-login]]) · `AUTH_004` 429 |
| POST | `/api/auth/passkeys/login/options` | **público**, 30/min por IP (limite próprio — só emite um challenge) | — | `PublicKeyCredentialRequestOptionsJSON` (sem `allowCredentials`: passkeys descobríveis; `userVerification: required`) | `AUTH_004` 429 |
| POST | `/api/auth/passkeys/login` | **público**, no contador partilhado de 5/min | `{response}` (o `AuthenticationResponseJSON` do `startAuthentication()`) | `204` + `Set-Cookie: session` (igual ao login com password) | `COMMON_001` · `AUTH_005` · `AUTH_004` 429 |
| POST | `/api/auth/passkeys/registration/options` | sessão, no contador partilhado de 5/min | `{password}` | `PublicKeyCredentialCreationOptionsJSON` (`residentKey`/`userVerification: required`, `excludeCredentials` = as já registadas); challenge preso a esta sessão | `COMMON_001` · `AUTH_006` · `AUTH_007` · `AUTH_004` 429 |
| POST | `/api/auth/passkeys` | sessão | `{name, response}` (nome 1–64 depois de `trim`; o `RegistrationResponseJSON` do `startRegistration()`) | `201` + `PasskeySummary` | `COMMON_001` · `AUTH_007` · `AUTH_008` |
| GET | `/api/auth/passkeys` | sessão | — | `{passkeys: PasskeySummary[]}` | `AUTH_002` |
| DELETE | `/api/auth/passkeys/:id` | sessão | — | `204` — e **termina as sessões abertas com essa passkey** | `AUTH_009` |
| POST | `/api/auth/logout` | sessão | — | `204` + cookie limpo | `AUTH_002` |
| GET | `/api/auth/me` | sessão | — | `{authenticated:true, username}` — `username` = `APP_USERNAME` (mostrado no cabeçalho, junto ao ícone; só com sessão, por isso não ajuda a adivinhar o nome) | `AUTH_002` |
| GET | `/api/health` | **público** | — | `{status:"ok"}` | — |

- **Sem sessão, qualquer rota não pública dá `401 AUTH_002`** — incluindo rotas que não existem (só com
  sessão é que uma rota inexistente dá `404 COMMON_003`); a API não revela que rotas tem.
- Um login com sucesso termina a sessão anterior que o browser trazia (id novo a cada login).
- `PasskeySummary` = `{id, name, deviceType: "singleDevice"|"multiDevice", backedUp, createdAt, lastUsedAt|null, current}` — `current` diz que a sessão deste pedido foi aberta com essa passkey (revogá-la termina-a). A chave pública e o contador nunca saem do backend. Passkeys: [[adr/0015-passkeys-webauthn]], fluxo em [[security]].

### Fora de `/api` — a SPA (✅)

Quando existe `FRONTEND_DIST/index.html`, o backend serve o frontend; tudo isto é **público** (a página
de login tem de carregar sem sessão):

| Pedido | Resposta |
|---|---|
| `GET` de um ficheiro do build (`/`, `/assets/*`) | o ficheiro. `/assets/*` com `Cache-Control: public, max-age=31536000, immutable`; o resto `no-cache` |
| `GET`/`HEAD` de uma rota do cliente sem extensão (`/terminals`, `/library/x`) | `index.html` (`no-cache`) |
| `GET` de um ficheiro que não existe (`/assets/velho.js`) | `404 COMMON_003` em JSON — nunca o `index.html` |
| Outro método fora de `/api` | `404 COMMON_003` |

Sem build, fora de `/api` é sempre `404 COMMON_003` (e um aviso no log do arranque). Um **WebSocket**
exige sessão em qualquer caminho, dentro ou fora de `/api`.

---

_(Uma secção por domínio — rota, acesso, corpo, resposta e **erros** (`ErrorCode`) de cada endpoint.)_

---

## Relacionado

[[architecture]] · [[database]] · [[security]]
