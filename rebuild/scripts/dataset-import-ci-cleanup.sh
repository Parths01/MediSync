#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]] || exit 1
name="medisync-dataset-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
docker rm -f "$name" >/dev/null 2>&1 || true
sudo rm -rf -- "$RUNNER_TEMP/$name"
rm -f .env
