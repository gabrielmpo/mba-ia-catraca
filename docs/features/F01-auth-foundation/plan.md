# Plano — F01 Fundação, Autenticação, Seed e Isolamento de Acesso

## Etapas

1. Confirmar harness da Wave 0 (`compose.yaml`, `scripts/up.sh`, `down.sh`, `gates.sh`) e manter `GET /health`.
2. Adicionar pool `pg`, runner de migrações e aplicar o schema de `spec.md` no boot do `app`.
3. Implementar seed idempotente das três contas e documentar credenciais (já no README).
4. Implementar hash de senha, sessão em banco e cookie `httpOnly`.
5. Implementar `GET/POST /register`, `GET/POST /login`, `POST /logout` com views EJS.
6. Implementar `requireAuth`, `requireRole('organizer')` e bloquear `/organizer/*` para visitante e participante (R13).
7. Implementar `src/lib/seats.ts` com a definição única de R05 e testes unitários.
8. Garantir que o boot não depende de chave de pagamento real (`GATEWAY_DELAY_SCALE` default `1`).
9. Testes: cadastro/login/logout, e-mail duplicado, seed duas vezes, guards, health após `up.sh`.
10. Rodar `./scripts/gates.sh`. Atualizar `state.json` só depois da avaliação independente.

## Ordem de verificação

`./scripts/up.sh` → login da seed → `/register` → guards → `./scripts/gates.sh` → `./scripts/down.sh` → `./scripts/up.sh` de novo.
