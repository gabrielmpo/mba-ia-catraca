# Avaliação independente — F04 Check-in de Ingressos na Página de Gestão

- **Data e hora (Brasília, UTC-3):** 2026-12-19 10:23:29 -03
- **Ferramenta:** Grok Build, Cloud Agent em VM Linux (Ubuntu 24.04), Docker Engine 29.10.2 e Docker Compose v5.8.1
- **Modelo:** Grok 4.7
- **Papel:** avaliador independente; esta sessão não implementou a F04
- **Branch:** `feat/f04-checkin`
- **Commit avaliado:** `5b022426793f9addef183167a86d5171a3c0d3af`
- **HEAD conferido com:** `git rev-parse HEAD` → `5b022426793f9addef183167a86d5171a3c0d3af`
- **Veredito final:** `APROVADO`

Este relatório cobre o `contract.md` da F04 (F04-C01 a F04-C09), os critérios F04-AC1 a F04-AC3 do PRD, os edge cases da spec e as verificações pedidas nesta rodada (check-in de ingresso confirmado, duplicata, pending/declined/cancelled, código inválido ou de outro evento, evento cancelado via SQL e isolamento R13).

## 1. Preparação

```bash
git fetch origin && git checkout -B feat/f04-checkin origin/feat/f04-checkin
git rev-parse HEAD
```

Resultado: `5b022426793f9addef183167a86d5171a3c0d3af`. Árvore limpa no início da avaliação.

Documentos lidos: `AGENTS.md`, `docs/PRD.md`, `docs/features/F04-checkin/spec.md`, `plan.md`, `contract.md` e `state.json`.

O Docker não estava instalado na VM desta avaliação. Foi instalado Docker Engine + Compose v2 apenas para executar o harness; nenhum arquivo de aplicação, teste, script ou spec foi alterado durante a verificação.

`$WEB` = `$API` = `http://localhost:3000`. `$KEY` = `catraca-partner-key-dev`. A avaliação manual do contrato usou o modo padrão do Compose: `GATEWAY_DELAY_SCALE=1` no container `app`.

## 2. Comandos de harness

### 2.1 Primeira tentativa de subida — ambiente

Estado inicial: nenhum container em execução (`docker ps` vazio).

```bash
./scripts/up.sh
```

- Exit code: `1`
- Compose: `container mba-ia-catraca-app-1 is unhealthy`
- `GET /health`: `curl: (56) Recv failure: Connection reset by peer`

Causa observada nesta VM, fora do código da F04: o daemon Docker gravou regras em `iptables-nft`, enquanto o filtro efetivo de `FORWARD` permaneceu em `iptables-legacy` com política `DROP`. Os containers `app` e `db` não se alcançavam (`ping` 100% perda). Depois de `iptables-legacy -P FORWARD ACCEPT`, o app passou a responder `{"status":"ok"}`. A sequência oficial abaixo foi reexecutada após essa correção de ambiente.

### 2.2 Primeira subida oficial — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Saída final: `Catraca no ar: http://localhost:3000  (API de parceiros no mesmo endereço)`
- Containers: `mba-ia-catraca-db-1` healthy, `mba-ia-catraca-app-1` healthy
- `GET /health` após a primeira subida: HTTP `200`, corpo `{"status":"ok"}`
- `printenv GATEWAY_DELAY_SCALE` no container `app`: `1`
- Seed: `organizador.a@catraca.local`, `organizador.b@catraca.local` e `participante@catraca.local` com `COUNT(*) = 1`

### 2.3 Derrubada — `./scripts/down.sh`

```bash
./scripts/down.sh
```

- Exit code: `0`
- Saída: `Catraca derrubada.`
- `curl --max-time 3 http://localhost:3000/health` → `curl: (7) Failed to connect to localhost port 3000` (`curl_exit=7`, `http_code=000`)
- `docker ps` e `docker ps -a`: nenhum container
- `docker compose ps -a`: nenhum serviço
- Volume `mba-ia-catraca_catraca_pg` preservado

### 2.4 Segunda subida — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Volume `mba-ia-catraca_catraca_pg` reutilizado (o `down.sh` preserva o volume, conforme o próprio script)
- Containers novamente healthy
- `GET /health`: HTTP `200`, corpo `{"status":"ok"}`
- `GATEWAY_DELAY_SCALE` no container: `1`
- Seed após o restart: as três contas continuaram com `COUNT(*) = 1`; consulta `HAVING COUNT(*) > 1` devolveu 0 linhas

A sequência `up.sh` → `down.sh` → `up.sh` foi idempotente: a segunda subida não exigiu passo extra e a seed continuou utilizável.

### 2.5 Gates — `./scripts/gates.sh`

```bash
./scripts/gates.sh
echo "GATES_EXIT=$?"
```

- Exit code: `0`
- `npx tsc --noEmit` concluiu em silêncio (sucesso); conferência independente posterior: `TSC_EXIT=0`
- Lint: `eslint .` sem erros
- Testes: `Test Files  8 passed (8)` / `Tests  78 passed (78)`
- Linha final: `GATES OK`

Trecho observado:

```
> catraca@0.1.0 lint
> eslint .

> catraca@0.1.0 test
> vitest run

 RUN  v5.1.2 /agent/repos/mba-ia-catraca

 Test Files  8 passed (8)
      Tests  78 passed (78)
   Start at  13:20:56
   Duration  11.65s (tests 90%, import 7%, transform 3%)

GATES OK
GATES_EXIT=0
```

Os testes automatizados usam `GATEWAY_DELAY_SCALE=0.01` em `vitest.config.ts`. A verificação do contrato abaixo foi feita no servidor Docker com escala `1`.

## 3. Checklist do contrato

As verificações abaixo foram feitas contra o servidor vivo em `http://localhost:3000`, com login da seed, compras reais na vitrine e na API de parceiros, e SQL no PostgreSQL do Compose. Eventos de teste foram criados e publicados pela área do Organizador A.

Pré-condição de UI: `GET /organizer/events/evt_m2owalov` como A → `200`, HTML com `POST /organizer/events/evt_m2owalov/checkin` e campo `name="code"`.

| ID | Critério | Status | Evidência |
| --- | --- | --- | --- |
| F04-C01 | Check-in com código `confirmed` ainda não usado | PASS | Evento `evt_m2owalov` (`EVAL F04 Show E1`). Compra na vitrine com cartão `4000000000000001` gerou `tkt_e0e6ryoe` / código `62ZGAN8Z`, canal `storefront`. Antes do check-in: SQL `confirmed\|false`; `GET /api/partner/tickets/tkt_e0e6ryoe` → `{"ticketId":"tkt_e0e6ryoe","code":"62ZGAN8Z","eventId":"evt_m2owalov","status":"confirmed","checkedIn":false}`. `POST /organizer/events/evt_m2owalov/checkin` com `code=  62ZGAN8Z  ` → HTTP `200`, `data-testid="checkin-message"` = `Entrada liberada`. SQL depois: `confirmed\|true`. Status permaneceu `confirmed`. Partner GET posterior: `checkedIn: true`, `status: "confirmed"`. |
| F04-C02 | Repetir o mesmo código | PASS | Segundo `POST` do código `62ZGAN8Z` no mesmo evento → HTTP `200`, mensagem `Ingresso já utilizado`. SQL permaneceu `confirmed\|true`. Partner GET: `checkedIn: true`, `status: "confirmed"`. |
| F04-C03 | Check-in de código `pending` ou `declined` | PASS | Compra API cartão `...0003` em `evt_m2owalov`: `tkt_2lnzx44h` / `CQ6EJH4H` ainda `pending` no momento do check-in → `Ingresso não confirmado`; SQL imediato `pending\|false`. Compra API cartão `...0002`: `tkt_t8l7t316` / `DWA32TKQ` → `declined`; check-in → `Ingresso não confirmado`; SQL `declined\|false`. Ingressos extras com status gravado via SQL: `cancelled` (`AYUNNXRL`) e `refunded` (`BRWR5W2A`) também devolveram `Ingresso não confirmado` e permaneceram `checked_in = false`. |
| F04-C04 | Check-in de `ZZZZZZZZ` | PASS | `POST` com `code=ZZZZZZZZ` em `evt_m2owalov` → HTTP `200`, mensagem `Ingresso inválido para este evento`. |
| F04-C05 | Check-in em E1 com código de ingresso de outro evento | PASS | Evento `evt_poaa6j6b` (`EVAL F04 Show E2`) com ingresso confirmed `tkt_h0nkcuqk` / `LRSQ7S8H`. Check-in desse código em `evt_m2owalov` → `Ingresso inválido para este evento`. SQL do ingresso de E2 permaneceu `confirmed\|false`. O mesmo código em minúsculas no evento dono também foi recusado como inválido (comparação case-sensitive). |
| F04-C06 | Como B, `POST` de check-in no evento de A | PASS | Evento `evt_kwukm8ki` / `Evento Secreto Checkin A` / `Local secreto checkin`, ingresso `tkt_fv8icitc` / `ACJHNBPN`. Login B e `POST /organizer/events/evt_kwukm8ki/checkin` → HTTP `404`, página `Página não encontrada`. Corpo sem nome, local, id do evento, código, `ticketId` nem `Entrada liberada`. `GET` da gestão como B também `404`, sem vazamento. SQL do ingresso permaneceu `confirmed\|false` até o dono A fazer o check-in depois do teste de isolamento. |
| F04-C07 | Participante ou visitante no POST de check-in | PASS | Visitante sem cookie: `POST /organizer/events/evt_kwukm8ki/checkin` → `302`, `Location: /login`. Participante autenticado: mesmo POST → `403`, HTML `Acesso negado`, sem código nem nome do evento. SQL do ingresso inalterado no momento do bloqueio. |
| F04-C08 | `[main]` Após F05 cancelar o evento, check-in de código existente | PASS | F05 não está nesta branch. Evento `evt_kg9t71a4` publicado, ingresso confirmed `tkt_cixvfm0h` / `4FTWZKTN`, depois `UPDATE events SET status = 'cancelled'`. Check-in do código → HTTP `200`, mensagem `Evento cancelado`. SQL do ingresso permaneceu `confirmed\|false`. Código pending no mesmo evento cancelado → `Evento cancelado` (condição 2 antes de “não confirmado”). `ZZZZZZZZ` no evento cancelado → `Ingresso inválido para este evento` (condição 1 primeiro). O formulário de check-in permaneceu na página; a spec aceita isso se a ordem de R10 for respeitada. Revalidar na `main` depois do merge da F05. |
| F04-C09 | Check-in de ingresso comprado pela API (`confirmed`) | PASS | Compra API em `evt_m2owalov`: `tkt_gcs9eiyp` / `DVYQ7C4H`. Antes: `checkedIn: false`, `status: "confirmed"`. Check-in → `Entrada liberada`. `GET /api/partner/tickets/tkt_gcs9eiyp` → `{"ticketId":"tkt_gcs9eiyp","code":"DVYQ7C4H","eventId":"evt_m2owalov","status":"confirmed","checkedIn":true}`. SQL `confirmed\|true`, canal `partner`. |

## 4. Verificações adicionais desta rodada

### 4.1 Edge cases da spec

| Caso | Resultado |
| --- | --- |
| Código com espaços (`  62ZGAN8Z  `) | `Entrada liberada`; trim aplicado |
| Código em minúsculas de ingresso existente | `Ingresso inválido para este evento`; `checked_in` permaneceu `false` |
| Código vazio / só espaços | `Ingresso inválido para este evento` |
| Duplo submit concorrente do código `59NY8QPB` em `evt_poaa6j6b` | uma resposta `Entrada liberada` e outra `Ingresso já utilizado`; SQL final `confirmed\|true` |
| Ticket `cancelled` / `refunded` em evento publicado | `Ingresso não confirmado` |
| Evento cancelado + ticket `pending` | `Evento cancelado` |
| Evento cancelado + código inexistente | `Ingresso inválido para este evento` |
| Códigos da vitrine e da API | ambos aceitos quando `confirmed` (C01 e C09) |

### 4.2 Ordem de R10 observada no servidor

1. Código inexistente ou de outro evento → `Ingresso inválido para este evento`
2. Evento `cancelled` → `Evento cancelado`
3. Status diferente de `confirmed` → `Ingresso não confirmado`
4. Já utilizado → `Ingresso já utilizado`
5. Caso contrário → `Entrada liberada` e `checked_in = true`

A leitura do código confirma a mesma ordem em `src/checkin/decide.ts` e o `UPDATE ... AND checked_in = false` em `src/checkin/service.ts`. A prova observável desta avaliação foi o servidor vivo, não só os testes.

### 4.3 Isolamento R13 (X06, X07)

- Organizador B no POST e no GET do evento de A: `404` genérico, sem dados.
- Visitante: `302` `/login`.
- Participante: `403` `Acesso negado`.
- Depois dos bloqueios, o dono A fez check-in do ingresso secreto e obteve `Entrada liberada`, confirmando que o ticket continuava utilizável.

### 4.4 Contrato da API de parceiros

`GET /api/partner/tickets/:ticketId` manteve `{ ticketId, code, eventId, status, checkedIn }`. Após check-in, `checkedIn` passou a `true` e `status` continuou `confirmed`. Campos, status HTTP e códigos de erro da F03 não foram alterados nesta branch.

## 5. Mapeamento PRD

| Critério PRD | Itens | Status |
| --- | --- | --- |
| F04-AC1 | F04-C01, F04-C02, F04-C03, F04-C04, F04-C05, F04-C08 | PASS |
| F04-AC2 | F04-C01 | PASS |
| F04-AC3 | F04-C06 | PASS |
| X06 (F04→F01) | F04-C07 | PASS |
| X07 (F04→F02) | F04-C06 | PASS |
| X08 (F04→F03) | F04-C03, F04-C05, F04-C09 | PASS |
| X15 (F06→F04) | F04-C01 (`checked_in`; revalidar no painel F06: Check-ins +1) | PASS nesta wave |

## 6. Defeitos, lacunas e observações

**Defeitos bloqueantes:** nenhum.

**Observações não bloqueantes:**

1. A primeira execução de `./scripts/up.sh` nesta VM falhou por política `DROP` em `iptables-legacy` no `FORWARD`, impedindo a rede entre `app` e `db`. Depois da correção de ambiente, `up.sh`, `down.sh` e a segunda `up.sh` concluíram com exit `0`. O código da F04 não foi alterado.
2. O Docker não vinha instalado nesta VM; a instalação ficou restrita ao ambiente da avaliação.
3. `AGENTS.md` descreve relatórios em `docs/features/<ID>-<slug>/reports/<YYYY-MM-DD>-<hhmm>-<sha7>.md`. Esta rodada gravou o relatório em `docs/features/F04-checkin/eval-01.md`, conforme a instrução desta avaliação e o padrão de F01/F02/F03.
4. F04-C08 está marcado `[main]` no contrato. Nesta branch o evento cancelado foi simulado com `events.status = 'cancelled'`, porque o fluxo de cancelamento pertence à F05. O item deve ser reexecutado na `main` depois do merge da Wave 4.
5. Em evento cancelado, o formulário de check-in permanece visível e a mensagem `Evento cancelado` aparece em `data-testid="checkin-message"`. A spec permite manter o campo se a ordem de R10 for aplicada.
6. X15 fica parcialmente revalidável: o check-in marca `checked_in` e mantém `confirmed`. O incremento de Check-ins no painel pertence à F06.
7. Os testes de `./scripts/gates.sh` aceleram o gateway com `GATEWAY_DELAY_SCALE=0.01`. A aceitação do contrato usou o Compose padrão com escala `1`.

## 7. Veredito

`APROVADO`

Todos os itens F04-C01 a F04-C09 passaram na verificação independente contra o servidor em Docker, o PostgreSQL e o `./scripts/gates.sh`. A F04 pode ser marcada como concluída em `state.json`. O item `[main]` F04-C08 deve ser revalidado depois do merge da F05.
