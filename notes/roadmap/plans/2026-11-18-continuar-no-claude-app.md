# Plano — 2026-11-18 continuar-no-claude-app

**Estado**: em curso
**Âmbito escolhido**: o item "Continuar no Claude app" (MVP), dividido em 3
**Orçamento da sessão**: sem limite
**Modelo**: tarefa 1 `opus` · 2 `sonnet` · 3 `opus` (sessão em Opus)

## Esclarecimentos já obtidos
- O feed vazio do spike: bug do script `backend/scripts/guided-rc-spike.ts:80` (`CLAUDE_CONFIG_DIR=` vazio → `projects` relativo). O `buildFeed` sobre o `.jsonl` da 4.ª corrida já mostra a mensagem do app e a resposta à pergunta. Faltam só as permissões aprovadas no app (`permissionDecision` na linha do tool_result, `source: user_temporary`).
- Retomar (backend reiniciou / terminal morreu) → limpa o `remote`; perguntas e permissões voltam à página.
- Esconder/Manter → no ficheiro de controlo (`display`), trocável depois ("Mostrar a conversa" / "Esconder").
- Permissões do app no feed → linha de permissão com a marca "no Claude app".
- Escondido → cabeçalho (estado, Permissões, Ver terminal, Cancelar) + cartão "A responder no Claude app — há um terminal a correr em fundo"; o painel final aparece como sempre.
- Por omissão: o estado mantém o real (`working`/`needs-you`/`waiting-text`) + `remote: true` na vista; só `create`; `GUIDED_005` = já está no app; fora de `waiting-text` → `GUIDED_004`; o seletor Perguntar/Automático fica; `SavedTerminal.remoteControl` fica `false`; desligar o remote fica fora (ADR 0033).

## Ordem confirmada
1. [x] `opus` Backend (controlo, rota, hook, Retomar, feed, claudeArgs, testes, docs) — concluída (614/614)
2. [x] `sonnet` Frontend (botão, escolha, cartão, estado) + browser numa instância descartável — concluída (guided-claude-app.mjs 28/28)
3. [ ] `opus` Pôr na 7400 + verificação real no Claude app, com o dono — em curso (2026-11-23: código já com push; o dono autorizou o rebuild/reinício da 7400 por mim)

## Próximo passo
2026-12-01 (fim da sessão): **o dono pôs este plano em pausa** ("ignora o que íamos fazer no to-do") para tratar das skills e do frontend; a verificação continua por fazer. A 7400 arrancada pelo `/run` dessa sessão **não conta como estando de pé**: ao retomar, confirmar o health e, se preciso, `/run` outra vez. O resto do passo mantém-se como abaixo.
2026-12-01: retomado pelo `/implement-todo`. A 7400 estava em baixo e não havia nenhum `guided-control` novo desde 27/10 (a verificação nunca chegou a ser feita). Arrancada outra vez pelo `/run` desta sessão (`npm run dev`, backend + frontend, código em `46fe113`; health 200 nas três). À espera de o dono fazer a criação real.
2026-11-30: retomado pelo `/implement-todo`. A 7400 está agora em `npm run dev` (arrancada pelo `/run` desta sessão, código em `798820d`, que inclui `f02d331`; health 200). Fica à espera de o dono fazer a criação real; depois o Claude lê `~/.workflow-app/guided-control/<id>.json`, o `.jsonl` e o feed.
2026-11-28: a 7400 voltou a arrancar com o build de `f02d331` (`npm start` numa janela própria, health 200). Retomado pelo `/implement-todo`: o dono faz a verificação e o Claude lê o `.jsonl`, o `guided-control/<id>.json` e o feed.
Tarefa 3, com o dono: (commit + push já feitos) reiniciar o backend da 7400 (mata os terminais — o dono escolhe o momento), uma criação real → Continuar no Claude app → pergunta, permissão aprovada **e uma recusada** no app → ver o feed (Manter aberto) e o aviso (Esconder aqui). Confirmar o formato da recusa no `.jsonl` (`permissionDecision.decision: reject`?).
