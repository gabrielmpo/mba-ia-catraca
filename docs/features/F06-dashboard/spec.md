# Spec — F06 Painel de Métricas e Receita do Evento

## Objetivo

Na página de gestão, mostrar o painel do evento com as seis métricas de R12, somando vendas da vitrine e da API. Consome F01–F05.

## Decisões técnicas

- Painel em `GET /organizer/events/:id`, só dono (`loadOwnedEvent`).
- Marcadores: `dash-confirmed`, `dash-pending`, `dash-checkins`, `dash-available`, `dash-revenue`, `dash-refunded`.
- Definições (R12):
  - Confirmados: `COUNT` tickets `confirmed` (inclui check-in).
  - Pendentes: `COUNT` `pending`.
  - Check-ins: `COUNT` `confirmed AND checked_in = true`.
  - Vagas disponíveis: helper R05 da F01 (`0` se cancelado).
  - Receita: `SUM(price_cents_paid)` dos `confirmed`, formatado `R$ 1.234,56` (pt-BR).
  - Estornados: `COUNT` `refunded`.
- Recusar, cancelar (`cancelled`) e `declined` não entram em receita nem em confirmados.
- Números refletem o banco no carregamento da página (reload basta).

## Edge cases

- Evento sem vendas: zeros e receita `R$ 0,00`; vagas = capacidade.
- Após cancelamento: confirmados/pendentes/check-ins/vagas/receita zerados conforme R12; estornados = confirmados que existiam.
- Mudança de preço: receita usa `price_cents_paid`, não o preço atual do evento (R03).
- Organizador B: 404, sem métricas.

## Fora desta feature

Alterar regras de compra, check-in ou cancelamento; apenas lê o estado que elas produzem.
