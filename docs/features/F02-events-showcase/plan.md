# Plano — F02 Gestão de Eventos, Vitrine Pública e Listagem de Parceiros

## Etapas

1. Confirmar F01 na `main` (login da seed, guards, helper de vagas).
2. Implementar `loadOwnedEvent` e as rotas `/organizer/events`, `/new`, `/:id`, `/edit`, `/publish`.
3. Validar R01 (campos, futuro) e R03 (lotação vs ocupadas; preço só no evento).
4. Renderizar a página de gestão em `/organizer/events/:id` (R04), deixando slots para check-in, cancelamento e painel.
5. Implementar vitrine `GET /` e `GET /events/:id` só com publicados não cancelados (R02).
6. Implementar middleware `X-Api-Key` e `GET /api/partner/events` no contrato fixo.
7. Testes: data no passado, rascunho invisível, isolamento A/B, 401 da API, `availableSeats`.
8. `./scripts/gates.sh`. Avaliação independente; atualizar `state.json` após aprovação.

## Dependências

Consome F01. Não inicia compra (F03).
