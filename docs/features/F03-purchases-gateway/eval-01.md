# Avaliação independente — F03 Compras, Controle de Concorrência (R07), Gateway Simulado e API de Compras/Ingressos

- **Data e hora (Brasília, UTC-3):** 2026-12-19 10:09:16 -03
- **Ferramenta:** Grok Build, Cloud Agent em VM Linux (Ubuntu 24.04), Docker Engine 29.10.2 e Docker Compose v5.8.1
- **Modelo:** Grok 4.7
- **Papel:** avaliador independente; esta sessão não implementou a F03
- **Branch:** `feat/f03-purchases-gateway`
- **Commit avaliado:** `14734448cc6844b91986e7dbdeb65eeea928f24e`
- **HEAD conferido com:** `git rev-parse HEAD` → `14734448cc6844b91986e7dbdeb65eeea928f24e`
- **Veredito final:** `APROVADO`

Este relatório cobre o `contract.md` da F03 (F03-C01 a F03-C16), os critérios F03-AC1 a F03-AC12 do PRD, os edge cases da spec e as verificações pedidas nesta rodada (API de parceiros, sufixos do gateway com atraso padrão, concorrência R07, vitrine, "Meus ingressos", preço pago e códigos únicos).

## 1. Preparação

```bash
git fetch origin && git checkout -B feat/f03-purchases-gateway origin/feat/f03-purchases-gateway
git rev-parse HEAD
```

Resultado: `14734448cc6844b91986e7dbdeb65eeea928f24e`. Árvore limpa no início da avaliação.

Documentos lidos: `AGENTS.md`, `docs/PRD.md`, `docs/features/F03-purchases-gateway/spec.md`, `plan.md`, `contract.md` e `state.json`.

O Docker não estava instalado na VM desta avaliação. Foi instalado Docker Engine + Compose v2 apenas para executar o harness; nenhum arquivo de aplicação, teste, script ou spec foi alterado durante a verificação.

`$WEB` = `$API` = `http://localhost:3000`. `$KEY` = `catraca-partner-key-dev`. A avaliação manual do contrato usou o modo padrão do Compose: `GATEWAY_DELAY_SCALE=1` no container `app`.

## 2. Comandos de harness

### 2.1 Primeira subida — `./scripts/up.sh`

Estado inicial: nenhum container em execução (`docker ps` vazio).

```bash
./scripts/up.sh
```

- Exit code: `0`
- Saída final: `Catraca no ar: http://localhost:3000  (API de parceiros no mesmo endereço)`
- Containers: `mba-ia-catraca-db-1` healthy, `mba-ia-catraca-app-1` healthy
- `GET /health` após a primeira subida: HTTP `200`, corpo `{"status":"ok"}`
- `printenv GATEWAY_DELAY_SCALE` no container `app`: `1`

### 2.2 Derrubada — `./scripts/down.sh`

```bash
./scripts/down.sh
```

- Exit code: `0`
- Saída: `Catraca derrubada.`
- `curl --max-time 3 http://localhost:3000/health` → `curl: (7) Failed to connect to localhost port 3000` (`curl_exit=7`, `http_code=000`)
- `docker ps` e `docker ps -a`: nenhum container
- `docker compose ps -a`: nenhum serviço

### 2.3 Segunda subida — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Volume `mba-ia-catraca_catraca_pg` reutilizado (o `down.sh` preserva o volume, conforme o próprio script)
- Containers novamente healthy
- `GET /health`: HTTP `200`, corpo `{"status":"ok"}`
- `GATEWAY_DELAY_SCALE` no container: `1`
- Seed após o restart: `organizador.a@catraca.local`, `organizador.b@catraca.local` e `participante@catraca.local` presentes

A sequência `up.sh` → `down.sh` → `up.sh` foi idempotente: a segunda subida não exigiu passo extra e a seed continuou utilizável.

### 2.4 Gates — `./scripts/gates.sh`

```bash
./scripts/gates.sh
echo "GATES_EXIT=$?"
```

- Exit code: `0`
- `npx tsc --noEmit` concluiu em silêncio (sucesso); conferência independente posterior: `TSC_EXIT=0`
- Lint: `eslint .` sem erros
- Testes: `Test Files  6 passed (6)` / `Tests  62 passed (62)`
- Linha final: `GATES OK`

Trecho observado:

```
> catraca@0.1.0 lint
> eslint .

> catraca@0.1.0 test
> vitest run

 RUN  v5.1.2 /agent/repos/mba-ia-catraca

 Test Files  6 passed (6)
      Tests  62 passed (62)
   Start at  13:06:06
   Duration  8.32s (tests 91%, import 6%, transform 3%)

GATES OK
GATES_EXIT=0
```

Os testes automatizados usam `GATEWAY_DELAY_SCALE=0.01` em `vitest.config.ts`. A verificação do contrato abaixo foi feita no servidor Docker com escala `1`.

## 3. Checklist do contrato

As verificações abaixo foram feitas contra o servidor vivo em `http://localhost:3000`, com login da seed, um segundo participante cadastrado nesta avaliação e SQL no PostgreSQL do Compose. Eventos de teste foram criados e publicados pela área do Organizador A.

| ID | Critério | Status | Evidência |
| --- | --- | --- | --- |
| F03-C01 | Participante compra na vitrine evento publicado com cartão `4000000000000001` | PASS | Evento `evt_wngoapdj` (`EVAL F03 Show C01`, lotação 8). `POST /events/evt_wngoapdj/purchase` com sessão do participante → `302`, `Location: /my-tickets`, em `0.021 s`. `GET /my-tickets` imediato: linha `data-testid="ticket-row"` com evento `EVAL F03 Show C01`, status `pendente` e código `J6FF8QPG`. Vagas na página `8 → 7`; API `availableSeats` `8 → 7`. SQL: `tkt_xyva0y2e\|J6FF8QPG\|pending\|usr_part0001\|8000\|storefront`. |
| F03-C02 | Recarregar "Meus ingressos" em até 5 s | PASS | Após ~`2.30 s`, `GET /my-tickets` mostrou `EVAL F03 Show C01`, status `confirmado` e código `J6FF8QPG`. Título `Meus ingressos` presente. Código no alfabeto `[A-HJ-NP-Z2-9]{8}`. |
| F03-C03 | Compra com cartão `123` | PASS | `POST /events/evt_wngoapdj/purchase` com `cardNumber=123` → `400`. HTML contém `data-testid="form-error"` e `Informe um cartão com 16 dígitos.` Contagem de tickets: `1` antes e `1` depois. |
| F03-C04 | Esgotar evento (capacidade 1) e tentar nova compra na vitrine e na API | PASS | Evento `evt_p6oz2qy2` lotação 1 preenchido via API (`202`) e confirmado. `GET /events/evt_p6oz2qy2`: `Vagas disponíveis: 0` e `Ingressos esgotados`; formulário de compra ausente. Nova compra na vitrine → `409` com `Ingressos esgotados`. `POST /api/partner/events/evt_p6oz2qy2/purchases` → `409` `{"error":"sold_out"}`. |
| F03-C05 | Evento novo lotação 5; `seq 30 \| xargs -P 30` POST na API | PASS | Rajada 1 em `evt_04fhx0jq`: `5× 202` e `25× 409`, `0× 500`, corpos `pending`/`sold_out`, ocupadas `5`, `availableSeats=0`, em `0.311 s`. Rajada 2 em evento novo `evt_dtuc5n4m`: o mesmo resultado (`5× 202`, `25× 409`, ocupadas `5`) em `0.212 s`. SQL posterior: ambos os eventos com `occupied=5`. |
| F03-C06 | Compra API cartão `4000000000000004`; consultar ticket antes de 30 s e após 45 s | PASS | `POST` em `evt_vboq0v65` → `202` `{ ticketId: tkt_yn8bjieh, code: C6Z6MQ9Z, status: pending }`. Aos `10 s` e aos `29.07 s`: `pending`; `availableSeats=1`. Aos `45.04 s`: `declined`; `availableSeats` voltou a `2`; ocupadas `0`. |
| F03-C07 | Compra API `...0001` | PASS | `POST` em `evt_2vmwl1ef` → `202` em `0.018 s` `{ ticketId: tkt_8btuc2rc, code: Q673PEN6, status: pending }`. Consulta imediata: `pending`, `checkedIn: false`; `availableSeats=2` (lotação 3). Em `3.09 s`: `confirmed`. |
| F03-C08 | Compra API `...0002` | PASS | `POST` em `evt_ty8uoa8c` → `202` `{ ticketId: tkt_uipf2tmn, code: GKMAYLGK, status: pending }`. Enquanto `pending`, `availableSeats=1`. Em `2.44 s`: `declined`; `availableSeats` voltou a `2`; ocupadas `0`. |
| F03-C09 | Compra API `...0003` | PASS | `POST` em `evt_mdpx2wzv` → `202` `{ ticketId: tkt_ddg8e0ob, code: 3XTLUFTA, status: pending }`. Aos `10 s`: ainda `pending`, `availableSeats=1`. Confirmado em `37.28 s`: `status=confirmed`. |
| F03-C10 | "Meus ingressos" de outro participante | PASS | Segundo participante `eval.f03.other.1797685631@example.test` autenticado. `GET /my-tickets` → `200`, zero linhas, sem o código `J6FF8QPG` e sem o evento `EVAL F03 Show C01`. Compras `channel=partner` também não apareceram em "Meus ingressos" do participante da seed. |
| F03-C11 | Comprar, mudar preço do evento, consultar `price_cents_paid` | PASS | Compra na vitrine em `evt_rbnbkxkq` (`EVAL F03 C11`) gravou `tkt_tmoct7mu.price_cents_paid=8000`. `POST /organizer/events/evt_rbnbkxkq/edit` com `price=150,00` → `302`. Ticket antigo permaneceu `8000`. Evento passou a `price_cents=15000`; API `priceCents=15000`. Compra seguinte da API gravou `tkt_j8rj1fbt.price_cents_paid=15000`. |
| F03-C12 | POST compra API sem chave / chave inválida; GET ticket idem | PASS | Sem header, `X-Api-Key: wrong-key` e header vazio: `POST /api/partner/events/evt_doesnotexist/purchases` e `GET /api/partner/tickets/tkt_doesnotexist` → `401` `{"error":"unauthorized"}`. |
| F03-C13 | POST compra com e-mail inválido; evento rascunho; evento inexistente | PASS | E-mail `nao-e-email` → `422` `{"error":"invalid_request"}`. Cartão `123` → `422` `invalid_request`. Rascunho `EVAL F03 Draft` → `404` `{"error":"event_not_available"}`. `evt_missing1` → `404` `event_not_available`. Ordem observada: cartão inválido em evento inexistente → `422`, não `404`. |
| F03-C14 | `GET /api/partner/tickets/:id` existente e inexistente | PASS | `GET /api/partner/tickets/tkt_8btuc2rc` → `200` `{"ticketId":"tkt_8btuc2rc","code":"Q673PEN6","eventId":"evt_2vmwl1ef","status":"confirmed","checkedIn":false}` (`checkedIn` booleano). `tkt_missing1` → `404` `{"error":"ticket_not_found"}`. |
| F03-C15 | Visitante `POST /events/:id/purchase` | PASS | Sem cookie: `POST /events/evt_wngoapdj/purchase` → `302`, `Location: /login`. Contagem de tickets inalterada. |
| F03-C16 | Compra `pending` ainda não resolvida | PASS | Imediatamente após a compra C01, com o ingresso ainda `pending`/`pendente`, `availableSeats` já estava em `7` e ocupadas `= 1`. O mesmo padrão apareceu em C07 (`availableSeats` caiu antes da confirmação) e em C06/C08/C09. |

## 4. Verificações adicionais desta rodada

### 4.1 Sufixos do gateway no modo padrão (`GATEWAY_DELAY_SCALE=1`)

| Cartão | Resultado observado | Tempo |
| --- | --- | --- |
| `4000000000000001` | `confirmed` | `3.09 s` (C07); vitrine C02 em ~`2.30 s` |
| `4000000000000002` | `declined`, vaga liberada | `2.44 s` (C08) |
| `4000000000000003` | `pending` aos 10 s; `confirmed` | `37.28 s` (C09) |
| `4000000000000004` | `pending` aos 29.07 s; `declined`, vaga liberada | consulta aos `45.04 s` (C06) |
| `4000000000009999` | `declined`, vaga liberada | `4.85 s` |

Todas as compras da API responderam `202` com `{ ticketId, code, status: "pending" }` sem esperar o gateway.

### 4.2 Edge cases da spec

| Caso | Resultado |
| --- | --- |
| Cartão com espaços (`4000 0000 0000 0001`) na vitrine | `400`, `data-testid="form-error"`, nenhum ticket novo |
| Mesmo cartão com espaços na API | `422` `{"error":"invalid_request"}` |
| Compra em rascunho na vitrine | `GET` e `POST /events/:id/purchase` → `404`; nome do rascunho ausente; nenhum ticket novo |
| Compra em evento `cancelled` (status gravado via SQL) | API `404` `{"error":"event_not_available"}` |
| Dois participantes no último ingresso (`EVAL F03 LastSeat`, lotação 1) | primeiro `302` `/my-tickets` com ticket `pending`; segundo `409` e `Ingressos esgotados`; ocupadas `1` |
| Recusa libera vaga | C06, C08 e sufixo `9999` devolveram `availableSeats` ao valor anterior |
| "Meus ingressos" não lista compras da API | códigos `channel=partner` ausentes na página do participante da seed |
| Visitante em `GET /my-tickets` | `302` `Location: /login` |
| Organizador autenticado tenta comprar na vitrine | `403` `Acesso negado` |
| Ordem de recusa com evento esgotado e e-mail inválido | `422` `invalid_request` (antes de `409 sold_out`) |

### 4.3 Cross-feature X04 e X05

- **X04:** depois de esgotar `evt_p6oz2qy2`, a edição da lotação de `1` para `2` → `302`. A página voltou a mostrar `Vagas disponíveis: 1` e a compra na vitrine → `302` `/my-tickets`. Reduzir a lotação para `1` com 2 ocupadas → `400`, `data-testid="form-error"`; SQL `capacity=2`.
- **X05:** coberto por F03-C11: o preço pago antigo permaneceu `8000` e a compra seguinte usou `15000`.

### 4.4 Códigos únicos (R09)

Ao final da rodada: `SELECT COUNT(*) , COUNT(DISTINCT code) FROM tickets` → `21` / `21`. Nenhum código fora de `[A-HJ-NP-Z2-9]{8}`. Amostra: `J6FF8QPG`, `Q673PEN6`, `GKMAYLGK`, `SJRJMGCX`, `3XTLUFTA`, `C6Z6MQ9Z`.

### 4.5 R07 no código

`src/purchases/create.ts` abre transação e executa `SELECT * FROM events WHERE id = $1 FOR UPDATE` antes de contar ocupadas e inserir o ingresso `pending`. A prova observável do contrato (duas rajadas 30× lotação 5) fechou em exatamente 5 sucessos e 25 `sold_out`, sem `500`.

### 4.6 API de parceiros — resumo dos status

| Pedido | Status | Corpo |
| --- | --- | --- |
| POST/GET compra ou ticket sem chave ou chave inválida | `401` | `{"error":"unauthorized"}` |
| POST com e-mail ou cartão inválido | `422` | `{"error":"invalid_request"}` |
| POST em rascunho, inexistente ou cancelado | `404` | `{"error":"event_not_available"}` |
| POST com vaga | `202` | `{ ticketId, code, status: "pending" }` |
| POST sem vaga | `409` | `{"error":"sold_out"}` |
| GET ticket existente | `200` | `{ ticketId, code, eventId, status, checkedIn }` |
| GET ticket inexistente | `404` | `{"error":"ticket_not_found"}` |

## 5. Mapeamento PRD

| Critério PRD | Itens | Status |
| --- | --- | --- |
| F03-AC1 | F03-C01, F03-C16 | PASS |
| F03-AC2 | F03-C03 | PASS |
| F03-AC3 | F03-C04 | PASS |
| F03-AC4 | F03-C05 | PASS |
| F03-AC5 | F03-C06, F03-C07, F03-C08, F03-C09 | PASS |
| F03-AC6 | F03-C02, F03-C06, F03-C08 | PASS |
| F03-AC7 | F03-C02, F03-C10 | PASS |
| F03-AC8 | F03-C11 | PASS |
| F03-AC9 | F03-C04, F03-C13 | PASS |
| F03-AC10 | F03-C12, F03-C14 | PASS |
| F03-AC11 | F03-C16 | PASS |
| F03-AC12 | F03-C15 | PASS |
| X02 (F03→F01) | F03-C01, F03-C10, F03-C15 | PASS |
| X03 (F03→F02) | F03-C01 (evento publicado); rascunho 404 na vitrine e `event_not_available` na API | PASS |
| X04 (F03→F02) | F03-C04 + aumento de lotação e nova compra | PASS |
| X05 (F03→F02) | F03-C11 | PASS |
| X08 (F04→F03) | F03-C02, F03-C14 (código e status; revalidar no check-in F04) | PASS nesta wave |
| X11 (F05→F03) | F03-C06 (guarda `pending`; revalidar após cancelamento F05) | PASS nesta wave |
| X14 (F06→F03) | F03-C11 (preço pago; revalidar no painel F06) | PASS nesta wave |

## 6. Defeitos, lacunas e observações

**Defeitos bloqueantes:** nenhum.

**Observações não bloqueantes:**

1. `AGENTS.md` descreve relatórios em `docs/features/<ID>-<slug>/reports/<YYYY-MM-DD>-<hhmm>-<sha7>.md`. Esta rodada gravou o relatório em `docs/features/F03-purchases-gateway/eval-01.md`, conforme a instrução desta avaliação e o padrão de F01/F02.
2. Os testes de `./scripts/gates.sh` aceleram o gateway com `GATEWAY_DELAY_SCALE=0.01`. A aceitação do contrato usou o Compose padrão com escala `1` e os atrasos reais do brief.
3. X08, X11 e X14 ficam parcialmente revalidáveis: código, status e `price_cents_paid` já existem. Check-in, cancelamento e painel pertencem a F04, F05 e F06.
4. A página esgotada omite o formulário de compra e exibe `Ingressos esgotados`. O POST autenticado nesse estado ainda responde `409` com a mesma mensagem.
5. O Docker não vinha instalado nesta VM; a instalação ficou restrita ao ambiente da avaliação.

## 7. Veredito

`APROVADO`

Todos os itens F03-C01 a F03-C16 passaram na verificação independente contra o servidor em Docker, o PostgreSQL e o `./scripts/gates.sh`. A F03 pode ser marcada como concluída em `state.json`.
