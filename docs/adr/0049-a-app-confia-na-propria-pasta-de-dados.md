---
tags: [adr]
status: aceite
data: 2026-12-06
---

# 0049 — A app confia na sua própria pasta de dados

**Data**: 2026-12-06 · **Estado**: `aceite` · **Decidido com**: o dono. O erro `TERMINAL_008` aparecia sempre que
tentava criar um projeto, e ele escolheu "Automático" entre três opções: um clique dele, automático, ou resolver só
desta vez.

Muda uma parte da decisão de 2026-11-18 (`notes/whatIveDone.md`, "Pastas do `--add-dir` sem confiança"). Essa
decisão dizia "não se responde ao diálogo pelo backend: a confiança decide-a o dono". Passa a ser assim para todas as
pastas **menos a pasta de dados da própria app** (`DATA_DIR`). Complementa o [[0017-bot-telegram-e-remote-control]]
(onde a confiança vive) e o [[0027-varias-contas-do-claude]] (uma confiança por conta), que se mantêm.

## Contexto

As sessões guiadas (Novo projeto, Upwork) e as importações correm num terminal escondido. Esse terminal passa
`--add-dir DATA_DIR/<…>` ao `claude`, para ele ler o pedido e escrever o resultado. Desde o CLI 2.1.327, uma pasta do
`--add-dir` sem confiança abre o diálogo "Adding a new directory", e a opção por omissão é "No, exit". Como ninguém
está no PTY para responder, a app recusava a sessão com `TERMINAL_008` e pedia ao dono para correr `claude` nessa pasta
e aceitar.

Na prática:

- isso nunca tinha sido feito, nem na conta principal nem na Secundária;
- teria de se repetir em cada conta nova;
- a pasta é da própria app, e não há nada a decidir sobre ela.

## Decisão

1. **`trustFolder(folder, configDir)`** (`backend/src/sessions/claudeTrust.ts`) escreve no `.claude.json` da conta
   o mesmo que aceitar o diálogo: `projects["C:/…"].hasTrustDialogAccepted = true`.
   - As outras chaves ficam todas, e uma entrada `false` passa a `true` sem perder as outras.
   - Nunca cria o ficheiro: uma conta sem ele nunca correu `claude` e também não tem sessão.
   - Nunca mexe num ficheiro que não consegue ler.
   - A leitura é feita logo antes da escrita. A escrita vai para um ficheiro temporário que depois substitui o
     original, para quem lê nunca ver meio ficheiro.
   - Se um `claude` a correr gravar por cima uma cópia antiga, a entrada volta a ser escrita no lançamento seguinte.
2. **Só para o `DATA_DIR`.** No `assertTrusted` do `TerminalsService`, uma pasta do `--add-dir` sem confiança que
   esteja **dentro** do `DATA_DIR` leva a confiança do `DATA_DIR` nessa conta, e depois é verificada outra vez.
   - Qualquer outra pasta continua a dar `TERMINAL_008`: por exemplo, o projeto de uma importação.
   - A pasta de trabalho continua a dar `TERMINAL_007`. As pastas do dono continuam a ser decisão dele.
3. **Na conta do terminal**: na principal ou numa extra, quando é preciso. Uma conta nova não precisa de nada.
4. A mensagem do `TERMINAL_008` deixa de falar na pasta de dados, que já não precisa de ser tratada à mão.

## Verificação

- `backend/scripts/add-dir-trust-check.ts`, com o `claude` real (2026-12-06, conta principal, sem enviar
  mensagens):
  - Uma pasta de controlo sem confiança abre o diálogo "Adding a new directory".
  - `DATA_DIR/guided/…`, depois do `trustFolder`, arranca sem diálogo.
  - O `.claude.json` ficou igual, com a entrada nova a mais: as mesmas 108 chaves e os 53 projetos de antes.
- Testes:
  - `claudeTrust` (escreve, mantém o resto, idempotente, nunca cria nem estraga);
  - `terminalsService` (dentro do `DATA_DIR` → confia e lança; fora, ou sem conseguir escrever → `TERMINAL_008`);
  - `creation.routes` (`201` e a entrada escrita; o Workflow sem confiança → `TERMINAL_007`, nada escrito).

## Consequências

- A app passa a escrever num ficheiro do Claude Code, mas só uma entrada, só para a sua pasta, e só quando falta.
- Na conta Secundária, o próprio Workflow ainda não é de confiança. Uma criação nessa conta dá `TERMINAL_007` até o
  dono o abrir lá uma vez. Fica assim de propósito: é uma pasta do dono.

## Alternativas

- **Um clique do dono** (um botão "Confiar na pasta de dados" no lugar do erro): mantinha a decisão de 18/11, mas
  com um passo que não decide nada.
- **Resolver só desta vez** (escrever nas duas contas e mais nada): voltava a acontecer em cada conta nova.
- **Responder ao diálogo no PTY**: frágil, porque depende do texto e das teclas de cada versão do CLI.
