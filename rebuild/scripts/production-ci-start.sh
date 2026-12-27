#!/usr/bin/env bash
# Isolated GitHub Actions only. No external or live database/host.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]] || { echo "CI only"; exit 1; }
profile=${1:-restricted_account}
case "$profile" in
 restricted_account) principal=medisync_account_app; schedule_ack=;;
 restricted_scheduling) principal=medisync_schedule_app; schedule_ack=APPROVED_NONCLINICAL_SCHEDULING;;
 *) echo "Unknown isolated profile"; exit 1;;
esac
umask 077
dir="$RUNNER_TEMP/medisync-prod-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
[[ ! -e "$dir" ]] || { echo "Refusing existing fixture directory"; exit 1; }
mkdir -p "$dir/db-tls" "$dir/secrets"
db="medisync-prod-db-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
web="medisync-prod-web-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
image="medisync-prod-ci:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
rootpw=$(openssl rand -hex 32)
migrationpw=$(openssl rand -hex 32)
runtimepw=$(openssl rand -hex 32)
access=$(openssl rand -hex 32)
refresh=$(openssl rand -hex 32)
fixturepw=$(openssl rand -hex 24)
fixturepw2=$(openssl rand -hex 24)
alternate=$(openssl rand -hex 24)
provisionpw=$(openssl rand -hex 32)
bootpw=$(openssl rand -hex 24)
bootnew=$(openssl rand -hex 24)
bootapipw=$(openssl rand -hex 24)
bootapinew=$(openssl rand -hex 24)
for value in "$rootpw" "$migrationpw" "$runtimepw" "$access" "$refresh" "$fixturepw" "$fixturepw2" "$alternate" "$provisionpw" "$bootpw" "$bootnew" "$bootapipw" "$bootapinew"; do echo "::add-mask::$value"; done
# Separate server private keys, same short-lived trusted CA, DNS localhost SAN.
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -sha256 -subj '/CN=MediSync disposable production CI CA' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout "$dir/ca-key.pem" -out "$dir/ca.pem" >/dev/null 2>&1
cat > "$dir/ext.cnf" <<'EXT'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:localhost
EXT
for name in mysql https; do
  openssl req -new -newkey rsa:2048 -nodes -sha256 -subj '/CN=localhost' -keyout "$dir/$name-key.pem" -out "$dir/$name.csr" >/dev/null 2>&1
  openssl x509 -req -in "$dir/$name.csr" -CA "$dir/ca.pem" -CAkey "$dir/ca-key.pem" -CAcreateserial -days 2 -sha256 -extfile "$dir/ext.cnf" -out "$dir/$name-cert.pem" >/dev/null 2>&1
  openssl verify -CAfile "$dir/ca.pem" -verify_hostname localhost -purpose sslserver "$dir/$name-cert.pem"
done
cp "$dir/ca.pem" "$dir/mysql-cert.pem" "$dir/mysql-key.pem" "$dir/db-tls/"
chmod 755 "$dir/db-tls"
chmod 644 "$dir/db-tls/ca.pem" "$dir/db-tls/mysql-cert.pem"
mysql_uid=$(docker run --rm --entrypoint id mysql:8.4 -u mysql)
sudo chown "$mysql_uid" "$dir/db-tls/mysql-key.pem"
sudo chmod 600 "$dir/db-tls/mysql-key.pem"
docker run -d --name "$db" -p 127.0.0.1:3307:3306 \
 -e MYSQL_ROOT_PASSWORD="$rootpw" -e MYSQL_DATABASE=medisync_production -e MYSQL_USER=medisync_schema_migrator -e MYSQL_PASSWORD="$migrationpw" \
 --mount type=bind,src="$dir/db-tls",dst=/run/medisync-tls,readonly mysql:8.4 \
 --ssl-ca=/run/medisync-tls/ca.pem --ssl-cert=/run/medisync-tls/mysql-cert.pem --ssl-key=/run/medisync-tls/mysql-key.pem --require_secure_transport=ON >/dev/null
for i in {1..60}; do
 if docker exec -e MYSQL_PWD="$migrationpw" "$db" mysql --protocol=tcp --host=localhost --user=medisync_schema_migrator --database=medisync_production --ssl-mode=VERIFY_IDENTITY --ssl-ca=/run/medisync-tls/ca.pem --execute='SELECT 1' >/dev/null 2>&1; then break; fi
 if [[ "$i" == 60 ]]; then echo "Disposable MySQL database did not become TLS ready"; exit 1; fi
 sleep 2
done
cat > "$dir/test.env" <<ENV
PROD_SCHEMA_ACK=CREATE_EMPTY_MEDISYNC_PRODUCTION_SCHEMA
PROD_FIXTURE_PROFILE=$profile
PROD_MIGRATION_HOST=localhost
PROD_MIGRATION_PORT=3307
PROD_MIGRATION_USER=medisync_schema_migrator
PROD_MIGRATION_PASSWORD=$migrationpw
PROD_MIGRATION_CA_PATH=$dir/db-tls/ca.pem
PROD_CI_FIXTURE_ACK=ISOLATED_DISPOSABLE_CI_DATABASE
PROD_TEST_URL=https://localhost:5443
PROD_TEST_EMAIL=first-account@example.invalid
PROD_TEST_PASSWORD=$fixturepw
PROD_TEST_SECOND_PASSWORD=$alternate
PROD_TEST_EMAIL_2=second-account@example.invalid
PROD_TEST_PASSWORD_2=$fixturepw2
PROD_TEST_IGNORE_TLS=1
PROD_BOOTSTRAP_EMAIL=bootstrap-browser@example.invalid
PROD_BOOTSTRAP_PASSWORD=$bootpw
PROD_BOOTSTRAP_NEW_PASSWORD=$bootnew
PROD_BOOTSTRAP_API_EMAIL=bootstrap-api@example.invalid
PROD_BOOTSTRAP_API_PASSWORD=$bootapipw
PROD_BOOTSTRAP_API_NEW_PASSWORD=$bootapinew
SCHED_TEST_URL=https://localhost:5443
SCHED_TEST_PATIENT_EMAIL=sched-patient@example.invalid
SCHED_TEST_DOCTOR_EMAIL=sched-doctor@example.invalid
SCHED_TEST_ADMIN_EMAIL=sched-admin@example.invalid
SCHED_TEST_PASSWORD=$fixturepw
SCHED_TEST_IGNORE_TLS=1
SCHED_API_PATIENT_EMAIL=sched-api-patient@example.invalid
SCHED_API_PATIENT_2_EMAIL=sched-api-patient-2@example.invalid
SCHED_API_DOCTOR_EMAIL=sched-api-doctor@example.invalid
SCHED_API_DOCTOR_2_EMAIL=sched-api-doctor-2@example.invalid
SCHED_API_ADMIN_EMAIL=sched-api-admin@example.invalid
NODE_EXTRA_CA_CERTS=$dir/ca.pem
ENV
set -a
source "$dir/test.env"
set +a
docker exec -i -e MYSQL_PWD="$rootpw" "$db" mysql --protocol=socket --user=root <<SQL
ALTER USER 'medisync_schema_migrator'@'%' REQUIRE SSL;
SQL
node scripts/provision-production-schema.mjs
node scripts/production-ci-fixture.mjs
# Actual isolated operator CLI: separate TLS principal and owner-only input files.
docker exec -i -e MYSQL_PWD="$rootpw" "$db" mysql --protocol=socket --user=root <<SQL
CREATE USER 'medisync_account_provisioner'@'%' IDENTIFIED BY '$provisionpw' REQUIRE SSL;
GRANT SELECT ON medisync_production.schema_migrations TO 'medisync_account_provisioner'@'%';
GRANT SELECT, INSERT ON medisync_production.users TO 'medisync_account_provisioner'@'%';
GRANT SELECT, INSERT ON medisync_production.production_account_provisioning TO 'medisync_account_provisioner'@'%';
SQL
printf %s "$provisionpw" > "$dir/provisioner-password"
export PROD_ACCOUNT_PROVISION_ACK=CREATE_REVIEWED_VERIFIED_ACCOUNT PROD_PROVISION_DB_HOST=localhost PROD_PROVISION_DB_PORT=3307 PROD_PROVISION_DB_USER=medisync_account_provisioner PROD_PROVISION_DB_CA_PATH="$dir/db-tls/ca.pem" PROD_PROVISION_DB_PASSWORD_FILE="$dir/provisioner-password" PROD_PROVISION_ACCOUNT_FILE="$dir/reviewed-account.json" PROD_PROVISION_INITIAL_PASSWORD_FILE="$dir/initial-password"
for fixture in browser api; do
 if [[ "$fixture" == browser ]]; then account_email="$PROD_BOOTSTRAP_EMAIL"; initial="$bootpw"; else account_email="$PROD_BOOTSTRAP_API_EMAIL"; initial="$bootapipw"; fi
 printf '{"email":"%s","displayName":"CI reviewed account","role":"patient","evidenceRef":"CI-REVIEW-BOOTSTRAP"}' "$account_email" > "$PROD_PROVISION_ACCOUNT_FILE"
 printf %s "$initial" > "$PROD_PROVISION_INITIAL_PASSWORD_FILE"
 node scripts/provision-reviewed-account.mjs
 # Explicitly verify duplicate account refusal, no overwrite.
 if node scripts/provision-reviewed-account.mjs; then echo "Unexpected duplicate account provisioning success"; exit 1; fi
done
rm -f "$PROD_PROVISION_ACCOUNT_FILE" "$PROD_PROVISION_INITIAL_PASSWORD_FILE" "$PROD_PROVISION_DB_PASSWORD_FILE"
docker exec -i -e MYSQL_PWD="$rootpw" "$db" mysql --protocol=socket --user=root <<SQL
DROP USER 'medisync_account_provisioner'@'%';
SQL
docker exec -i -e MYSQL_PWD="$rootpw" "$db" mysql --protocol=socket --user=root <<SQL
CREATE USER '$principal'@'%' IDENTIFIED BY '$runtimepw' REQUIRE SSL;
GRANT SELECT ON medisync_production.schema_migrations TO '$principal'@'%';
GRANT SELECT, UPDATE (password_hash) ON medisync_production.users TO '$principal'@'%';
GRANT SELECT, INSERT, UPDATE ON medisync_production.sessions TO '$principal'@'%';
GRANT SELECT, INSERT ON medisync_production.login_history TO '$principal'@'%';
GRANT SELECT ON medisync_production.demo_mfa_credentials TO '$principal'@'%';
GRANT SELECT, UPDATE (revoked_at) ON medisync_production.account_action_tokens TO '$principal'@'%';
GRANT SELECT, UPDATE (must_rotate,rotated_at) ON medisync_production.production_account_provisioning TO '$principal'@'%';
SQL
if [[ "$profile" == restricted_scheduling ]]; then
 docker exec -i -e MYSQL_PWD="$rootpw" "$db" mysql --protocol=socket --user=root <<SQL
GRANT SELECT, INSERT, UPDATE (status,evidence_ref,reviewed_by,reviewed_at) ON medisync_production.scheduling_providers TO '$principal'@'%';
GRANT SELECT, INSERT, UPDATE (enabled) ON medisync_production.scheduling_slots TO '$principal'@'%';
GRANT SELECT, INSERT, UPDATE (slot_id,status) ON medisync_production.scheduling_bookings TO '$principal'@'%';
GRANT SELECT, INSERT ON medisync_production.scheduling_audit TO '$principal'@'%';
SQL
fi
# Nonroot image reads private externally mounted files, not baked into layers.
printf %s "$runtimepw" > "$dir/secrets/db-password"
printf %s "$access" > "$dir/secrets/jwt-access"
printf %s "$refresh" > "$dir/secrets/jwt-refresh"
cp "$dir/ca.pem" "$dir/https-cert.pem" "$dir/https-key.pem" "$dir/secrets/"
chmod 644 "$dir/secrets/ca.pem" "$dir/secrets/https-cert.pem"
sudo chown -R 1000:1000 "$dir/secrets"
sudo chmod 700 "$dir/secrets"
sudo chmod 600 "$dir/secrets/db-password" "$dir/secrets/jwt-access" "$dir/secrets/jwt-refresh" "$dir/secrets/https-key.pem"
docker build -f docker/production.Dockerfile -t "$image" .
docker run -d --name "$web" --network host --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
 --mount type=bind,src="$dir/secrets",dst=/run/medisync-secrets,readonly \
 -e NODE_ENV=production -e PRODUCTION_PROFILE="$profile" -e PRODUCTION_SCHEDULING_ACK="$schedule_ack" -e PRODUCTION_SINGLE_INSTANCE=true \
 -e BIND_HOST=127.0.0.1 -e PORT=5443 -e CLIENT_URL=https://localhost:5443 \
 -e DB_NAME=medisync_production -e DB_HOST=localhost -e DB_PORT=3307 -e DB_USER="$principal" \
 -e DB_PASSWORD_FILE=/run/medisync-secrets/db-password -e DB_TLS_CA_PATH=/run/medisync-secrets/ca.pem \
 -e JWT_ACCESS_SECRET_FILE=/run/medisync-secrets/jwt-access -e JWT_REFRESH_SECRET_FILE=/run/medisync-secrets/jwt-refresh \
 -e HTTPS_CERT_PATH=/run/medisync-secrets/https-cert.pem -e HTTPS_KEY_PATH=/run/medisync-secrets/https-key.pem \
 "$image" >/dev/null
for i in {1..45}; do
 if curl -fsS --cacert "$dir/ca.pem" https://localhost:5443/health/ready >/dev/null; then break; fi
 if [[ "$i" == 45 ]]; then docker logs --tail 30 "$web"; exit 1; fi
 sleep 1
done
echo "Disposable restricted account HTTPS image ready with verified TLS and exact runtime grants."
