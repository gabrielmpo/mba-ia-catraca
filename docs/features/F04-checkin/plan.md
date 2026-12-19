# Plano — F04 Check-in de Ingressos na Página de Gestão

## Etapas

1. Partir da `main` com F01–F03. Branch própria da Wave 4, em paralelo com F05.
2. Acrescentar o painel de check-in na página de gestão (slot da F02), sem reescrever a página inteira.
3. Implementar a função de check-in com a ordem estrita de R10 e update condicional de `checked_in`.
4. Garantir isolamento: POST em evento de outro organizador → 404.
5. Testes das 5 mensagens; código de outro evento; ticket da API; segundo check-in.
6. Item `[main]`: após merge da F05, check-in em evento cancelado → `Evento cancelado`.
7. `./scripts/gates.sh`. Avaliação independente.

## Paralelismo

Não editar o fluxo de cancelamento da F05. Combinar apenas no slot da página de gestão e no schema já existente (`checked_in`, `events.status`).
