#!/usr/bin/env bash
set -eu
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]] || exit 0
db="medisync-prod-db-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
web="medisync-prod-web-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
image="medisync-prod-ci:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
docker rm -f "$web" "$db" >/dev/null 2>&1 || true
docker image rm "$image" >/dev/null 2>&1 || true
dir="$RUNNER_TEMP/medisync-prod-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
[[ "$dir" == "$RUNNER_TEMP"/medisync-prod-* ]] && sudo rm -rf -- "$dir"
