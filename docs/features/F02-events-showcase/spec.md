# Spec — F02 Gestão de Eventos, Vitrine Pública e Listagem de Parceiros

## Objetivo

Permitir que o organizador crie, edite e publique os próprios eventos; expor a vitrine pública e `GET /api/partner/events`. Consome F01.

## Decisões técnicas

- Prefixo `/organizer` já protegido pela F01. Toda leitura/escrita de evento passa por `loadOwnedEvent`: se o evento não existe **ou** `organizer_id` ≠ usuário da sessão, responde `404` com página genérica, sem nome, números ou ingressos (R13).
- Criação: `status = 'draft'`. Publicação: `POST /organizer/events/:id/publish` → `published`.
- `startsAt` entra como `datetime-local` e é interpretado em `-03:00`. Precisa ser estritamente futuro no create e no edit (R01).
- Preço no formulário em reais (ex.: `100,00` ou `100.00`); persistir `price_cents = round(reais * 100)`.
- Lotação: inteiro ≥ 1. Edição que reduza `capacity` abaixo de `occupiedSeats` (F01) é rejeitada (R03).
- Mudança de preço atualiza só `events.price_cents`. Ingressos existentes mantêm `price_cents_paid` (a coluna é da F01/F03).
- Vitrine `GET /` e `GET /events/:id`: apenas `published` e não cancelado (R02).
- `GET /api/partner/events`: middleware `X-Api-Key`; lista o mesmo conjunto; JSON `{ id, name, startsAt, priceCents, availableSeats }`.
- Página de gestão: `GET /organizer/events/:id` (R04). F04, F05 e F06 acrescentam painéis nessa página; F02 entrega o esqueleto (dados do evento, editar, publicar).

## Rotas

| Método | Rota | Auth | Notas |
| --- | --- | --- | --- |
| GET | `/organizer/events` | organizador | só eventos do dono |
| GET/POST | `/organizer/events/new` | organizador | cria rascunho |
| GET | `/organizer/events/:id` | organizador dono | gestão |
| POST | `/organizer/events/:id/edit` | organizador dono | R01, R03 |
| POST | `/organizer/events/:id/publish` | organizador dono | draft → published |
| GET | `/` | público | vitrine |
| GET | `/events/:id` | público | detalhe; 404 se rascunho/cancelado/inexistente |
| GET | `/api/partner/events` | `X-Api-Key` | contrato fixo |

## UI

- Lista do organizador com link para `/organizer/events/:id`.
- Formulário: `name`, `startsAt`, `location`, `capacity`, `price`.
- Erros em `data-testid="form-error"`.
- Vitrine: cards com nome, data, local, preço e vagas disponíveis.

## Edge cases

- Publicar evento já publicado: no-op ou mensagem; permanece publicado.
- Editar evento cancelado: rejeitar (F05 marca `cancelled`; F02 recusa edição).
- `startsAt` igual a agora: rejeitar (precisa estar no futuro).
- Preço `0` ou negativo: rejeitar.
- API: chave ausente/errada → `401` antes de qualquer listagem.
- `availableSeats` usa o helper da F01.

## Fora desta feature

Compra, gateway, check-in, cancelamento em lote e painel de métricas.
