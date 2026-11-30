---
tags: [adr]
status: aceite
data: 2026-11-30
---

# 0042 — As ações rápidas abrem só a porta do frontend, e o Parar pede confirmação

**Data**: 2026-11-30 · **Estado**: `aceite` · **Decidido com**: o dono, depois de ver o Worksite nas "Ações rápidas" com
um Abrir para a 5173 (Vite) e outro para a 8080 (Spring Boot).

Altera o [[0030-correr-e-parar-a-app-de-um-projeto]] (a interface) e completa o
[[0041-app-ja-a-correr-fora-da-app]]. Não muda o [[0004-exposicao-e-modelo-de-ameaca]]: os pedidos novos vão só a portas
que o sistema operativo listou como do projeto, sempre em `localhost`.

## Contexto

As "Ações rápidas" mostravam um Abrir por porta. Num projeto com backend e frontend, o do backend não serve para nada
no browser. Pedido verbatim: *"Ter a porta do back-end acho que não faz qualquer tipo de sentido, portanto quero apenas
a do front-end. Deve ficar apenas com 2 botões, que é o de parar e de abrir a porta do front-end."* Pediu também uma
confirmação antes de parar. Agora que o Parar pode matar processos arrancados fora da app (0041), essa confirmação faz
ainda mais falta.

O sistema operativo dá a porta, o PID e o nome do processo, mas não diz qual porta é o frontend: um backend também
pode ser `node.exe`, e os números de porta variam de projeto para projeto.

## Opções

| Opção | Prós | Contras |
|---|---|---|
| **A. Perguntar a cada porta: `GET /` responde 2xx com `text/html`? (escolhida)** | Funciona com qualquer stack: Vite, Next e CRA servem a página, enquanto Spring Boot e Fastify respondem 401/404/302 ou JSON. Comprovado no Vite da própria app, que só escuta em `::1` | Um pedido HTTP por processo e porta. Um servidor que ainda está a compilar a primeira página pode falhar o primeiro pedido |
| B. Uma lista de portas conhecidas (5173, 3000, 4200…) | Sem pedidos | Frágil: o Vite salta de porta e cada stack tem a sua |
| C. Pelo nome do processo (`node` = frontend) | Sem pedidos | O backend da própria app é `node`, tal como muitos outros |
| D. A porta do frontend declarada na skill `/run` do projeto | Exata | Exige mudar todas as skills `/run` e o seu formato |

## Decisão

1. **`frontendPort`** em `AppRunView`: entre as portas do projeto, da mais baixa para a mais alta, a primeira cujo
   `GET http://localhost:<porta>/` (com `accept: text/html`, sem seguir redirecionamentos, timeout de 1,5 s, sem ler o
   corpo) responde **2xx com `text/html`**. Se nenhuma responder assim, fica a mais baixa (um projeto só de API). Sem
   portas, fica `null`. Um 302 para um login, uma página de erro HTML (4xx/5xx) e JSON não contam.
2. **Memória por processo**: a resposta guarda-se por `pid:porta`. Um "sim" vale enquanto o processo viver. Um "não"
   repete-se ao fim de 30 s, porque um servidor de dev pode estar a compilar a primeira página.
3. **Interface**: as "Ações rápidas" de uma app a correr têm **dois botões**, Parar e Abrir `:<frontendPort>`. As outras
   portas continuam em `ports` (o Parar e a mensagem de confirmação usam-nas), mas não se oferecem para abrir.
4. **O Parar pede confirmação** com o `useConfirm()` da app (nunca o `Popconfirm`, por
   [[../skills/references/design/buttons-and-icons]]): "Parar a app?". Numa execução nossa, o diálogo diz que o `/stop`
   é escrito no terminal do `/run`. Numa app que já corria fora da app, diz quais portas têm os processos que vão ser
   terminados.

## Consequências

- Num projeto com frontend e backend, só se oferece o frontend, seja qual for a ordem das portas.
- Cada processo novo recebe um pedido `GET /` por porta. Um servidor que registe pedidos mostra-o no log.
- Um frontend que responda a `/` com um redirecionamento (por exemplo, para `/app`) não é reconhecido. Fica a porta
  mais baixa, que pode ser o backend. Se isso acontecer, aceitam-se também 3xx com `Location` relativo.
- Relaciona-se com [[0032-servidores-de-dev-orfaos]] (de onde vêm as portas).
