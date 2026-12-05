# Vocabulário de UI

**When to use**: ao descrever código existente a uma pessoa, ou ao ler um pedido em prosa para
decidir o que construir. Os termos abaixo têm significados **exatos** — usar o errado manda quem
lê para o sub-ficheiro de design errado.

No projeto gerado, este ficheiro junta-se à tabela de domínio (conceito PT → identificador EN) num
só `project-vocabulary.md`.

---

## Contentores

| Termo | O que é |
|---|---|
| **Drawer** / painel lateral | Overlay que desliza de um bordo, altura toda, cabeçalho e rodapé fixos |
| **Modal** | Overlay centrado, cresce com o conteúdo |
| **Diálogo de confirmação** | O diálogo partilhado de confirmar ações (`useConfirm()` ou equivalente) |
| **Página** | Tem rota no router |
| **Lista / tabela** | Tabela + coluna de ações partilhada |
| **Card** | Bloco de conteúdo dentro de uma página ou drawer |
| **Notificação / toast** | O canal único de mensagens transitórias |

**Drawer vs. Modal é a confusão mais comum** — até documentação escorrega ("use Drawers for
modals"). Trocar os termos numa conversa corrige-se em silêncio; só se assinala quando a diferença
muda o que vai ser escrito.

## Estilo

| Termo | O que é |
|---|---|
| **Token** | Uma variável do ficheiro de tokens — a fonte de verdade da paleta |
| **Classe utilitária** | Classe partilhada (`.card`, `.tag`, `.elev-sm`) |
| **Kicker** | Rótulo pequeno em caixa alta por cima de um título, que dá contexto |
| **Drift** | Código que contraria uma convenção já decidida |
| **Prospetivo** | Convenção combinada que ainda nenhum código validou |

## Como referir um componente sem ambiguidade

O mais fiável não é acertar no termo — é **dar uma âncora**:
- o **nome do ficheiro** — "o `OrderItemPickerModal`"
- o **caminho até lá** — "o painel que abre quando clico Associar na lista"
- a **rota** — "o ecrã em `/orders/:id`"

## Relacionado

[[ux-patterns]] · [[../principles/naming-conventions]]

---

## Vocabulário do domínio — Workflow App

Conceito (PT, na UI e nos docs) → identificador (EN, no código). ✅ Confirmado no `/design-database`
(2026-09-28) — ver [[../../database]].

| Conceito (PT) | No código (EN) | Estado |
|---|---|---|
| Terminal (a correr) | `Terminal` | ✅ processo `claude` num PTY, em memória |
| Terminal guardado / parado | `SavedTerminal` | ✅ `state.json` → `terminals`; parado = guardado mas sem processo |
| Terminal fechado (histórico) | `ClosedTerminal` | ✅ `state.json` → `closedTerminals` (últimos 200, com resumo) |
| Pasta recente / favorita | `Folder` | ✅ `state.json` → `folders` |
| Sessão gravada do Claude Code | `ClaudeSession` | ✅ lida de `~/.claude/projects/`, não é da app |
| Entrada da biblioteca (stack, design, skill) | `LibraryEntry` (`kind`: `stack` · `theme` · `skill`) | ✅ de `library/`, só leitura; o que entra vem de uma importação (ADR 0019) |
| Quota / uso | `UsageSnapshot` | ✅ calculada, não guardada — fonte por decidir |
| Projeto | `Project` | futura (painel de projetos é ideia, não MVP) |
| Tarefa (de um projeto) | `ProjectTask` | ✅ `state.json` → `projectTasks` ([[../../adr/0037-tarefas-por-projeto]]). Lista pessoal do painel à direita; **não** é o `notes/ToDo.md` do vault |
| Artefacto (publicado) | `PublishedArtifact` | ✅ `DATA_DIR/artifacts/<artifactId>/` ([[../../adr/0044-artefactos-por-projeto]]). A cópia local da última versão do que o Claude publicou com a ferramenta Artifact num terminal da app |
| Relatório (do projeto) | `ArtifactView` com `kind: 'report'` | `.html`/`.md` no primeiro nível de `<projeto>/artifacts/`, lido ao vivo, sem cópia (Fase 3 da spec) |

### Termos que parecem sinónimos e não são

| Termo | O que é | Não confundir com |
|---|---|---|
| **Terminal** | Um processo `claude` a correr agora, num PTY da app | **Sessão gravada** — a conversa que o Claude Code guardou em disco e que se pode retomar |
| **Fechar** um terminal | Matar o processo e passá-lo ao histórico; a sessão fica gravada | **Terminar** — o processo saiu sozinho (ex.: `/exit`) · **Parado** — guardado, sem processo porque o backend reiniciou |
| **Reabrir** | Relançar um terminal **parado** com `--resume <claudeSessionId>` | **Retomar** — escolher uma sessão gravada qualquer da pasta |
| **Retomar** | Abrir um terminal novo com `--resume <uuid>` | **Religar** — voltar a ligar o browser a um terminal que nunca parou |
| **Quota** | Uso da subscrição (janela de 5h, tecto semanal) — da conta | Rate limits da API (não se aplicam — não se usa a API) |
| **Biblioteca** | `library/` do Workflow (só leitura; acrescenta-se por importação) | O vault deste projeto |
| **Sessão guiada** | `GuidedView` — um terminal escondido conduzido pela app: as perguntas e as permissões do Claude chegam por hooks e respondem-se em cartões; a conversa lê-se do `.jsonl` ([[../../adr/0020-sessoes-guiadas]]). Para criar projetos (`purpose: 'create'`) e candidaturas da Upwork (`purpose: 'upwork'`, [[../../adr/0022-seccao-upwork]]) | "Modo polido" de um terminal qualquer (2.ª fase, fora) |
| **Criação** / **Novo projeto** | A sessão guiada que corre o `/create` do Workflow em modo app — do brief ao **Abrir projeto**. Uma de cada vez | Um terminal novo numa pasta (isso é "Novo terminal") |
| **Importação** | `ImportView` — um pedido para a skill `/import` do Workflow: corre num terminal escondido, acaba numa revisão (aceitar = commit no Workflow, descartar = repor) | Copiar ficheiros para a biblioteca à mão |
