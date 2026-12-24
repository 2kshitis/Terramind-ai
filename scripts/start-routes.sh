#!/usr/bin/env bash
# Run the routing demo independently of Compose, Python and npm on the host.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! docker info >/dev/null 2>&1; then
  echo "Start Docker first, or use the Python and npm instructions in README.md." >&2
  exit 1
fi
docker build -t terramind-routes-api --build-arg INSTALL_ML=0 services/api
docker build -t terramind-routes-web apps/web
network=$(docker network create "terramind-routes-$$")
api=""
web=""
cleanup() {
  if [[ -n "$web" ]]; then docker rm -f "$web" >/dev/null || true; fi
  if [[ -n "$api" ]]; then docker rm -f "$api" >/dev/null || true; fi
  docker network rm "$network" >/dev/null || true
}
trap cleanup EXIT
api=$(docker run -d --network "$network" --network-alias api terramind-routes-api)
web=$(docker run -d --network "$network" -p 127.0.0.1:3002:3000 -e API_URL=http://api:8000 terramind-routes-web)
for attempt in {1..60}; do
  if curl -fsS http://127.0.0.1:3002/api/routes >/dev/null 2>&1; then
    if [[ -n "${CODESPACE_NAME:-}" ]]; then
      echo "https://${CODESPACE_NAME}-3002.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}/routes"
    else
      echo "http://127.0.0.1:3002/routes"
    fi
    echo "Press Ctrl+C to stop the demo."
    docker logs -f "$web"
    exit 0
  fi
  sleep 1
done
docker logs "$api"
docker logs "$web"
exit 1
