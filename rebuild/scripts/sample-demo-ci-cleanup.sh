#!/usr/bin/env bash
# CI fixture cleanup only; never removes an operator's private local sample.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || exit 1
[[ -f .sample-local/container-name ]] || exit 0
name=$(cat .sample-local/container-name)
daemon=$(cat .sample-local/docker-daemon)
[[ "$daemon" == unix://* ]] || { echo 'Refusing nonlocal daemon cleanup'; exit 1; }
unset DOCKER_CONTEXT
export DOCKER_HOST="$daemon"
[[ "$name" =~ ^medisync-sample-[0-9a-f]{12}$ ]] || { echo 'Refusing unexpected fixture name'; exit 1; }
docker rm -f "$name" >/dev/null 2>&1 || true
docker volume rm "$name-data" "$name-tls" >/dev/null 2>&1 || true
rm -rf -- .sample-local
