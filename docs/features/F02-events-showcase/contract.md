# Contrato — F02 Gestão de Eventos, Vitrine Pública e Listagem de Parceiros

## Pré-requisitos de ambiente

- F01 integrada. `./scripts/up.sh` com seed. `$WEB=$API=http://localhost:3000`. `$KEY=catraca-partner-key-dev`.
- Login Organizador A / B conforme README.

## Itens verificáveis

| ID | Como verificar | Efeito observável |
| --- | --- | --- |
| F02-C01 | Como A, criar evento com data no mês seguinte, lotação 2, R$ 100,00, sem publicar | evento `draft` criado |
| F02-C02 | Como A, criar evento com data de ontem | criação rejeitada; `data-testid="form-error"` |
| F02-C03 | Como A, editar evento válido para data de ontem | edição rejeitada (R01) |
| F02-C04 | Deslogado, `GET /` e `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events` | rascunho ausente na vitrine e na API |
| F02-C05 | Publicar o evento de F02-C01 | aparece na vitrine e na API com `priceCents` 10000 e `availableSeats` 2 |
| F02-C06 | Tentar lotação 0 ou preço 0 | rejeitado (R01) |
| F02-C07 | Com ocupadas = 2 (após F03; na avaliação isolada, inserir 2 tickets `pending` via SQL se F03 ainda não existir), reduzir lotação para 1 | rejeitado; aumentar para 3 aceito (R03) |
| F02-C08 | Alterar preço do evento | `events.price_cents` muda; tickets existentes (se houver) mantêm `price_cents_paid` |
| F02-C09 | Abrir `/organizer/events/:id` do evento de A | página de gestão com editar e publicar (R04) |
| F02-C10 | Como B, listar eventos e abrir o URL de gestão do evento de A | lista sem o evento; página sem nome, números ou ingressos de A (R13) |
| F02-C11 | `GET /api/partner/events` sem header e com chave errada | `401` `{"error":"unauthorized"}` |
| F02-C12 | Corpo de `GET /api/partner/events` com chave válida | array de `{ id, name, startsAt, priceCents, availableSeats }` |

## Mapeamento PRD → contrato

| Critério PRD | Itens |
| --- | --- |
| F02-AC1 | F02-C01, F02-C02, F02-C03, F02-C06 |
| F02-AC2 | F02-C04, F02-C05 |
| F02-AC3 | F02-C07 |
| F02-AC4 | F02-C08 |
| F02-AC5 | F02-C09 |
| F02-AC6 | F02-C10 |
| F02-AC7 | F02-C05, F02-C12 |
| F02-AC8 | F02-C11 |
| X01 (F02→F01) | F02-C01, F02-C10 (login da seed F01 + área de eventos) |
| X03 (F03→F02) | F02-C04, F02-C05 |
| X04 (F03→F02) | F02-C07 |
| X05 (F03→F02) | F02-C08 |
| X07 (F04→F02) | F02-C09, F02-C10 |
| X10 (F05→F02) | F02-C09 (página de gestão; revalidar após F05: cancelado some e não edita) |
| X13 (F06→F02) | F02-C09, F02-C10 |
