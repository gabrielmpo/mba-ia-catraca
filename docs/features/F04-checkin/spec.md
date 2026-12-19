# Spec — F04 Check-in de Ingressos na Página de Gestão

## Objetivo

Na página `/organizer/events/:id`, o organizador informa o `code` e vê exatamente uma das mensagens de R10. Consome F01, F02 e F03. Wave 4, em paralelo com F05.

## Decisões técnicas

- UI: formulário `POST /organizer/events/:id/checkin` com campo `code`. Mensagem em `data-testid="checkin-message"`.
- `loadOwnedEvent` da F02: evento alheio → `404` sem dados (R13).
- Busca o ticket por `code`. A primeira condição verdadeira, **nesta ordem**, define a mensagem:
  1. código inexistente **ou** `ticket.event_id` ≠ evento da página → `Ingresso inválido para este evento`
  2. `events.status = 'cancelled'` → `Evento cancelado` (pode substituir o campo; se o campo permanecer, esta lista vale)
  3. `ticket.status ≠ 'confirmed'` → `Ingresso não confirmado`
  4. `ticket.checked_in = true` → `Ingresso já utilizado`
  5. senão `UPDATE tickets SET checked_in = true WHERE id = $1 AND checked_in = false` e `Entrada liberada`
- Check-in **não** muda `status`. Continua `confirmed`.
- Códigos da vitrine e da API são equivalentes.
- Enquanto F05 não estiver na `main`, eventos cancelados podem não existir no branch isolado; o contrato marca o item de evento cancelado como `[main]` para revalidar após o merge da Wave 4.

## Edge cases

- Código com espaços: trim; comparação case-sensitive conforme gerado.
- Duplo submit: o segundo cai em `Ingresso já utilizado`.
- Ticket `pending`, `declined`, `cancelled`, `refunded`: `Ingresso não confirmado`, salvo se o evento estiver cancelado (condição 2 vem antes).
- Código de outro evento do mesmo organizador: `Ingresso inválido para este evento`.

## Fora desta feature

Cancelar evento, painel, compra.
