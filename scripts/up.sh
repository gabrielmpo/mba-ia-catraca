#!/usr/bin/env bash
# Build, sobe db + app, espera healthcheck. Migração e seed rodam no boot do app.
set -euo pipefail
cd "$(dirname "$0")/.."
export WEB_PORT="${WEB_PORT:-3000}"
docker compose up -d --build --wait
echo "Catraca no ar: http://localhost:${WEB_PORT}  (API de parceiros no mesmo endereço)"
