#!/usr/bin/env bash
# CI only: stop and restart the disposable demo DB, never a deployed service.
set -euo pipefail
project="${1:?isolated CI Compose project required}"
[[ "${GITHUB_ACTIONS:-}" == true && "$project" =~ ^medisync-demo-ci-[0-9]+$ && "$project" == "medisync-demo-ci-${GITHUB_RUN_ID:-}" ]] || { echo "Disposable demo CI only"; exit 2; }
compose=(docker compose -p "$project" --env-file docker/.env.demo -f docker-compose.demo.yaml)
id="$("${compose[@]}" ps -q mysql)"
[[ -n "$id" && "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$id")" == "$project" && "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}}' "$id")" == mysql ]] || { echo "Isolated MySQL service not verified"; exit 2; }
port="$(sed -n 's/^DEMO_WEB_PORT=//p' docker/.env.demo | head -1)"
port="${port:-5173}"
[[ "$port" =~ ^[0-9]{4,5}$ && "$port" -ge 1024 && "$port" -le 65535 ]] || exit 2
base="http://localhost:$port"
body="$(mktemp "${RUNNER_TEMP:-/tmp}/medisync-readiness.XXXXXX")"
stopped=false
cleanup(){ if $stopped; then "${compose[@]}" start mysql >/dev/null 2>&1 || true; fi; rm -f "$body"; }
trap cleanup EXIT
curl -fsS --max-time 5 "$base/health/ready" >/dev/null
"${compose[@]}" stop mysql
stopped=true
code="$(curl -sS --max-time 5 -o "$body" -w '%{http_code}' "$base/health/ready")"
[[ "$code" == 503 ]] || { echo "Expected readiness 503 during database outage, got $code"; exit 1; }
node -e 'const r=JSON.parse(require("node:fs").readFileSync(process.argv[1]));if(r.success!==false||r.message!=="Service is temporarily unavailable"||Object.keys(r).sort().join(",")!=="message,success")process.exit(1)' "$body"
curl -fsS --max-time 5 "$base/health" | node -e 'let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{const r=JSON.parse(s);if(r.data?.status!=="alive")process.exit(1)})'
"${compose[@]}" start mysql
stopped=false
for i in {1..45};do
 if curl -fsS --max-time 5 "$base/health/ready" >/dev/null 2>&1;then break;fi
 sleep 2
done
curl -fsS --max-time 5 "$base/health/ready" >/dev/null
python3 docker/smoke-demo.py
echo "Disposable database outage/recovery passed; readiness 503, live API remained alive, persisted synthetic login restored."
