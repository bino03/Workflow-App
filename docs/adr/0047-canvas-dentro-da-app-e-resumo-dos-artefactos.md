---
tags: [adr]
status: aceite
data: 2026-12-06
---

# 0047 — Ver um canvas do claude.ai dentro da app, e um resumo em cada artefacto

**Data**: 2026-12-06 · **Estado**: `aceite` · **Decidido com**: o dono, depois de ver que os canvases desta sessão só
abriam no Chrome.

Complementa o [[0044-artefactos-por-projeto]] e o [[0045-artefactos-publicados-pelo-mcp]], que se mantêm. A exceção
deles ("um artefacto feito a partir de um tipo só tem o link") passa a ter uma exceção: o canvas.

## Contexto

O dono quer ver os artefactos na própria app, sem passar pelo Chrome. As páginas HTML já se viam (cópia local num
iframe isolado). Ficavam de fora os artefactos feitos a partir de um **tipo** do claude.ai, como os canvases de design,
porque a página deles é do tipo e não existe no disco. Embeber o claude.ai continua impossível: o claude.ai responde
com `X-Frame-Options: SAMEORIGIN` e pediria a sessão do claude.ai dentro da app.

Mas um canvas do tipo Design é feito de ficheiros que o Claude escreve e publica: `project/canvas.json` (onde fica cada
quadro) e um `project/<quadro>.dc.html` por quadro. São HTML quase normal, com marcas do runtime do tipo (`<x-dc>`,
`<helmet>`, `{{campo}}`) que um browser mostra como elementos desconhecidos.

O dono pediu também, em todos os artefactos, um resumo "muito por alto" que diga **só o conteúdo** do artefacto (não o
pedido que o originou).

## Opções

| Opção | A favor | Contra |
|---|---|---|
| **A. Copiar os ficheiros de um tipo e mostrar o canvas quadro a quadro, sem scripts (escolhida)** | Dentro da app, sem rede para o claude.ai; usa o que o hook já vê | Só para ver: um quadro interativo aparece parado e um `{{campo}}` tal e qual; só o tipo Design |
| B. App desktop (Electron) com uma `webview` do claude.ai | O original, com edição | Muda a forma da app só por isto; a sessão do claude.ai dentro da app |
| C. Deixar como está (só "Abrir no claude.ai") | Nada a fazer | O que o dono não quer |

Para o resumo:

| Opção | A favor | Contra |
|---|---|---|
| **A. Ler do próprio conteúdo (escolhida)** | Diz o que o artefacto tem; funciona nos antigos; sem LLM | Às vezes é só o título e o primeiro parágrafo |
| B. Gerado por um modelo | Um resumo de verdade | A app não chama modelos fora de um terminal ([[0002-motor-via-pty-sobre-subscricao]]) |
| C. O pedido do dono que levou à publicação | Sempre existe | Diz porque foi feito, não o que tem; o dono recusou |

## Decisão

1. **Os ficheiros de um artefacto de um tipo também se copiam** para `DATA_DIR/artifacts/<id>/files/`, com os mesmos
   limites e validações. A ferramenta Artifact com um tipo manda só os ficheiros que mudaram, por isso uma republicação
   **mantém** os anteriores (como o `patch` do MCP). `typed` e `viewable` não mudam de sentido no `meta.json`.
2. **Uma cópia com `project/canvas.json` é um canvas** (`ArtifactView.canvas`), e é `viewable`. O `POST
   /api/artifacts/view` devolve o link do `canvas.json`; os quadros são irmãos dele no mesmo token.
3. **No visualizador**, o `canvas.json` dá a posição, o tamanho e o título de cada quadro (e os títulos e notas do
   canvas). Cada quadro é o seu `.dc.html` num iframe com `sandbox=""`, sem scripts, sem `allow-same-origin`. O
   conjunto ajusta-se à largura, com zoom. "Abrir no claude.ai" fica para editar.
4. **O resumo** (`ArtifactView.summary`, até 280 caracteres, `null` se não houver) lê-se do conteúdo, por esta ordem:
   - a linha do próprio autor: `<meta name="description">` numa página, `description:` no front matter de um `.md`,
     `"description"` no `canvas.json`;
   - senão, o título principal e o primeiro parágrafo a sério (página ou `.md`), ou os quadros do canvas por ordem
     ("5 quadros: …").
   Lê-se dos primeiros 256 KB do ficheiro e guarda-se em memória até à publicação seguinte. Nada se guarda no disco.
5. Aparece em duas linhas no cartão da galeria e inteiro no topo do visualizador.

## Consequências

- Os canvases publicados num terminal da app (pela ferramenta Artifact ou pelo MCP) passam a abrir na app. Os que já
  estavam copiados pelo MCP abrem sem republicar. Os da ferramenta Artifact com um tipo só depois da próxima
  publicação, porque antes não se copiavam.
- Os outros tipos (docs, etc.) continuam só com o link. Um visualizador para cada um seria uma decisão à parte.
- Os ficheiros de um tipo ocupam espaço no `DATA_DIR` como os de uma página.
- Quem publica pode melhorar o resumo escrevendo a linha `description`. Para isso, convém uma regra no `CLAUDE.md`
  global (fica com o dono). Sem ela, o resumo vem do título e do primeiro parágrafo.

## Relacionado

[[0044-artefactos-por-projeto]] · [[0045-artefactos-publicados-pelo-mcp]] · [[0043-maquetas-das-estruturas-num-iframe-isolado]] ·
[[../features/artefactos-por-projeto]]
