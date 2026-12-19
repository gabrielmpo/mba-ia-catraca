# Contrato — F04 Check-in de Ingressos na Página de Gestão

## Pré-requisitos de ambiente

- F01–F03 na `main`. Wave 4: branch da F04. `$WEB` no ar com seed.
- Organizador A autenticado. Evento publicado de A com pelo menos um ingresso `confirmed` (cartão `...0001`) e, se possível, um `declined` (`...0002`).

## Itens verificáveis

| ID | Como verificar | Efeito observável |
| --- | --- | --- |
| F04-C01 | Check-in com código `confirmed` ainda não usado | `Entrada liberada`; `checked_in = true`; status continua `confirmed` |
| F04-C02 | Repetir o mesmo código | `Ingresso já utilizado` |
| F04-C03 | Check-in de código `pending` ou `declined` | `Ingresso não confirmado` |
| F04-C04 | Check-in de `ZZZZZZZZ` | `Ingresso inválido para este evento` |
| F04-C05 | Check-in em E1 com código de ingresso de outro evento | `Ingresso inválido para este evento` |
| F04-C06 | Como B, `POST` de check-in no evento de A | 404; corpo sem nome/números/ingressos de A |
| F04-C07 | Participante ou visitante no POST de check-in | bloqueio F01; sem efeito no ticket |
| F04-C08 | `[main]` Após F05 cancelar o evento, check-in de código existente | `Evento cancelado` (ou a mensagem no lugar do campo) |
| F04-C09 | Check-in de ingresso comprado pela API (`confirmed`) | `Entrada liberada`; `GET /api/partner/tickets/:id` → `checkedIn: true` |

## Mapeamento PRD → contrato

| Critério PRD | Itens |
| --- | --- |
| F04-AC1 | F04-C01, F04-C02, F04-C03, F04-C04, F04-C05, F04-C08 |
| F04-AC2 | F04-C01 |
| F04-AC3 | F04-C06 |
| X06 (F04→F01) | F04-C07 |
| X07 (F04→F02) | F04-C06 |
| X08 (F04→F03) | F04-C03, F04-C05, F04-C09 |
| X15 (F06→F04) | F04-C01 (revalidar no painel F06: Check-ins +1) |
