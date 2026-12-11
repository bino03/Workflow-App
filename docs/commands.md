# ⌨️ Comandos

Tudo o que se corre neste projeto, num sítio só — com as armadilhas de cada comando.

## Backend — `node-fastify` (🟡)

> ✅ Scripts do `backend/package.json` (scaffold de 2026-09-28).

```bash
cd backend
npm install          # dependências (node-pty usa o binário pré-compilado para win32-x64 — ver armadilhas)
npm run dev          # tsx watch src/server.ts — porta 7400, só em 127.0.0.1
npm run typecheck    # tsc --noEmit — tsconfig sem referências (inclui src, scripts, test), verifica mesmo
npm run lint         # ESLint
npm test             # vitest run — projeto `unit` em paralelo, depois `processes` (PTYs/powershell reais, 3 de cada vez)
npm run build        # tsc -p tsconfig.build.json → dist/ (só src/, sem testes nem scripts)
npm start            # node dist/server.js — serve também o frontend/dist, se existir (build do frontend primeiro)
npm run hash-password  # gera o APP_PASSWORD_HASH (argon2id): pede a password duas vezes, sem eco (mín. 12
                       # caracteres); com stdin em pipe lê uma linha. Só o hash vai para o stdout
npx tsx scripts/pty-spike.ts [cwd]  # spike manual: claude real num PTY (env, /status, resize, Ctrl+C, kill)
npx tsx scripts/add-dir-trust-check.ts               # ADR 0049: com o DATA_DIR confiado pela app, o --add-dir arranca sem diálogo (e uma pasta de controlo ainda o abre); escreve a confiança do DATA_DIR na conta, não envia mensagens
npx tsx scripts/fullscreen-canary-spike.ts [cwd]      # spike manual: o fecho deixa o canary do fullscreen? (só lê ~/.claude.json)
npx tsx scripts/statusline-spike.ts [cwd] [--prompt]  # spike manual: JSON da status line (rate_limits) e o
                       # .jsonl da sessão; --prompt manda uma mensagem curta (gasta um pouco de quota)
```

### Armadilhas dos comandos

- **`npm install` e o `node-pty`** — é um módulo nativo. No Windows x64 o 1.2.0-beta.18 (a 1.1.0 tinha
  segfault, [[adr/0029-node-pty-beta-1-2]]) traz binário pré-compilado (instala sem Build Tools nem Python). Sem prebuild (Linux, outra versão),
  compila com `node-gyp` e pede um compilador C++ e Python. Versão fixada exata no `package.json`.
- **Mudar a versão do Node parte o `node-pty`** (`NODE_MODULE_VERSION` diferente) → `npm rebuild node-pty`.
- 🚨 **`npm test` → `Cannot find native binding` / "An Application Control policy has blocked this
  file"** — o **Smart App Control** do Windows (ligado nesta máquina) bloqueia binários nativos sem
  reputação. Aconteceu com o `rolldown` do Vite 8 (puxado pelo Vitest 5); a mensagem do npm sobre
  dependências opcionais é enganadora — o binário está lá. Por isso o Vitest fica no 4 com `vite@7`
  fixado. Para diagnosticar: `node -e "require('<pacote-do-binding>')"` mostra o erro real.
- **Um ficheiro de teste novo que lança processos reais** (o `fakeClaude` num PTY, `powershell`, um servidor)
  **entra em `PROCESS_TESTS`** no `backend/vitest.config.ts`. Todos em paralelo, numa máquina carregada
  (browser, java), davam timeouts de testes e hooks (2026-10-23: 11 numa corrida). Cada fecho de um terminal
  custa ~1,6 s no Windows. Para reproduzir uma flake, carregar a CPU (vários `node` em ciclo ocupado) em vez
  de esperar que aconteça.
- **`npm run dev` com `tsx watch` reinicia o servidor a cada gravação — e cada reinício mata todos os
  terminais abertos.** Ver a secção seguinte.
- **O `tsx watch` não vigia o `backend/.env`.** Mudar só o `.env` não tem efeito até reiniciar. E ao contrário:
  código que passa a exigir uma variável nova reinicia **antes** de ela estar no `.env` e fica parado em
  `Invalid environment: - <VAR>` — o `.env` não o acorda. → Acrescentar a variável e reiniciar o `npm run dev`
  (aconteceu com o `APP_USERNAME`, 2026-09-28).
- **O `process.loadEnvFile` não sobrepõe variáveis já definidas** — útil para arrancar uma instância de teste
  (`APP_PASSWORD_HASH=… DATA_DIR=<tmp> npm run dev`), mas a password real deixa de entrar nessa instância.

### ⚠️ Desenvolver a app a partir dela própria

Quando a app já funcionar, vai ser tentador abrir um terminal **dentro** do Workflow App para trabalhar
**no** Workflow App. Para o backend, isso corta o ramo em que se está sentado:

```
backend do Workflow App (npm run dev → tsx watch)
  └── PTY ─▶ claude          ← a sessão em que estás a trabalhar
                 └── grava backend/src/…/qualquer.ts
                         ↓
                 tsx watch deteta a gravação → reinicia o backend
                         ↓
                 o backend morre → mata todos os PTYs → incluindo este claude, a meio do trabalho
```

A sessão do Claude Code que edita o backend é um **processo filho desse mesmo backend**. À primeira
gravação, morre — e com ela todos os outros terminais abertos (dos outros projetos também).

| Situação | Problema? |
|---|---|
| Editar o **backend** num terminal da app, com o backend em `npm run dev` | ⛔ Sim — morre à primeira gravação |
| Editar o **frontend** num terminal da app | Não — o Vite recarrega o browser, o backend continua de pé (o terminal volta a ligar pelo scrollback) |
| Trabalhar noutros projetos num terminal da app | Não — só o código deste backend faz o watch reiniciar |
| Editar o backend num terminal **fora** da app (Windows Terminal, VS Code) | Não |

**Como trabalhar no backend**, quando lá chegar:
1. **Terminal fora da app** para desenvolver o backend — o mais simples.
2. **Duas instâncias**, se quiseres mesmo usar a app para se desenvolver a si própria:
   - uma **estável** — `npm run build` no `frontend/`, depois `npm run build && npm start` no `backend/`
     (sem watch), na porta 7400: serve a SPA e os terminais onde trabalhas, abre-se em
     `http://localhost:7400` ([[adr/0010-spa-servida-pelo-backend]]);
   - uma **de desenvolvimento** — `npm run dev` noutra porta (ex.: `PORT=7410`, com o seu `.env` e o seu
     frontend), que é a que estás a alterar. Quando uma alteração estiver pronta, rebuild da estável
     (o que também mata os terminais dela — fazê-lo num momento escolhido, não a cada gravação).

Mesmo com a instância estável, **qualquer reinício do backend mata todos os terminais** — atualizar a app
é sempre um momento escolhido.

## Frontend — `react-vite-antd` (✅)

```bash
cd frontend
npm install        # dependências
npm run dev        # servidor de desenvolvimento (porta 7401)
npx tsc -b         # type-check REAL (ver abaixo)
npm run lint       # ESLint
npm run build      # tsc -b + build do Vite
```

### Armadilhas dos comandos

- 🚨 **`npx tsc --noEmit` não verifica nada** quando o `tsconfig.json` da raiz é só um stub de
  referências (`tsconfig.app.json` + `tsconfig.node.json`): sai com 0 erros e 0 ficheiros
  analisados. **O único type-check real é `npx tsc -b`.**
- **A porta importa.** O backend só permite CORS (e WebSocket) das origens configuradas. Se a 7401 estiver
  ocupada, o Vite salta para outra e todas as chamadas à API — e o WebSocket — são bloqueadas, com
  sintomas que parecem de autenticação. `server.strictPort: true` no `vite.config.ts`.
- Em dev, o Vite faz **proxy de `/api`** (incluindo WebSocket, `ws: true`) para `127.0.0.1:7400` e o
  frontend usa caminhos relativos (`VITE_API_URL` vazia) — para o browser é tudo mesma origem. O alvo é
  `127.0.0.1` e não `localhost` porque no Node 24 `localhost` pode resolver para `::1`, onde o backend
  não escuta. O `Origin` do upgrade do WebSocket chega ao backend tal como o browser o mandou
  (`http://localhost:7401`), por isso continua a ter de estar no `CORS_ALLOWED_ORIGINS`.
- **Versões fixadas por causa do Smart App Control** (ver a secção do backend): `vite@7` e
  `@vitejs/plugin-react@5` (o 6 exige o Vite 8); `typescript@6` (o 7 é um binário nativo novo). Os
  binários do Tailwind 4 (`@tailwindcss/oxide`, `lightningcss`) correram sem bloqueio a 2026-09-28.

## Verificação no browser — `scripts/verify/`

> ✅ 2026-10-23. Node 24 puro (`.mjs`, `WebSocket`/`fetch` globais), sem dependências — o `argon2` e o
> `tsx` vêm do `backend/node_modules`. Só Windows (`netstat`, `taskkill`, caminho do `chrome.exe`).

```bash
cd frontend && npm run build && cd ..                     # a instância serve o frontend/dist
node scripts/verify/instance.mjs start --fresh            # instância de teste na 7498 → imprime a pasta de execução
node scripts/verify/smoke.mjs                             # cenário de exemplo: login pelo formulário, registo, consola
node scripts/verify/upwork.mjs                            # a secção Upwork de ponta a ponta (instância com --git-workflow)
node scripts/verify/upwork-menu.mjs                       # o menu de contexto da lista Upwork (mesma instância, nova)
node scripts/verify/upwork-attachments.mjs                # os prints a anexar (instância nova com --portfolio "<portfólio>")
node scripts/verify/usage-warning.mjs                     # o aviso de limite da quota (escreve o usage.json da instância à mão)
node scripts/verify/accounts.mjs                          # o drawer "Escolher conta" (adicionar, ativa, renomear, remover; instância nova)
node scripts/verify/accounts-terminals.mjs                # a conta de cada terminal (selo, "Noutra conta", "Continuar noutra conta", Retomar; instância nova)
node scripts/verify/nav-menu.mjs                          # o menu de contexto dos separadores da navegação: os itens de cada página, a partir de outra página e com ela já aberta (instância nova)
node scripts/verify/terminal-menu.mjs                     # o menu de contexto dos terminais, no foco dividido e na grelha (instância nova)
node scripts/verify/library-theme-preview.mjs             # a pré-visualização dos designs na Biblioteca (ADR 0040; o instance.mjs semeia industry, noite e sem-tokens)
node scripts/verify/pane-header.mjs                       # a grelha densa (ADR 0036 fase 3): cabeçalho de 26 px, N · branch, com e sem rótulo, renomear, Ampliar/Fechar, painéis a 1 px (instância nova)
node scripts/verify/sidebar-proposta-c.mjs                # o que faltava da proposta C: quota na barra de título, Novo terminal no fundo, linhas densas, BRANCHES, SESSÕES GRAVADAS, barra de estado, Abrir outra pasta (instância nova com --sessions)
node scripts/verify/project-tasks.mjs                     # tarefas por projeto (ADR 0037): HTTP, painel de 300 px, Enter, feitas, filtros, apagar + Desfazer, por projeto, Alt+K, localStorage (instância nova)
node scripts/verify/artifacts-canvas.mjs                  # canvas do claude.ai dentro da app (ADR 0047): quadros pelo canvas.json, cada um sem scripts, zoom; resumo de cada artefacto no cartão e no visualizador (instância nova; CANVAS_DIR=<pasta com project/> usa um canvas real)
node scripts/verify/artifacts-sidebar.mjs                 # botão de artefactos na lateral + galeria (ADR 0044): escreve o registo que o hook deixaria e prova a contagem e o ponto em < 2 s sem recarregar, a galeria no lugar da grelha, "novo", republicação sem duplicar, de um tipo, filtros, voltar/Esc, só no projeto certo, menus "⋯" e clique direito + Apagar cópia, cópia no disco, o atalho `toggleArtifacts` (sem tecla por omissão; posto pela API, abre e fecha) (instância nova)
node scripts/verify/artifacts-viewer.mjs                  # o visualizador (ADR 0044, Fase 2): iframe sandbox sem allow-same-origin, script corre e CSS carrega, fetch à API sem lista, CSP/no-referrer, Terminais e Esc sem refazer a grelha, de um tipo só o link + ARTIFACT_002, republicação recarrega, apagar fecha (instância nova)
node scripts/verify/artifacts-reports.mjs                 # relatórios de <projeto>/artifacts/ (Fase 3, ADR 0046): escreve o .md/.html e o artifacts-touch.json do hook; linha sem recarregar, sub/ e .pdf de fora, Markdown formatado, versão nova, HTML no iframe com o css ao lado, apagar (visualizador e menu) apaga o ficheiro, a galeria por dia com a contagem (datas pelo mtime), só no projeto certo (instância nova)
node scripts/verify/artifacts-reports-live.mjs            # o mesmo com o Claude real: escreve artifacts/relatorio.md, edita-o, e a app apaga-o; não publica nada no claude.ai, gasta pouca quota (instância nova com --workflow <Workflow> --real-claude)
node scripts/verify/artifacts-live.mjs                    # o mesmo com o Claude real (ADR 0045): publica e republica um artefacto de teste num terminal; deixa um artefacto PRIVADO "TESTE wfa — pode apagar" no claude.ai e gasta quota (instância nova com --workflow <Workflow> --real-claude)
node scripts/verify/session-state-icons.mjs               # ícones de estado das sessões (tokens §3): activity no cabeçalho e na lateral, tag saída, escondido destacado, o mais urgente (nome, seletor), o losango de "Terminais"; foco e grelha (instância nova; a activity é simulada com Fetch.requestPaused)
node scripts/verify/header-project-name.mjs               # o nome do projeto ativo na barra dos Terminais, só com a lateral fechada (AltGr+.), sem contagens e sem mudar de altura, foco e grelha, ícone do mais urgente (nenhum sem activity), clique/Alt+B abrem o seletor, trocar de projeto atualiza o nome, elipse, sem projeto não aparece (instância nova; a activity é simulada com Fetch.requestPaused)
node scripts/verify/guided-state-labels.mjs               # rótulos de estado das sessões guiadas fora da criação (tokens §3): faixa da Importação em needs-you ("A skill precisa de ti", losango cheio) e candidatura Upwork (question/permission/needs-you = "Precisa de ti" + faixa sobre o pacote; waiting-text = "À tua espera", losango vazio) (instância nova; importação, candidatura e sessão guiada simuladas com Fetch.requestPaused)
node scripts/verify/terminal-agents.mjs                 # os agentes de cada terminal: selo "⑂ n" (só os a correr, some com zero), popover com as linhas (model/description null), durações que avançam, sublinhas da lateral com "+n"; foco, grelha e cabeçalho compacto (instância nova; os agents são simulados com Fetch.requestPaused; o passo "todos acabaram" relê pelo focus, porque a sondagem é de 60 s)
node scripts/verify/session-events.mjs                  # o WS de eventos (ADR 0038): escreve na DATA_DIR da instância o que o hook escreveria (state.json, agents/*) e prova ícone e sublinhas em < 2 s sem nenhum GET /api/terminals; derruba o socket e vê-o religar e reler a lista (instância nova)
node scripts/verify/agent-action.mjs                      # a ação ao vivo de cada agente (ADR 0039): escreve o `.start.json` (com `transcript`) e um `.jsonl` de subagente no formato medido, na pasta de config da instância; prova que "Read x.ts" / "Bash" / "Grep p" chegam à sublinha e ao popover em ~1,5 s, que o comando e os caminhos nunca aparecem, que nada fica em disco e que um transcript fora das raízes nunca se lê (instância nova)
node scripts/verify/quota-styles.mjs                      # a quota na barra de título nos 4 estilos: dois anéis por omissão, escolha nas Definições, painel ao passar o rato (com o ritmo nas barras) (instância nova)
node scripts/verify/settings.mjs                          # a página de Definições: índice, salto, scroll, layout, captura de atalho (instância nova)
node scripts/verify/guided-index.mjs                      # o índice das mensagens e o auto-scroll das sessões guiadas (instância nova com --git-workflow + `npx vite --port 7499` para o /_guided)
node scripts/verify/guided-question-preview.mjs          # o esboço das opções de uma pergunta guiada no /_guided: segue o foco (rato e teclado), a escolhida, a primeira; caixas alinhadas ao píxel; scroll na caixa num telemóvel (só `npx vite --port 7499`, sem instância)
node scripts/verify/library-structures.mjs              # Biblioteca → Designs → Identidades/Estruturas: partes por ordem, maquetas isoladas (script não corre, rede bloqueada, estilos separados), pesquisa, maturidade, drawer; e o "Ver desenhadas" no /_guided (instância nova com --workflow <o Workflow real> + `npx vite --port 7499`)
node scripts/verify/project-switcher.mjs [dir] [png]     # moldura tipo IDE (título de 32 px alinhado com a lateral, nav) e seletor de projeto: Alt+B (também dentro de um terminal), pesquisa, Enter, Esc, clique fora; escolher só ativa (instância nova)
node scripts/verify/app-run-ui.mjs                        # Correr/Parar nas "Ações rápidas" da lateral: os 6 estados, Abrir, lateral escondida, Ver terminal (instância nova)
node scripts/verify/grid-slots.mjs                        # terminal novo no 1.º lugar livre da grelha, sem ampliar; cheia → amplia (instância nova)
node scripts/verify/app-run-real.mjs <run> <projeto> <run partido> <este repo>  # Correr/Parar a sério (instância com --real-claude --extra-root; gasta quota)
node scripts/verify/project-git-sync.mjs "" [remote real]   # deploys automáticos do git (ADR 0034/0035): campo, sync ao gravar, Atualizar do git, avisos, sync em fundo, ao abrir o drawer, no foco e depois de um push (o hook real); com um URL, um projeto aponta a esse remote (instância nova)
node scripts/verify/project-env-help.mjs               # o (i) de "Ambientes" no formulário do projeto: só na edição, hover abre a ajuda de cada campo
node scripts/verify/guided-claude-app.mjs                 # "Continuar no Claude app" no Novo projeto (ADR 0033): botão/tooltip, modal, Esconder ↔ Manter, faixa, needs-you, permissão do app, fim e Retomar — a criação é do cenário (Fetch.requestPaused), o backend tem os testes (instância nova)
node scripts/verify/new-project-focus.mjs                 # Novo projeto, direção D (ADR 0048): começar sem /create e com Ctrl+Enter, a animação (formas, a queda para a linha ao clicar, a janela a construir-se com o texto, a luz que acompanha os pontos, os exemplos no campo), a pergunta com as teclas 1–9 e Enter, permissão, a trabalhar, a linha do tempo, o fim; capturas em <run dir>/shots
node scripts/verify/instance.mjs stop --clean             # mata a árvore pelo PID da porta e apaga a pasta
```

- ⚠️ **A partir de uma sessão do Claude Code, arrancar a instância e correr o cenário na mesma chamada da ferramenta.** Visto
  a 2026-11-03: a instância arrancada numa chamada já não respondia na seguinte, sem nada no log, apesar de `detached`.
  O sintoma é `Cannot read properties of null (reading 'focus')` no login, ou `fetch failed`. A 2026-11-05 aconteceu
  também **na mesma chamada**, três vezes em cerca de quinze arranques (pelo Bash e pelo PowerShell), sem nada no log e com
  causa por apurar. O `instance.mjs stop` a dizer só "port free", sem "stopped", confirma que já tinha morrido. Com este sintoma, repetir o cenário numa instância nova antes de procurar um bug na app.
- **`app-run-real.mjs`** — o passo 8 da [[features/correr-a-app|correr-a-app]] a sério. Precisa de uma instância com o teu Claude e uma pasta tua nas raízes: `instance.mjs start --fresh --workflow <Workflow> --real-claude --extra-root <pasta dos projetos>` (o `--extra-root` só com `--real-claude`). Corre o `/run` real de um projeto com as duas skills, vê "A correr" com a porta e o tempo, em grelha e em foco, e depois Parar. Entretanto confirma que outra app numa porta vizinha (ex.: um Vite na 5173) fica intacta. Num `/run` partido de propósito vê "Não arrancou" e Ver terminal; o diálogo de confiança da pasta aceita-se pelo WebSocket. Por fim, a própria app sem o controlo. ⚠️ 5/11 a 2026-11-13: o Vite do `/run` ficava órfão da árvore do PTY e nunca chegava a "A correr"; resolvido pelo [[adr/0032-servidores-de-dev-orfaos|ADR 0032]].
- **`grid-slots.mjs`** — o terminal novo no primeiro lugar livre ([[features/estilos-de-grelha|estilos de grelha]] §2, revisto 2026-11-13): 2×2 com 2 → o "+" da lateral ocupa o 3.º e o 4.º lugar sem ampliar e fica com o teclado (a única borda `border-accent`); grelha cheia → amplia, lugares iguais; o lugar de um terminal fechado conta como livre (e nada o preenche sozinho); `classic` continua a ampliar. Prova pelo DOM (`checkVisibility` de cada painel) e pela preferência no `localStorage`. ✅ 13/13 a 2026-11-13 (`terminal-menu.mjs` 42/42 na mesma passagem).
- **`app-run-ui.mjs`** — o controlo Correr/Parar ([[features/correr-a-app|correr-a-app]] passos 5-6). Põe skills `run`/`stop` falsas no
  projeto Beta (o Alfa fica sem elas: sem controlo). `idle`, `unavailable` e o `TERMINAL_007` do Correr vêm do backend da instância;
  o `claude` dela não corre um `/run`, por isso `starting`/`running`/`stopping`/`failed` são respostas do backend repetidas pelo
  cenário (`Fetch.requestPaused` sobre `/api/app-runs`). O `/run` → `/stop` real é o passo 8, num projeto real. Leva ~70 s (espera
  pelo relógio passar de 11 para 12 min). Uma falha em "the real backend again" com o último estado no ecrã é, até agora, a instância
  que morreu a meio (o detalhe mostra o `real now`).
- **`settings.mjs`** — a página `/settings`: o item do menu navega (sem drawer), uma secção e uma entrada de índice por
  definição, o clique salta e a marca (`aria-current`) acompanha o scroll do `<main>`, o layout fica no `localStorage`
  e a captura de um atalho chega ao servidor (`Alt+Y`, reposto no fim). Espera que as secções desapareçam ao sair
  (`pathname` sozinho não chega: a página ainda está montada) antes de voltar, e confirma que o `<main>`, partilhado por
  todas as rotas, volta a 0.
- **`accounts-terminals.mjs`** — a conta de cada terminal ([[features/contas-do-claude|contas-do-claude]] passo 9). Escreve à
  mão um login falso e as conversas, por isso nada chega ao modelo. Termina um terminal com Ctrl+C e reinicia a própria
  instância (`instance.mjs stop` + `start`) para ter um terminal parado. Confirma o `--resume` na linha de comando do
  processo. Um Modal do antd fechado fica no DOM com o último conteúdo: filtrar com `checkVisibility()`.
- **`accounts.mjs`** — o drawer "Escolher conta" ([[features/contas-do-claude|contas-do-claude]] passo 8): o item por cima de
  Definições, o login numa janela por cima da página (sem separador novo, com `/terminals` e com `/library` abertos), o
  Esc que não a fecha, Cancelar com confirmação, o Concluir que acorda com o login, um terminal de login esquecido que não
  impede remover, a quota da lateral a acompanhar a ativa, renomear, remover com um terminal a correr (`ACCOUNT_004` real)
  e sem ele (a pasta desaparece). Escreve os `usage*.json` e o login à mão. Precisa de uma instância nova.

- **`upwork-attachments.mjs`** — o cartão "Prints a anexar" ([[adr/0024-prints-do-portfolio-nas-candidaturas]]): a
  instância arranca com `--portfolio <caminho>` (o `PORTFOLIO_PATH`, só lido; sem a opção fica vazio, mesmo que o
  `.env` do dono o defina) e o cenário usa dois prints reais do catálogo do SIGA. Cobre a ordem (a seguir à carta), as
  miniaturas carregadas do backend, um print em falta (sem `<img>`, Descarregar desativado, 404), Descarregar com o
  `uploadName`, Copiar legendas (precisa de `Page.bringToFront`: o headless só lê a área de transferência com foco), o
  projeto sem prints, **Preparar anexos** (a instância tem `OPEN_FOLDERS=false`: copia sem abrir janela; o cenário confirma a
  faixa e os ficheiros no disco) e o arquivo; depois **o portátil**: um 2.º Chrome abre a app como `wfa-remote.test` (`openBrowser({ args: ['--host-resolver-rules=…'] })`) e confirma
  **Descarregar todos**, os ficheiros na pasta de downloads com o `uploadName` e a cópia no servidor ([[adr/0026-anexos-a-partir-de-outro-dispositivo]]). ✅ 28/28 a 2026-10-27; `upwork.mjs` 34/34 com `PORTFOLIO_PATH` definido.

- **`instance.mjs start`** — porta própria (`--port`, omissão 7498; recusa a 7400 e a 7401 do dono),
  pasta de execução em `%TEMP%\wfa-verify-<porta>` (`--dir` para outra). Lá dentro: `data/` (`DATA_DIR`),
  `roots/proj-alfa…` (`ALLOWED_ROOTS`, `--projects N`, omissão 3), `claude/` (`CLAUDE_CONFIG_DIR` próprio;
  `--sessions` semeia duas sessões `.jsonl` falsas no 2.º projeto), `workflow/` falso com `projects/INDEX.md`
  (ou `--workflow <caminho>` para um Workflow real; `--git-workflow` põe-no **dentro** das roots, como repo git
  limpo e pasta de confiança do `claude/` da instância — o que uma importação precisa. O `claude` dessa
  instância não tem login, por isso nunca corre o `/import`: o cenário escreve à mão o que a skill escreveria),
  `backend.log` e **`instance.json`** (URL, utilizador,
  password, pastas) que o driver lê. **Gera um login novo a cada arranque** (utilizador `verifier`, password
  aleatória, hash argon2id). Anula tudo o que o `backend/.env` do dono define — o `loadEnvFile` não
  sobrepõe variáveis já definidas, por isso o que ficasse de fora entrava (o `TELEGRAM_BOT_TOKEN` sobretudo).
  `tsx` sem watch: gravar no `backend/` não a reinicia a meio de uma verificação.
- **`instance.mjs stop`** — `taskkill /T /F` ao PID que escuta na porta (leva os `claude` filhos) e
  confirma que o `/api/health` deixou de responder. Nunca filtra processos por linha de comando.
- **`cdp.mjs`** — `openBrowser()` (Chrome headless, perfil descartável; `send`, `evaluate`, `waitFor`,
  `type`, `key`, `api` com o cookie da página, `navigate`, `errors` da consola, `on(evento, fn)` para eventos do
  CDP — ex. `Fetch.requestPaused` para responder a uma chamada à API a partir do cenário), `login()`, `checker()`
  (`PASS`/`FAIL` e código de saída), `readInstance()`. Um cenário novo começa por copiar o `smoke.mjs`.
- **`upwork.mjs`** — o "Como sei que está bem feito" da spec [[features/upwork|upwork]]: Perfil, Nova candidatura, o pacote,
  Enviada pausa, escrever retoma, Ganha → Criar projeto → Abrir projeto, Arquivar, Apagar. A instância tem de arrancar com
  `--git-workflow` (o Workflow dentro das `ALLOWED_ROOTS`). **A skill é simulada**: o `claude` da instância não tem login,
  por isso o cenário escreve à mão o que o `/upwork-proposal` e o hook guiado escreveriam (`pending-<id>.json` com um PID
  vivo, `event.json` — incluindo o `SessionStart` ao retomar —, o `.jsonl` e o pacote). Cada ação é confirmada na API, não
  só no ecrã. A mesma técnica serve para qualquer sessão guiada.
- **`upwork-menu.mjs`** — o menu de contexto da lista Upwork ([[adr/0023-brief-com-a-candidatura-inteira|ADR 0023]]): o
  clique direito é **real** (`Input.dispatchMouseEvent` com `button: 'right'`), não um `contextmenu` sintético; espera que
  nenhum diálogo (nem a máscara a fechar) cubra o card antes de clicar — senão o clique cai na máscara. Cobre os itens
  por estado, Cancelar/Marcar, o detalhe aberto a acompanhar, Copiar carta, Novo projeto sem acordo (o brief lido do
  disco, por ordem), Ver criação → Abrir projeto, Retirada → Arquivar → Apagar, e Shift+F10. Mesma instância.
- O URL é `localhost` (não `127.0.0.1`): é a única origem sob o `rpID` das passkeys.

## Testes — o que liga a quê

| Peça | O quê | Liga a | Estado |
|---|---|---|---|
| Backend | Vitest — `TerminalManager` (com um processo falso em vez do `claude`), política de pastas, guarda de auth, parsing dos manifestos da biblioteca | nada externo | ✅ config, erros, health, CORS, shutdown, `TerminalManager` + denylist, auth (login/logout/me, nome de utilizador + tempo constante, expiração, rate limit, cookie adulterado, WS sem cookie / `Origin` alheio), SPA servida (fallback, cache, path traversal, origem própria no WS), `StateStore`, biblioteca (manifestos válidos/inválidos, `LIBRARY_001`), política de pastas (junctions, prefixo), sessões `.jsonl`, argumentos do `claude`, ciclo de vida dos terminais, rotas e gateway WS (ordem ready→scrollback, 4404/4401, nada nos logs), quota (o `statusline.cjs` corrido como o Claude Code o corre), pastas e sessões — 159 testes (2026-09-28) |
| Backend | Spike manual do PTY no Windows (`scripts/pty-spike.ts`): binário, ambiente do filho, `/status` = subscrição, resize, Ctrl+C, kill da árvore | o `claude` real (sem gastar quota) | ✅ 7/7 a 2026-09-28 |
| Backend | Spike manual da status line (`scripts/statusline-spike.ts`): `--session-id`, `--settings`, `rate_limits` no JSON, caminho do `.jsonl` | o `claude` real (`--prompt` gasta uma mensagem) | ✅ a 2026-09-28: `rate_limits` só depois da 1.ª resposta |
| Frontend | `npx tsc -b` + lint | — | ✅ limpos a 2026-09-28 |
| Frontend | Testes automáticos | — | **nenhum** (omissão da stack) — verificação no browser (DOM + rede); a `/_tokens` (só dev) mostra tokens e componentes comuns montados |
| App inteira | `scripts/verify/` — cenários por CDP contra uma instância de teste (secção acima) | o backend real numa porta à parte, Chrome headless | ✅ `smoke.mjs` 6/6 a 2026-10-23, 2026-10-26, 2026-10-27 e 2026-11-01 · `upwork.mjs` 34/34 a 2026-10-26 e 2026-10-27 · `upwork-menu.mjs` 26/26 a 2026-10-27 · `usage-warning.mjs` 27/27 a 2026-11-01 e 2026-11-03 · `terminal-menu.mjs` 42/42, `accounts.mjs` 53/53, `accounts-terminals.mjs` 41/41 e `smoke.mjs` 6/6 a 2026-11-05 · `upwork.mjs` 34/34 a 2026-11-03 · `guided-index.mjs` 82/82 (3×) a 2026-11-18 · `pane-header.mjs` 19/19, `terminal-menu.mjs` 42/42, `grid-slots.mjs` 13/13, `app-run-ui.mjs` 26/26, `accounts-terminals.mjs` 41/41, `project-switcher.mjs` 31/31 e `smoke.mjs` 6/6 a 2026-11-21 · `project-tasks.mjs` 41/41, `settings.mjs` 21/21, `project-switcher.mjs` 31/31, `pane-header.mjs` 19/19 e `smoke.mjs` 6/6 a 2026-11-21, depois das tarefas · `sidebar-proposta-c.mjs` 33/33 (4× seguidas), `terminal-menu.mjs` 42/42, `accounts-terminals.mjs` 41/41, `accounts.mjs` 53/53, `usage-warning.mjs` 40/40 e `app-run-ui.mjs` 26/26 a 2026-11-21, depois da proposta C (os três primeiros corrigidos para a lateral de um só projeto do ADR 0036 — `openProject` passou para o `cdp.mjs`). · `guided-question-preview.mjs` 17/17 e `library-structures.mjs` 33/33 a 2026-12-02 · `artifacts-sidebar.mjs` 23/23 e `artifacts-live.mjs` 15/15 a 2026-12-05 · `artifacts-viewer.mjs` 28/28, `artifacts-sidebar.mjs` 23/23, `smoke.mjs` 6/6, `grid-slots.mjs` 13/13, `pane-header.mjs` 19/19 e `terminal-menu.mjs` 42/42 a 2026-12-05, depois do visualizador · `artifacts-reports.mjs` 22/22, `artifacts-reports-live.mjs` 10/10, `artifacts-viewer.mjs` 28/28, `artifacts-sidebar.mjs` 23/23 e `smoke.mjs` 6/6 a 2026-12-05, depois dos relatórios · `artifacts-sidebar.mjs` 39/39, `artifacts-viewer.mjs` 28/28, `artifacts-reports.mjs` 23/23, `smoke.mjs` 6/6 e `grid-slots.mjs` 13/13 a 2026-12-06, depois da galeria · `artifacts-reports.mjs` 26/26 (com os dias) e `artifacts-sidebar.mjs` 39/39 a 2026-12-06, depois da galeria por dia · `artifacts-sidebar.mjs` 46/46 (com o atalho) e `settings.mjs` 21/21 a 2026-12-06, depois do `toggleArtifacts` · `quota-styles.mjs` 43/43, `sidebar-proposta-c.mjs` 32/32 e `accounts.mjs` 53/53 a 2026-12-06, depois dos estilos da quota · `artifacts-canvas.mjs` 20/20 (com o canvas real das propostas da quota), `artifacts-viewer.mjs` 28/28, `artifacts-sidebar.mjs` 46/46 e `artifacts-reports.mjs` 26/26 a 2026-12-06, depois do canvas e do resumo (no `artifacts-reports` os dois relatórios "de hoje" passaram a ter horas distintas: escritos no mesmo instante, empatavam) · `quota-styles.mjs` 36/36 a 2026-12-06, sem o meio-mostrador (os dois `-live` foram adaptados mas não corridos: gastam quota e o `artifacts-live` publica no claude.ai) · `header-project-name.mjs` 31/31, `pane-header.mjs` 26/26, `session-state-icons.mjs` 46/46, `sidebar-proposta-c.mjs` 32/32, `terminal-menu.mjs` 42/42, `app-run-ui.mjs` 35/35, `accounts-terminals.mjs` 41/41, `project-switcher.mjs` 40/40, `terminal-agents.mjs` 42/42, `grid-slots.mjs` 13/13 e `smoke.mjs` 6/6 a 2026-12-11, depois de o nome do projeto deixar de se repetir · `nav-menu.mjs` 51/51 (novo), `upwork-menu.mjs` 26/26, `projects-page.mjs` 36/36, `project-drawer.mjs` 32/32, `project-deploys.mjs` 30/30, `project-git-sync.mjs` 41/41 e `project-env-help.mjs` 17/17 a 2026-12-11, depois do menu de contexto da navegação e da ficha em toda a app. Os cenários das specs antigas não foram portados |

**O que não está coberto, sem suavizar**: ninguém testa automaticamente o Claude Code a correr dentro
do PTY (depende do login real e gasta quota); a renderização do terminal (canvas do xterm.js) só se
verifica a olho.

> Escrever aqui, sem suavizar, o que **não** está coberto (ex.: "ninguém testa SQL nem mapeamentos — as
> migrações só se provam ao arrancar"), para não se assumir cobertura que não existe.

## Hook guard-shell (Claude Code)

✅ Desde 2026-12-01. `.claude/settings.json` liga um hook `PreToolUse` ao Bash: `.claude/hooks/guard-shell.mjs`
lê o comando antes de correr e **recusa-o**, com a forma que funciona, quando é uma destas:

| Recusa | Porquê | Em vez disso |
|---|---|---|
| `python`/`python3`/`py` sem um Python 3 a responder | Nesta máquina é o alias da Microsoft Store: sai sem fazer nada | Script num ficheiro (Write) + `node <ficheiro>` |
| Heredoc para um interpretador (`node - <<'EOF'`) | Backticks, `${…}`, `\'` e regex partem o comando | Idem |
| Heredoc com `\` no corpo | A ferramenta Bash perde as barras (`C:\Users` → `C:Users`) | Write ou Edit |
| `node -e "…"` com backticks | Entre aspas duplas a bash faz substituição de comando | Script num ficheiro |
| `sed -i`/`perl -pi` num `.md` | Os pipes das tabelas (simples ou escapados) partem o padrão | Edit |

- Cada caso recusado vem de uma entrada do [[learning]] que se repetiu **depois** de escrita (o `python`
  quatro vezes, os heredocs mais de cinco).
- Falha aberta: um erro dentro do hook deixa o comando correr.
- Testes: `node --test .claude/hooks/guard-shell.test.mjs` (25/25 a 2026-12-01; recusado ao vivo nesta data:
  `python3 --version` e `node -e` com backticks).
- O corpo de um heredoc é dados, não comandos: só a regra das barras o lê. Um work log que falava de
  `` `python3` `` foi recusado ao vivo antes desta correção.
- Vem do molde do Workflow (`library/blueprint/root/guard-shell.mjs.tpl`): uma correção faz-se lá e passa
  para aqui pelo `/upgrade-project`. Para o desligar ou rever: `/hooks` no Claude Code.

## Relacionado

[[environment]] · [[architecture]]
