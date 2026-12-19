#!/usr/bin/env bash
# Gates da Wave 0 em diante: typecheck, lint e testes automatizados.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -d node_modules ]; then
  npm install
fi
# Integration tests need PostgreSQL; start only the db service if it is down.
docker compose up -d db --wait
export DATABASE_URL="${DATABASE_URL:-postgres://catraca:catraca@localhost:5432/catraca}"
npx tsc --noEmit
npm run lint
npm test
echo "GATES OK"
