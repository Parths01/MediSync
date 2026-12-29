#!/usr/bin/env bash
# Run only the repository-local synthetic sample, not an arbitrary .env or DB.
set +x
set -euo pipefail
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != --check ) ]]; then
  echo 'Usage: bash scripts/run-sample-demo.sh [--check]' >&2
  exit 2
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
for cmd in node; do
  command -v "$cmd" >/dev/null || { echo "Required tool unavailable: $cmd" >&2; exit 2; }
done
node -e 'if (process.versions.node.split(".")[0] !== "24") { console.error("Use Node.js 24"); process.exit(2) }'
state="$(pwd -P)/.sample-local"
runtime="$state/runtime.env"
[[ -d "$state" && ! -L "$state" && -f "$runtime" && ! -L "$runtime" ]] || {
  echo 'Private sample not initialized. Follow the README setup command first.' >&2; exit 2;
}
[[ -d node_modules && -f node_modules/vite/bin/vite.js && -d node_modules/tsx ]] || {
  echo 'Run npm ci in rebuild/ first.' >&2; exit 2;
}
# Validate the generated file without sourcing it or printing credentials.
env -i PATH="$PATH" HOME="$HOME" node --input-type=module - "$runtime" "$state" <<'NODE'
import { readFileSync, lstatSync } from "node:fs";
const [runtime, state] = process.argv.slice(2);
try {
  const raw = readFileSync(runtime, "utf8").split(/\r?\n/).filter(Boolean);
  const fixed = {
    NODE_ENV: "development", PRODUCTION_PROFILE: "disabled",
    BIND_HOST: "127.0.0.1", PORT: "5000", CLIENT_URL: "http://localhost:5173",
    DB_HOST: "localhost", DB_USER: "medisync_sample", DB_NAME: "medisync_rebuild",
    DB_TLS_CA_PATH: state + "/tls/ca.pem", ENABLE_DEMO_DATA: "true",
    ENABLE_DEMO_SMTP: "false", ENABLE_DEMO_TOTP: "false", ENABLE_GEMINI_PLATFORM_HELP: "false",
  };
  const patterns = {
    DB_PORT: /^[1-9][0-9]{3,4}$/,
    DB_PASSWORD: /^[0-9a-f]{64}$/,
    JWT_ACCESS_SECRET: /^[0-9a-f]{64}$/,
    JWT_REFRESH_SECRET: /^[0-9a-f]{64}$/,
    DEMO_PASSWORD: /^[0-9a-f]{48}$/,
  };
  const values = Object.create(null);
  for (const line of raw) {
    const index = line.indexOf("=");
    const key = line.slice(0, index), value = line.slice(index + 1);
    if (index < 1 || key in values || !(Object.hasOwn(fixed,key) || Object.hasOwn(patterns,key))) throw Error();
    const canonical = key === "DB_TLS_CA_PATH" && value === `"${fixed.DB_TLS_CA_PATH}"` ? fixed.DB_TLS_CA_PATH : value;
    if (Object.hasOwn(fixed,key) ? canonical !== fixed[key] : !patterns[key].test(canonical)) throw Error();
    values[key] = value;
  }
  if (raw.length !== Object.keys(fixed).length + Object.keys(patterns).length ||
      Number(values.DB_PORT) < 1024 || Number(values.DB_PORT) > 65535) throw Error();
  if ((lstatSync(runtime).mode & 0o077) || (lstatSync(state).mode & 0o077) ||
      !lstatSync(fixed.DB_TLS_CA_PATH).isFile()) throw Error();
} catch {
  console.error("Unsafe or incomplete local sample state. Refusing to start; check the README setup.");
  process.exit(2);
}
NODE
if [[ "${1:-}" == --check ]]; then
  echo 'Local sample configuration and dependencies checked; database connectivity not tested.'
  exit 0
fi
# Fail before launching if the two dedicated loopback ports are already occupied.
env -i PATH="$PATH" HOME="$HOME" node --input-type=module <<'NODE'
import net from "node:net";
for (const port of [5000, 5173]) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () => reject(new Error("Local port " + port + " is occupied")));
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  }).catch(error => { console.error(error.message); process.exit(2); });
}
NODE
api_pid= web_pid=
cleanup() {
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; wait "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; wait "$api_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
env -i PATH="$PATH" HOME="$HOME" node --env-file="$runtime" --import tsx backend/src/server.ts &
api_pid=$!
ready=false
for ((i=0; i<45; i++)); do
  kill -0 "$api_pid" 2>/dev/null || { echo 'Sample API exited early.' >&2; exit 1; }
  if env -i PATH="$PATH" HOME="$HOME" node --input-type=module -e 'try { const response = await fetch("http://127.0.0.1:5000/health/ready", {signal:AbortSignal.timeout(1000)}); const body = await response.json(); if (!response.ok || body.data?.status !== "ready") process.exit(1); } catch { process.exit(1); }' >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]] || { echo 'Sample database/API not ready; check the local MySQL container and migration state.' >&2; exit 1; }
(cd frontend && exec env -i PATH="$PATH" HOME="$HOME" node ../node_modules/vite/bin/vite.js --host 127.0.0.1 --strictPort) &
web_pid=$!
ready=false
for ((i=0; i<30; i++)); do
  kill -0 "$api_pid" "$web_pid" 2>/dev/null || { echo 'Sample app exited early.' >&2; exit 1; }
  if env -i PATH="$PATH" HOME="$HOME" node --input-type=module -e 'try { const response = await fetch("http://127.0.0.1:5173", {signal:AbortSignal.timeout(1000)}); if (!response.ok) process.exit(1); } catch { process.exit(1); }' >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]] || { echo 'Sample frontend not ready.' >&2; exit 1; }
printf '\nMediSync synthetic demo ready: http://localhost:5173\nSign in as patient@demo.invalid or doctor@demo.invalid; use the private generated DEMO_PASSWORD.\nPress Ctrl+C to stop both app servers. The isolated database is preserved.\n'
while kill -0 "$api_pid" "$web_pid" 2>/dev/null; do sleep 1; done
echo 'A sample app server stopped; cleaning up the other.' >&2
exit 1
