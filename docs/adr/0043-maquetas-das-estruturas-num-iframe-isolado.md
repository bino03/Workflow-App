---
tags: [adr]
status: aceite
data: 2026-12-02
---

# 0043 — As maquetas das estruturas desenham-se a partir do HTML do catálogo, num iframe isolado

**Data**: 2026-12-02 · **Estado**: `aceite` · **Decidido com**: o dono, que escolheu entre as duas formas de desenhar
as maquetas, depois de o catálogo do Workflow passar a ter, em cada opção, um bloco HTML e um `_maqueta.css` partilhado.

Completa o [[0005-biblioteca-lida-do-disco]] (a Biblioteca só lê o vault) e o [[0040-tokens-dos-designs-na-biblioteca]]
(como se mostram os designs). Não muda o [[0004-exposicao-e-modelo-de-ameaca]].

## Contexto

O `/create` do Workflow passou a perguntar a estrutura da interface (navegação, cabeçalho, listas, detalhe, página
inicial, densidade, formulários) antes da identidade visual. Cada opção vive em
`library/frontend/structures/<parte>/<opção>.md` com um esboço em texto (que vai para o `preview` da pergunta) e uma
**maqueta em HTML** com as classes de `_maqueta.css`, neutra de propósito. O dono pediu que a Biblioteca → Designs
separasse as "Identidades" (os temas de hoje) das "Estruturas", com as opções desenhadas, e que durante uma criação
guiada se pudessem ver ao lado das perguntas.

O HTML vem do vault do Workflow. O dono escreve-o, mas o vault também recebe material da net pelo `/import`
([[0019-importar-pelas-skills-do-workflow]]). Por isso, meter esse HTML no DOM da app daria a esse material o mesmo
acesso que a app tem: a sessão, a API e os terminais.

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. O HTML do catálogo num iframe `sandbox`, com o `_maqueta.css` (escolhida)** | Uma só fonte: uma opção nova no Workflow aparece na app sem mexer na app. É exatamente o que a galeria do Workflow mostra. Os estilos da app e os da maqueta não se tocam | Um iframe por cartão (19 hoje). A altura tem de ser medida |
| B. Redesenhar cada opção em componentes React com os tokens da app | Integrado, sem iframes | Duplica o catálogo: cada opção nova obriga a mexer na app, e as duas versões divergem. Com os tokens da app, a maqueta deixa de ser neutra |
| C. Injetar o HTML no DOM da app (`dangerouslySetInnerHTML`) com um sanitizador | Sem iframes | O `_maqueta.css` vazava para a app (e o CSS da app para a maqueta). Um sanitizador é uma lista negra a manter |

## Decisão

1. **`GET /api/library/structures`** lê o catálogo (só leitura, como os temas): cada parte (`AXIS.md`) com as opções e
   as secções do corpo lidas pelo título (`## Esboço`, `## Maqueta`, `## Quando escolher`, `## Quando não`,
   `## No projeto`), mais o texto do `_maqueta.css`. Um `AXIS.md` partido leva consigo as opções da parte. Uma opção
   partida, ou numa pasta que não é a do seu `axis`, vai sozinha para `invalid`. O frontmatter lê-se com um parser
   YAML a sério, como o dos temas.
2. **Cada maqueta desenha-se num `<iframe srcdoc>` com `sandbox="allow-same-origin"`, sem `allow-scripts`**: o HTML
   nunca corre código, não submete formulários, não abre janelas e não navega a página. `allow-same-origin` serve só
   para a app medir a altura do conteúdo (a maqueta de telemóvel é vertical, as outras são 16:10). O perigo conhecido
   é juntar as duas permissões, e `allow-scripts` nunca entra.
3. **O documento da maqueta traz uma CSP própria**: `default-src 'none'; style-src 'unsafe-inline'; img-src data:;
   font-src data:; form-action 'none'`. Nada sai para a rede, nem imagens nem fontes. Traz também
   `color-scheme: dark`, o da app (sem ele, o browser pinta o fundo do iframe de branco opaco).
4. **Não recebe cliques** (`pointer-events: none`, `tabIndex=-1`): o cartão à volta decide o que um clique faz.
5. **Na criação guiada**, uma pergunta com esboços cuja parte se encontra no catálogo (pelo `header` ou pelo texto da
   pergunta) mostra um link "Ver desenhadas" junto ao esboço. Abre um drawer sem máscara com as opções dessa parte,
   primeiro as que a pergunta oferece e depois as outras, marcadas "Fora desta pergunta". A escolha faz-se no cartão.

## Consequências

- Uma opção nova no catálogo do Workflow aparece na Biblioteca e na criação guiada sem mexer na app.
- O catálogo tem de ser YAML válido. Os leitores do próprio Workflow leem o frontmatter linha a linha e aceitavam
  `summary: … : …`; a app recusava quatro opções. Corrigido nos dados, e o `tools/audit-library.mjs` do Workflow
  passou a recusar `": "` no `name`/`summary` das opções.
- Um script num `.md` importado da net fica inerte; uma imagem remota não carrega. Se um dia uma maqueta precisar de
  imagens, vão em `data:`.
- Verificado por `scripts/verify/library-structures.mjs` (33/33): o script não corre, a imagem remota é bloqueada pela
  CSP, e os estilos da app não chegam à maqueta.
