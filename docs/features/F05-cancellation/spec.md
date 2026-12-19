# Spec — F05 Cancelamento Irreversível de Evento e Estorno/Cancelamento em Lote

## Objetivo

O organizador cancela um evento publicado. O cancelamento é irreversível e, em até 10 s, converte ingressos `confirmed` em `refunded` e `pending` em `cancelled`. Consome F01, F02 e F03. Wave 4, em paralelo com F04.

## Decisões técnicas

- `POST /organizer/events/:id/cancel` na página de gestão, só dono (`loadOwnedEvent`).
- Só `published` pode ser cancelado. `draft` e já `cancelled` são rejeitados.
- Na mesma transação: `SELECT ... FOR UPDATE` no evento; `status = 'cancelled'`;  
  `UPDATE tickets SET status = 'cancelled' WHERE event_id = $1 AND status = 'pending'`;  
  `UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'`.
- O resolvedor da F03 só atualiza `pending`. Como o lote já tirou os `pending`, resposta tardia não muda `cancelled`/`refunded`.
- Efeitos imediatos: some da vitrine e de `GET /api/partner/events`; compra API → `404 event_not_available`; `availableSeats = 0`; edição e publicação recusadas (R11).
- A página de gestão permanece acessível ao dono, em modo somente leitura (sem editar/publicar). Check-in, se o campo existir, segue R10 condição 2.

## Edge cases

- Cancelar duas vezes: segunda rejeitada; estado permanece cancelado.
- Ingressos `declined` não mudam.
- Organizador B: 404, evento de A continua publicado.
- Prazo de 10 s: a transição em lote ocorre na própria transação do cancelamento (bem abaixo de 10 s).

## Fora desta feature

Check-in (F04) e painel (F06). O encontro com F04 é revalidado na `main`.
