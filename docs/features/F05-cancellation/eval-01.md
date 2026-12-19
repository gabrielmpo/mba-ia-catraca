# Avaliação independente — F05 Cancelamento Irreversível de Evento e Estorno/Cancelamento em Lote

- **Data e hora (Brasília, UTC-3):** 2026-12-19 10:25:10 -03
- **Ferramenta:** Grok Build, Cloud Agent em VM Linux (Ubuntu 24.04), Docker Engine 29.10.2 e Docker Compose v5.8.1
- **Modelo:** Grok 4.7
- **Papel:** avaliador independente; esta sessão não implementou a F05
- **Branch:** `feat/f05-cancellation`
- **Commit avaliado:** `f52ca8f6e57e959ade744948dcde3d2d1cb7af58`
- **HEAD conferido com:** `git rev-parse HEAD` → `f52ca8f6e57e959ade744948dcde3d2d1cb7af58`
- **Veredito final:** `APROVADO`

Este relatório cobre o `contract.md` da F05 (F05-C01 a F05-C10), os critérios F05-AC1 a F05-AC5 do PRD, os edge cases da spec e as verificações pedidas nesta rodada (cancelamento de publicado, resposta tardia do gateway lento `...0003`, sumiço da vitrine/API, consulta de ingressos, rascunho/já cancelado, página de gestão somente leitura e isolamento R13).

## 1. Preparação

```bash
git fetch origin && git checkout -B feat/f05-cancellation origin/feat/f05-cancellation
git rev-parse HEAD
```

Resultado: `f52ca8f6e57e959ade744948dcde3d2d1cb7af58`. Árvore limpa no início da avaliação.

Documentos lidos: `AGENTS.md`, `docs/PRD.md`, `docs/features/F05-cancellation/spec.md`, `plan.md`, `contract.md` e `state.json`.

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
- Seed: `organizador.a@catraca.local`, `organizador.b@catraca.local` e `participante@catraca.local`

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
- Seed após o restart: as três contas com `COUNT(*) = 1`; consulta `HAVING COUNT(*) > 1` devolveu 0 linhas

A sequência `up.sh` → `down.sh` → `up.sh` foi idempotente: a segunda subida não exigiu passo extra e a seed continuou utilizável.

### 2.4 Gates — `./scripts/gates.sh`

```bash
./scripts/gates.sh
echo "GATES_EXIT=$?"
```

- Exit code: `0`
- `npx tsc --noEmit` concluiu em silêncio (sucesso); conferência independente posterior: `TSC_EXIT=0`
- Lint: `eslint .` sem erros
- Testes: `Test Files  8 passed (8)` / `Tests  72 passed (72)`
- Linha final: `GATES OK`

Trecho observado:

```
> catraca@0.1.0 lint
> eslint .

> catraca@0.1.0 test
> vitest run

 RUN  v5.1.2 /agent/repos/mba-ia-catraca

 Test Files  8 passed (8)
      Tests  72 passed (72)
   Start at  13:22:45
   Duration  11.74s (tests 91%, import 6%, transform 2%)

GATES OK
GATES_EXIT=0
```

Os testes automatizados usam `GATEWAY_DELAY_SCALE=0.01` em `vitest.config.ts`. A verificação do contrato abaixo foi feita no servidor Docker com escala `1`.

## 3. Checklist do contrato

As verificações abaixo foram feitas contra o servidor vivo em `http://localhost:3000`, com login da seed e SQL no PostgreSQL do Compose. Eventos de teste foram criados pela área do Organizador A. Compras do fluxo principal usaram a API de parceiros.

| ID | Critério | Status | Evidência |
| --- | --- | --- | --- |
| F05-C01 | Comprar API `...0003` (T5) e em seguida `...0001` (T6); esperar T6 `confirmed`; cancelar antes de 30 s de T5 | PASS | Evento `evt_y7f80x2d` (`EVAL F05 Show C01`, lotação 5) publicado. Página de gestão exibia `POST /organizer/events/evt_y7f80x2d/cancel`. T5 `tkt_2uv8z1f3` / `QEL9F2SS` → `202` `pending` em `0.005 s`. T6 `tkt_liqh5p73` / `C629F3GA` → `202` `pending`. T6 `confirmed` em `4.25 s`; T5 ainda `pending`. `POST /organizer/events/evt_y7f80x2d/cancel` como A → `302`, `Location: /organizer/events/evt_y7f80x2d`, em `0.005 s`, `4.32 s` após a compra de T5. SQL: evento `cancelled`. |
| F05-C02 | `GET /` e `GET /api/partner/events` | PASS | `GET /` → `200`, HTML sem `EVAL F05 Show C01` e sem `evt_y7f80x2d`. `GET /events/evt_y7f80x2d` → `404`. `GET /api/partner/events` listou só `evt_5dk3p6wj` (`EVAL F05 Isolation C08`); o evento cancelado estava ausente. |
| F05-C03 | `POST` compra API no evento cancelado | PASS | `POST /api/partner/events/evt_y7f80x2d/purchases` com cartão `4000000000000001` → `404` `{"error":"event_not_available"}`. Contagem de tickets do evento permaneceu `3`. Compra na vitrine pelo participante no mesmo id → `404` `Página não encontrada`. |
| F05-C04 | Em até 10 s, consultar T6 e T5 | PASS | `0.325 s` após o cancelamento: `GET /api/partner/tickets/tkt_2uv8z1f3` → `{"ticketId":"tkt_2uv8z1f3","code":"QEL9F2SS","eventId":"evt_y7f80x2d","status":"cancelled","checkedIn":false}`; `GET /api/partner/tickets/tkt_liqh5p73` → `status":"refunded"`. SQL: T5 `cancelled`, T6 `refunded`. Ingresso `declined` `tkt_cqifc8jc` permaneceu `declined`. |
| F05-C05 | Esperar 45 s desde a compra de T5; consultar de novo | PASS | Consulta aos `45.00 s` da compra de T5: T5 continuou `cancelled`; T6 `refunded`; declined `declined`. Nova consulta posterior (~`55 s` após T5) manteve T5 `cancelled` e T6 `refunded`. A resposta lenta `...0003` (janela 30–40 s) não reverteu o ingresso. |
| F05-C06 | Tentar editar ou publicar o evento cancelado | PASS | `POST .../edit` → `400`, `Evento cancelado não pode ser editado.` `POST .../publish` → `400`, `Evento cancelado não pode ser publicado.` SQL permaneceu `EVAL F05 Show C01\|Local secreto F05\|5\|8000\|cancelled`. `GET` da gestão do dono → `200`, status `Cancelado`, aviso `Este evento foi cancelado e não pode ser editado nem publicado.`, sem formulários de editar, publicar ou cancelar. Segundo `POST .../cancel` → `400`, `Este evento já foi cancelado.`; SQL `cancelled`. |
| F05-C07 | Tentar cancelar rascunho | PASS | Rascunho `evt_nu41f156` (`EVAL F05 Draft C07`). Gestão `200` sem formulário de cancelar. `POST .../cancel` → `400`, `data-testid="form-error"`, `Somente eventos publicados podem ser cancelados.` SQL `status=draft`. |
| F05-C08 | Como B, cancelar evento de A | PASS | Evento publicado de A `evt_5dk3p6wj` (`EVAL F05 Isolation C08`, local `Local secreto F05`). Como B: `GET /organizer/events/evt_5dk3p6wj` → `404`; `POST .../cancel` → `404`; corpos sem nome, local ou id. SQL de A permaneceu `published`. Vitrine e API continuaram listando o evento. |
| F05-C09 | Participante/visitante no POST de cancelamento | PASS | Visitante `POST /organizer/events/evt_5dk3p6wj/cancel` → `302`, `Location: /login`. Participante autenticado → `403`, `Acesso negado`. Nenhum dos corpos revelou nome, local ou id. SQL do evento permaneceu `published`. |
| F05-C10 | `availableSeats` / helper R05 após cancelar | PASS | Gestão do dono após cancelar: `Status Cancelado`, `Lotação 5`, `Vagas ocupadas 0`, `Vagas disponíveis 0`. SQL: `pending+confirmed = 0`. Helper `src/lib/seats.ts` no Postgres vivo: `{"occupied":0,"availableCancelled":0,"availableIfPublished":5}`. |

## 4. Verificações adicionais desta rodada

### 4.1 Transição em lote e ingresso recusado

No evento `evt_y7f80x2d`, antes do cancelamento:

| Ingresso | Cartão | Status imediatamente antes do cancelamento |
| --- | --- | --- |
| `tkt_cqifc8jc` | `...0002` | `declined` (resolvido em `2.55 s`) |
| `tkt_2uv8z1f3` (T5) | `...0003` | `pending` |
| `tkt_liqh5p73` (T6) | `...0001` | `confirmed` |

Após o `POST` de cancelamento, o SQL do evento ficou:

```
tkt_cqifc8jc|declined
tkt_2uv8z1f3|cancelled
tkt_liqh5p73|refunded
```

A transição ocorreu na própria resposta do cancelamento (`0.005 s`), abaixo do prazo de 10 s da spec.

### 4.2 Resposta tardia do gateway (`GATEWAY_DELAY_SCALE=1`)

T5 foi comprado com `4000000000000003` e cancelado enquanto `pending`, `4.32 s` depois da compra. Aos `45.00 s` e de novo depois da janela de 30–40 s, `GET /api/partner/tickets/tkt_2uv8z1f3` devolveu `status: "cancelled"`. O resolvedor da F03 só atualiza `pending` (`UPDATE ... WHERE status = 'pending'`).

### 4.3 Página de gestão somente leitura

`GET /organizer/events/evt_y7f80x2d` como Organizador A → `200`, com nome, data, local, lotação, vagas e preço. Ausentes: `Editar evento`, `Publicar evento`, `Cancelar evento`, `/edit`, `/publish` e `/cancel`.

### 4.4 Isolamento R13 no evento já cancelado

Como B, `GET` e `POST .../cancel` em `evt_y7f80x2d` → `404`, sem `EVAL F05 Show C01`, `Local secreto F05`, ids ou códigos `QEL9F2SS` / `C629F3GA`.

### 4.5 Lock e guarda do gateway no código

`cancelPublishedEvent` abre transação e chama `lockOwnedEvent`, que executa `SELECT ... FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`. Em seguida marca o evento `cancelled` e atualiza `pending` → `cancelled` e `confirmed` → `refunded`. `declined` não entra nesses `UPDATE`.

## 5. Mapeamento PRD

| Critério PRD | Itens | Status |
| --- | --- | --- |
| F05-AC1 | F05-C01, F05-C02, F05-C06, F05-C07 | PASS |
| F05-AC2 | F05-C03, F05-C10 | PASS |
| F05-AC3 | F05-C04 | PASS |
| F05-AC4 | F05-C05 | PASS |
| F05-AC5 | F05-C08 | PASS |
| X09 (F05→F01) | F05-C09 | PASS |
| X10 (F05→F02) | F05-C02, F05-C06 | PASS |
| X11 (F05→F03) | F05-C03, F05-C04, F05-C05 | PASS |
| X16 (F06→F05) | F05-C04 (revalidar no painel F06) | PASS nesta wave |

## 6. Defeitos, lacunas e observações

**Defeitos bloqueantes:** nenhum.

**Observações não bloqueantes:**

1. `AGENTS.md` descreve relatórios em `docs/features/<ID>-<slug>/reports/<YYYY-MM-DD>-<hhmm>-<sha7>.md`. Esta rodada gravou o relatório em `docs/features/F05-cancellation/eval-01.md`, conforme a instrução desta avaliação e o padrão de F01/F02/F03.
2. Os testes de `./scripts/gates.sh` aceleram o gateway com `GATEWAY_DELAY_SCALE=0.01`. A aceitação do contrato usou o Compose padrão com escala `1` e a espera real de 45 s após a compra lenta.
3. O encontro F04×F05 (check-in em evento cancelado) permanece para revalidação na `main` depois do merge das duas features, conforme o plano da F05.
4. X16 fica parcialmente revalidável: os status `refunded`/`cancelled` e as vagas `0` já existem. O painel pertence à F06.
5. O Docker não vinha instalado nesta VM; a instalação ficou restrita ao ambiente da avaliação. Também foi necessário liberar o acesso ao socket do Docker e a política `FORWARD` do `iptables-legacy` para o harness alcançar a rede dos containers.

## 7. Veredito

`APROVADO`

Todos os itens F05-C01 a F05-C10 passaram na verificação independente contra o servidor em Docker, o PostgreSQL e o `./scripts/gates.sh`. A F05 pode ser marcada como concluída em `state.json`.
