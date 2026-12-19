# Contrato — F03 Compras, Controle de Concorrência, Gateway Simulado e API de Compras/Ingressos

## Pré-requisitos de ambiente

- F01 e F02 na `main`. `./scripts/up.sh`. `$WEB=$API=http://localhost:3000`. `$KEY=catraca-partner-key-dev`.
- Modo padrão: atrasos reais do brief. Para gates rápidos, `GATEWAY_DELAY_SCALE` pode ser reduzido **somente** nos testes automatizados; a avaliação manual do contrato usa o modo padrão, salvo item que declare escala.

## Itens verificáveis

| ID | Como verificar | Efeito observável |
| --- | --- | --- |
| F03-C01 | Participante compra na vitrine evento publicado com cartão `4000000000000001` | resposta imediata; ingresso `pendente`; vagas decrementam na hora |
| F03-C02 | Recarregar "Meus ingressos" em até 5 s | status `confirmado`; evento e código visíveis |
| F03-C03 | Compra com cartão `123` | rejeitada; nenhum ticket novo |
| F03-C04 | Esgotar evento (capacidade 1) e tentar nova compra na vitrine e na API | UI `Ingressos esgotados`; API `409` `{"error":"sold_out"}` |
| F03-C05 | Evento novo lotação 5; `seq 30 \| xargs -P 30` POST na API | exatamente 5× `202` e 25× `409`; repetir em outro evento novo |
| F03-C06 | Compra API cartão `4000000000000004`; consultar ticket antes de 30 s e após 45 s | primeiro `pending`; depois `declined`; `availableSeats` volta a subir |
| F03-C07 | Compra API `...0001` | em até 5 s `confirmed` |
| F03-C08 | Compra API `...0002` | em até 5 s `declined`; vaga liberada |
| F03-C09 | Compra API `...0003` | permanece `pending` aos 10 s; `confirmed` até 40 s |
| F03-C10 | "Meus ingressos" de outro participante | não lista o ingresso do primeiro (R09) |
| F03-C11 | Comprar, mudar preço do evento, consultar `price_cents_paid` | valor antigo preservado; compra nova usa preço novo |
| F03-C12 | POST compra API sem chave / chave inválida; GET ticket idem | `401` `{"error":"unauthorized"}` |
| F03-C13 | POST compra com e-mail inválido; evento rascunho; evento inexistente | `422 invalid_request`; `404 event_not_available`; `404 event_not_available` |
| F03-C14 | `GET /api/partner/tickets/:id` existente e inexistente | `200` com `checkedIn` booleano; `404 ticket_not_found` |
| F03-C15 | Visitante `POST /events/:id/purchase` | redirect login; zero tickets novos |
| F03-C16 | Compra `pending` ainda não resolvida | `availableSeats` já desconta a vaga (R05, R06) |

## Mapeamento PRD → contrato

| Critério PRD | Itens |
| --- | --- |
| F03-AC1 | F03-C01, F03-C16 |
| F03-AC2 | F03-C03 |
| F03-AC3 | F03-C04 |
| F03-AC4 | F03-C05 |
| F03-AC5 | F03-C06, F03-C07, F03-C08, F03-C09 |
| F03-AC6 | F03-C02, F03-C06, F03-C08 |
| F03-AC7 | F03-C02, F03-C10 |
| F03-AC8 | F03-C11 |
| F03-AC9 | F03-C04, F03-C13 |
| F03-AC10 | F03-C12, F03-C14 |
| F03-AC11 | F03-C16 |
| F03-AC12 | F03-C15 |
| X02 (F03→F01) | F03-C01, F03-C10, F03-C15 |
| X03 (F03→F02) | F03-C01 (exige evento publicado da F02) |
| X04 (F03→F02) | F03-C04 + aumentar lotação na gestão e comprar de novo |
| X05 (F03→F02) | F03-C11 |
| X08 (F04→F03) | F03-C02, F03-C14 (código e status; revalidar no check-in F04) |
| X11 (F05→F03) | F03-C06 (guarda `pending`; revalidar após cancelamento F05) |
| X14 (F06→F03) | F03-C11 (preço pago; revalidar no painel F06) |
