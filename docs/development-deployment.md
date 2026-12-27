# Isolated Docker demo deployment

**This is a local educational/demo profile, not a production or clinical deployment.** It is separate from the original application and existing database-only `rebuild/compose.yaml`. Never enter real medical records, patient details, clinician credentials or location data. All demo clinical and emergency actions have no actual care, dispensing, payment or dispatch effect.

## Requirements

- Docker Engine with Compose v2 and BuildKit (Dockerfile-specific ignore support), Python 3, and curl.
- Internet access for public base images and npm packages during builds only. No API keys or external-service credentials are required.
- A free local TCP port 5173 (change `DEMO_WEB_PORT` in the generated private demo file if needed). Other services are not published.

## Start from the repository root

```sh
cd rebuild
sh docker/init-demo-env.sh
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml config --quiet
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml up -d --build web
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml ps -a
python3 docker/smoke-demo.py
```

Open **http://localhost:5173** (use localhost, not 127.0.0.1 in the browser; the configured mutation origin must match). If you change the port, use the same port for the URL. The init script creates a private, git-ignored `docker/.env.demo` with fresh independent database and token secrets and a synthetic demo password. It refuses to overwrite. Obtain the demo password locally from that file; don't paste it into chat, Git or CI logs. Log in as one of the role accounts documented in `rebuild/README.md` (for example `patient@demo.invalid` and `doctor@demo.invalid`).

The Compose service graph is:

- `tls`: one-time initializer, no network; builds a dedicated local CA and server certificate with SAN `mysql`. It retains **only** the public CA and server key/certificate in named volumes, not the CA private key.
- `mysql`: official MySQL 8.4 image derivative, internal network only; secure transport required; dedicated isolated schema `medisync_rebuild`. Health probe validates TLS identity and schema-account authentication.
- `migrate`: waits for DB readiness, runs checksum-protected migrations, idempotent synthetic seed and data verification, then exits successfully. The API starts only after this succeeds.
- `api`: Express compiled JavaScript, nonroot, read-only filesystem; binds all interfaces **inside its isolated container only**. Its database connection trusts only the dedicated public CA; it never mounts server private key or database data volume. No published API port.
- `web`: compiled React SPA served by nonroot Nginx, forwards same-origin API and health calls; only web port is published on host loopback. No direct access to the database network.

Dockerfiles use individual context whitelists so local `.env` files, test databases, private attachments, legacy source and node_modules are not sent to the build engine. Nginx disables access logs and restricts camera/microphone/geolocation/payment access. These are **development** safeguards, not a substitute for production security review. Do not disable certificate verification, expose the app to the internet, or reuse a production DB. The app intentionally refuses production startup.

If TLS initialization or migration fails, inspect constrained service logs locally: `docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml logs tls mysql migrate`. Do not forward secrets or raw data. The TLS initializer checks existing certificate/key match, hostname and expiry; it fails closed rather than silently replacing an incomplete or expired trust root. For a deliberate TLS refresh, stop the entire local stack, inspect the exact project-owned volumes, and remove only its `db_tls` and `db_ca` volumes (never its database volume); then restart with the existing demo env file.

## Stop / keep demo data

```sh
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml down
```

This preserves named demo volumes. Do not use `down -v` unless you explicitly intend to permanently discard all synthetic data and TLS volumes in this exact Compose project. Existing seed user passwords are preserved by idempotent seeding; don't regenerate the env file while retaining an existing database unless you intend to manage credential rotation deliberately.

## Isolated CI smoke

Use a fresh GitHub-hosted runner, unique Compose project name (e.g. `medisync-demo-ci-${GITHUB_RUN_ID}`), generated demo env file, config validation, image build and `python3 docker/smoke-demo.py`. The smoke exercises readiness, SPA shell, actual public API, machine-readable API docs, login of synthetic demo account and authenticated session/logout through the same-origin loopback proxy. The API and MySQL must have no published ports. CI should clean up its **own disposable** project in an always-run step with `down -v`; never use broad prune commands or remove unrelated volumes. Record the Docker Compose build/runtime result separately from existing MySQL integration and Chromium CI.

Container definitions were not executable in the cloud editing sandbox (Docker unavailable), but exact GitHub Actions [run 52149130179](https://github.com/Parths01/MediSync/actions/runs/52149130179) passed the real build, runtime, TLS authentication and same-origin synthetic login/logout smoke. The existing test runner still uses its distinct `medisync_rebuild_test` schema, never this project's data.

## Synthetic backups, restart and monitoring

The runtime services use bounded on-failure restarts, readiness checks, capped Docker log rotation (3 × 10 MB per container) and a schema volume separate from TLS material. Use Compose `ps -a` and `logs --tail 100` to inspect the demo; readiness is available through `/health/ready`. These are local checks, not a production monitoring/error-tracking certification.

For an intentionally populated **synthetic-only** demo, a private schema snapshot can be retained outside Git (the local `backups/` directory is ignored):

```sh
umask 077
mkdir -p backups
set -C  # avoid replacing an existing snapshot
docker compose --env-file docker/.env.demo -f docker-compose.demo.yaml exec -T mysql \
  sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump --protocol=tcp --host=mysql --user="$MYSQL_USER" --ssl-mode=VERIFY_IDENTITY --ssl-ca=/run/medisync-server-tls/ca.pem --single-transaction --no-tablespaces --set-gtid-purged=OFF medisync_rebuild' \
  > "backups/demo-$(date -u +%Y%m%dT%H%M%SZ).sql"
set +C
```

Never upload raw backup contents. A valid backup strategy includes checking the dump is nonempty, recording its checksum privately, and verifying restoration into a fresh disposable isolated project before relying on it. The above backup command and restore procedure are unverified in this cloud environment; no backup of user data has been executed. Never restore over a running or existing database by default.

## Still gated under master specification §45

Production HTTPS, managed cloud hosting, WebSocket/WebRTC and worker scaling, managed Redis/queue workers, S3 private object storage, central redacted monitoring and error tracking, production backup and restore exercises, key rotation, disaster recovery, hardened runtime identity, and clinical/privacy infrastructure review remain future deployment work. No fake worker/Redis container, cloud service credential, external repository deployment or real-patient operation is implied by this local demo package.
