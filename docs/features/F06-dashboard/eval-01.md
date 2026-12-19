# Avaliação independente — F06 Painel de Métricas e Receita do Evento

- **Data e hora (Brasília, UTC-3):** 2026-12-19 10:45:21 -03
- **Ferramenta:** Grok Build, Cloud Agent em VM Linux (Ubuntu 24.04), Docker Engine 29.1.3 e Docker Compose 2.40.3
- **Modelo:** Grok 4.7
- **Papel:** avaliador independente; esta sessão não implementou a F06
- **Branch:** `feat/f06-dashboard`
- **Commit avaliado:** `e99fd55e2a082cd22f968365402a838ebb65be3e`
- **HEAD conferido com:** `git rev-parse HEAD` → `e99fd55e2a082cd22f968365402a838ebb65be3e`
- **Veredito final:** `APROVADO`

Este relatório cobre o `contract.md` da F06 (F06-C01 a F06-C08), os critérios F06-AC1 a F06-AC4 do PRD, os critérios cruzados X12 a X16, os edge cases da spec e as verificações pedidas nesta rodada (evento publicado sem vendas, pendentes da vitrine e da API, confirmação e recusa, mudança de preço R03, check-in, cancelamento e isolamento R13).

## 1. Preparação

```bash
git fetch origin && git checkout -B feat/f06-dashboard origin/feat/f06-dashboard
git rev-parse HEAD
```

Resultado: `e99fd55e2a082cd22f968365402a838ebb65be3e`. Árvore limpa no início da avaliação.

Documentos lidos: `AGENTS.md`, `docs/PRD.md`, `docs/features/F06-dashboard/spec.md`, `plan.md`, `contract.md` e `state.json`.

O Docker não estava instalado na VM desta avaliação. Foi instalado Docker Engine + Compose v2 apenas para executar o harness; nenhum arquivo de aplicação, teste, script ou spec foi alterado durante a verificação.

`$WEB` = `$API` = `http://localhost:3000`. `$KEY` = `catraca-partner-key-dev`. A avaliação manual do contrato usou o modo padrão do Compose: `GATEWAY_DELAY_SCALE=1` no container `app`.

## 2. Comandos de harness

### 2.1 Primeira subida — `./scripts/up.sh`

Estado inicial: nenhum container em execução (`docker ps` vazio). A política `FORWARD` de `iptables-legacy` estava `DROP`; foi alterada para `ACCEPT` só no ambiente, para os containers `app` e `db` se alcançarem.

```bash
./scripts/up.sh
```

- Exit code: `0`
- Saída final: `Catraca no ar: http://localhost:3000  (API de parceiros no mesmo endereço)`
- Containers: `mba-ia-catraca-db-1` healthy, `mba-ia-catraca-app-1` healthy
- `GET /health` após a primeira subida: HTTP `200`, corpo `{"status":"ok"}`
- `printenv GATEWAY_DELAY_SCALE` no container `app`: `1`

Observação de ambiente (não bloqueante): o Compose emitiu `Docker Compose is configured to build using Bake, but buildx isn't installed`. O build e a subida concluíram mesmo assim.

### 2.2 Derrubada — `./scripts/down.sh`

```bash
./scripts/down.sh
```

- Exit code: `0`
- Saída: `Catraca derrubada.`
- `curl --max-time 3 http://localhost:3000/health` → `curl: (7) Failed to connect to localhost port 3000` (`curl_exit=7`, `http_code=000`)
- `docker ps` e `docker ps -a`: nenhum container
- `docker compose ps -a`: nenhum serviço
- Volume `mba-ia-catraca_catraca_pg` preservado

### 2.3 Segunda subida — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Volume `mba-ia-catraca_catraca_pg` reutilizado (o `down.sh` preserva o volume, conforme o próprio script)
- Containers novamente healthy
- `GET /health`: HTTP `200`, corpo `{"status":"ok"}`
- `GATEWAY_DELAY_SCALE` no container: `1`
- Seed após o restart: `organizador.a@catraca.local`, `organizador.b@catraca.local` e `participante@catraca.local` com `COUNT(*) = 1`; consulta `HAVING COUNT(*) > 1` devolveu 0 linhas

A sequência `up.sh` → `down.sh` → `up.sh` foi idempotente: a segunda subida não exigiu passo extra e a seed continuou utilizável.

### 2.4 Gates — `./scripts/gates.sh`

```bash
./scripts/gates.sh
echo "GATES_EXIT=$?"
```

- Exit code: `0`
- `npx tsc --noEmit` concluiu em silêncio (sucesso); conferência independente posterior: `TSC_EXIT=0`
- Lint: `eslint .` sem erros
- Testes: `Test Files  12 passed (12)` / `Tests  101 passed (101)`
- Linha final: `GATES OK`

Trecho observado:

```
> catraca@0.1.0 lint
> eslint .

> catraca@0.1.0 test
> vitest run

 RUN  v5.1.2 /agent/repos/mba-ia-catraca

 Test Files  12 passed (12)
      Tests  101 passed (101)
   Start at  13:41:44
   Duration  15.54s (tests 93%, import 5%, transform 2%)

GATES OK
GATES_EXIT=0
```

Os testes automatizados usam `GATEWAY_DELAY_SCALE=0.01` em `vitest.config.ts`. A verificação do contrato abaixo foi feita no servidor Docker com escala `1`.

## 3. Checklist do contrato

As verificações abaixo foram feitas contra o servidor vivo em `http://localhost:3000`, com login da seed, compras reais na vitrine e na API de parceiros, e SQL no PostgreSQL do Compose. Eventos de teste foram criados e publicados pela área do Organizador A. Os números do painel foram lidos pelos `data-testid` `dash-confirmed`, `dash-pending`, `dash-checkins`, `dash-available`, `dash-revenue` e `dash-refunded`.

| ID | Critério | Status | Evidência |
| --- | --- | --- | --- |
| F06-C01 | Abrir gestão de evento publicado sem vendas | PASS | Evento `evt_r47t4fb8` (`EVAL F06 C01 Fresh`, lotação 5, preço `10000` centavos, `published`). `GET /organizer/events/evt_r47t4fb8` como A → `200`. HTML com `Painel do evento` e os seis marcadores. Painel: Confirmados `0`, Pendentes `0`, Check-ins `0`, Vagas disponíveis `5`, Receita `R$ 0,00`, Estornados `0`. SQL: nenhum ticket no evento. |
| F06-C02 | Reproduzir E1: 2 compras `...0001` a R$ 100, recusa `...0004`, compra seguinte, preço → R$ 150, última compra | PASS | Evento `evt_a2qro5og` (`EVAL F06 C02 E1`, lotação 3, preço inicial R$ 100). Compra 1 na vitrine `...0001`: `tkt_60xqqznm` / `NR8BZ6DW`, `price_cents_paid=10000`, `confirmed` em `3.36 s`. Compra 2 na API `...0001`: `tkt_9nvadbjq` / `29YXV4ZG`, `confirmed` em `4.2 s`. Recusa API `...0004`: `tkt_3j8mohpi` / `YV7RLHB7`; enquanto `pending`, painel Confirmados `2`, Pendentes `1`, Vagas `0`, Receita `R$ 200,00`; `declined` em `40.19 s`; depois Confirmados `2`, Pendentes `0`, Vagas `1`, Receita `R$ 200,00`. `POST .../edit` com preço `150,00` → `302`; SQL `price_cents=15000`. Compra 3 na vitrine `...0001`: `tkt_cslb2kfd` / `MSABLZAY`, `price_cents_paid=15000`, `confirmed` em `3.77 s`. Compra 4 na API → `409` `{"error":"sold_out"}`. SQL dos confirmados: `10000`, `10000`, `15000`. Painel: Confirmados `3`, Pendentes `0`, Check-ins `0`, Vagas `0`, Receita `R$ 350,00`, Estornados `0`. |
| F06-C03 | Check-in de um confirmado; recarregar painel | PASS | No mesmo E1 `evt_a2qro5og`, antes do check-in: Confirmados `3`, Check-ins `0`, Receita `R$ 350,00`. `POST /organizer/events/evt_a2qro5og/checkin` com `code=NR8BZ6DW` → `200`, `Entrada liberada`. Recarga do painel: Check-ins `1`; Confirmados `3` inalterado; Receita `R$ 350,00` inalterada; Pendentes `0`; Vagas `0`; Estornados `0`. Partner GET `tkt_60xqqznm`: `status: "confirmed"`, `checkedIn: true`. SQL: `confirmed\|true`. |
| F06-C04 | Compra `pending` ainda não resolvida | PASS | Evento `evt_t8g8yunv` (`EVAL F06 C04 Pending`, lotação 4). API `...0003`: `202` `{ ticketId: "tkt_vq1y23m4", code: "M79NNPGH", status: "pending" }` em `0.003 s`. Consulta imediata: `status: "pending"`. Painel: Confirmados `0`, Pendentes `1`, Check-ins `0`, Vagas `3`, Receita `R$ 0,00`, Estornados `0`. SQL ocupadas (`pending`+`confirmed`) = `1`. |
| F06-C05 | Compra só pela API | PASS | Evento `evt_oi68o2rt` (`EVAL F06 C05 Partner Only`, lotação 4). API `...0001` `tkt_bkkgdf78` → `confirmed` em `2.53 s`. API `...0003` `tkt_en4kyr28` ainda `pending` na leitura do painel. SQL: ambos `channel=partner`. Painel: Confirmados `1`, Pendentes `1`, Check-ins `0`, Vagas `2`, Receita `R$ 100,00`, Estornados `0`. A venda da API entrou em Confirmados, Pendentes e Vagas como a vitrine. |
| F06-C06 | Cancelar evento com 1 confirmado | PASS | Evento `evt_w3gdd9p2` (`EVAL F06 C06 Cancel`, lotação 4). API `...0001` `tkt_y4qa1bvp` / `6XLAQ9G6` `confirmed`; check-in `Entrada liberada`. Painel antes: Confirmados `1`, Check-ins `1`, Vagas `3`, Receita `R$ 100,00`, Estornados `0`. `POST .../cancel` → `302`, `Location: /organizer/events/evt_w3gdd9p2`. Ticket → `refunded` (`checkedIn: true`). Painel depois: Confirmados `0`, Pendentes `0`, Check-ins `0`, Vagas `0`, Receita `R$ 0,00`, Estornados `1`. SQL evento `cancelled`; ticket `refunded\|true\|10000\|partner`. |
| F06-C07 | Como B, abrir gestão do evento de A | PASS | Evento `evt_0yola7jq` (`Evento Secreto Painel A`, local `Local secreto painel`) com confirmado `tkt` da API e painel do dono Confirmados `1`, Receita `R$ 100,00`. Como B: `GET /organizer/events/evt_0yola7jq` → `404`, `Página não encontrada`. Corpo sem nome, local, id, ticket, código, `Painel do evento`, marcadores `dash-*` nem `R$ 100,00`. |
| F06-C08 | Evento cancelado | PASS | No evento cancelado `evt_w3gdd9p2`, `dash-available` = `0`. O helper R05 da F01 (`src/lib/seats.ts`) é o mesmo usado por `loadDashboardMetrics`. |

## 4. Verificações adicionais desta rodada

### 4.1 Pendentes combinados da vitrine e da API

Evento `evt_0ibyx4aw` (`EVAL F06 Pending Combined`, lotação 4). Compra na vitrine `...0003`: `302` `/my-tickets` em `0.004 s`, `tkt_vxy90xho` / `W3RUH7J8` `pending`, canal `storefront`. Compra na API `...0003`: `202` `tkt_5pbwsa3p` / `R8432UJP` `pending` em `0.004 s`. Painel lido `0.146 s` depois das duas compras, com os dois ingressos ainda `pending`: Confirmados `0`, Pendentes `2`, Check-ins `0`, Vagas `2`, Receita `R$ 0,00`, Estornados `0`. SQL ocupadas = `2`. A receita permaneceu `R$ 0,00` enquanto os pendentes ocupavam vaga.

### 4.2 Confirmados, recusa e liberação de vaga

Evento `evt_3oylpu94` (`EVAL F06 Confirmed Declined`, lotação 4). API `...0001` `tkt_mdaisyip` → `confirmed` em `2.53 s`. API `...0002` `tkt_9a58xzya` → `declined` em `2.1 s`. Painel: Confirmados `1`, Pendentes `0`, Vagas `3`, Receita `R$ 100,00`, Estornados `0`. SQL: `confirmed\|false\|10000\|partner` e `declined\|false\|10000\|partner`. O recusado ficou fora de Confirmados e da Receita; a vaga voltou a ficar disponível. Ocupadas = `1`.

### 4.3 Receita histórica após mudança de preço (R03)

No E1, os `price_cents_paid` dos confirmados foram `10000 + 10000 + 15000`. O painel mostrou `R$ 350,00`, e não `3 × 15000`. A compra recusada gravou `10000` e não entrou na soma.

Leitura literal da frase do contrato (“3ª compra a R$ 100, preço → R$ 150, 4ª compra”), no evento `evt_hzfrvft6` com lotação 3: as três compras confirmadas ficaram a `10000`, a 4ª respondeu `409 sold_out` e o painel mostrou Receita `R$ 300,00`. Os números exigidos pelo próprio item (`Confirmados 3`, `Vagas 0`, `R$ 350,00`) só fecham se a vaga restante for vendida depois da mudança para R$ 150. A implementação cumpriu o efeito observável contratado.

### 4.4 Cancelamento com confirmados, check-in e pendente

Evento `evt_8kca8hd1` (`EVAL F06 Cancel Rich`, lotação 5). Antes do cancelamento: Confirmados `2`, Pendentes `1`, Check-ins `1`, Vagas `2`, Receita `R$ 200,00`, Estornados `0`. Depois: Confirmados `0`, Pendentes `0`, Check-ins `0`, Vagas `0`, Receita `R$ 0,00`, Estornados `2` (igual aos confirmados anteriores). SQL: `tkt_xgg3qopm` `refunded` com check-in, `tkt_d7ms2h4j` `refunded`, `tkt_cl37pg5y` `cancelled`.

### 4.5 Isolamento R13 além do item C07

No mesmo evento secreto `evt_0yola7jq`:

- Visitante sem cookie: `GET /organizer/events/evt_0yola7jq` → `302`, `Location: /login`, sem métricas nem nome.
- Participante autenticado: mesmo GET → `403`, `Acesso negado`, sem métricas nem nome.
- Organizador B: `404` sem vazamento, conforme C07.

### 4.6 Formato da receita e rascunho

Evento `evt_v5phn5uj` publicado a `1234,56`, uma compra API confirmada: `dash-revenue` = `R$ 1.234,56` (espaço ASCII depois de `R$`, milhar com ponto, decimal com vírgula).

Rascunho `evt_qiixjx1y` (lotação 7) na gestão do dono também exibiu o painel: zeros, vagas `7`, receita `R$ 0,00`.

### 4.7 Definição única de vagas (X12)

`src/dashboard/metrics.ts` importa `availableSeats` de `src/lib/seats.ts`. No evento fresco, vagas = capacidade. Com pendente, vagas = capacidade − (`pending` + `confirmed`). No evento cancelado, `dash-available` = `0`.

## 5. Mapeamento PRD

| Critério PRD | Itens | Status |
| --- | --- | --- |
| F06-AC1 | F06-C01, F06-C02, F06-C05 | PASS |
| F06-AC2 | F06-C02, F06-C03, F06-C04, F06-C06 | PASS |
| F06-AC3 | F06-C02, F06-C08 | PASS |
| F06-AC4 | F06-C07 | PASS |
| X12 (F06→F01) | F06-C01, F06-C08 | PASS |
| X13 (F06→F02) | F06-C01, F06-C07 | PASS |
| X14 (F06→F03) | F06-C02, F06-C05 | PASS |
| X15 (F06→F04) | F06-C03 | PASS |
| X16 (F06→F05) | F06-C06 | PASS |

## 6. Defeitos, lacunas e observações

**Defeitos bloqueantes:** nenhum.

**Observações não bloqueantes:**

1. `AGENTS.md` descreve relatórios em `docs/features/<ID>-<slug>/reports/<YYYY-MM-DD>-<hhmm>-<sha7>.md`. Esta rodada gravou o relatório em `docs/features/F06-dashboard/eval-01.md`, conforme a instrução desta avaliação e o padrão de F01 a F05.
2. O texto de F06-C02 lista “3ª compra a R$ 100, preço → R$ 150, 4ª compra”, mas o efeito observável pede Receita `R$ 350,00` com Confirmados `3` e Vagas `0`. Com lotação 3, essa ordem literal produz `R$ 300,00`. O fluxo que reproduz `100 + 100 + 150` foi o usado no PASS de C02.
3. Os testes de `./scripts/gates.sh` aceleram o gateway com `GATEWAY_DELAY_SCALE=0.01`. A aceitação do contrato usou o Compose padrão com escala `1`, inclusive a recusa lenta `...0004` em `40.19 s`.
4. O preço do evento na página de gestão continua formatado com espaço não separável (`R$\xa01.234,56`), comportamento anterior da F02. A receita do painel usa o formato contratado `R$ 1.234,56`.
5. O Docker não vinha instalado nesta VM; a instalação ficou restrita ao ambiente da avaliação. Também foi necessário liberar a política `FORWARD` do `iptables-legacy` para o harness alcançar a rede dos containers.

## 7. Veredito

`APROVADO`

Todos os itens F06-C01 a F06-C08 passaram na verificação independente contra o servidor em Docker, o PostgreSQL e o `./scripts/gates.sh`. A F06 pode ser marcada como concluída em `state.json`.
