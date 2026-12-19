# Contrato — F01 Fundação, Autenticação, Seed e Isolamento de Acesso

## Pré-requisitos de ambiente

- Linux ou macOS com Docker Compose v2, Git e Node.js 22.
- Clone limpo na branch da feature (ou `main` após o merge).
- `./scripts/up.sh` concluído; `$WEB=http://localhost:3000`.
- Credenciais da seed no README.

## Itens verificáveis

| ID | Como verificar | Efeito observável |
| --- | --- | --- |
| F01-C01 | `curl -s -o /dev/null -w "%{http_code}" $WEB/health` | `200` |
| F01-C02 | Login em `/login` com `organizador.a@catraca.local` / `catraca123` | sessão criada; área `/organizer` acessível |
| F01-C03 | Login com `organizador.b@catraca.local` e com `participante@catraca.local` | ambos autenticam |
| F01-C04 | `./scripts/down.sh` e `./scripts/up.sh` de novo; login da seed | sobe sem erro; mesmas contas funcionam; sem duplicata (consulta SQL `SELECT email, COUNT(*) FROM users GROUP BY email` = 1) |
| F01-C05 | `POST /register` com nome, e-mail novo e senha; depois login e `POST /logout` | conta participante criada; login ok; logout encerra sessão |
| F01-C06 | `POST /register` com e-mail já existente | formulário rejeita; `data-testid="form-error"` visível; nenhum usuário extra |
| F01-C07 | `SELECT password_hash FROM users WHERE email = 'participante@catraca.local'` | valor diferente de `catraca123` |
| F01-C08 | `GET /register` e busca por cadastro de organizador | não existe fluxo de criar organizador |
| F01-C09 | Visitante abre `/organizer/events` | redireciona a `/login` ou `403`; corpo sem nome de evento |
| F01-C10 | Participante autenticado abre `/organizer/events` | `403` ou redirecionamento; corpo sem dados de evento |
| F01-C11 | `./scripts/down.sh`; `curl` em `$WEB`; `docker ps` | porta 3000 não responde; nenhum container do projeto |
| F01-C12 | `./scripts/gates.sh` | exit 0; saída inclui typecheck, lint e testes |
| F01-C13 | Inspecionar `.env.example` e compose | não há chave de gateway real; `GATEWAY_DELAY_SCALE` default `1` |
| F01-C14 | Teste unitário ou SQL: evento capacidade 2 com 1 `pending` + 1 `confirmed` + 1 `declined` | ocupadas = 2; disponíveis = 0; se `cancelled`, disponíveis = 0 |
| F01-C15 | Ler `AGENTS.md` e `CLAUDE.md` | comandos up/down/gates e mapa presentes; CLAUDE.md aponta para AGENTS.md |

## Mapeamento PRD → contrato

| Critério PRD | Itens |
| --- | --- |
| F01-AC1 | F01-C01 |
| F01-AC2 | F01-C02, F01-C03, F01-C04 |
| F01-AC3 | F01-C05, F01-C06, F01-C07 |
| F01-AC4 | F01-C08 |
| F01-AC5 | F01-C09, F01-C10 |
| F01-AC6 | F01-C11 |
| F01-AC7 | F01-C12 |
| F01-AC8 | F01-C13 |
| F01-AC9 | F01-C14 |
| F01-AC10 | F01-C15 |
| X01 (F02→F01) | F01-C02, F01-C09, F01-C10 (revalidar com F02: organizador opera `/organizer/events`) |
| X02 (F03→F01) | F01-C05 (revalidar com F03: só o comprador vê o ingresso) |
| X06 (F04→F01) | F01-C09, F01-C10 (revalidar com F04 no POST de check-in) |
| X09 (F05→F01) | F01-C09, F01-C10 (revalidar com F05 no POST de cancelamento) |
| X12 (F06→F01) | F01-C14 (revalidar com F06 no painel) |
