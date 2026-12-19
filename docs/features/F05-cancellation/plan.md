# Plano — F05 Cancelamento Irreversível de Evento e Estorno/Cancelamento em Lote

## Etapas

1. Partir da `main` com F01–F03. Branch própria da Wave 4, em paralelo com F04.
2. Acrescentar ação de cancelar na página de gestão (slot F02).
3. Implementar transação com lock do evento e updates em lote dos tickets.
4. Recusar edição/publicação de evento cancelado (combinar com F02: checagem de `status = 'cancelled'`).
5. Garantir vitrine, listagem de parceiros e compra API respeitam o cancelamento (R02, R11).
6. Teste: compra lenta `...0003`, cancelar antes da resposta, esperar 45 s, ticket continua `cancelled`.
7. `./scripts/gates.sh`. Avaliação independente. Item de check-in em evento cancelado fica para a `main` com F04.

## Paralelismo

Não implementar o formulário de check-in da F04. Usar `events.status` e os status de ticket já definidos no schema.
