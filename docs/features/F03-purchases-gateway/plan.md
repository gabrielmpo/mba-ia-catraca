# Plano — F03 Compras, Controle de Concorrência, Gateway e API de Compras/Ingressos

## Etapas

1. Confirmar F01 e F02 na `main` (evento publicável, vitrine, `GET /api/partner/events`).
2. Implementar geração de `code` único e `createPurchase` com transação + `FOR UPDATE`.
3. Implementar gateway simulado e resolvedor com guarda `status = 'pending'`.
4. Implementar compra na vitrine, `Ingressos esgotados` e `GET /my-tickets`.
5. Implementar `POST .../purchases` e `GET .../tickets/:ticketId` no contrato fixo, reusando o middleware de chave da F02.
6. Teste de rajada: 30 compras simultâneas, lotação 5, várias rodadas em eventos novos.
7. Testes de atraso com `GATEWAY_DELAY_SCALE` baixo; documentar que o compose padrão usa escala `1`.
8. `./scripts/gates.sh`. Avaliação independente.

## Dependências

Consome F01 (sessão, seats, schema) e F02 (evento publicado, preço, lotação).
