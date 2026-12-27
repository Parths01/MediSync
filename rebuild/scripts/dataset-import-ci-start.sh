#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]] || { echo 'CI only'; exit 1; }
umask 077
dir="$RUNNER_TEMP/medisync-dataset-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
[[ ! -e "$dir" ]] || exit 1
mkdir -p "$dir/tls"
name="medisync-dataset-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
rootpw=$(openssl rand -hex 32); dbpw=$(openssl rand -hex 32); demo=$(openssl rand -hex 24)
for v in "$rootpw" "$dbpw" "$demo"; do echo "::add-mask::$v"; done
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -sha256 -subj '/CN=Disposable dataset CI CA' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout "$dir/ca-key.pem" -out "$dir/tls/ca.pem" >/dev/null 2>&1
cat > "$dir/ext.cnf" <<'EXT'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:localhost
EXT
openssl req -new -newkey rsa:2048 -nodes -sha256 -subj '/CN=localhost' -keyout "$dir/tls/server-key.pem" -out "$dir/server.csr" >/dev/null 2>&1
openssl x509 -req -in "$dir/server.csr" -CA "$dir/tls/ca.pem" -CAkey "$dir/ca-key.pem" -CAcreateserial -days 2 -sha256 -extfile "$dir/ext.cnf" -out "$dir/tls/server-cert.pem" >/dev/null 2>&1
openssl verify -CAfile "$dir/tls/ca.pem" -verify_hostname localhost -purpose sslserver "$dir/tls/server-cert.pem"
chmod 755 "$dir/tls"
chmod 644 "$dir/tls/ca.pem" "$dir/tls/server-cert.pem"
mysql_uid=$(docker run --rm --entrypoint id mysql:8.4 -u mysql)
sudo chown "$mysql_uid" "$dir/tls/server-key.pem"
sudo chmod 600 "$dir/tls/server-key.pem"
docker run -d --name "$name" -p 127.0.0.1:3308:3306 -e MYSQL_ROOT_PASSWORD="$rootpw" -e MYSQL_DATABASE=medisync_rebuild_test -e MYSQL_USER=medisync_ci -e MYSQL_PASSWORD="$dbpw" --mount type=bind,src="$dir/tls",dst=/run/medisync-tls,readonly mysql:8.4 --ssl-ca=/run/medisync-tls/ca.pem --ssl-cert=/run/medisync-tls/server-cert.pem --ssl-key=/run/medisync-tls/server-key.pem --require_secure_transport=ON >/dev/null
for i in {1..60}; do
 if docker exec -e MYSQL_PWD="$dbpw" "$name" mysql --protocol=tcp --host=localhost --user=medisync_ci --database=medisync_rebuild_test --ssl-mode=VERIFY_IDENTITY --ssl-ca=/run/medisync-tls/ca.pem --execute='SELECT 1' >/dev/null 2>&1; then break; fi
 if [[ "$i" == 60 ]]; then echo 'Disposable dataset TLS database not ready'; exit 1; fi
 sleep 2
done
cat > .env <<ENV
NODE_ENV=test
DB_HOST=localhost
DB_PORT=3308
DB_USER=medisync_ci
DB_TLS_CA_PATH=$dir/tls/ca.pem
DB_PASSWORD=$dbpw
DB_NAME=medisync_rebuild_test
ENABLE_DEMO_DATA=true
DEMO_PASSWORD=$demo
ENV
npm run db:migrate
npm run db:seed:demo
