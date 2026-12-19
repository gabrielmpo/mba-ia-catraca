# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups). O MVP segue o brief em `docs/PRD.md` (regras R01–R13) e foi construído por features F01–F06, com spec, plano, contrato e avaliação independente em cada uma.

A porta de entrada do repositório é [AGENTS.md](AGENTS.md).

## Como rodar

### Pré-requisitos

- Linux ou macOS (no Windows, use WSL)
- Docker Engine + Docker Compose v2
- Git
- Node.js 22 LTS (gates, typecheck, lint e testes no host)

### Comandos

```bash
./scripts/up.sh      # build, sobe db + app, aplica migrações e seed
./scripts/down.sh    # derruba containers do projeto; a porta 3000 deixa de responder
./scripts/gates.sh   # typecheck, lint e testes automatizados
```

Subir de novo depois de derrubar funciona sem passo extra; a seed é idempotente.

## Endereços

`$WEB` = `$API` = `http://localhost:3000`.

| O quê | Endereço |
| --- | --- |
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas `/api/partner/...`) |
| Health | http://localhost:3000/health |
| Gestão do evento | `/organizer/events/:id` |

## Credenciais da seed

| Papel | E-mail | Senha |
| --- | --- | --- |
| Organizador A | `organizador.a@catraca.local` | `catraca123` |
| Organizador B | `organizador.b@catraca.local` | `catraca123` |
| Participante | `participante@catraca.local` | `catraca123` |
| Parceiro (`X-Api-Key`) | `catraca-partner-key-dev` | — |

O gateway é simulado (sem chave real): final `0001` aprova em 2–5 s, `0002` recusa em 2–5 s, `0003` aprova em 30–40 s, `0004` recusa em 30–40 s, qualquer outro final de 16 dígitos recusa em 2–5 s.

## Mapa dos artefatos

| Artefato | Caminho |
| --- | --- |
| PRD | [docs/PRD.md](docs/PRD.md) |
| F01 | [docs/features/F01-auth-foundation/](docs/features/F01-auth-foundation/) |
| F02 | [docs/features/F02-events-showcase/](docs/features/F02-events-showcase/) |
| F03 | [docs/features/F03-purchases-gateway/](docs/features/F03-purchases-gateway/) |
| F04 | [docs/features/F04-checkin/](docs/features/F04-checkin/) |
| F05 | [docs/features/F05-cancellation/](docs/features/F05-cancellation/) |
| F06 | [docs/features/F06-dashboard/](docs/features/F06-dashboard/) |
| Estado do projeto | [state.json](state.json) |
| Porta de entrada | [AGENTS.md](AGENTS.md) ([CLAUDE.md](CLAUDE.md) aponta para ele) |
| Harness | `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh` |

Cada pasta de feature contém `spec.md`, `plan.md`, `contract.md` e o relatório de avaliação imutável `eval-01.md`.

### Waves, PRs e relatórios

| Wave | Features | PR | Relatório de avaliação |
| --- | --- | --- | --- |
| 0 | PRD, specs, contratos, harness | [#1](https://github.com/gabrielmpo/mba-ia-catraca/pull/1) | — |
| 1 | F01 | [#2](https://github.com/gabrielmpo/mba-ia-catraca/pull/2) | [docs/features/F01-auth-foundation/eval-01.md](docs/features/F01-auth-foundation/eval-01.md) |
| 2 | F02 | [#3](https://github.com/gabrielmpo/mba-ia-catraca/pull/3) | [docs/features/F02-events-showcase/eval-01.md](docs/features/F02-events-showcase/eval-01.md) |
| 3 | F03 | [#4](https://github.com/gabrielmpo/mba-ia-catraca/pull/4) | [docs/features/F03-purchases-gateway/eval-01.md](docs/features/F03-purchases-gateway/eval-01.md) |
| 4 (paralela) | F04 ∥ F05 | [#5](https://github.com/gabrielmpo/mba-ia-catraca/pull/5) · [#6](https://github.com/gabrielmpo/mba-ia-catraca/pull/6) | [docs/features/F04-checkin/eval-01.md](docs/features/F04-checkin/eval-01.md) · [docs/features/F05-cancellation/eval-01.md](docs/features/F05-cancellation/eval-01.md) |
| 5 | F06 | [#7](https://github.com/gabrielmpo/mba-ia-catraca/pull/7) | [docs/features/F06-dashboard/eval-01.md](docs/features/F06-dashboard/eval-01.md) |

### PRs da wave paralela

A Wave 4 (F04 ∥ F05) foi implementada em paralelo, cada feature na própria branch, e integrada por PR:

| Feature | PR | Branch |
| --- | --- | --- |
| F04 Check-in | [#5](https://github.com/gabrielmpo/mba-ia-catraca/pull/5) | `feat/f04-checkin` |
| F05 Cancelamento | [#6](https://github.com/gabrielmpo/mba-ia-catraca/pull/6) | `feat/f05-cancellation` |

O primeiro commit de cada PR da Wave 4 é anterior ao último commit do outro. Os relatórios `eval-01.md` não são editados depois do commit que os criou.

## Decisões arquiteturais

- **Stack:** Node.js 22 + TypeScript + Express + EJS + PostgreSQL 16, em Docker Compose. Um processo serve vitrine, área do organizador e API. HTML no servidor evita um frontend separado. Postgres oferece transação e lock de linha para a lotação.
- **R07 sob concorrência:** toda compra abre transação, faz `SELECT ... FOR UPDATE` na linha do evento, conta `pending` + `confirmed` e só então insere. Edição de lotação e cancelamento usam o mesmo lock. A prova é a rajada de 30 compras simultâneas em evento de capacidade 5 (exatamente 5× `202` e 25× `409`), repetida em eventos novos.
- **Gateway assíncrono:** a compra grava `gateway_outcome` e `gateway_due_at` e responde `pending` na hora. Um resolvedor promove tickets vencidos com `UPDATE ... WHERE status = 'pending'`. Cancelamento tira os `pending` na mesma transação; resposta tardia não altera `cancelled` nem `refunded`. `GATEWAY_DELAY_SCALE` acelera só os testes; o `compose up` padrão usa os atrasos do brief.
- **Processo SDD e avaliação isolada:** cada feature nasce de spec, plano e contrato; a implementação ocorre em branch própria; a avaliação é feita contra o `contract.md` em contexto separado de quem implementou. Cada avaliação grava um relatório novo, com data, commit, ferramenta, modelo e veredito por item com evidência, e esse arquivo não é editado depois. `state.json` guarda o caminho do relatório mais recente.
