---
tags: [adr]
status: aceite
data: 2026-12-02
---

# 0044 — Artefactos por projeto: uma cópia local apanhada pelo hook e vista por um link com token

**Data**: 2026-12-02 · **Estado**: `aceite` · **Decidido com**: o dono, na entrevista do `/plan-feature` (spec
[[../features/artefactos-por-projeto]]).

Altera o [[0031-estado-das-sessoes-por-hooks]] (o hook passa a guardar parte do input de uma ferramenta, a Artifact)
e completa o [[0004-exposicao-e-modelo-de-ameaca]] (uma rota de leitura fora de `/api`, por token). Segue o padrão de
isolamento do [[0043-maquetas-das-estruturas-num-iframe-isolado]], mas com scripts.

## Contexto

O dono quer, na lateral de cada projeto, os artefactos desse projeto, e vê-los **dentro da app**. "Artefacto" quer
dizer duas coisas: (a) as páginas que o Claude publica com a ferramenta Artifact num terminal da app; (b) os relatórios
`.html`/`.md` que o Claude escreve na pasta `artifacts/` do projeto.

Medido a 2026-12-02:
- A página do claude.ai não se pode mostrar num iframe da app: responde `X-Frame-Options: SAMEORIGIN`, e precisaria da
  sessão do claude.ai, que a app não tem nem deve ter (o motor é o `claude` no PTY,
  [[0002-motor-via-pty-sobre-subscricao]]).
- O Claude publica a partir de um ficheiro no disco, muitas vezes no scratchpad, que se apaga num reinício.
- O `tool_response` do `PostToolUse` da ferramenta Artifact é estruturado: `{url, artifact_id, path, title, seq,
  version, …}`. Quando o artefacto vem de um **tipo** (decks, o canvas do Claude Design), traz também `type`, e a
  página é a do tipo: os ficheiros locais são só dados.
- O cookie de sessão é `SameSite=strict`. Uma página num iframe com origem opaca não o envia ao pedir os seus próprios
  ficheiros (CSS, JS, imagens), que dariam 401.

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. O hook regista a publicação; o backend copia os ficheiros para `DATA_DIR/artifacts/`; vê-se num iframe isolado servido por um link com token (escolhida)** | Funciona sem rede e sem o claude.ai; o hook continua curto e sem bloquear; os ficheiros de apoio carregam | Uma rota fora de `/api` (o token é a permissão); o que depende do runtime do claude.ai (dados partilhados, conectores) não funciona na cópia |
| B. Só guardar o link e abrir o claude.ai | Nada a copiar | Não é "dentro da app", que era o pedido |
| C. O hook copia os ficheiros ele próprio | Copia no momento exato | Um hook a copiar até 64 MB atrasa o Claude; a lógica (limites, caminhos) ficava num script gerado, difícil de testar |
| D. Servir com sessão em `/api` e `srcdoc` | Sem exceção de rota | Os ficheiros de apoio (caminhos relativos) não carregam num `srcdoc`; e o cookie `strict` não vai nos pedidos da origem opaca |

## Decisão

1. **O hook regista, o backend copia.** O `session-hook.cjs` ([[0031-estado-das-sessoes-por-hooks]]), num `PostToolUse`
   com `tool_name === 'Artifact'`, uma publicação (`action` ausente ou `publish`, sem `asset`) e um `tool_response.url`,
   escreve `session-state/<terminal>/artifacts/<at>-<rand>.json` com **só**: `at`, `url`, `artifactId`, `title`,
   `version`, `path` (a página), `files` (o mapa do input reduzido a `caminho publicado → caminho de origem`, nunca
   conteúdo), `root`, `cwd` e `typed` (`tool_response.type` presente). Nunca o `edits` nem nenhum texto do artefacto.
   **É a segunda exceção ao "nunca o input das ferramentas"** do 0031, depois do comando do Bash testado pelo PUSH.
2. **O backend copia logo** (o mesmo `SessionStateWatcher` do [[0038-canal-de-eventos-das-sessoes]]) para
   `DATA_DIR/artifacts/<artifactId>/`: `meta.json` + `files/` (a página como `index.html` mais os ficheiros de apoio
   nos seus caminhos publicados). **Só a última versão**: uma republicação substitui a cópia. Limites iguais aos da
   ferramenta (255 ficheiros, 15 MB cada, 64 MB no total); um caminho publicado absoluto ou com `..` recusa-se; só
   ficheiros regulares. O projeto é o `cwd` do terminal. Apaga o registo do hook depois de copiar.
3. **Artefacto de um tipo** (`typed`): guarda-se só o `meta.json` (título, link, projeto, datas), `viewable: false`, e
   a app oferece "Abrir no claude.ai".
4. **Relatórios do projeto**: os `.html` e `.md` em `<projeto>/artifacts/` (primeiro nível), lidos ao vivo do disco,
   sem cópia. O `.md` mostra-se com o `Markdown` da app (sem HTML); o `.html` pelo mesmo visualizador dos publicados.
5. **Ver = um link com token, fora de `/api`.** `POST /api/artifacts/view` (com sessão) devolve
   `/artifact-view/<token>/`; o token tem 32 bytes aleatórios, vive só em memória, vale para **um** artefacto e dura 12 h
   ou até o backend reiniciar. A rota só serve ficheiros de dentro da pasta desse artefacto (ou do `artifacts/` desse
   projeto), com `Content-Security-Policy: sandbox allow-scripts allow-popups allow-forms allow-modals
   allow-downloads` (origem opaca mesmo aberta sozinha num separador), `Referrer-Policy: no-referrer` (o token não sai
   para um CDN) e `X-Content-Type-Options: nosniff`.
6. **No browser**: `<iframe sandbox="allow-scripts allow-popups allow-forms allow-modals allow-downloads">`, **nunca
   `allow-same-origin`**. Scripts e rede são permitidos (escolha do dono: páginas com gráficos e bibliotecas de um CDN
   têm de funcionar). A página não chega à sessão nem à API da app: a origem é opaca e o cookie é `strict` e
   `httpOnly`.

## Consequências

- Os artefactos publicados nas sessões da app ficam guardados mesmo depois de o scratchpad se apagar, e vêem-se sem o
  claude.ai.
- Fora do alcance: artefactos publicados fora da app (o chat do claude.ai, um `claude` aberto à mão, as sessões
  guiadas), e os publicados antes desta feature.
- Uma página pode carregar o que quiser da rede (é a escolha do dono). O isolamento protege a app, não esconde a
  página da net.
- Quem tem o link com token vê esse artefacto até ele expirar. O backend escuta em `127.0.0.1` por omissão
  ([[0004-exposicao-e-modelo-de-ameaca]]).
- `DATA_DIR/artifacts/` cresce até o dono apagar. Não há limite global, mas a lateral mostra o tamanho de cada um.
