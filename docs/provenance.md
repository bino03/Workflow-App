# 🧬 Proveniência

Este vault foi **gerado pelo Workflow** (`C:\Users\jlalv\Desktop\Workflow\Workflow`) a 2026-09-27, a partir
da biblioteca na versão `6d8aaff`. Depois de gerado, o projeto é **autónomo**: evolui por
conta própria e não depende do Workflow.

## O que o compôs

| | |
|---|---|
| **Stacks** | `node-fastify` (📋 criado na hora — Node + TypeScript + Fastify + node-pty) + `react-vite-antd` (✅) + xterm.js |
| **Flags** | `has-backend` · `has-frontend` · `auth` · `feature-specs` · `design-pending` · `prospective` |
| **Tema** | pending |
| **Padrões de arquitetura** | `auth-jwt-httponly-cookies` (adaptado a um só utilizador, sem provedor externo) · `backend-single-source-of-truth` · `packages-by-domain` (adaptado a módulos Node) |
| **Skills** | process: create-new-skill, design-database, git-commits, implement-todo, refine-idea, run, choose-design, plan-feature · frontend: frontend-design-system, frontend-error-handling, frontend-integration-guide, frontend-structure-brief |

As respostas da entrevista estão em [[product/project-profile]].

## Estado do que veio da biblioteca

- Documentos marcados 🚧 descrevem **intenção**, não código — normal num projeto acabado de criar.
- As referências de design do frontend nasceram **prospetivas** (secção "Drift encontrado" vazia). Passam
  a descrever código à medida que as páginas nascem.

## Devolver lições ao Workflow

Quando este projeto amadurecer uma prática melhor do que a da biblioteca (uma skill, uma convenção, uma
armadilha), corre-se `/harvest-project` **no Workflow** apontado a este projeto.

## Atualizações do Workflow

Cada passagem do `/upgrade-project` (feito **no Workflow**) regista-se aqui. O último commit desta tabela é o
ponto de partida do relatório seguinte; o que ficou de fora escreve-se na linha, com a razão — deixa de aparecer
no relatório seguinte (`--from <commit>` para o rever).

| Data | Workflow | O que se aplicou · o que ficou de fora e porquê |
|---|---|---|
| 2026-09-27 | `6d8aaff` | Geração inicial |
| 2026-10-09 | `eff6838` | **Aplicado (13)**: regra do Zod/RHF só com validação no cliente (skill `frontend-design-system` e `forms-and-validation`, com a exceção «escolha + ficheiro»); tirado o i18n que este projeto não tem (skill, `drawers-and-modals`, checklist); `refine-idea` (Step 0 em texto, rondas extra só para contradições, destino «módulo inteiro», «reabrir a decisão X»); `implement-todo` Fase 2 (hipótese, não dado); links do `ai-workflow` e do `security-baseline`. **Fora**: `skill-design-database` ×2 (este projeto não tem BD — `state.json`); `docs/commands.md` e `docs/operations.md` (só redação do molde); os ⚠️ (`CLAUDE.md` regra 3, `database.md`, `operations.md`, `tables-and-lists` — editados de propósito por este projeto). |
| 2026-11-12 | `15c58e8` | **Aplicado (26)**: tier de modelo por item do ToDo — `ai-workflow` (secção "Tiers de modelo"), `implement-todo` (contagem e âmbito por tier, aviso 1.3, tier na investigação, plano agrupado por tier), `refine-idea`, `plan-feature` + template da spec (linha **Sessões**), `design-database`, `choose-design`; legenda no `notes/ToDo.md` · nada de fora |
| 2026-11-13 | `b55f327` | **Aplicado (37)**: `plan-feature` (spec sem estado, fases que entram em uso sozinhas, "não sei" → perguntas em aberto, um bullet por fase no ToDo) + `docs/features/_TEMPLATE.md` e `README.md`; `implement-todo` ("Fases de uma spec" no lugar do "Modo spec"); `skill-run` → Parar (o `node` órfão no Windows, matar pelo PID da porta); `ai-workflow`; `testing-and-verification` (código de saída escondido, testes instáveis com a CPU carregada); `ux-patterns` §8.1 (portátil → telemóvel); `app-shell-and-auth` (cache vazia num tab novo → esperar o `/auth/me`); `services-and-error-handling` (`normalizePage`); `tables-and-lists` e `frontend-design-system` sem a variante de roles; `frontend-structure-brief`; `code-best-practices`. **Skill nova**: `add-backend-feature` (stack `node-fastify`, tirada deste projeto). **Fora**: `docs/operations.md` → "Atualizar a app" (app local, sem deploy nem BD); skill `data-operation` (sem BD); os ⚠️ de `app-shell-and-auth` (o texto daqui, de um só papel, é o certo) e o link de `ux-patterns`. As specs já escritas mantêm a secção "Estado atual" — só as novas seguem o molde |
| 2026-11-13 | `6904f56` | **Aplicado (5)**: skill nova `stop` (`/stop`, `prospective` até o botão Parar da Workflow App a provar) com as portas e os comandos de paragem tirados da `skill-run` deste projeto, ponteiro em `.claude/skills/stop/` e os dois índices · `skill-run` → "Parar" aponta para o `/stop` e o link em Relacionado. **Fora, por agora:** o `a7bbc2a` (o implement-todo parte tarefas em passos para os agentes, `ai-workflow`, `plan-feature`) — não foi decidido nesta passagem; regista-se só até `6904f56` para continuar a aparecer no próximo relatório |
| 2026-11-22 | `83036f2` | **Aplicado (3)**: `implement-todo` — a Fase 0 ganha "Restos de concluídos" (propõe tirar `[x]`, riscados e blocos ✅, nunca toca num `- [ ]`), a Fase 6 passa a "remover, nunca marcar", e o checklist diz o mesmo; e a regra no "How to Use" do `notes/ToDo.md` (à mão, o relatório não compara notas). **Fora, por decisão do utilizador (só a mudança de hoje)**: o `a7bbc2a` (`implement-todo` partido em passos para os agentes, e o bullet dos passos `haiku` no `ai-workflow`) — para o rever, `--from 6904f56` |
| 2026-11-29 | `106379a` | **Aplicado (1)**: `testing-and-verification` — "Nunca alterar nem apagar o que já existe" (só registos novos e isolados, apagados no fim) · nada de fora (o `verify-in-browser` não vem para este projeto: sem `browser-verification`) |
| 2026-11-29 | `8d26179` | **Convenções 🚧 → stack `node-fastify` 🟡** (à mão, o relatório não compara docs compostos). **Aplicado**: `backend-conventions.md` (o aviso 🚧 "criada na hora" passa a "🟡 tirada deste projeto"; a guarda fechada por omissão com `config: { public: true }`; quatro armadilhas da stack que faltavam aqui: caminhos em ESM, `wildcard: true` do frontend servido, `onInit` do `injectWS` e o TS2769, todas confirmadas no código); `commands.md` e `architecture.md` (📋 → 🟡 nos títulos e na tabela). **Fora**: o resto da stack, porque o texto daqui é mais rico (node-pty, terminais, versões exatas) e foi daqui que a stack saiu; o 🚧 do topo do `architecture.md` (pede rever o doc inteiro contra o código) e os 🚧 do `code-map.md` (são de features em curso, não da stack); a linha "📋 criado na hora" da geração, que é história |

## Relacionado

[[product/project-profile]] · [[adr/README]]
