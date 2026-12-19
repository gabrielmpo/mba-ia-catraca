# AGENTS.md — porta de entrada dos agentes (Catraca)

Produto: venda de ingressos para eventos pequenos. Brief e critérios: `docs/PRD.md` (regras R01–R13).
Stack: Node.js 22 LTS + TypeScript + Express + EJS + PostgreSQL 16, tudo em Docker Compose.

Qualquer agente (implementador, avaliador, corretor) lê este arquivo primeiro. `CLAUDE.md` aponta para cá.

## Comandos

A partir da raiz. Pré-requisitos: Docker Compose v2, Git e Node.js 22.

| Ação | Comando |
| --- | --- |
| Subir (build, migração, seed) | `./scripts/up.sh` → http://localhost:3000 |
| Derrubar | `./scripts/down.sh` |
| Gates (typecheck, lint, testes) | `./scripts/gates.sh` |
| Typecheck | `npx tsc --noEmit` |
| Lint | `npm run lint` |
| Testes | `npm test` |

Variáveis opcionais: `WEB_PORT` (padrão 3000), `COMPOSE_PROJECT_NAME` (stacks paralelos em worktrees), `GATEWAY_DELAY_SCALE` (padrão `1` = atrasos do brief; só testes reduzem).

## Endereços e seed

- `$WEB` = `$API` = `http://localhost:3000`
- Organizador A: `organizador.a@catraca.local` / `catraca123`
- Organizador B: `organizador.b@catraca.local` / `catraca123`
- Participante: `participante@catraca.local` / `catraca123`
- Parceiro: `X-Api-Key: catraca-partner-key-dev`

Gateway sempre simulado. Nenhuma chave de pagamento real.

## Regras do projeto

1. Spec antes de código. Cada feature tem `spec.md`, `plan.md` e `contract.md` em `docs/features/<ID>-<slug>/`. Mudança de comportamento atualiza PRD/spec/contrato no mesmo trabalho.
2. Contrato fixo da API de parceiros: campos, status HTTP e códigos de erro não mudam.
3. R05 tem uma definição (`src/lib/seats.ts`). R07: compra em transação com `SELECT ... FOR UPDATE` na linha de `events`. Não reimplementar vagas nem o lock.
4. Resposta tardia do gateway só altera ticket `pending` (`UPDATE ... WHERE status = 'pending'`).
5. Área `/organizer`: `requireRole('organizer')` + evento do dono. Evento alheio não revela nome, números nem ingressos (R13).
6. Quem implementa não avalia. Avaliação em agente de contexto separado, contra o `contract.md`. Relatório novo em `docs/features/<ID>-<slug>/eval-NN.md`; relatórios não são editados depois de commitados.
7. Feature só está concluída com `state.json` atualizado e `latestEvaluationReport` apontando para relatório aprovado.
8. Documentação em pt-BR; código, identificadores e comentários em en-US.
9. Wave 4 (F04 ∥ F05) usa branch e worktree próprios, em paralelo, integrados por PR.
10. Não declare a feature pronta só porque os testes locais passaram.

## Git e commits

- Autor e committer: `gabrielmpo <109106981+gabrielmpo@users.noreply.github.com>`.
- Conventional Commits em português, por exemplo: `docs: define PRD, specs e contratos do projeto Catraca`, `feat: implementa autenticação e seed da F01`.
- Sem trailer `Co-authored-by`. Sem menção a bots ou ferramentas de IA na mensagem.
- Branch de feature: `feat/f0x-<slug>`. Wave 0: `chore/wave-0-foundation`.

## Isolamento da avaliação

- O avaliador recebe o repositório e o contrato; não recebe o raciocínio do implementador.
- Cada avaliação gera um arquivo novo `docs/features/<ID>-<slug>/eval-NN.md` com data, commit, ferramenta, modelo e veredito por item com evidência.
- Item reprovado volta para correção e para uma nova avaliação.
- Critérios `[main]` (encontro F04×F05 e painel) são reexecutados na `main` depois do merge.

## Mapa dos artefatos

| Artefato | Caminho |
| --- | --- |
| PRD | `docs/PRD.md` |
| F01 | `docs/features/F01-auth-foundation/` |
| F02 | `docs/features/F02-events-showcase/` |
| F03 | `docs/features/F03-purchases-gateway/` |
| F04 | `docs/features/F04-checkin/` |
| F05 | `docs/features/F05-cancellation/` |
| F06 | `docs/features/F06-dashboard/` |
| Estado | `state.json` |
| Harness | `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `compose.yaml`, `Dockerfile` |
| Código | `src/`, `migrations/`, `views/` |
| Testes | `tests/` |

## Waves

1. F01 → 2. F02 → 3. F03 → 4. **F04 ∥ F05** → 5. F06.
