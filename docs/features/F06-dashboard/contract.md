# Contrato — F06 Painel de Métricas e Receita do Evento

## Pré-requisitos de ambiente

- F01–F05 na `main`. `./scripts/up.sh`. Organizador A. `$KEY` da seed.

## Itens verificáveis

| ID | Como verificar | Efeito observável |
| --- | --- | --- |
| F06-C01 | Abrir gestão de evento publicado sem vendas | seis métricas visíveis; zeros; vagas = capacidade; receita `R$ 0,00` |
| F06-C02 | Reproduzir E1 do fluxo: 2 compras `...0001` a R$ 100, recusa `...0004`, 3ª compra a R$ 100, preço → R$ 150, 4ª compra | Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 350,00`, Estornados 0 |
| F06-C03 | Check-in de um confirmado; recarregar painel | Check-ins 1; Confirmados inalterado |
| F06-C04 | Compra `pending` ainda não resolvida | Pendentes ≥ 1; vagas descontam o pendente |
| F06-C05 | Compra só pela API | entra em Confirmados/Pendentes/Vagas como a vitrine |
| F06-C06 | Cancelar evento com 1 confirmado | Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 0,00`, Estornados 1 |
| F06-C07 | Como B, abrir gestão do evento de A | sem métricas, nome ou ingressos de A |
| F06-C08 | Evento cancelado | `dash-available` = 0 (R05) |

## Mapeamento PRD → contrato

| Critério PRD | Itens |
| --- | --- |
| F06-AC1 | F06-C01, F06-C02, F06-C05 |
| F06-AC2 | F06-C02, F06-C03, F06-C04, F06-C06 |
| F06-AC3 | F06-C02, F06-C08 |
| F06-AC4 | F06-C07 |
| X12 (F06→F01) | F06-C01, F06-C08 |
| X13 (F06→F02) | F06-C01, F06-C07 |
| X14 (F06→F03) | F06-C02, F06-C05 |
| X15 (F06→F04) | F06-C03 |
| X16 (F06→F05) | F06-C06 |
