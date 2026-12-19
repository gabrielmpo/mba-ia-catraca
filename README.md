# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups). O MVP é especificado em `docs/PRD.md` e construído por features F01–F06.

Agentes começam por [AGENTS.md](AGENTS.md).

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

| O quê | Endereço |
| --- | --- |
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas `/api/partner/...`) |
| Health | http://localhost:3000/health |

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
| Porta de entrada dos agentes | [AGENTS.md](AGENTS.md) ([CLAUDE.md](CLAUDE.md) aponta para ele) |
| Harness | `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh` |

Cada pasta de feature contém `spec.md`, `plan.md` e `contract.md`. Relatórios de avaliação entram em `reports/` quando a feature for avaliada.

### PRs da wave paralela

A Wave 4 (F04 ∥ F05) será implementada em paralelo. Preencher após os PRs:

| Feature | PR | Branch |
| --- | --- | --- |
| F04 Check-in | _a preencher_ | _a preencher_ |
| F05 Cancelamento | _a preencher_ | _a preencher_ |

## Decisões arquiteturais

- **Stack:** Node.js 22 + TypeScript + Express + EJS + PostgreSQL 16, em Docker Compose. Um processo serve vitrine, área do organizador e API. HTML no servidor evita um frontend separado. Postgres oferece transação e lock de linha para a lotação.
- **R07 sob concorrência:** toda compra abre transação, faz `SELECT ... FOR UPDATE` na linha do evento, conta `pending` + `confirmed` e só então insere. Edição de lotação e cancelamento usam o mesmo lock. A prova é a rajada de 30 compras simultâneas em evento de capacidade 5 (exatamente 5× `202` e 25× `409`), repetida em eventos novos.
- **Gateway assíncrono:** a compra grava `gateway_outcome` e `gateway_due_at` e responde `pending` na hora. Um resolvedor promove tickets vencidos com `UPDATE ... WHERE status = 'pending'`. Cancelamento tira os `pending` na mesma transação; resposta tardia não altera `cancelled` nem `refunded`. `GATEWAY_DELAY_SCALE` acelera só os testes; o `compose up` padrão usa os atrasos do brief.
- **Avaliação isolada:** quem implementa não avalia. Um agente de contexto separado executa o `contract.md`, grava um relatório novo (data, commit, ferramenta, modelo, veredito por item com evidência) e esse arquivo não é editado depois. `state.json` guarda o caminho do relatório mais recente.
