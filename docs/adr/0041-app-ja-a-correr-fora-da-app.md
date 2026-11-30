---
tags: [adr]
status: aceite
data: 2026-11-30
---

# 0041 — Uma app que já corre fora da Workflow App mostra-se e para-se

**Data**: 2026-11-30 · **Estado**: `aceite` · **Decidido com**: o dono, depois de um Correr no Worksite que o `/run`
recusou porque a app já estava de pé.

Altera o [[0030-correr-e-parar-a-app-de-um-projeto]] (pontos 2 e 3) e o [[0032-servidores-de-dev-orfaos]], que tinha
rejeitado esta opção (a B). Não muda o [[0004-exposicao-e-modelo-de-ameaca]]: o cliente continua a mandar só um caminho,
e tudo o resto lê-se do sistema operativo.

## Contexto

O dono arrancou o Worksite numa conversa à parte (`/run`: Spring Boot na 8080, Vite na 5173) e depois carregou em
Correr nas "Ações rápidas" da lateral. O `/run` do terminal escondido viu as portas ocupadas e não arrancou nada. Como
"a correr" só contava portas abaixo do terminal ou de processos do projeto **criados depois do Correr** (0032, ponto 2),
a app não via nada, e ao fim de 3 min dava "Não arrancou". Pedido verbatim: *"mesmo que já esteja a correr apareça para
abrir na app e não erro"*.

O 0032 tinha rejeitado contar servidores sem a hora (opção B) por dois motivos: mostrar "A correr" sem o `/run` ter
arrancado nada, e o Parar matar um servidor que não é seu. O primeiro é agora o que se quer. O segundo resolve-se com a
mesma regra de dono do 0032 (o caminho do projeto no processo que escuta ou num pai), que já decide o que o Parar mata.

Lido no Worksite real (2026-11-30): o Vite traz o caminho na linha de comando. O `java` do Spring Boot **não** o traz
(o classpath vai num `@argfile` temporário), mas o pai Maven traz
`-Dmaven.multiModuleProjectDirectory=<projeto>\management\managementapi`, e isso passa na regra do 0032. Escutava
também a 35729, que é o LiveReload do `spring-boot-devtools`.

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. Sem execução nossa, procurar os processos do projeto de qualquer idade; o Parar mata-os pelo PID (escolhida)** | Vê a app logo ao abrir o projeto, sem clicar. Parar rápido e sem conversa. A mesma regra de dono do 0032 | Uma sondagem do SO também com a app parada. Um processo que escuta com um pai que traz o caminho (um editor aberto na pasta) pode ser adotado |
| B. Só ao clicar Correr, adotar em vez de lançar o `/run` | Nenhuma sondagem extra com a app parada | Mostra "parada" quando não está |
| C. O Parar abre um terminal escondido com `/stop` | A skill confirma o dono e pergunta se tiver dúvidas | Mais lento, gasta um turno, e uma pergunta ficava num terminal que ninguém vê |
| D. Sem Parar para estas | Nunca mata nada que a app não arrancou | Obriga a ir a um terminal para parar |

## Decisão

1. **"A correr fora da app"**: quando o projeto tem `/run` + `/stop`, não é a própria Workflow App, e **não há uma
   execução nossa de pé** (nenhuma, ou uma `failed`), o `GET /api/app-runs` procura as portas dos processos do projeto
   **sem `since`**: a regra do 0032, ponto 1, sem o limite de idade. A paragem num PID reciclado (um pai mais novo do
   que o filho) mantém-se. Havendo portas, a resposta é `running` com `external: true`, `terminalId: null`,
   `startedAt: null` e `runningSince` = a criação do processo que escuta mais antigo.
2. **Uma execução nossa nunca usa esta consulta** enquanto está de pé: continua com o `since` do Correr (0032), para não
   adotar servidores antigos. Uma `failed` dá lugar à app externa, se houver uma, e o terminal dela fecha-se. É o caso
   do `/run` que encontrou a app já de pé.
3. **Correr** com a app já de pé fora da app não lança nada e devolve a vista externa, em vez de um erro.
4. **Parar** de uma app externa: a app **mata pelo PID cada processo que escuta e que confirmou como do projeto**
   (`taskkill /PID <x> /T /F`), como no fim de um Parar (0032, ponto 3). Nunca mata por nome. Devolve `idle`.
5. **Ver terminal** não existe para uma app externa (não há terminal): continua `APPRUN_003`.
6. **Porta nunca oferecida**: a 35729 (LiveReload do `spring-boot-devtools`) junta-se à 9229 (inspector do Node). Vale
   também para a pré-visualização.
7. **Interface**: o estado das "Ações rápidas" diz `fora · 2 h 05 min`, com um `title` que explica que o Parar mata os
   processos. Os botões são os de uma execução nossa: Parar e um Abrir por porta.

## Consequências

- Abrir um projeto cuja app já corre (arrancada noutra conversa, num terminal à parte, ou de uma sessão anterior da
  Workflow App depois de um reinício do backend) mostra-a logo, com o Abrir.
- Com a app parada, cada sondagem (10 s, só o projeto ativo) custa uma PowerShell, o que antes só acontecia com uma
  execução de pé.
- **Risco aceite**: um processo que escuta e tem o caminho do projeto na sua cadeia de pais, como um servidor de
  linguagem lançado por um editor aberto na pasta, aparece como "fora" e o Parar mata-o. O dono vê as portas antes de
  carregar em Parar. Se acontecer, restringe-se a regra (por exemplo, só o próprio processo que escuta e o primeiro
  pai).
- O `closeGracefully` de um terminal normal não muda.
- Relaciona-se com [[0018-pre-visualizacao-por-tailscale-serve]] (a lista de portas excluídas é partilhada).
