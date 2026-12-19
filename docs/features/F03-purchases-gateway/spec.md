# Spec — F03 Compras, Controle de Concorrência (R07), Gateway Simulado e API de Compras/Ingressos

## Objetivo

Vender 1 ingresso por compra na vitrine e na API de parceiros, ocupar vaga na hora, resolver o pagamento de forma assíncrona e garantir R07 sob concorrência. Consome F01 e F02.

## Decisões técnicas

### Serviço único de compra

`createPurchase({ eventId, buyerEmail, cardNumber, userId, channel })`:

1. Validar e-mail e cartão com 16 dígitos. Falha → `invalid_request` (API) / erro de formulário (vitrine). Não cria ingresso.
2. Abrir transação. `SELECT * FROM events WHERE id = $1 FOR UPDATE`.
3. Se evento inexistente, `draft` ou `cancelled` → `event_not_available`.
4. Contar `pending` + `confirmed`. Se `occupied >= capacity` → `sold_out`.
5. Inserir ticket `pending` com `code` único, `price_cents_paid = events.price_cents`, `gateway_outcome` e `gateway_due_at` já calculados.
6. Commit. Responder sem esperar o gateway (R06).

A mesma função atende vitrine (`channel = storefront`, `userId` obrigatório) e parceiro (`channel = partner`, `userId` nulo). Compras da API contam para lotação, check-in, cancelamento e painel.

### Concorrência (R07)

O lock de linha serializa compras do mesmo evento. Edição de lotação (F02) e cancelamento (F05) usam o mesmo `FOR UPDATE` na linha de `events`. Prova: 30 POSTs simultâneos, capacidade 5 → 5× 202 e 25× 409.

### Gateway simulado

Sem chave real. Decisão pelo final do cartão de 16 dígitos:

| Final | Resultado | Atraso padrão |
| --- | --- | --- |
| `0001` | approved | 2–5 s |
| `0002` | declined | 2–5 s |
| `0003` | approved | 30–40 s |
| `0004` | declined | 30–40 s |
| outro | declined | 2–5 s |

`delayMs = randomInRange * GATEWAY_DELAY_SCALE`. Default `1` no `docker compose up`. Testes usam escala menor.

Resolvedor a cada 250 ms:

```sql
UPDATE tickets
SET status = CASE WHEN gateway_outcome = 'approved' THEN 'confirmed' ELSE 'declined' END
WHERE status = 'pending' AND gateway_due_at <= now()
```

A guarda `status = 'pending'` impede que resposta tardia altere `cancelled`/`refunded` (contrato com F05).

### Vitrine

- Participante autenticado envia `cardNumber` em `POST /events/:id/purchase`.
- Visitante → `/login`, sem criar ingresso.
- Sem vaga: `Ingressos esgotados`.
- `GET /my-tickets`: só ingressos do `user_id` da sessão; evento, rótulo pt-BR, código (R09).

### API de parceiros (compra e consulta)

Auth `X-Api-Key` primeiro; falha → `401 {"error":"unauthorized"}`.

`POST /api/partner/events/:eventId/purchases` body `{ buyerEmail, cardNumber }`:

- ordem de erro: `422 invalid_request` → `404 event_not_available` → `409 sold_out`
- sucesso: `202 { ticketId, code, status: "pending" }`

`GET /api/partner/tickets/:ticketId`:

- `200 { ticketId, code, eventId, status, checkedIn }`
- inexistente: `404 {"error":"ticket_not_found"}`

## Edge cases

- Cartão com espaços: rejeitar (precisa exatamente 16 dígitos).
- Compra em rascunho: vitrine 404; API `event_not_available`.
- Dois participantes no último ingresso: um `pending`, o outro esgotado.
- Recusa libera vaga (deixa de contar em ocupadas).
- "Meus ingressos" não lista compras da API (sem `user_id`); a API consulta por `ticketId`.

## Fora desta feature

Check-in, cancelamento e painel.
