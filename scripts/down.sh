#!/usr/bin/env bash
# Derruba tudo que a subida iniciou. Volumes do banco permanecem para a próxima subida.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down --remove-orphans
echo "Catraca derrubada."
