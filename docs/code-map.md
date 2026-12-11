# 🗺️ Mapa do código — onde vive cada funcionalidade

Este ficheiro responde a **"onde está o código disto?"**. Não explica como funciona nem porquê — para
isso há os outros:

| Pergunta | Onde |
|---|---|
| **Onde está?** | este ficheiro |
| Que rotas e regras de acesso? | [[api]] |
| Que tabelas e colunas? | [[database]] |
| Como se faz uma alteração aqui? | [[skills/SKILLS-INDEX]] |
| Como se chama isto? | [[project-vocabulary]] |

> Mantém-se **grosso de propósito**: portas de entrada e ficheiros-chave, não listas exaustivas. Um mapa
> que tenta listar tudo fica errado à primeira semana. O hook avisa quando nasce uma porta de entrada nova.

---

## Transversal

| Coisa | Onde |
|---|---|
| Arranque, sinais, shutdown | `backend/src/server.ts` |
| Plugins, rotas, hooks (testável com `inject`) | `backend/src/app.ts` |
| Configuração do ambiente | `backend/src/config.ts` |
| Erros (`ErrorCode`, handler) | `backend/src/common/errors.ts` → espelho em `frontend/src/errors/errorMessages.ts` |
| Validação de pedidos (zod → `COMMON_001`) | `backend/src/common/validation.ts` |
| `GET /api/health` | `backend/src/common/health.routes.ts` |
| Guarda de auth (REST + WS, `Origin`) | `backend/src/common/authGuard.ts` |
| Servir o `frontend/dist` (fallback da SPA, cache, origem própria) | `backend/src/common/spa.ts` |
| Estado persistido (`state.json`: schema, limites, fila de escrita) | `backend/src/state/stateStore.ts` · schema em `state/state.schema.ts` · `tmp`+`rename` com retry em `state/atomicWrite.ts` |
| Login / logout / me | `backend/src/auth/auth.routes.ts` · sessões em `auth/sessionStore.ts` · `scripts/hash-password.ts` |
| Passkeys (WebAuthn) | `backend/src/auth/passkey.routes.ts` · `auth/passkeyStore.ts` (`DATA_DIR/passkeys.json`) · `auth/challengeStore.ts` · testes com `test/softAuthenticator.ts` · frontend: `services/passkeyService.ts`, `pages/login/LoginPage.tsx`, `components/settings/PasskeysSection.tsx` |
| Gestor de terminais (PTYs, scrollback) | `backend/src/terminals/terminalManager.ts` |
| Política de pastas (`ALLOWED_ROOTS`: `realpath`, junctions, prefixo, maiúsculas) | `backend/src/folders/cwdPolicy.ts` |
| Binário `claude`, ambiente do filho, kill da árvore | `backend/src/terminals/spawnClaude.ts` |
| Estado das sessões (`activity`, [[adr/0031-estado-das-sessoes-por-hooks]]) | hook `session-hook.cjs`, `sessionStateHooks` e o leitor `SessionStateStore` em `backend/src/terminals/sessionState.ts` · os hooks entram no `claude-settings.json` por `usage/usageFiles.ts` · `WFA_TERMINAL_ID` em `spawnClaude.ts` (`launchEnv`) · `activity` e `agents` no `view()` de `terminalsService.ts` (`sessionStateOf`); o `branch` do cabeçalho do painel ([[adr/0036-moldura-tipo-ide-e-seletor-de-projeto]]) pelo `GitBranchReader` de `backend/src/terminals/gitBranch.ts` · o marcador `push.json` (ADR 0035) é lido por `projectInfo/deployTrigger.ts` · um só `fs.watch` de `session-state/` em `terminals/sessionStateWatcher.ts`, partilhado pelo `DeployTrigger` e pelo canal de eventos ([[adr/0038-canal-de-eventos-das-sessoes]]: `terminals/terminalEvents.ts` → `terminals/events.gateway.ts`, `/api/terminals/events/ws`; no frontend, o WS em `hooks/useTerminals.ts`) · a ação ao vivo de cada agente ([[adr/0039-acao-ao-vivo-dos-agentes]]): `terminals/agentActivity.ts` (`AgentActivity` — poller de ~1,5 s e leitor do fim do `.jsonl` do subagente; ligado em `app.ts` ao `TerminalEvents.touch`), as ações em memória no `SessionStateStore` (`setAction`, `runningAgentFiles`), `AccountDirs.roots()` como pastas permitidas; na UI `AgentsBadge.tsx` e `AgentSublines.tsx` · scripts `backend/scripts/session-state-spike.ts` (os payloads), `agent-action-spike.ts` (o formato do `.jsonl` de um subagente) e `session-state-check.ts` (a cadeia de produção, com o `claude` real) |
| Árvore de processos (Windows + Linux), hora de criação, kill por PID | `backend/src/common/processTree.ts` |
| Pré-visualização (🚧 [[features/pre-visualizacao]], [[adr/0018-pre-visualizacao-por-tailscale-serve]]) | rotas `POST`/`DELETE /api/terminals/:id/preview` em `backend/src/preview/preview.routes.ts` · registo e ciclo de vida em `preview/previewService.ts` · portas de dev nos descendentes e nos processos do projeto ([[adr/0032-servidores-de-dev-orfaos]]) em `preview/listeningPorts.ts` · o único sítio que lança o `tailscale` em `preview/tailscale.ts` · montagem em `app.ts` (só com `TAILSCALE_BIN`) · frontend: ação `togglePreview` (`Alt+L`, catálogo em `backend/src/keybindings/catalog.ts`) tratada em `pages/TerminalsPage.tsx`, etiqueta `PreviewTag` em `components/terminals/TerminalPane.tsx`, `components/terminals/PreviewPortsModal.tsx`, `startPreview`/`stopPreview` em `hooks/useTerminals.ts` e `services/terminalService.ts` |
| Correr e parar a app (🚧 [[features/correr-a-app]], [[adr/0030-correr-e-parar-a-app-de-um-projeto]]) | rotas `/api/app-runs` em `backend/src/appRuns/appRun.routes.ts` · fases em memória, `/stop` e rede de 20 s em `appRuns/appRunService.ts` (também a app que já corria fora, ADR 0041) · a porta do frontend pela página HTML em `appRuns/pageProbe.ts` (ADR 0042) · `AppRunView` em `appRuns/appRun.schemas.ts` · terminal escondido `createAppRun`/`dropAppRuns` em `terminals/terminalsService.ts` (primeira mensagem `/run` em `claudeArgs.ts`) · portas pelo mesmo `devPortsOf` da pré-visualização · montagem em `app.ts` · frontend: `components/terminals/AppRunControl.tsx` ("Ações rápidas": os 6 estados, tempo, Abrir por porta, Ver terminal; versão compacta) na lateral `components/terminals/TerminalSidebar.tsx`, por cima do "Novo terminal", sondagem por fase em `hooks/useAppRun.ts`, `services/appRunService.ts`, `types/appRun.ts` · cenário `scripts/verify/app-run-ui.mjs` |
| Spike manual do PTY com o `claude` real | `backend/scripts/pty-spike.ts` |
| Verificação no browser (instância de teste, driver CDP, cenário de exemplo) | `scripts/verify/instance.mjs` · `scripts/verify/cdp.mjs` · `scripts/verify/smoke.mjs` — uso em [[commands]] |
| Protocolo do WebSocket | `backend/src/terminals/protocol.ts` ↔ `frontend/src/types/terminal.ts` |
| Rotas e providers | `frontend/src/main.tsx` |
| Navegação persistente, barra de estado | `frontend/src/layouts/AppLayout.tsx` |
| Menu de contexto dos separadores da navegação | `frontend/src/components/navigation/NavContextMenu.tsx` (os itens de cada página) · `hooks/useNavRequest.ts` (a página de destino cumpre o pedido) · `types/navigation.ts` (`NavRequest`) · cenário `scripts/verify/nav-menu.mjs` |
| Cabeçalho de página (36 px, fixo, kicker alinhado com a marca) e alturas da moldura | `frontend/src/components/common/PageHeader.tsx` · tokens `--wfa-*-height` / `--wfa-page-gutter` em `frontend/src/index.css` · `CONTROL_HEIGHT` em `frontend/src/theme.ts` |
| Sessão (`useAuth`), guarda de rota | `frontend/src/contexts/AuthContext.tsx` · `hooks/useAuth.ts` · `components/PrivateRoute.tsx` · `services/authService.ts` |
| Login | `frontend/src/pages/login/LoginPage.tsx` |
| Confirmação (`useConfirm`) | `frontend/src/contexts/ConfirmDialogContext.tsx` · `hooks/useConfirm.ts` |
| Quota partilhada (`useUsage`) e aviso de limite (90%/100% da janela de 5 h, 90% da semanal) | `frontend/src/contexts/UsageContext.tsx` (a única sondagem de `/api/usage`, no `AppLayout`) · `hooks/useUsage.ts` · `components/usage/{UsageLimitModal.tsx,usageLimits.ts}` (o aviso lê `active.usage` do `useAccounts` e guarda o OK por conta) · cenário `scripts/verify/usage-warning.mjs` |
| Contas do Claude no frontend (ADR 0027): o drawer "Escolher conta", a conta ativa e a conta de cada terminal | `frontend/src/contexts/AccountsContext.tsx` (no `AppLayout`, dentro do `UsageProvider`) · `hooks/useAccounts.ts` · `components/accounts/{AccountsDrawer,AccountLoginModal,AccountQuota,AccountNameForm,AccountTag,AccountPicker}.tsx` · `components/terminals/ContextSizeNotice.tsx` · `services/accountService.ts` · `types/account.ts` · cenários `scripts/verify/{accounts,accounts-terminals}.mjs` |
| Definições (rota `/settings`): todas as secções seguidas, com um índice fixo que acompanha o scroll | `frontend/src/pages/SettingsPage.tsx` · a lista única de secções em `components/settings/settingsSections.ts` (`{ id, title, component }`: uma definição nova é uma linha) · `components/settings/{LayoutSection,QuotaStyleSection,ShortcutsSection,PasskeysSection}.tsx` · cenário `scripts/verify/settings.mjs` |
| Atalhos de teclado (ADR 0016) | backend: `keybindings/catalog.ts` (o único catálogo: ações, predefinidos, teclas permitidas, avisos) · `keybindings/keybindingsService.ts` · `keybindings/keybindings.routes.ts` · frontend: `keyboard/shortcuts.ts` (evento → bind → ação, sinónimos, rótulos) · `contexts/KeybindingsContext.tsx` (no `AppLayout`) · `hooks/{useKeybindings,useShortcuts}.ts` · `components/settings/{ShortcutsSection,ShortcutCapture}.tsx` · `services/keybindingService.ts` |
| Instância HTTP, endereço do backend | `frontend/src/api.ts` · `config/apiBase.ts` |
| Erros e toasts | `frontend/src/errors/` · `services/general/notificationService.tsx` |
| Tokens | `frontend/src/index.css` + `theme.ts` · `terminal/xtermTheme.ts` · pré-visualização em `/_tokens` (só dev) |
| Componente de terminal (xterm.js) | `frontend/src/components/terminals/TerminalView.tsx` |

---

## Terminais — ✅

| Camada | Ficheiros |
|---|---|
| **Entrada** | rota `/terminals` → `frontend/src/pages/TerminalsPage.tsx` (foco dividido / grelha, atalhos, reabrir) |
| **Frontend** | `components/terminals/` — `TerminalView.tsx` (xterm.js + WS) · `TerminalPane.tsx` (cabeçalho, banner; variante `tile`) · `AgentsBadge.tsx` (o selo "⑂ n" + popover) · `AgentSublines.tsx` (as sublinhas da lateral) · `hooks/useNow.ts` (o relógio das durações; cenário `scripts/verify/terminal-agents.mjs`) · `StateIcon.tsx` + `terminalDisplay.ts` (o ícone de estado e o mais urgente por projeto; cenário `scripts/verify/session-state-icons.mjs`) · `contexts/TerminalsContext.tsx` + `hooks/useSharedTerminals.ts` (a lista partilhada com o losango da navegação em `layouts/AppLayout.tsx`) · `TerminalSidebar.tsx` (do projeto ativo, ADR 0036; os grupos recolhíveis `SidebarGroup.tsx`, `BranchesGroup.tsx` e `SavedSessionsGroup.tsx`) · `new/OpenFolderModal.tsx` ("Abrir outra pasta…" no seletor) · `components/artifacts/ArtifactCanvas.tsx` (um canvas do claude.ai quadro a quadro, ADR 0047; o resumo de cada artefacto em `backend/src/artifacts/artifactSummary.ts`; cenário `scripts/verify/artifacts-canvas.mjs`) · `components/usage/TitleBarQuota.tsx` (a quota na barra de título, com o painel ao passar o rato; os 4 estilos em `QuotaIndicators.tsx`, o ritmo em `quotaPace.ts`, a escolha em `hooks/useQuotaStyle.ts`; cenário `scripts/verify/quota-styles.mjs`) · `hooks/useStatusBar.ts` e `contexts/StatusBarContext.tsx` (o que a página põe na barra de estado) · os branches no backend em `terminals/gitBranches.ts` + `branches.routes.ts` (`GET /api/branches`) · `ProjectSwitcher.tsx` (seletor de projeto, `Alt+B`; cenário `scripts/verify/project-switcher.mjs`) · `TerminalContextMenu.tsx` + `terminalMenu.ts` (o botão direito na lateral e no cabeçalho) · `TerminalGrid.tsx` · `QuotaMeter.tsx` · `projects.ts` · `new/` (drawer Novo terminal) |
| | `hooks/{useTerminals,useLayoutMode,useUsage}.ts` · `services/{terminal,session,folder,usage}Service.ts` · `types/{terminal,session,folder,usage}.ts` · `terminal/terminalSize.ts` |
| **Backend** | `backend/src/terminals/` — `terminals.routes.ts` · `terminals.gateway.ts` (WS) · `terminalsService.ts` (ciclo de vida) · `terminalManager.ts` (PTYs) · `claudeArgs.ts` · `terminal.schemas.ts` |
| | `backend/src/sessions/` (`.jsonl` do Claude Code) · `backend/src/folders/` (política de pastas, favoritas, browse) · `backend/src/usage/` (quota) · `backend/src/accounts/` — `accounts.routes.ts` (`/api/accounts`) · `accountsService.ts` (conta ativa, criar/renomear/remover, terminal de login, preparar um lançamento) · `accountDirs.ts` (pastas das contas do Claude: junctions, sincronização, login, remoção segura) · `accounts.schemas.ts`; ADR 0027, ✅ spec contas-do-claude |
| | `backend/src/projectInfo/` — `projectInfo.routes.ts` (`/api/project-infos`) · `projectInfoService.ts` (ficha por projeto do registo e deploys; guarda no `state.json`) · `projectInfo.schemas.ts` (corpos dos pedidos) · `projectGit.ts` (o `git` nas pastas dos projetos: deploys automáticos, ADR 0034/0035) · `deployTrigger.ts` (o `push.json` do hook, pelo `SessionStateWatcher` partilhado → sync do projeto do terminal, ADR 0035/0038); schemas da coleção em `state/state.schema.ts`; ADR 0028, ✅ spec informacao-dos-projetos |
| | `backend/src/projectTasks/`: `projectTasks.routes.ts` (`/api/project-tasks`) · `projectTasksService.ts` (lista pessoal por projeto, ordem de criação, limite de 200, o "Desfazer" como `restore`) · `projectTasks.schemas.ts` (a coleção `projectTasks` e os corpos). No frontend: `components/projectTasks/ProjectTasksPanel.tsx` (o painel à direita), `hooks/useProjectTasks.ts`, `services/projectTaskService.ts` e `types/projectTask.ts`. O botão "☑ n/total" fica no `TerminalSidebar.tsx` e a ação `toggleTasks` (`Alt+K`) no `TerminalsPage.tsx`. Cenário `scripts/verify/project-tasks.mjs`; ADR 0037 |
| | `backend/src/artifacts/` (ADR 0044/0045, Fase 1 da spec `artefactos-por-projeto`): `artifacts.routes.ts` (`/api/artifacts`: GET, DELETE) · `artifactView.routes.ts` (`POST /api/artifacts/view` e `GET /artifact-view/:token/*`, fora de `/api`) · `artifactViewTokens.ts` (tokens em memória, 12 h) · `artifactViewHeaders.ts` (os cabeçalhos e o 404 simples, também usados pelo not-found global de `common/errors.ts`) · `artifactIngest.ts` (vê o registo do hook pelo `SessionStateWatcher`, monta o plano por ferramenta — `Artifact`, `publish_files`, `publish_version`, `edit_version` — e tenta outra vez enquanto o `tool_use` não está no transcript) · `artifactStore.ts` (`DATA_DIR/artifacts/<id>/`: cópia atómica, limites, `patch`/`replace`, lista por projeto) · `projectReports.ts` (os relatórios de `<projeto>/artifacts/`: listar, ler, apagar — ADR 0046 —, e os ficheiros que o link de um relatório serve) · `artifactTranscript.ts` (o `content`/`edits` do `tool_use` no `.jsonl`, só dentro das pastas de config; `applyEdits`) · `artifacts.schemas.ts`. O registo nasce no `recordArtifact` do `terminals/sessionState.ts`; o evento `artifacts` sai pelo `terminalEvents.ts`. No frontend: o botão de artefactos na linha do projeto do `TerminalSidebar.tsx` (contagem + ponto de novos), `components/artifacts/ArtifactsGallery.tsx` (a galeria em cartões, no lugar da grelha, que fica `hidden` por baixo), `artifactDays.ts` (agrupar por dia, com o título e a contagem), `artifactMenu.tsx` (o menu "⋯"/clique direito: claude.ai e apagar), `ArtifactViewer.tsx` (abre por cima da galeria; voltar regressa a ela) e `ArtifactFrame.tsx` (o iframe isolado, ou o `Markdown` de um relatório `.md`), `artifactDelete.ts` (o texto do apagar: cópia ou ficheiro), `hooks/useProjectArtifacts.ts` (lida no `TerminalsPage.tsx`, para o botão e a galeria), `hooks/useArtifactsSeen.ts` (o que já foi visto, no `localStorage`), `services/artifactsService.ts`, `types/artifacts.ts`; o `useTerminals.ts` conta os eventos por projeto (`artifactsVersion`). Cenários `scripts/verify/artifacts-sidebar.mjs`, `artifacts-viewer.mjs`, `artifacts-reports.mjs`, `artifacts-live.mjs` e `artifacts-reports-live.mjs` |
| **Dados** | `DATA_DIR/state.json` (`terminals`, `closedTerminals`, `folders`) · `DATA_DIR/usage.json` · `~/.claude/projects/` (só leitura) |
| **Detalhe** | [[api]] → "Terminais", "Sessões gravadas e pastas", "Quota" · spec [[features/terminais]] |

## Informação dos projetos — ✅

| Camada | Ficheiros |
|---|---|
| **Entrada** | rota `/projects` → `frontend/src/pages/ProjectsPage.tsx` (cartões, chips de ciclo de vida, pesquisa) · item "Projetos" em `layouts/AppLayout.tsx` · ação `goProjects` (sem tecla) |
| **Frontend** | `components/projects/` (`ProjectCard.tsx`, `projectInfoFormat.ts` — último deploy, "há 3 dias", etiquetas —, `hosting.ts`; o drawer: `ProjectInfoDrawer.tsx` — leitura e edição no mesmo drawer —, `ProjectInfoDetails.tsx`, `DeployList.tsx` + `RegisterDeployModal.tsx` — os deploys —, `ProjectInfoForm.tsx`, `EnvironmentFields.tsx`, `FormField.tsx`, `projectInfoFormSchema.ts` — Zod + conversões form ↔ API) · `contexts/ProjectInfosContext.tsx` (no `AppLayout`: a lista partilhada e o drawer, que `openProjectInfo(project)` abre em qualquer página) · `hooks/{useProjectInfos,useSharedProjectInfos}.ts` · `services/projectInfoService.ts` · `types/projectInfo.ts` · cenários `scripts/verify/{projects-page,project-drawer,project-deploys,project-git-sync}.mjs` |
| **Backend** | `backend/src/projectInfo/` (ver "Terminais", linha do backend) |
| **Detalhe** | [[api]] → "Informação dos projetos" · [[database]] → `projectInfos` · spec [[features/informacao-dos-projetos]] · [[adr/0028-informacao-de-deploy-por-projeto]] · [[adr/0034-deploy-automatico-a-partir-do-git]] · [[adr/0035-sync-do-deploy-por-ls-remote-e-hook]] |

## Biblioteca — ✅

| Camada | Ficheiros |
|---|---|
| **Entrada** | rota `/library` → `frontend/src/pages/LibraryPage.tsx` (tabs, pesquisa com `/`, chips de maturidade, filtro por camada/categoria) |
| **Frontend** | `components/library/` (`LibraryEntryDrawer`, `MaturityTag`, `libraryFormat.ts`; pré-visualização dos designs: `ThemePreview` (exporta o `MiniScreen`) + `themePreviewStyle.ts` (`--pv-*`, fonte do design), `ThemeSwatches` (faixa na lista) e `ThemeCardGrid` (vista em cards da tab Designs); estruturas ([[adr/0043-maquetas-das-estruturas-num-iframe-isolado]]): `StructureGrid` (Designs → Estruturas), `StructureMockup` (o iframe isolado), `StructureDetails` (maqueta + listas, no drawer e na criação guiada); importações: `ImportDrawer` + `importFormSchema.ts`, `ImportPanel`, `ImportBanner`, `ImportReviewDrawer`) · `hooks/useLibrary.ts` · `hooks/useStructureCatalog.ts` (o catálogo em cache, para a criação guiada) · `components/guided/StructuresDrawer.tsx` ("Ver desenhadas") · `components/common/SketchText.tsx` (esboço em texto com células de `1ch`) · `hooks/useCurrentImport.ts` (polling só enquanto corre) · `services/libraryService.ts` · `services/importService.ts` · `types/library.ts` · `types/imports.ts` · o "Ver terminal" chega à `pages/TerminalsPage.tsx` por `location.state.focusTerminalId` |
| **Backend** | `backend/src/library/` — `library.routes.ts` (só `GET`) · `libraryService.ts` (lê o disco, nunca escreve) · `library.schemas.ts` (zod dos manifestos + `maturityOf` + `ThemeTokens`) · `themeTokens.ts` (lê o `tokens.md` de um design, [[adr/0040-tokens-dos-designs-na-biblioteca]]) · `structureSections.ts` (as secções do corpo de uma opção de estrutura, pelo título) |
| **Dados** | `WORKFLOW_PATH/library` — só leitura ([[adr/0005-biblioteca-lida-do-disco]]); o que entra vem do `/import` do Workflow ([[adr/0019-importar-pelas-skills-do-workflow]], linha "Importações") |
| **Detalhe** | [[api]] → "Biblioteca" |
| **Importações** (🚧 [[features/importar-para-a-biblioteca]], [[adr/0019-importar-pelas-skills-do-workflow]]) | `backend/src/imports/` — `imports.routes.ts` (multipart) · `importService.ts` (criar, estado derivado, revelar, cancelar) · `imports.schemas.ts` (o pedido e o contrato `request.json`/`result.json` v1) · `stagingFiles.ts` (ficheiros enviados → `DATA_DIR/imports/<id>/files/`) · `workflowGit.ts` (o `git` do Workflow) · `importFiles.ts` (o `--settings` das importações e o `import-hook.cjs`) · o terminal escondido em `terminals/terminalsService.ts` (`createImport`/`reveal`) e a linha de comando em `terminals/claudeArgs.ts` · a skill do outro lado: `WORKFLOW_PATH/docs/skills/skill-import.md` |

## Novo projeto e sessões guiadas — 🚧 (spec [[features/novo-projeto-guiado]], [[adr/0020-sessoes-guiadas]])

| Camada | Ficheiros |
|---|---|
| **Entrada** | rota `/new-project` → `frontend/src/pages/NewProjectPage.tsx` (descrição, com a `components/guided/IdeaAnimation.tsx` por trás → sessão → resumo); **Novo projeto** na navegação do `layouts/AppLayout.tsx` e no rodapé do `components/terminals/ProjectSwitcher.tsx` |
| **Frontend** | `components/guided/` (genéricos: `GuidedConversation` — feed + o painel do fundo por estado, `GuidedStatusTag`, `GuidedModeSelect`, partilhado com a Upwork —, `FocusConversation` — só do Novo projeto, "uma pergunta de cada vez" com a linha do tempo, ADR 0048 —, `GuidedFeed` com as mensagens e linhas (**Copiar** opcional, `data-entry-id` em cada entrada), `MessageIndex` + `ownerMessages.ts` (o índice das mensagens do dono), `useStickToBottom.ts` + `scrollArea.ts` (descer só se o dono estava no fim, botão ↓), `QuestionCard` (`variant="focus"`: letra grande, teclas 1–9 e Enter) + `questionLabels.ts`, `PermissionCard`, `ReplyBox`, `ContinueInAppModal` — a escolha do "Continuar no Claude app", ADR 0033) · `hooks/useGuidedAct.ts` (ação do dono: busy + erro + reler) · `components/common/CopyButton.tsx` · `components/common/Markdown.tsx` (sem HTML) · `hooks/useGuidedSession.ts` (polling 1,5 s, pára com o separador escondido) · `services/{guided,creation}Service.ts` · `types/guided.ts` · `pages/dev/GuidedPreviewPage.tsx` (`/_guided`, só em dev) |
| **Backend** | `backend/src/guided/` — `guided.routes.ts` · `guidedService.ts` (pasta, estado derivado, respostas, paste, resume) · `guidedFiles.ts` (o `--settings` e o `guided-hook.cjs`) · `transcriptFeed.ts` (`.jsonl` → conversa) · `guided.schemas.ts` · `backend/src/creation/` (`POST /api/creations`, `current`, `open`) · o terminal em `terminals/terminalsService.ts` (`createGuided`/`paste`) e `terminals/paste.ts` · a linha de comando em `terminals/claudeArgs.ts` (`kind: 'guided'`) |
| **Dados** | `DATA_DIR/guided/<id>/`, `DATA_DIR/guided/by-session/` e `DATA_DIR/guided-control/` ([[database]]) · o `.jsonl` da sessão (só leitura) · do outro lado, `WORKFLOW_PATH/docs/skills/skill-create.md` → "Modo app" |
| **Scripts** | `backend/scripts/guided-spike.ts` (o mecanismo, com o `claude` real) · `guided-engine-check.ts` (o motor de produção, com o `claude` real) · `create-app-dry-run.ts` (o `/create` real até à proposta) |
| **Detalhe** | [[api]] → "Novo projeto", "Sessões guiadas" |

## Upwork — 🚧 (spec [[features/upwork]], [[adr/0022-seccao-upwork]])

| Camada | Ficheiros |
|---|---|
| **Backend** | `backend/src/upwork/` — `upwork.routes.ts` · `upworkService.ts` (perfil, registo, a sessão guiada `upwork`, pausar, arquivar) · `packageReader.ts` (o `package.json` da skill) · `attachmentsReader.ts` (o `attachments.json` e o caminho seguro de cada print no portfólio, [[adr/0024-prints-do-portfolio-nas-candidaturas]]) · Preparar anexos em `upworkService.prepareAttachments` + `common/openFolder.ts` (o Explorador, [[adr/0025-preparar-anexos-numa-pasta]]) e `common/localRequest.ts` (só na própria máquina, [[adr/0026-anexos-a-partir-de-outro-dispositivo]]) · `upwork.schemas.ts` (o registo, os corpos, `ApplicationView`) · `upworkFiles.ts` (caminhos, modelo do perfil, `job.md`) · o propósito em `terminals/claudeArgs.ts` (`GUIDED_COMMANDS.upwork`) e a regra `WebFetch` no hook de `guided/guidedFiles.ts` |
| **Dados** | `DATA_DIR/upwork/` ([[database]]) · do outro lado, `WORKFLOW_PATH/docs/skills/skill-upwork-proposal.md` · os prints, só leitura, em `PORTFOLIO_PATH/public/images/projects/<slug>/` (catálogo `screenshots.json`) |
| **Entrada** | rota `/upwork` → `frontend/src/pages/UpworkPage.tsx` (lista à esquerda, candidatura à direita); item **Upwork** no header (`layouts/AppLayout.tsx`, `ACTION_ITEMS`, à esquerda de Novo projeto) |
| **Frontend** | `types/upwork.ts` · `services/upworkService.ts` · `hooks/useUpworkApplications.ts` (lista + perfil) · `components/upwork/` (`ApplicationList`, `ApplicationContextMenu` — botão direito num card: passo seguinte do estado, Novo projeto, copiar, arquivar —, `ApplicationDetail` — Pacote · Conversa · Dados, polling de 3 s enquanto a sessão vive —, `PackageCards`, `AttachmentsCard` — os prints a anexar, a seguir à carta —, `ApplicationDataForm`, `CreateProjectModal`, `ProfileDrawer`, `NewApplicationDrawer`, `upworkFormSchemas.ts`, `upworkFormat.ts` — estados e veredicto como tags, `NEXT_STATUS`/`EXIT_STATUSES`/`STATUS_EFFECT`, `canArchive`) · `hooks/useApplicationActions.ts` (as ações com confirmação, partilhadas pelo menu e pelo detalhe) · a conversa é a de `components/guided/GuidedConversation.tsx` · `errors/errorMessages.ts` (`UPWORK_*`) |
| **Detalhe** | [[api]] → "Upwork" |

## Projetos — 🚧 (spec [[features/separadores-de-projetos]] em curso)

| Camada | Ficheiros |
|---|---|
| **Backend** | `backend/src/projects/` — `projects.routes.ts` · `projectsService.ts` (lê o disco, esconde `descartado` e o que sai de `ALLOWED_ROOTS`) · `projectIndexParser.ts` (tabela Markdown → linhas) · `project.schemas.ts` (`ProjectEntry`) |
| **Dados** | `WORKFLOW_PATH/projects/INDEX.md` — só leitura, mesma postura da Biblioteca ([[adr/0005-biblioteca-lida-do-disco]]) |
| **Detalhe** | [[api]] → "Projetos" |

## Bot de Telegram — ✅ (spec [[features/bot-telegram]], [[adr/0017-bot-telegram-e-remote-control]])

| Camada | Ficheiros |
|---|---|
| **Entrada** | long polling a partir de `backend/src/app.ts` (só com `config.telegram`; arranca no `onReady`, pára no `onClose`) — sem rota HTTP |
| **Backend** | `backend/src/telegram/` — `telegramBot.ts` (ciclo, autorização, comandos e botões) · `botActions.ts` (menus e ações sobre os serviços) · `botMessages.ts` (todos os textos) · `menuStore.ts` (chaves dos botões em memória) · `telegramApi.ts` (Bot API sobre `fetch`) |
| | Remote Control nos terminais: `terminals/claudeArgs.ts` (`--remote-control`) · `terminals/remoteName.ts` · `sessions/claudeTrust.ts` (confiança da pasta no `.claude.json`; `trustFolder` escreve só a do `DATA_DIR`, ADR 0049) · `TerminalsService.stop` |
| | Pré-visualização ([[adr/0018-pre-visualizacao-por-tailscale-serve]]): `/preview` → `BotActions.previewMenu` / `preview` / `previewOff`; os avisos sem pedido (link ligado pela app, desligado sozinho) saem do `PreviewNotifier` montado em `app.ts`, com `BotActions.previewStarted` / `previewStopped` — o único sítio onde o bot escreve sem lhe perguntarem |
| **Dados** | `remoteControl` em cada terminal do `state.json`; menus só em memória |

---

_(Uma secção por domínio, à medida que nasce:)_

## <Domínio>

| Camada | Ficheiros |
|---|---|
| **Entrada** | rota `/…` → `pages/…` |
| **Frontend** | `components/<domain>/` · `services/<domain>Service.ts` · `types/<domain>.ts` |
| **Backend** | `<domain>/controller/…` · `service/…` · `repository/…` |
| **Base de dados** | tabela `…` — `V…` |
| **Detalhe** | [[api]] → "…" |

---

## Onde procurar, por sintoma

| Sintoma | Primeiro sítio a olhar |
|---|---|
| _(preencher com os casos reais à medida que acontecem)_ | |
