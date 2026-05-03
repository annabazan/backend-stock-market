#!/usr/bin/env bash
# Usage: ./start.sh [PORT]
# Default port: 8080

set -euo pipefail

PORT="${1:-8080}"
export PORT

echo "🚀  Starting Stock Market on http://localhost:${PORT}"
docker compose up --build -d

echo ""
echo "✅  All services started."
echo "   API base: http://localhost:${PORT}"
echo "   Stop with: docker compose down"
