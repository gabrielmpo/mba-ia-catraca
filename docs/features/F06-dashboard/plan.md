# Plano — F06 Painel de Métricas e Receita do Evento

## Etapas

1. Partir da `main` com F01–F05 já integradas (Wave 4 mergeada).
2. Implementar consulta agregada por `event_id` com as definições de R12.
3. Renderizar o painel na página de gestão com os `data-testid` combinados.
4. Formatar receita em R$.
5. Testes: venda vitrine + API, mudança de preço, check-in, cancelamento, isolamento R13.
6. Reproduzir o passo 9 e o passo 14 do fluxo do avaliador (E1 receita R$ 350,00; E3 estornados 1).
7. `./scripts/gates.sh`. Avaliação independente.

## Dependências

Consome F01 (seats), F02 (página), F03 (tickets/preço pago), F04 (`checked_in`), F05 (`refunded`).
