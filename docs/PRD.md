# PRD — Catraca

Fonte: brief do produto (regras R01–R13, gateway simulado e API de parceiros de contrato fixo).
Este PRD é a fonte de verdade das features, dependências, waves e critérios de aceite.
Specs, planos e contratos ficam em `docs/features/<ID>-<slug>/`. O estado vivo fica em `state.json`.

## 1. Visão

A Catraca vende ingressos para eventos pequenos: shows em bar, workshops e meetups.

Quatro papéis:

- **Visitante**: sem login, vê a vitrine pública.
- **Participante**: cria a própria conta (nome, e-mail e senha), entra, sai, compra ingressos e consulta "Meus ingressos".
- **Organizador**: não se cadastra pelo produto; as contas vêm da seed (Organizador A e Organizador B). Cria e opera os próprios eventos.
- **Parceiro**: sistema externo que vende ingressos pela API de parceiros, autenticado com o cabeçalho `X-Api-Key`.

Status do ingresso (rótulo na UI / valor na API):

| Rótulo pt-BR | Valor na API | Quando se aplica |
| --- | --- | --- |
| pendente | `pending` | compra criada, aguardando o gateway |
| confirmado | `confirmed` | gateway aprovou |
| recusado | `declined` | gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

Check-in **não** é um status: é o booleano `checkedIn` / coluna `checked_in`.

A falha típica deste produto é cada feature funcionar sozinha e quebrar na junção. Por isso cada feature declara o que **Provê** e o que **Consome**, e cada aresta do grafo tem pelo menos um critério cross-feature.

## 2. Decisões de arquitetura

Valem para todas as features:

- Stack: Node.js 22 LTS + TypeScript + Express + EJS (HTML renderizado no servidor) + PostgreSQL 16 (`pg` com migrações SQL) + Vitest + Supertest + ESLint.
- Tudo sobe com Docker Compose (`db` + `app` na porta 3000). `$WEB` = `$API` = `http://localhost:3000`.
- Um único processo serve vitrine, área do organizador e API de parceiros.
- Preço persistido em `price_cents` (inteiro > 0). Cada ingresso grava `price_cents_paid` no momento da compra.
- **R05** tem uma definição única: vagas ocupadas = ingressos `pending` + `confirmed`. Vagas disponíveis = `capacity - occupied`, ou `0` se o evento estiver cancelado.
- **R07**: toda compra roda em transação PostgreSQL com `SELECT ... FOR UPDATE` na linha do evento, conta as vagas ocupadas e só então insere o ingresso.
- Gateway simulado: a compra responde `pending` na hora; um resolvedor assíncrono aplica o resultado quando o atraso vence. Atraso padrão segue o brief (2–5 s / 30–40 s). Testes podem reduzir o atraso com `GATEWAY_DELAY_SCALE`.
- Resposta tardia do gateway só altera ingresso ainda `pending` (`UPDATE ... WHERE status = 'pending'`).
- IDs: eventos `evt_` + 8 caracteres; ingressos `tkt_` + 8 caracteres. Código de check-in: 8 caracteres `[A-HJ-NP-Z2-9]`.
- Horário: `startsAt` interpretado e devolvido com offset `-03:00`.
- Documentação em pt-BR; código, identificadores e comentários em en-US.

## 3. Features

| ID | Pasta | Nome | Wave | Regras principais |
| --- | --- | --- | --- | --- |
| F01 | `docs/features/F01-auth-foundation/` | Fundação, Autenticação, Seed e Isolamento de Acesso | 1 | R05 (base), R13 |
| F02 | `docs/features/F02-events-showcase/` | Gestão de Eventos, Vitrine Pública e Listagem de Parceiros | 2 | R01–R04, R02, R13 |
| F03 | `docs/features/F03-purchases-gateway/` | Compras, Concorrência (R07), Gateway Simulado e API de Compras/Ingressos | 3 | R03, R05–R09, R07 |
| F04 | `docs/features/F04-checkin/` | Check-in de Ingressos na Página de Gestão | 4 (paralela) | R10, R13 |
| F05 | `docs/features/F05-cancellation/` | Cancelamento Irreversível e Estorno/Cancelamento em Lote | 4 (paralela) | R11, R05 |
| F06 | `docs/features/F06-dashboard/` | Painel de Métricas e Receita do Evento | 5 | R12, R03 |

### 3.1 Provê / Consome

| Feature | Provê | Consome |
| --- | --- | --- |
| F01 | schema (`users`, `sessions`, `events`, `tickets`), pool/`tx`, seed idempotente (2 organizadores + 1 participante), cadastro/login/logout do participante, sessão e `requireRole`, guards da área `/organizer`, helper de vagas (R05), layout EJS, scripts `up`/`down`/`gates`, `GET /health` | — |
| F02 | CRUD de eventos do organizador, publicação, página `/organizer/events/:id`, isolamento por dono, vitrine pública, `GET /api/partner/events` | F01 (auth, guards, schema, seed, layout, seats) |
| F03 | compra na vitrine, "Meus ingressos", serviço único de compra com lock R07, gateway simulado, resolvedor, `POST /api/partner/events/:eventId/purchases`, `GET /api/partner/tickets/:ticketId` | F01 (auth, db, seats, sessão), F02 (evento publicado, preço, lotação, página de gestão, listagem de parceiros) |
| F04 | formulário e `POST` de check-in na página de gestão, as 5 mensagens de R10, marcação de `checked_in` | F01 (auth, guards), F02 (página de gestão e `loadOwnedEvent`), F03 (ingressos com `code`, `status`, `checked_in`) |
| F05 | cancelamento irreversível de evento publicado, transição em lote `pending`→`cancelled` e `confirmed`→`refunded` em até 10 s | F01 (auth, guards), F02 (página de gestão, publicação, vitrine/API), F03 (ingressos e guarda do gateway) |
| F06 | painel na página de gestão com as 6 métricas de R12 | F01 (seats), F02 (página de gestão), F03 (ingressos e `price_cents_paid`), F04 (`checked_in`), F05 (`refunded` / evento cancelado) |

### 3.2 Grafo de dependências

```mermaid
flowchart TD
  F01["F01 Fundação e autenticação"]
  F02["F02 Eventos, vitrine e listagem"]
  F03["F03 Compras, gateway e API de compra"]
  F04["F04 Check-in"]
  F05["F05 Cancelamento"]
  F06["F06 Painel"]
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F01 --> F04
  F02 --> F04
  F03 --> F04
  F01 --> F05
  F02 --> F05
  F03 --> F05
  F01 --> F06
  F02 --> F06
  F03 --> F06
  F04 --> F06
  F05 --> F06
```

| De (consome) | Para (provê) | O que atravessa a aresta |
| --- | --- | --- |
| F02 | F01 | sessão de organizador, guards, schema `events`, layout |
| F03 | F01 | sessão de participante, schema `tickets`, helper de vagas |
| F03 | F02 | evento publicado, preço, lotação, vitrine e listagem de parceiros |
| F04 | F01 | organizador autenticado e isolamento de papel |
| F04 | F02 | página `/organizer/events/:id` e `loadOwnedEvent` |
| F04 | F03 | ingresso com `code`, `status` e `event_id` |
| F05 | F01 | organizador autenticado e isolamento de papel |
| F05 | F02 | página de gestão, vitrine e listagem de parceiros |
| F05 | F03 | ingressos `pending`/`confirmed` e resolvedor do gateway |
| F06 | F01 | helper de vagas (R05) |
| F06 | F02 | página de gestão do evento |
| F06 | F03 | ingressos, canal de venda e `price_cents_paid` |
| F06 | F04 | `checked_in` dos ingressos confirmados |
| F06 | F05 | status `refunded` e evento cancelado |

F04 e F05 **não** dependem uma da outra: a Wave 4 as implementa em paralelo. O encontro (check-in em evento cancelado) é contrato de dados no schema e é revalidado na `main` depois do merge das duas.

### 3.3 Waves

| Wave | Features | Execução |
| --- | --- | --- |
| 0 | PRD, specs, contratos, harness, `AGENTS.md`, `state.json` | fundação documental |
| 1 | F01 | sequencial |
| 2 | F02 | sequencial (consome F01) |
| 3 | F03 | sequencial (consome F01 e F02) |
| 4 | **F04 ∥ F05** | **wave paralela**: branch/worktree próprio por feature, PRs para `main` |
| 5 | F06 | sequencial (consome F01–F05) |

A Wave 4 é a wave paralela obrigatória: F04 e F05 partem da mesma `main` ao mesmo tempo.

## 4. Interfaces compartilhadas

Rotas e marcadores estáveis (avaliador e testes dependem deles):

- Auth: `GET/POST /register` (`name`, `email`, `password`), `GET/POST /login` (`email`, `password`), `POST /logout`, `GET /health`.
- Organizador: `GET /organizer/events`, `GET/POST /organizer/events/new`, `GET /organizer/events/:id`, `POST /organizer/events/:id/edit`, `POST /organizer/events/:id/publish`, `POST /organizer/events/:id/cancel`, `POST /organizer/events/:id/checkin` (`code`).
- Vitrine: `GET /`, `GET /events/:id`, `POST /events/:id/purchase` (`cardNumber`), `GET /my-tickets`.
- Parceiro: contrato fixo do brief (`X-Api-Key` em todas as rotas).
- Erro de formulário: `data-testid="form-error"`.
- Check-in: `data-testid="checkin-message"`.
- Painel: `data-testid` `dash-confirmed`, `dash-pending`, `dash-checkins`, `dash-available`, `dash-revenue`, `dash-refunded`. Receita no formato `R$ 350,00`.
- "Meus ingressos": cada linha `data-testid="ticket-row"` com evento, rótulo do status e código.
- Serviço de compra: `createPurchase({ eventId, buyerEmail, cardNumber, userId, channel })`. Ordem de recusa: corpo/cartão inválido → evento indisponível → sem vaga.

Seed (também no README):

| Papel | E-mail | Senha |
| --- | --- | --- |
| Organizador A | `organizador.a@catraca.local` | `catraca123` |
| Organizador B | `organizador.b@catraca.local` | `catraca123` |
| Participante | `participante@catraca.local` | `catraca123` |
| Parceiro | `X-Api-Key: catraca-partner-key-dev` | — |

## 5. Critérios de aceite

Convenção: `Fxx-ACn` = critério da feature; `Xnn` = critério cross-feature. Cada critério cita as regras que cobre.

### F01 — Fundação, Autenticação, Seed e Isolamento de Acesso

- **F01-AC1** Em clone limpo, `./scripts/up.sh` deixa `$WEB/health` respondendo `200`, com a seed carregada, sem outro passo.
- **F01-AC2** A seed cria Organizador A, Organizador B e um participante; rodar de novo (ou subir de novo) não falha nem duplica contas.
- **F01-AC3** Participante se cadastra com nome, e-mail e senha, entra e sai; e-mail repetido é rejeitado; senha nunca é persistida em texto.
- **F01-AC4** Organizador não se cadastra pelo produto; as contas de organizador existem só pela seed.
- **F01-AC5** Visitante e participante não acessam `/organizer/*` e não veem dados de evento nessa área (R13).
- **F01-AC6** `./scripts/down.sh` encerra o que a subida iniciou: a porta do produto deixa de responder e nenhum container do projeto permanece em execução.
- **F01-AC7** `./scripts/gates.sh` roda typecheck, lint e testes automatizados e passa.
- **F01-AC8** O produto sobe em modo simulado, sem chave de pagamento real.
- **F01-AC9** O helper de vagas define ocupadas = `pending` + `confirmed` e disponíveis = `capacity - occupied` (`0` se cancelado) (R05).
- **F01-AC10** `AGENTS.md` na raiz traz subir, derrubar, gates e o mapa dos artefatos; `CLAUDE.md` aponta para ele.

### F02 — Gestão de Eventos, Vitrine Pública e Listagem de Parceiros

- **F02-AC1** Criar evento exige nome, `startsAt`, local, lotação inteira ≥ 1 e preço em reais > 0 (`price_cents` > 0). `startsAt` no passado é rejeitado ao criar e ao editar (R01).
- **F02-AC2** Evento nasce `draft`. Só evento `published` e não cancelado aparece na vitrine e em `GET /api/partner/events` (R02).
- **F02-AC3** Reduzir a lotação abaixo das vagas ocupadas é rejeitado; aumentar é aceito (R03, R05).
- **F02-AC4** Alterar o preço do evento não reescreve `price_cents_paid` de ingressos já emitidos (R03).
- **F02-AC5** Cada evento tem página de gestão em `/organizer/events/:id`, com edição e publicação (R04).
- **F02-AC6** Organizador A não vê nem opera evento de B, inclusive pelo URL direto; a resposta não revela nome, números nem ingressos (R13).
- **F02-AC7** `GET /api/partner/events` devolve `200` com `{ id, name, startsAt, priceCents, availableSeats }` apenas de publicados não cancelados; `availableSeats` segue R05 (R02, R05).
- **F02-AC8** Sem `X-Api-Key` ou com chave inválida, `GET /api/partner/events` responde `401` `{"error":"unauthorized"}`.

### F03 — Compras, Controle de Concorrência, Gateway Simulado e API de Compras/Ingressos

- **F03-AC1** Compra na vitrine (participante autenticado) cria 1 ingresso `pending`, ocupa vaga na hora e responde sem esperar o gateway (R06).
- **F03-AC2** Cartão que não tem 16 dígitos rejeita a compra antes de criar ingresso.
- **F03-AC3** Sem vaga, a vitrine exibe `Ingressos esgotados` e a API responde `409` `{"error":"sold_out"}` (R07).
- **F03-AC4** 30 compras simultâneas em evento de lotação 5 resultam em exatamente 5× `202` e 25× `409`; vagas ocupadas nunca passam da lotação. A garantia é transação + `SELECT ... FOR UPDATE` na linha de `events` (R07).
- **F03-AC5** Gateway: final `0001` aprova em 2–5 s; `0002` recusa em 2–5 s; `0003` aprova em 30–40 s; `0004` recusa em 30–40 s; qualquer outro final de 16 dígitos recusa em 2–5 s. Modo padrão usa esses atrasos; `GATEWAY_DELAY_SCALE` só acelera testes (R08).
- **F03-AC6** Aprovado → `confirmed`. Recusado → `declined` e a vaga é liberada (R05, R08).
- **F03-AC7** Cada ingresso tem `code` único. Em "Meus ingressos" o participante vê evento, rótulo pt-BR do status e código (R09).
- **F03-AC8** O ingresso grava `price_cents_paid` com o preço vigente na compra (R03).
- **F03-AC9** `POST /api/partner/events/:eventId/purchases` segue o contrato: `202` `{ ticketId, code, status: "pending" }`; erros na ordem `422 invalid_request` → `404 event_not_available` → `409 sold_out` (R06, R07).
- **F03-AC10** `GET /api/partner/tickets/:ticketId` devolve `{ ticketId, code, eventId, status, checkedIn }` ou `404` `{"error":"ticket_not_found"}`. Sem chave ou chave inválida, as rotas de compra/consulta respondem `401` `{"error":"unauthorized"}`.
- **F03-AC11** Compra pendente ocupa vaga até a resposta do gateway (R05, R06).
- **F03-AC12** Visitante deslogado que tenta comprar na vitrine é enviado ao login e nenhum ingresso é criado.

### F04 — Check-in de Ingressos na Página de Gestão

- **F04-AC1** Na página de gestão, o check-in por `code` aplica a primeira condição verdadeira, nesta ordem: código inexistente ou de outro evento → `Ingresso inválido para este evento`; evento cancelado → `Evento cancelado`; status diferente de `confirmed` → `Ingresso não confirmado`; já utilizado → `Ingresso já utilizado`; senão marca `checked_in = true` e exibe `Entrada liberada` (R10).
- **F04-AC2** `Entrada liberada` não altera o status `confirmed`; só marca o check-in (R10).
- **F04-AC3** Check-in só ocorre na gestão do próprio organizador; POST em evento alheio não revela dados (R13).

### F05 — Cancelamento Irreversível de Evento e Estorno/Cancelamento em Lote

- **F05-AC1** O organizador cancela evento publicado; o cancelamento é irreversível: some da vitrine e da API, não pode ser editado nem republicado (R11).
- **F05-AC2** Evento cancelado recusa compra pela API com `404` `{"error":"event_not_available"}` e tem vagas disponíveis = 0 (R05, R11).
- **F05-AC3** Em até 10 s, `confirmed` → `refunded` e `pending` → `cancelled` (R11).
- **F05-AC4** Resposta tardia do gateway não altera ingresso `cancelled` nem `refunded` (R11).
- **F05-AC5** Só o dono cancela; outro organizador não cancela nem vê o evento (R13).

### F06 — Painel de Métricas e Receita do Evento

- **F06-AC1** O painel na página de gestão mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados, contando vitrine + API (R12).
- **F06-AC2** Confirmados = ingressos `confirmed`, inclusive com check-in. Check-ins = `confirmed` com `checked_in = true`. Pendentes = `pending`. Estornados = `refunded` (R12).
- **F06-AC3** Vagas disponíveis seguem R05. Receita = soma de `price_cents_paid` dos `confirmed`, formatada em R$ (R03, R12).
- **F06-AC4** Só o organizador dono vê o painel do evento (R12, R13).

### Critérios cross-feature (um por aresta do grafo)

- **X01 (F02→F01)** Organizador da seed entra por `/login` (F01) e abre `/organizer/events`; participante e visitante são bloqueados nessa mesma área (R13).
- **X02 (F03→F01)** Participante autenticado (F01) compra na vitrine e só ele vê o ingresso em "Meus ingressos" (R09).
- **X03 (F03→F02)** Evento publicado em F02 aparece na vitrine com vagas = lotação; em rascunho não aparece e não aceita compra (R02).
- **X04 (F03→F02)** Depois de esgotar, aumentar a lotação em F02 reabre a compra; reduzir abaixo das ocupadas (incluindo `pending`) é rejeitado (R03, R05).
- **X05 (F03→F02)** Mudar o preço em F02 não altera `price_cents_paid` de compras anteriores; a compra seguinte usa o preço novo (R03).
- **X06 (F04→F01)** Só organizador autenticado envia check-in; participante e visitante não acessam o POST de check-in (R13).
- **X07 (F04→F02)** O formulário de check-in vive em `/organizer/events/:id`; Organizador B não faz check-in no evento de A (R04, R13).
- **X08 (F04→F03)** Check-in aceita código de ingresso da vitrine e da API quando `confirmed`; `pending`/`declined` → `Ingresso não confirmado`; código de outro evento → `Ingresso inválido para este evento` (R09, R10).
- **X09 (F05→F01)** Só organizador autenticado cancela; participante e visitante não acessam o POST de cancelamento (R13).
- **X10 (F05→F02)** Evento cancelado some da vitrine e de `GET /api/partner/events` e a página de gestão recusa edição e republicação (R02, R11).
- **X11 (F05→F03)** Cancelar estorna confirmados e cancela pendentes em ≤ 10 s; após o gateway lento responder, os status permanecem; compra na API responde `404 event_not_available` (R11).
- **X12 (F06→F01)** Vagas disponíveis do painel usam a definição de R05 da F01 (ocupadas = `pending` + `confirmed`; `0` se cancelado) (R05, R12).
- **X13 (F06→F02)** O painel aparece na página `/organizer/events/:id` do dono; Organizador B não vê o painel do evento de A (R04, R13).
- **X14 (F06→F03)** Compras da vitrine e da API entram no painel; receita usa o preço pago de cada compra, inclusive após mudança de preço (R03, R12).
- **X15 (F06→F04)** Check-in bem-sucedido incrementa Check-ins em 1 e mantém Confirmados (R10, R12).
- **X16 (F06→F05)** Depois do cancelamento, o painel mostra Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 0,00 e Estornados igual ao número de confirmados anteriores (R11, R12).

Cobertura das regras:

- R01: F02-AC1
- R02: F02-AC2, F02-AC7, X03, X10
- R03: F02-AC3, F02-AC4, F03-AC8, X04, X05, F06-AC3, X14
- R04: F02-AC5, X07, X13
- R05: F01-AC9, F02-AC3, F02-AC7, F03-AC6, F03-AC11, F05-AC2, F06-AC3, X04, X12
- R06: F03-AC1, F03-AC9, F03-AC11
- R07: F03-AC3, F03-AC4, F03-AC9
- R08: F03-AC5, F03-AC6
- R09: F03-AC7, X02, X08
- R10: F04-AC1, F04-AC2, X08, X15
- R11: F05-AC1, F05-AC2, F05-AC3, F05-AC4, X10, X11, X16
- R12: F06-AC1, F06-AC2, F06-AC3, F06-AC4, X12, X13, X14, X15, X16
- R13: F01-AC5, F02-AC6, F04-AC3, F05-AC5, F06-AC4, X01, X06, X07, X09, X13

## 6. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual: nenhum critério avalia design.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real: recarregar a página para ver o status novo basta.
- Fuso horário configurável: o produto usa `-03:00`.
- Recuperação de senha, paginação e internacionalização.
- Observabilidade extra (Prometheus, Grafana, Jaeger, Loki) e OpenAPI/Swagger.

## 7. Processo

Spec → plano → contrato (por feature) → implementação em branch própria → avaliação por agente de contexto separado → correção → nova avaliação → merge por PR.

Relatórios em `docs/features/<ID>-<slug>/eval-NN.md` são imutáveis (um arquivo novo por avaliação). Quem implementa não avalia. O arquivo `state.json` registra status, wave, dependências e o caminho do relatório mais recente.
