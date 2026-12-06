---
tags: [adr]
status: aceite
data: 2026-12-06
---

# 0048 — Novo projeto: uma pergunta de cada vez

**Data**: 2026-12-06 · **Estado**: `aceite` · **Decidido com**: o dono, a partir de quatro direções num canvas do
claude.ai (Folha em branco, Percurso, Brief vivo, Uma pergunta de cada vez). Escolheu a D.

Muda a forma do ecrã da spec [[../features/novo-projeto-guiado]] (§4.4) e o nome da sessão no Claude app do
[[0033-continuar-no-claude-app]]. O comportamento, as rotas e os estados da sessão guiada ([[0020-sessoes-guiadas]])
ficam iguais.

## Contexto

O Novo projeto era um formulário com uma caixa de texto e uma explicação do mecanismo ("O `/create` do Workflow faz a
entrevista…"). Depois de começar, mostrava a conversa inteira numa coluna, com o cartão do estado no fundo. O dono
queria o ecrã "o mais clean possível", com animações, e sem referências ao `/create`: é dali que vem, mas a pessoa
não precisa de o saber.

## Decisão

1. **Começar**: "01 →", "Conta-me a ideia.", e um campo em letra grande sobre uma linha que acende ao escrever.
   - Depois vem uma frase com o que ajuda dizer e acaba em "O resto, pergunto eu."
   - O botão Começar é grande; **Ctrl+Enter** também começa.
   - Nenhuma menção ao `/create` nem ao Workflow.
2. **A conversa** (`components/guided/FocusConversation.tsx`, só do Novo projeto). Ao centro fica só o que precisa do
   dono agora:
   - uma barra de progresso (avança 10% por pergunta respondida e não chega ao fim antes de acabar);
   - o que o Claude acabou de dizer;
   - o cartão do estado.
   - **Pergunta** (`QuestionCard variant="focus"`):
     - Vem em letra grande, numerada a seguir às já respondidas ("03 · Papéis").
     - Cada opção tem a sua tecla. **1–9 escolhem** (a última é o "Outro") e **Enter responde**.
     - As teclas só valem com uma pergunta, fora de campos de texto e sem modal aberto. Escrever no "Outro" nunca
       escolhe nada.
   - Permissão, resposta em texto, "precisa de ti" e o Claude app: os mesmos cartões de antes.
3. **Linha do tempo** à direita, no lugar do índice das mensagens:
   - Tem um passo por mensagem do dono: o pedido, cada pergunta respondida (tema e escolha) e cada texto.
   - Acaba no passo em curso.
   - Um clique num passo abre a conversa toda e leva até ele. **Ver a conversa toda / Só o que importa agora** troca
     entre as duas vistas.
4. **Fim**: "✓ PRONTO" com um visto que se desenha, o nome do projeto em letra grande, o caminho, o resumo, as
   decisões em aberto, o próximo passo, **Abrir projeto** e **Fechar**.
5. **Animações**, em `index.css` e só por CSS:
   - entrar da direita (`wfa-focus-in`) e subir (`wfa-focus-up`);
   - opções em cascata;
   - um ponto a respirar enquanto o Claude trabalha (`wfa-breathe`);
   - a barra a avançar e o visto a desenhar-se (`wfa-draw`).
   - Com `prefers-reduced-motion` caem a zero, como o resto da app.
6. **Nome no Claude app**: `/remote-control Novo projeto`, sem o "· create". `remoteControlLine` passa a usar só o
   label do propósito.
7. A Upwork continua com `GuidedConversation` (feed inteiro e índice).

## Consequências

- O índice das mensagens deixa de existir no Novo projeto; a linha do tempo faz esse papel. O cenário
  `guided-index.mjs` verifica a linha do tempo nesse ecrã.
- A conversa inteira continua a um clique. Nada do que o ecrã fazia se perdeu: modo das permissões, Ver terminal,
  Continuar no Claude app, Cancelar, Retomar, Abrir projeto e Fechar.
- Cenário novo: `scripts/verify/new-project-focus.mjs` (33 verificações, com capturas).

## Alternativas

- **A · Folha em branco**: um campo ao centro com pílulas de sugestão, e a conversa em coluna, como um chat.
- **B · Percurso**: três passos à esquerda (Descrever, Conversa, Pronto).
- **C · Brief vivo**: as decisões acumuladas à esquerda e a conversa à direita.
- O dono preferiu a D, que tem menos coisas no ecrã de cada vez.
