#!/usr/bin/env bash
# Gates da Wave 0 em diante: typecheck, lint e testes automatizados.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -d node_modules ]; then
  npm install
fi
npx tsc --noEmit
npm run lint
npm test
echo "GATES OK"
