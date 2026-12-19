# Contrato — F05 Cancelamento Irreversível de Evento e Estorno/Cancelamento em Lote

## Pré-requisitos de ambiente

- F01–F03 na `main`. Branch da F05. `$WEB=$API` no ar. `$KEY` da seed.
- Organizador A. Evento publicado com capacidade ≥ 2.

## Itens verificáveis

| ID | Como verificar | Efeito observável |
| --- | --- | --- |
| F05-C01 | Comprar API `...0003` (T5) e em seguida `...0001` (T6); esperar T6 `confirmed`; cancelar antes de 30 s de T5 | cancelamento aceito |
| F05-C02 | `GET /` e `GET /api/partner/events` | evento ausente |
| F05-C03 | `POST` compra API no evento cancelado | `404` `{"error":"event_not_available"}` |
| F05-C04 | Em até 10 s, consultar T6 e T5 | T6 `refunded`; T5 `cancelled` |
| F05-C05 | Esperar 45 s desde a compra de T5; consultar de novo | T5 continua `cancelled` |
| F05-C06 | Tentar editar ou publicar o evento cancelado | rejeitado; status permanece `cancelled` |
| F05-C07 | Tentar cancelar rascunho | rejeitado |
| F05-C08 | Como B, cancelar evento de A | 404; evento de A segue publicado |
| F05-C09 | Participante/visitante no POST de cancelamento | bloqueio F01 |
| F05-C10 | `availableSeats` / helper R05 após cancelar | `0` |

## Mapeamento PRD → contrato

| Critério PRD | Itens |
| --- | --- |
| F05-AC1 | F05-C01, F05-C02, F05-C06, F05-C07 |
| F05-AC2 | F05-C03, F05-C10 |
| F05-AC3 | F05-C04 |
| F05-AC4 | F05-C05 |
| F05-AC5 | F05-C08 |
| X09 (F05→F01) | F05-C09 |
| X10 (F05→F02) | F05-C02, F05-C06 |
| X11 (F05→F03) | F05-C03, F05-C04, F05-C05 |
| X16 (F06→F05) | F05-C04 (revalidar no painel F06) |
