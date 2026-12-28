#!/usr/bin/env bash
# Explicitly creates a NEW isolated localhost sample database. Never modifies existing DBs or .env.
set +x
set -euo pipefail
[[ "${MEDISYNC_SAMPLE_SETUP_ACK:-}" == CREATE_ISOLATED_SAMPLE_DEMO ]] || { echo 'Set MEDISYNC_SAMPLE_SETUP_ACK=CREATE_ISOLATED_SAMPLE_DEMO after reviewing the README.'; exit 2; }
[[ -f package.json && -f scripts/import-demo-dataset.mjs && -f database/examples/fictional-demo-dataset.json ]] || { echo 'Run from rebuild/.'; exit 2; }
for cmd in node docker openssl; do command -v "$cmd" >/dev/null || { echo "Required tool unavailable: $cmd"; exit 2; }; done
[[ -d node_modules ]] || { echo 'Run npm ci in rebuild/ first.'; exit 2; }
[[ -z "${DOCKER_CONTEXT:-}" || -z "${DOCKER_HOST:-}" ]] || { echo 'Refusing ambiguous Docker context/host overrides.'; exit 2; }
daemon=${DOCKER_HOST:-$(docker context inspect "$(docker context show)" --format '{{.Endpoints.docker.Host}}')}
[[ "$daemon" == unix://* ]] || { echo 'Refusing nonlocal Docker daemon.'; exit 2; }
unset DOCKER_CONTEXT
export DOCKER_HOST="$daemon"
port=${MEDISYNC_SAMPLE_DB_PORT:-3308}
[[ "$port" =~ ^[0-9]{4,5}$ ]] || { echo 'Invalid private local DB port'; exit 2; }
port=$((10#$port))
(( port>=1024 && port<=65535 )) || { echo 'Invalid private local DB port'; exit 2; }
state="$(pwd -P)/.sample-local"
[[ "$state" != *','* && "$state" != *'"'* && "$state" != *$'\n'* && ! -e "$state" && ! -L "$state" ]] || { echo 'Private sample state already exists or path is unsupported; refusing overwrite. See README.'; exit 2; }
node scripts/validate-demo-dataset.mjs database/examples/fictional-demo-dataset.json >/dev/null
umask 077
mkdir -- "$state"
mkdir -- "$state/tls"
printf '%s\n' "$daemon" > "$state/docker-daemon"
name="medisync-sample-$(openssl rand -hex 6)"
if docker container inspect "$name" >/dev/null 2>&1 || docker volume inspect "$name-tls" >/dev/null 2>&1 || docker volume inspect "$name-data" >/dev/null 2>&1; then echo 'Unexpected local resource collision; refusing overwrite.'; exit 2; fi
printf '%s\n' "$name" > "$state/container-name"
rootpw=$(openssl rand -hex 32); dbpw=$(openssl rand -hex 32); demopw=$(openssl rand -hex 24); access=$(openssl rand -hex 32); refresh=$(openssl rand -hex 32)
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then for v in "$rootpw" "$dbpw" "$demopw" "$access" "$refresh"; do echo "::add-mask::$v"; done; fi
cat > "$state/mysql.env" <<ENV
MYSQL_ROOT_PASSWORD=$rootpw
MYSQL_DATABASE=medisync_rebuild
MYSQL_USER=medisync_sample
MYSQL_PASSWORD=$dbpw
ENV
cat > "$state/runtime.env" <<ENV
NODE_ENV=development
PRODUCTION_PROFILE=disabled
BIND_HOST=127.0.0.1
PORT=5000
CLIENT_URL=http://localhost:5173
DB_HOST=localhost
DB_PORT=$port
DB_USER=medisync_sample
DB_PASSWORD=$dbpw
DB_NAME=medisync_rebuild
DB_TLS_CA_PATH="$state/tls/ca.pem"
JWT_ACCESS_SECRET=$access
JWT_REFRESH_SECRET=$refresh
ENABLE_DEMO_DATA=true
ENABLE_DEMO_SMTP=false
ENABLE_DEMO_TOTP=false
ENABLE_GEMINI_PLATFORM_HELP=false
DEMO_PASSWORD=$demopw
ENV
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -sha256 -subj '/CN=MediSync local synthetic sample CA' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout "$state/ca-key.pem" -out "$state/tls/ca.pem" >/dev/null 2>&1
cat > "$state/ext.cnf" <<'EXT'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:localhost
EXT
openssl req -new -newkey rsa:2048 -nodes -sha256 -subj '/CN=localhost' -keyout "$state/tls/server-key.pem" -out "$state/server.csr" >/dev/null 2>&1
openssl x509 -req -in "$state/server.csr" -CA "$state/tls/ca.pem" -CAkey "$state/ca-key.pem" -CAcreateserial -days 365 -sha256 -extfile "$state/ext.cnf" -out "$state/tls/server-cert.pem" >/dev/null 2>&1
openssl verify -CAfile "$state/tls/ca.pem" -verify_hostname localhost -purpose sslserver "$state/tls/server-cert.pem"
# Copy TLS material into dedicated volume inside MySQL's own user namespace, no world-readable key or sudo required.
docker volume create --label medisync.local-sample=true "$name-tls" >/dev/null
docker volume create --label medisync.local-sample=true "$name-data" >/dev/null
docker run --rm --user 0 --entrypoint sh --mount "type=bind,src=$state/tls,dst=/source,readonly" --mount "type=volume,src=$name-tls,dst=/target" mysql:8.4 -ec 'cp /source/ca.pem /source/server-cert.pem /source/server-key.pem /target/; chown -R mysql:mysql /target; chmod 755 /target; chmod 644 /target/ca.pem /target/server-cert.pem; chmod 600 /target/server-key.pem'
docker run -d --name "$name" --label medisync.local-sample=true -p "127.0.0.1:$port:3306" --env-file "$state/mysql.env" --mount "type=volume,src=$name-data,dst=/var/lib/mysql" --mount "type=volume,src=$name-tls,dst=/run/medisync-tls,readonly" mysql:8.4 --ssl-ca=/run/medisync-tls/ca.pem --ssl-cert=/run/medisync-tls/server-cert.pem --ssl-key=/run/medisync-tls/server-key.pem --require_secure_transport=ON >/dev/null
for i in {1..60}; do
 if env -i PATH="$PATH" HOME="$HOME" node --env-file="$state/runtime.env" --input-type=module -e 'import mysql from "mysql2/promise"; import {readFile} from "node:fs/promises"; const c=await mysql.createConnection({host:"localhost",port:Number(process.env.DB_PORT),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME,ssl:{ca:await readFile(process.env.DB_TLS_CA_PATH),rejectUnauthorized:true,verifyIdentity:true,minVersion:"TLSv1.2"}}); try {await c.query("SELECT 1")} finally {await c.end()}' >/dev/null 2>&1; then break; fi
 if [[ "$i" == 60 ]]; then echo 'Private sample DB unavailable; saved state preserved for inspection.'; exit 1; fi
 sleep 2
done
# Dedicated schema and fresh credentials; no existing app server uses this instance.
env -i PATH="$PATH" HOME="$HOME" node --env-file="$state/runtime.env" scripts/migrate.mjs
env -i PATH="$PATH" HOME="$HOME" node --env-file="$state/runtime.env" scripts/seed-demo.mjs
env -i PATH="$PATH" HOME="$HOME" DEMO_DATASET_APPLY_ACK=IMPORT_SYNTHETIC_DEMO_DATASET DEMO_DATASET_MAINTENANCE_ACK=API_STOPPED_EXCLUSIVE_MAINTENANCE node --env-file="$state/runtime.env" scripts/import-demo-dataset.mjs database/examples/fictional-demo-dataset.json --apply
printf '\nPrivate sample MySQL and 267 fictional rows are ready. Use the API and frontend commands in the repository README.md. Demo credential is generated in .sample-local/runtime.env; keep it private.\n'
