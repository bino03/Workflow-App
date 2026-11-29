# Testes e verificação — quando é que está "feito"

**When to use**: antes de dar uma tarefa por concluída; ao desenhar a estratégia de testes de um
projeto novo.

---

## A regra

**Uma tarefa só está feita depois de testada a sério.** Compilar, o type-check e o lint não são
teste. O orçamento apertado de uma sessão reduz **quantas** tarefas se fazem, nunca o rigor de
cada uma.

| Camada | "Testado" significa |
|---|---|
| Backend | Testes relevantes a passar + o endpoint chamado de verdade (curl/HTTP) |
| Frontend | O fluxo real feito no browser, não inspeção do código |
| Migração | A app arrancou e aplicou-a numa BD que não é produção |
| Permissões | A API devolve 403 com a role errada — não "o botão não aparece" |

## Verificação no browser

- **Provar por DOM + rede, não por screenshot.** Um screenshot diz o que parece; ler o DOM e
  chamar a API com a sessão da página diz o que **é**. Os dois têm de concordar — quando não
  concordam, o bug é quase sempre a lista que não recarrega.
- **Escrever na BD só dentro de dados de teste marcados** (uma entidade `is_test`, criada para a
  verificação e apagada no fim, pela ordem certa das FKs). Leitura de dados reais é livre.
- **Nunca alterar nem apagar o que já existe**, mesmo o que parece lixo de teste ("teste", "asdf") e
  mesmo numa BD de ensaio, porque pode ser de outra pessoa. Só se criam registos novos e isolados.
  Anota-se o ID de cada um e no fim apagam-se **só esses**. O que só se consegue mostrar editando dados
  existentes fica por mostrar. Já aconteceu: para os ecrãs ficarem apresentáveis, apagaram-se os dados
  de teste antigos de uma conta e renomearam-se registos de outra. Houve autorização, mas ninguém sabia
  de quem eram.
- **Quando a sessão não consegue abrir o browser**, a verificação **adia-se, não se dispensa**:
  regista-se em `notes/verificacao-browser-pendente.md` e marca-se "não verificado no browser" no
  plano e no work log. Uma passagem em lote depois é mais barata do que uma ida por feature.
- Um 🔴 encontrado numa passagem vai para o ToDo — não se corrige a meio, senão a passagem nunca
  acaba.

## Estratégia de testes de um projeto

Decidir no início, e escrever em `docs/commands.md`, **que testes ligam a quê**:

| Grupo | Liga à BD? | Corre por omissão? |
|---|---|---|
| Unitários puros | Não | Sim |
| Com mocks (services, controllers) | Não | Sim |
| Contexto completo / integração | **Sim** — a BD configurada | **Não**, se a BD configurada puder ser a real. Excluir e correr só com intenção |
| Probes contra ficheiros reais | Não | Skipped sem parâmetro |

Sem testcontainers nem BD de teste isolada, **ninguém testa SQL nem mapeamentos**: as migrações
só se provam ao arrancar. Isso tem de estar escrito, para não se assumir cobertura que não existe.

## Type-check que não verifica nada

Confirmar que o comando de type-check **analisa ficheiros de facto**. Num projeto com
`tsconfig` só de referências, `tsc --noEmit` sai com 0 erros e 0 ficheiros — parece limpo e não
é; o comando real era `tsc -b`, e um import partido chegou ao ramo principal por causa disso.
Se o build já falha com erros pré-existentes, registar o número e comparar antes/depois.
## Um código de saída escondido

`npm test | grep … && git commit` faz o commit **com os testes a falhar**: o código de saída é o do `grep`,
não o dos testes. Dois commits entraram assim com lint e testes vermelhos. Correr a verificação sozinha,
ou com `set -o pipefail`, antes do commit.

## Testes que falham "às vezes"

Uma falha que só aparece com a máquina carregada **reproduz-se carregando a CPU**, não esperando que
volte: N processos em ciclo ocupado (`node -e "const e=Date.now()+60e3; while(Date.now()<e){}"`) durante a
corrida. Com 6 de 8 núcleos ocupados, uma falha que aparecia de vez em quando voltou à primeira — e serviu
para provar a correção antes e depois, em vez de contar corridas com sorte. Testes que lançam processos
reais ficam num grupo à parte, com menos paralelismo.


## Relacionado

[[code-best-practices]] · `verify-in-browser` (não incluída) · [[../skills/process/skill-implement-todo]]
