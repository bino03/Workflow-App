# Plano — 2026-11-23 ws-eventos-das-sessoes

**Estado**: concluído
**Âmbito escolhido**: tema Terminais, só o bullet "Estado das sessões em tempo real, por WebSocket de eventos" (o `lastAction` fica para outra sessão)
**Orçamento da sessão**: sem limite
**Modelo**: tarefa 1 `opus` (sessão em Sonnet: recomendado `/model` Opus antes de começar, ou retomar noutra sessão)

## Esclarecimentos já obtidos
- Âmbito e conteúdo do canal → um WS global por separador em `/api/terminals/events/ws`; mensagem `{type:'terminal', id, activity, agents}` aplicada com `replace()` sem novo GET
- Origem do evento → reutilizar o `fs.watch` do `DeployTrigger` (`backend/src/projectInfo/deployTrigger.ts`); o hook não muda (ADR 0031: nunca falha, nunca demora)
- Sondagem → fica como rede a 60 s e para religar; o `onReturn` de 5 s mantém-se (a confirmar)
- ADR: um por bullet; este substitui o "sem canal de eventos" do ADR 0031 e cita o 0004 (sessão + `Origin`)
- Reinício da 7400 (mata os terminais) só no fim, no momento que o dono disser
- Bullet 2 (`lastAction`): decidido ferramenta + alvo curto, nunca prompts/resultados/Bash; caminho guardado pelo hook; exige ADR que reveja os pontos 5 e 7 do 0031 — noutra sessão

## Ordem confirmada
1. [x] `opus` WS de eventos das sessões — concluída (2026-11-23)
   - 1a ADR novo (próximo número livre depois do 0037) + nota no 0031
   - 1b emissor + `events.gateway.ts` + `protocol.ts` + `app.ts` + testes (sem cookie, `Origin` alheio, mensagem por evento)
   - 1c `useTerminals`: WS, sondagem 60 s, backoff, reler lista ao religar
   - 1d `docs/api.md`, `docs/code-map.md`, verificação no browser (`scripts/verify/`), reinício da 7400 combinado

## Progresso
- 1a ✅ ADR 0038 + nota no 0031 + índice
- 1b ✅ `sessionStateWatcher.ts` (partilhado com o `DeployTrigger`), `terminalEvents.ts`, `events.gateway.ts`, `protocol.ts`, `app.ts`, `test/terminalEvents.test.ts` (em `PROCESS_TESTS`) — 643/643, lint limpo; o único erro de tipos é o pré-existente `test/auth.test.ts:40`

- 1c ✅ `useTerminals` (WS, sondagem 60 s, backoff 1→30 s, reler ao religar, 4401 não religa) + `TerminalEventMessage` no espelho; `tsc -b` e lint limpos
- 1d ✅ docs (api, code-map, commands, security, spec terminais); browser: `session-events.mjs` 13/13, `session-state-icons.mjs` 46/46, `terminal-agents.mjs` 37/37 (passo de 10 s mudado para `focus`)

## Próximo passo
Nenhum. A 7400 não estava a correr: o canal entra no próximo arranque dela (mata os terminais — o dono escolhe o momento).
