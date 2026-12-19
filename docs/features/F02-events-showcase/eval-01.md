# Avaliação independente — F02 Gestão de Eventos, Vitrine Pública e Listagem de Parceiros

- **Data e hora (Brasília, UTC-3):** 2026-12-19 09:53:18 -03
- **Ferramenta:** Grok Build, Cloud Agent em VM Linux (Ubuntu 24.04), Docker Engine 29.1.3 e Docker Compose 2.40.3
- **Modelo:** Grok 4.7
- **Papel:** avaliador independente; esta sessão não implementou a F02
- **Branch:** `feat/f02-events-showcase`
- **Commit avaliado:** `7e8c926b70dc99bca54a252e3fb704fcded8540b`
- **HEAD conferido com:** `git rev-parse HEAD` → `7e8c926b70dc99bca54a252e3fb704fcded8540b`
- **Veredito final:** `APROVADO`

Este relatório cobre o `contract.md` da F02 (F02-C01 a F02-C12), os critérios F02-AC1 a F02-AC8 do PRD, os edge cases da spec e as verificações pedidas nesta rodada (rascunho, publicação, edição, isolamento R13, vitrine, `GET /events/:id` e API de parceiros).

## 1. Preparação

```bash
git fetch origin && git checkout -B feat/f02-events-showcase origin/feat/f02-events-showcase
git rev-parse HEAD
```

Resultado: `7e8c926b70dc99bca54a252e3fb704fcded8540b`. Árvore limpa no início da avaliação.

Documentos lidos: `AGENTS.md`, `docs/PRD.md`, `docs/features/F02-events-showcase/spec.md`, `plan.md`, `contract.md` e `state.json`.

O Docker não estava instalado na VM desta avaliação. Foi instalado Docker Engine + Compose v2 apenas para executar o harness; nenhum arquivo de aplicação, teste, script ou spec foi alterado durante a verificação.

`$WEB` = `$API` = `http://localhost:3000`. `$KEY` = `catraca-partner-key-dev`.

## 2. Comandos de harness

### 2.1 Primeira tentativa de subida — ambiente

Estado inicial: nenhum container em execução (`docker ps` vazio).

```bash
./scripts/up.sh
```

- Exit code: `1`
- Compose: `container mba-ia-catraca-app-1 is unhealthy`
- `GET /health`: `curl: (56) Recv failure: Connection reset by peer`

Causa observada nesta VM, fora do código da F02: o daemon Docker gravou regras em `iptables-nft`, enquanto o filtro efetivo de `FORWARD` permaneceu em `iptables-legacy` com política `DROP`. Os containers `app` e `db` não se alcançavam (`ping` 100% perda; TCP 5432 em `SYN_SENT`). O processo Node ficou em `waitForDatabase` até o timeout. Depois de `iptables-legacy -P FORWARD ACCEPT`, o app passou a responder `{"status":"ok"}`. A sequência oficial abaixo foi reexecutada após essa correção de ambiente.

### 2.2 Primeira subida oficial — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Saída final: `Catraca no ar: http://localhost:3000  (API de parceiros no mesmo endereço)`
- Containers: `mba-ia-catraca-db-1` healthy, `mba-ia-catraca-app-1` healthy
- `GET /health` após a primeira subida: HTTP `200`, corpo `{"status":"ok"}`
- Seed: `organizador.a@catraca.local`, `organizador.b@catraca.local` e `participante@catraca.local` com `COUNT(*) = 1`; consulta `HAVING COUNT(*) > 1` devolveu 0 linhas

Observação de ambiente (não bloqueante): o Compose emitiu `Docker Compose is configured to build using Bake, but buildx isn't installed`. O build e a subida concluíram mesmo assim.

### 2.3 Derrubada — `./scripts/down.sh`

```bash
./scripts/down.sh
```

- Exit code: `0`
- Saída: `Catraca derrubada.`
- `curl --max-time 3 http://localhost:3000/health` → `curl: (7) Failed to connect to localhost port 3000` (`curl_exit=7`, `http_code=000`)
- `docker ps` e `docker ps -a`: nenhum container
- `docker compose ps -a`: nenhum serviço

### 2.4 Segunda subida — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Volume `mba-ia-catraca_catraca_pg` reutilizado (o `down.sh` preserva o volume, conforme o próprio script)
- Containers novamente healthy
- `GET /health`: HTTP `200`, corpo `{"status":"ok"}`
- Seed após o restart: as três contas continuaram com `COUNT(*) = 1`; nenhum e-mail duplicado
- Login posterior do Organizador A: `POST /login` → `302`, `Location: /organizer`

A sequência `up.sh` → `down.sh` → `up.sh` foi idempotente: a segunda subida não exigiu passo extra e a seed continuou utilizável.

### 2.5 Gates — `./scripts/gates.sh`

```bash
./scripts/gates.sh
echo "GATES_EXIT=$?"
```

- Exit code: `0`
- `npx tsc --noEmit` concluiu em silêncio (sucesso); conferência independente posterior: `TSC_EXIT=0`
- Lint: `eslint .` sem erros
- Testes: `Test Files  4 passed (4)` / `Tests  43 passed (43)`
- Linha final: `GATES OK`

Trecho observado:

```
> catraca@0.1.0 lint
> eslint .

> catraca@0.1.0 test
> vitest run

 RUN  v5.1.2 /agent/repos/mba-ia-catraca

 Test Files  4 passed (4)
      Tests  43 passed (43)
   Start at  12:51:24
   Duration  4.31s (tests 87%, import 8%, transform 4%)

GATES OK
GATES_EXIT=0
```

## 3. Checklist do contrato

As verificações abaixo foram feitas contra o servidor vivo em `http://localhost:3000`, com login da seed e SQL no PostgreSQL do Compose. F03 ainda não existe nesta wave; os ingressos de F02-C07 e F02-C08 foram inseridos via SQL, conforme o contrato.

| ID | Critério | Status | Evidência |
| --- | --- | --- | --- |
| F02-C01 | Como A, criar evento com data no mês seguinte, lotação 2, R$ 100,00, sem publicar | PASS | `POST /organizer/events/new` com `startsAt=2027-01-15T20:00`, `capacity=2`, `price=100,00` → `302`, `Location: /organizer/events/evt_xbvt2188`. SQL: `organizer_id=usr_orga0001`, `status=draft`, `capacity=2`, `price_cents=10000`, `starts_at=2027-01-15 23:00:00+00`. `GET /organizer/events/evt_xbvt2188` → `200`, HTML com `Rascunho` e `EVAL F02 Show C01`. |
| F02-C02 | Como A, criar evento com data de ontem | PASS | `POST /organizer/events/new` com `startsAt=2026-12-18T09:52` → `400`. HTML contém `data-testid="form-error"` e `A data do evento precisa estar no futuro.` `SELECT COUNT(*) FROM events WHERE name = 'EVAL F02 Past Create'` → `0`. |
| F02-C03 | Como A, editar evento válido para data de ontem | PASS | Evento `evt_zr05nyiw` criado com data futura. `POST /organizer/events/evt_zr05nyiw/edit` com data de ontem → `400`, `data-testid="form-error"`, `A data do evento precisa estar no futuro.` `starts_at` permaneceu `2027-01-15 23:00:00+00`. |
| F02-C04 | Deslogado, `GET /` e `GET /api/partner/events` com chave válida | PASS | Com `evt_xbvt2188` ainda `draft`: `GET /` → `200`, HTML sem o nome e sem o id. `GET /events/evt_xbvt2188` → `404`, corpo sem `EVAL F02 Show C01`. `GET /api/partner/events` com `X-Api-Key` → `200`, corpo `[]`. |
| F02-C05 | Publicar o evento de F02-C01 | PASS | `POST /organizer/events/evt_xbvt2188/publish` → `302`. SQL `status=published`. `GET /` → `200` com `EVAL F02 Show C01` e `Vagas disponíveis:`. `GET /events/evt_xbvt2188` → `200`. API: `{"id":"evt_xbvt2188","name":"EVAL F02 Show C01","startsAt":"2027-01-15T20:00:00-03:00","priceCents":10000,"availableSeats":2}`. |
| F02-C06 | Tentar lotação 0 ou preço 0 | PASS | Criação com `capacity=0`, `capacity=-1`, `price=0`, `price=0,00` e `price=-10` → `400` com `data-testid="form-error"`; nenhum desses nomes foi persistido. Edição do rascunho C01 para lotação 0 → `400`, capacidade permaneceu `2`. Edição para preço 0 → `400`, `price_cents` permaneceu `10000`. |
| F02-C07 | Com ocupadas = 2, reduzir lotação para 1; aumentar para 3 | PASS | Inseridos `tkt_evalf021` (`pending`) e `tkt_evalf022` (`confirmed`). Ocupadas = `2`; API `availableSeats=0`. `POST .../edit` com `capacity=1` → `400`, `A lotação não pode ser menor que as vagas já ocupadas.`; SQL `capacity=2`. Edição para `capacity=3` → `302`; SQL `capacity=3`; API `availableSeats=1`. Ingresso `declined` extra não alterou `availableSeats`. Redução até a ocupação (`capacity=2`) foi aceita e a API passou a `availableSeats=0`. |
| F02-C08 | Alterar preço do evento | PASS | Antes: tickets `price_cents_paid=10000`. `POST .../edit` com `price=150,00` → `302`. SQL `events.price_cents=15000`. Tickets permaneceram `10000` (`tkt_evalf021`, `tkt_evalf022`, `tkt_evalf023`). API `priceCents=15000`. Vitrine passou a exibir o preço novo. |
| F02-C09 | Abrir `/organizer/events/:id` do evento de A | PASS | `GET /organizer/events/evt_xbvt2188` → `200`. HTML com `Gestão do evento`, formulário `POST /organizer/events/evt_xbvt2188/edit` (`Editar evento`) e, no rascunho, `POST /organizer/events/evt_xbvt2188/publish` (`Publicar evento`). |
| F02-C10 | Como B, listar eventos e abrir o URL de gestão do evento de A | PASS | `GET /organizer/events` como B → `200`, HTML sem nome, id ou local de A. `GET /organizer/events/evt_xbvt2188` como B → `404`, página `Página não encontrada`, sem nome, números ou ingressos. `POST .../edit` e `POST .../publish` como B → `404`; SQL permaneceu `EVAL F02 Show C01\|2\|10000\|draft`. Visitante nas mesmas rotas → `302` `Location: /login`. Participante → `403` `Acesso negado`, sem dados do evento. |
| F02-C11 | `GET /api/partner/events` sem header e com chave errada | PASS | Sem header → `401` `{"error":"unauthorized"}`. `X-Api-Key: wrong-key` → `401` `{"error":"unauthorized"}`. Header vazio → `401` `{"error":"unauthorized"}`. |
| F02-C12 | Corpo de `GET /api/partner/events` com chave válida | PASS | Com chave válida → `200`. Corpo: array de objetos exatamente com `{ id, name, startsAt, priceCents, availableSeats }`. `startsAt` no formato `2027-01-15T20:00:00-03:00`. Quantidade de itens igual ao número de eventos `published`. Rascunhos e cancelados ausentes. |

## 4. Verificações adicionais desta rodada

### 4.1 Login da seed e área de eventos (X01)

- Organizador A: `POST /login` → `302` `Location: /organizer`; `GET /organizer/events` → `200` com `Meus eventos`.
- Organizador B autenticou e abriu a própria lista.
- Visitante em `/organizer/events`, `/organizer/events/:id`, `/edit` e `/publish` → `302` `/login`.
- Participante nas mesmas rotas → `403`.

### 4.2 Edge cases da spec

| Caso | Resultado |
| --- | --- |
| `startsAt` igual ao minuto corrente (`2026-12-19T09:52`) | `400`, `data-testid="form-error"`, nenhum evento `EVAL F02 Now Create` |
| Publicar evento já publicado | segundo `POST .../publish` → `302`; `status` permaneceu `published` |
| Editar evento publicado (nome/local) | `302`; vitrine passou a mostrar `EVAL F02 Show C01 Editado` |
| Editar evento publicado para data de ontem | `400`; `starts_at` inalterado |
| Evento cancelado via SQL (`evt_zr05nyiw` e `evt_pbpan291`) | some de `/`, `/events/:id` (`404`) e da API; gestão recusa edição e publicação (`400`) |
| Evento cancelado com lotação 5 e 0 ocupadas | página de gestão: `Vagas disponíveis = 0` (R05) |
| Lotação `1.5` | `400`; nenhum evento `EVAL F02 Cap Float` |
| Preço `100.00` | rascunho `evt_27eoidma` com `price_cents=10000` |
| Nome vazio | `400`, `Preencha nome, data, local, lotação e preço.` |
| `GET /organizer/events/new` como A | `200` com campos `name`, `startsAt`, `location`, `capacity`, `price` |
| Lista do dono | A vê o próprio evento e o link `/organizer/events/evt_xbvt2188`; B não vê |

### 4.3 Isolamento R13 depois da publicação

Depois de publicar e renomear o evento de A, `GET /organizer/events/evt_xbvt2188` como B continuou `404`, sem `EVAL F02 Show C01`, `EVAL F02 Show C01 Editado`, `Bar Avaliacao F02`, `EVALF021` ou `tkt_evalf021`.

### 4.4 API de parceiros

| Pedido | Status | Corpo |
| --- | --- | --- |
| `GET /api/partner/events` sem chave | `401` | `{"error":"unauthorized"}` |
| `GET /api/partner/events` com `X-Api-Key: wrong-key` | `401` | `{"error":"unauthorized"}` |
| `GET /api/partner/events` com `X-Api-Key: catraca-partner-key-dev` (só rascunho) | `200` | `[]` |
| mesma rota após publicar C01 | `200` | array com `priceCents` 10000 e `availableSeats` 2 |
| mesma rota após 2 ocupadas e lotação 3 | `200` | `availableSeats` 1 |
| mesma rota após mudança de preço | `200` | `priceCents` 15000 |

## 5. Mapeamento PRD

| Critério PRD | Itens | Status |
| --- | --- | --- |
| F02-AC1 | F02-C01, F02-C02, F02-C03, F02-C06 | PASS |
| F02-AC2 | F02-C04, F02-C05 | PASS |
| F02-AC3 | F02-C07 | PASS |
| F02-AC4 | F02-C08 | PASS |
| F02-AC5 | F02-C09 | PASS |
| F02-AC6 | F02-C10 | PASS |
| F02-AC7 | F02-C05, F02-C12 | PASS |
| F02-AC8 | F02-C11 | PASS |
| X01 (F02→F01) | login da seed + `/organizer/events`; visitante e participante bloqueados | PASS |
| X03 (F03→F02) | F02-C04, F02-C05 | PASS |
| X04 (F03→F02) | F02-C07 | PASS |
| X05 (F03→F02) | F02-C08 | PASS |
| X07 (F04→F02) | F02-C09, F02-C10 | PASS |
| X10 (F05→F02) | página de gestão; cancelado some e não edita (revalidar após F05) | PASS nesta wave |
| X13 (F06→F02) | F02-C09, F02-C10 | PASS |

## 6. Defeitos, lacunas e observações

**Defeitos bloqueantes:** nenhum.

**Observações não bloqueantes:**

1. A primeira execução de `./scripts/up.sh` nesta VM falhou por política `DROP` em `iptables-legacy` no `FORWARD`, impedindo a rede entre `app` e `db`. Depois da correção de ambiente, `up.sh`, `down.sh` e a segunda `up.sh` concluíram com exit `0`. O código da F02 não foi alterado.
2. Aviso do Compose sobre `buildx` ausente; `up.sh` concluiu com exit `0`.
3. `AGENTS.md` descreve relatórios em `docs/features/<ID>-<slug>/reports/<YYYY-MM-DD>-<hhmm>-<sha7>.md`. Esta rodada gravou o relatório em `docs/features/F02-events-showcase/eval-01.md`, conforme a instrução desta avaliação.
4. A formatação de preço na vitrine usa espaço não separável (`R$\xa0150,00`), padrão de `toLocaleString("pt-BR")`. O valor observado está correto.
5. X10 fica parcialmente revalidável: a página de gestão recusa edição/publicação de evento `cancelled` inserido via SQL. O fluxo completo de cancelamento pertence à F05.
6. A checagem de lotação na edição consulta `occupiedSeats` pelo helper da F01 depois do `SELECT ... FOR UPDATE` na linha do evento. Compras concorrentes da F03 ainda não existem nesta wave.

## 7. Veredito

`APROVADO`

Todos os itens F02-C01 a F02-C12 passaram na verificação independente contra o servidor em Docker, o PostgreSQL e o `./scripts/gates.sh`. A F02 pode ser marcada como concluída em `state.json`.
