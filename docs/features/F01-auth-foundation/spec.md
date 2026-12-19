# Spec — F01 Fundação, Autenticação, Seed e Isolamento de Acesso

## Objetivo

Entregar a base executável do Catraca: schema, seed, autenticação do participante, contas de organizador, guards de acesso e o helper único de vagas (R05). As features seguintes consomem estes contratos; não reimplementam sessão, papéis nem contagem de vagas.

## Decisões técnicas

- TypeScript + Express + EJS. Sessão em cookie `httpOnly` persistida em PostgreSQL (`sessions`).
- Senhas com `bcrypt` (custo 10). Nunca gravar senha em texto.
- Papéis: `participant` | `organizer`. Visitante = ausência de sessão.
- Organizador não tem rota de cadastro. Contas A e B nascem só na seed.
- Cadastro público cria apenas `participant`.
- `requireAuth` redireciona visitante para `/login`. `requireRole('organizer')` responde `403` para participante autenticado, sem vazar dados de evento.
- Helper `src/lib/seats.ts`:
  - `occupiedSeats(eventId)` = `COUNT(*)` de tickets `pending` + `confirmed`.
  - `availableSeats(event)` = `0` se `status = 'cancelled'`, senão `capacity - occupied`.
- Migrações SQL em `migrations/`, aplicadas no boot. Seed idempotente (`INSERT ... ON CONFLICT DO NOTHING` / upsert por e-mail).
- IDs de usuário: `usr_` + 8 caracteres.

## Schema (F01 cria; F02/F03 preenchem)

```sql
users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('participant', 'organizer'))
)

sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL
)

events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  location TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity >= 1),
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
)

tickets (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  user_id TEXT REFERENCES users(id),
  buyer_email TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in BOOLEAN NOT NULL DEFAULT false,
  price_cents_paid INTEGER NOT NULL CHECK (price_cents_paid > 0),
  channel TEXT NOT NULL CHECK (channel IN ('storefront', 'partner')),
  gateway_outcome TEXT,
  gateway_due_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
)
```

Índices: `tickets(event_id, status)`, `events(organizer_id)`, `events(status)`.

## Rotas e UI

| Método | Rota | Quem | Efeito |
| --- | --- | --- | --- |
| GET | `/health` | qualquer | `200` `{ "status": "ok" }` |
| GET/POST | `/register` | visitante | cria participante; e-mail duplicado → erro no formulário |
| GET/POST | `/login` | visitante | autentica participante ou organizador |
| POST | `/logout` | autenticado | encerra sessão |
| GET | `/organizer` | organizador | área inicial; F02 lista eventos aqui ou em `/organizer/events` |

Layout EJS com navegação: vitrine, entrar/cadastrar ou sair, "Meus ingressos" (quando participante), área do organizador (quando organizador).

## Seed

| Nome | E-mail | Senha | Papel |
| --- | --- | --- | --- |
| Organizador A | `organizador.a@catraca.local` | `catraca123` | organizer |
| Organizador B | `organizador.b@catraca.local` | `catraca123` | organizer |
| Participante | `participante@catraca.local` | `catraca123` | participant |

Chave de parceiro: `PARTNER_API_KEY` padrão `catraca-partner-key-dev`.

## Edge cases

- E-mail com caixa diferente é o mesmo usuário (`lower(email)`).
- Senha vazia ou e-mail malformado: rejeitar no formulário, sem criar usuário.
- Sessão expirada equivale a visitante.
- Acesso a `/organizer/events/:id` sem papel de organizador: F01 bloqueia o prefixo `/organizer`; F02 trata evento alheio.
- `GET /health` não exige banco para o smoke de Wave 0; a partir da F01 o boot falha se o Postgres estiver indisponível.

## Fora desta feature

Criar/publicar evento, vitrine, compra, check-in, cancelamento e painel.
