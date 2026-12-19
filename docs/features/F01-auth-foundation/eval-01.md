# Avaliação independente — F01 Fundação, Autenticação, Seed e Isolamento de Acesso

- **Data e hora (Brasília, UTC-3):** 2026-12-19 09:34:45 -03
- **Ferramenta:** Grok Build, Cloud Agent em VM Linux (Ubuntu 24.04), Docker Engine 29.1.3 e Docker Compose 2.40.3
- **Modelo:** Grok 4.7
- **Papel:** avaliador independente; esta sessão não implementou a F01
- **Branch:** `feat/f01-auth-foundation`
- **Commit avaliado:** `4934bb1b8e035c251b11ab8a88438a0822c0bcf7`
- **HEAD conferido com:** `git rev-parse HEAD` → `4934bb1b8e035c251b11ab8a88438a0822c0bcf7`
- **Veredito final:** `APROVADO`

Este relatório cobre o `contract.md` da F01 (F01-C01 a F01-C15), os critérios F01-AC1 a F01-AC10 do PRD, os edge cases da spec e as verificações pedidas nesta rodada (seed, cadastro/login/logout, persistência de sessão, isolamento R13 e middleware `X-Api-Key`).

## 1. Preparação

```bash
git fetch origin && git checkout -B feat/f01-auth-foundation origin/feat/f01-auth-foundation
git rev-parse HEAD
```

Resultado: `4934bb1b8e035c251b11ab8a88438a0822c0bcf7`. Árvore limpa no início da avaliação.

Documentos lidos: `AGENTS.md`, `docs/PRD.md`, `docs/features/F01-auth-foundation/spec.md`, `plan.md`, `contract.md` e `state.json`.

O Docker não estava instalado na VM desta avaliação. Foi instalado Docker Engine + Compose v2 apenas para executar o harness; nenhum arquivo de aplicação, teste, script ou spec foi alterado durante a verificação.

`$WEB` = `http://localhost:3000`.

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

### 2.3 Segunda subida — `./scripts/up.sh`

```bash
./scripts/up.sh
```

- Exit code: `0`
- Volume `mba-ia-catraca_catraca_pg` reutilizado (o `down.sh` preserva o volume, conforme o próprio script)
- Containers novamente healthy
- `GET /health`: HTTP `200`, corpo `{"status":"ok"}`

A sequência `up.sh` → `down.sh` → `up.sh` foi idempotente: a segunda subida não exigiu passo extra e a seed continuou utilizável.

### 2.4 Gates — `./scripts/gates.sh`

```bash
./scripts/gates.sh
echo "GATES_EXIT=$?"
```

- Exit code: `0`
- `npx tsc --noEmit` concluiu em silêncio (sucesso); conferência independente posterior: `TSC_EXIT=0`
- Lint: `eslint .` sem erros
- Testes: `Test Files  2 passed (2)` / `Tests  17 passed (17)`
- Linha final: `GATES OK`

Trecho observado:

```
> catraca@0.1.0 lint
> eslint .

> catraca@0.1.0 test
> vitest run

 RUN  v5.1.2 /agent/repos/mba-ia-catraca

 Test Files  2 passed (2)
      Tests  17 passed (17)
   Start at  12:34:26
   Duration  1.67s (tests 80%, import 13%, transform 7%)

GATES OK
GATES_EXIT=0
```

## 3. Checklist do contrato

| ID | Critério | Status | Evidência |
| --- | --- | --- | --- |
| F01-C01 | `GET /health` responde `200` | PASS | `curl -s -o /dev/null -w "%{http_code}" $WEB/health` → `200`. Corpo: `{"status":"ok"}`. |
| F01-C02 | Login do Organizador A e acesso a `/organizer` | PASS | `POST /login` com `organizador.a@catraca.local` / `catraca123` → `302`, `Location: /organizer`, `Set-Cookie: catraca_session=...; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`. `GET /organizer` com o cookie → `200`, HTML com `Área do organizador`. |
| F01-C03 | Login do Organizador B e do participante da seed | PASS | Organizador B: `POST /login` → `302`, `Location: /organizer`; `GET /organizer` → `200`. Participante: `POST /login` → `302`, `Location: /`; `GET /` → `200`, HTML com `Participante`, `Meus ingressos` e `Sair`. |
| F01-C04 | `down.sh` + `up.sh`; seed sem duplicata; logins continuam válidos | PASS | Segunda subida exit `0`. SQL `SELECT email, COUNT(*) FROM users GROUP BY email` devolveu `1` para as três contas da seed. `SELECT email, COUNT(*) FROM users GROUP BY email HAVING COUNT(*) > 1` → 0 linhas. Logins posteriores das três contas → `302`. |
| F01-C05 | Cadastro, login e logout do participante | PASS | `POST /register` com `Avaliacao F01` / `eval.f01.1797683652@example.test` / `senha-avaliacao` → `302`, `Location: /`, cookie `HttpOnly`. SQL: `role=participant`, hash `$2b$...` diferente da senha. `POST /logout` → `302`, cookie `Max-Age=0`. Novo `POST /login` → `302`. `GET /` autenticado mostrou `Avaliacao F01` e `Sair`. Após logout, `GET /organizer` → `302` `Location: /login`; `GET /` voltou a mostrar `Entrar` e `Cadastrar`. |
| F01-C06 | E-mail duplicado rejeitado | PASS | `POST /register` com `Participante@Catraca.Local` → `409`. HTML contém `data-testid="form-error"` e `Este e-mail já está cadastrado.` Contagem de usuários: `4` antes e `4` depois. `participante@catraca.local` permanece com `COUNT(*) = 1`. |
| F01-C07 | Senha da seed não está em texto | PASS | `SELECT password_hash FROM users WHERE email = 'participante@catraca.local'` → `$2b$10$rOAwMCL8wMUVBR1pJ3stk.1tNCxaes0iI0DQliLvCQ1KeptaKOFsu` (60 caracteres, prefixo `$2b$10$`). Comparação independente com bcrypt: `matches_catraca123 true`, `is_plaintext false`. As três contas da seed também estão hasheadas. |
| F01-C08 | Não há cadastro de organizador | PASS | `GET /register` → `200`. Página: `Crie sua conta de participante com nome, e-mail e senha.` Sem campo `role` e sem menção a organizador. `POST /register` com `role=organizer` criou `fake.organizer.1797683652@example.test` com `role=participant`. |
| F01-C09 | Visitante em `/organizer/events` | PASS | Sem cookie: `GET /organizer`, `/organizer/events`, `/organizer/events/evt_eval0001` e `/organizer/events/new` → `302` `Location: /login`. Corpo sem `Show Secreto Eval F01`, `evt_eval0001`, `Bar secreto` ou `capacity`. |
| F01-C10 | Participante autenticado em `/organizer/events` | PASS | Com sessão de `participante@catraca.local`: as mesmas rotas `/organizer*` → `403`. HTML: `Acesso negado` / `Você não tem permissão para acessar esta área.` Sem nome, local, id ou capacidade do evento inserido para o teste de vazamento. |
| F01-C11 | `down.sh` encerra porta e containers | PASS | Após `./scripts/down.sh`: porta 3000 recusou conexão; `docker ps` vazio; nenhum container do projeto. |
| F01-C12 | `./scripts/gates.sh` | PASS | Exit `0`. Typecheck (`tsc --noEmit`), lint (`eslint .`) e testes (`17 passed`) concluíram; saída termina com `GATES OK`. |
| F01-C13 | Modo simulado, sem chave de pagamento real | PASS | `.env.example` contém `GATEWAY_DELAY_SCALE=1` e não contém chave de gateway. `compose.yaml` define `GATEWAY_DELAY_SCALE: ${GATEWAY_DELAY_SCALE:-1}` e `PARTNER_API_KEY: catraca-partner-key-dev`. Sem `sk_live`, Stripe, Pagar.me ou chave de pagamento real. |
| F01-C14 | R05: ocupadas = pending + confirmed; cancelado → disponíveis 0 | PASS | SQL com capacidade 2, 1 `pending` + 1 `confirmed` + 1 `declined`: `occupied=2`, `available=0`. Com `status=cancelled`: `available=0`. Helper `src/lib/seats.ts` executado contra o Postgres vivo: `{"occupied":2,"available":0,"cancelled":0}`. |
| F01-C15 | `AGENTS.md` e `CLAUDE.md` | PASS | `AGENTS.md` documenta `./scripts/up.sh`, `./scripts/down.sh`, `./scripts/gates.sh` e o mapa (`docs/PRD.md`, `docs/features/F01-auth-foundation/`). `CLAUDE.md` aponta para `AGENTS.md`. |

## 4. Verificações adicionais desta rodada

### 4.1 Seed e hashes

Após a segunda subida, o banco tinha exatamente as três contas da seed (mais as contas criadas pelos testes de cadastro desta avaliação):

| id | e-mail | papel | hash |
| --- | --- | --- | --- |
| `usr_orga0001` | `organizador.a@catraca.local` | `organizer` | `$2b$10$...` |
| `usr_orgb0001` | `organizador.b@catraca.local` | `organizer` | `$2b$10$...` |
| `usr_part0001` | `participante@catraca.local` | `participant` | `$2b$10$...` |

Schema observado: tabelas `users`, `sessions`, `events`, `tickets` e `schema_migrations`; índice único `users_email_lower_uidx` em `lower(email)`.

### 4.2 Persistência de sessão

- Cookie reutilizado em um segundo `GET /` → `200`, página ainda autenticada (`Sair`).
- `docker compose restart app` com o volume do banco preservado; `GET /health` voltou a `200`.
- O mesmo cookie do participante após o restart → `200`, HTML com `Participante` e `Sair`. Sessão persistida em PostgreSQL.

### 4.3 Edge cases da spec

| Caso | Resultado |
| --- | --- |
| E-mail com caixa diferente no cadastro (`Participante@Catraca.Local`) | `409`, sem usuário extra |
| Login com `Participante@Catraca.Local` / `catraca123` | `302`, `Location: /` |
| Senha vazia no cadastro | `400`, `data-testid="form-error"`, `Preencha nome, e-mail e senha.` Nenhum usuário `ok@example.test` |
| E-mail malformado (`nao-e-email`) | `400`, `data-testid="form-error"`, `Informe um e-mail válido.` |
| Senha incorreta no login | `401`, `E-mail ou senha inválidos.` |
| Sessão expirada (`expires_at` no passado) | `GET /` tratado como visitante (`Entrar` / `Cadastrar`); `GET /organizer` → `302` `/login`; linha da sessão removida |

### 4.4 Isolamento R13

Foi inserido no banco o evento `evt_eval0001` / `Show Secreto Eval F01` / `Bar secreto` só para o teste de vazamento.

- Visitante: redirecionado a `/login`, sem dados do evento.
- Participante: `403`, sem dados do evento.
- Organizador A: `GET /organizer` → `200`.

### 4.5 Middleware da API de parceiros (`X-Api-Key`)

| Pedido | Status | Corpo |
| --- | --- | --- |
| `GET /api/partner/events` sem chave | `401` | `{"error":"unauthorized"}` |
| `GET /api/partner/events` com `X-Api-Key: wrong-key` | `401` | `{"error":"unauthorized"}` |
| `POST /api/partner/events/evt_eval0001/purchases` sem chave | `401` | `{"error":"unauthorized"}` |
| `GET /api/partner/events` com `X-Api-Key: catraca-partner-key-dev` | `404` | `{"error":"not_found"}` |

A chave válida atravessa o middleware (não há `401`). O `404` é esperado nesta wave: a listagem `GET /api/partner/events` pertence à F02.

## 5. Mapeamento PRD

| Critério PRD | Itens | Status |
| --- | --- | --- |
| F01-AC1 | F01-C01 | PASS |
| F01-AC2 | F01-C02, F01-C03, F01-C04 | PASS |
| F01-AC3 | F01-C05, F01-C06, F01-C07 | PASS |
| F01-AC4 | F01-C08 | PASS |
| F01-AC5 | F01-C09, F01-C10 | PASS |
| F01-AC6 | F01-C11 | PASS |
| F01-AC7 | F01-C12 | PASS |
| F01-AC8 | F01-C13 | PASS |
| F01-AC9 | F01-C14 | PASS |
| F01-AC10 | F01-C15 | PASS |

X01 fica parcialmente revalidável nesta wave: o organizador da seed autentica e abre `/organizer`; visitante e participante são bloqueados em `/organizer/*`. A operação de `/organizer/events` será revalidada com a F02.

## 6. Defeitos, lacunas e observações

**Defeitos bloqueantes:** nenhum.

**Observações não bloqueantes:**

1. `GET /organizer/events` com sessão do Organizador A responde `404`. A spec da F01 entrega a área inicial em `GET /organizer` e deixa a listagem para a F02. O contrato C02 pede a área `/organizer` acessível, o que foi observado com `200`.
2. Com `X-Api-Key` válida, `GET /api/partner/events` responde `404` `{"error":"not_found"}`. O middleware da F01 libera a chave; o handler da listagem é da F02.
3. `AGENTS.md` descreve relatórios em `docs/features/<ID>-<slug>/reports/<YYYY-MM-DD>-<hhmm>-<sha7>.md`. Esta rodada gravou o relatório em `docs/features/F01-auth-foundation/eval-01.md`, conforme a instrução desta avaliação.
4. Aviso do Compose sobre `buildx` ausente no ambiente da avaliação; `up.sh` concluiu com exit `0`.

## 7. Veredito

`APROVADO`

Todos os itens F01-C01 a F01-C15 passaram na verificação independente contra o servidor em Docker, o PostgreSQL e o `./scripts/gates.sh`. A F01 pode ser marcada como concluída em `state.json`.
