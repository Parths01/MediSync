# MediSync

MediSync is a healthcare coordination portfolio app built with React, Vite, Express, TypeScript and MySQL. The local demo uses fictional patients, providers and appointments. The restricted deployment supports account access and opt-in nonclinical scheduling.

## Approved flat 2D interface (V2)

The approved MediSync V2 design supplies the cobalt, navy, coral and warm-white design system, responsive public and portfolio screens, and the non-demo patient and administrator overview. The latter uses only the existing scoped scheduling APIs: upcoming/past bookings, operator-reviewed listings and redacted aggregate audit counts. It never substitutes sample metrics, labels a past booking as clinical completion, or exposes individual patient appointments to the admin. Unavailable data is shown explicitly rather than as a fabricated zero. Gemini platform help remains an optional, reviewed fixed-topic service. The earlier synthetic modules remain explicitly educational and are not available as real clinical services.

## Client installation (non-demo)

For an approved client environment, use the production image and `rebuild/compose.client.yaml`. This is a separate, non-demo application profile supporting reviewed user accounts and administrative appointment scheduling; the application refuses synthetic data and unapproved clinical integrations. It is not a certified medical platform.

Before running the client configuration, the client operator must approve the deployment scope, provide an empty dedicated `medisync_production` MySQL schema, its certificate-matched DNS host and trusted CA, the least-privilege `medisync_schedule_app` principal, verified accounts, an exact HTTPS origin and TLS certificates, and private secret mounts. Follow the reviewed [database provisioning reference](https://github.com/Parths01/MediSync/blob/a0effebf21fc437be7fbe2d3d0947acc9e7424fa/docs/production-deployment.md), using the restricted scheduling profile and its exact grants; the application startup validates schema, ledger, TLS, grants and absence of demo accounts. Never seed the production schema.

Copy `rebuild/.env.client.example` to a private configuration file outside the repository, supply the real client settings, and set `MEDISYNC_CLIENT_SCHEDULING_APPROVAL=APPROVED_NONCLINICAL_SCHEDULING` only after the client's independent operator review. Place the six required mounted files (`https-cert.pem`, `https-key.pem`, `mysql-ca.pem`, `db-password`, `access-secret`, `refresh-secret`) in the approved secret directory with appropriate owner permissions for runtime UID 1000. Do not include these files in Git or share them in chat.

From `rebuild/`, validate the Compose template and build it on the approved host:

```sh
docker compose --env-file /approved/client.env -f compose.client.yaml config --quiet
docker compose --env-file /approved/client.env -f compose.client.yaml up --build -d
```

Optional Gemini help is limited to an administrator's fixed public navigation, scheduling and account-security topics. It sends no personal or patient records and displays reviewed local instructions, never generated medical advice. To enable it after operator review, place the supplied Gemini key in the private mounted directory as `gemini-api-key` (0400/0600, runtime UID 1000). In the private configuration set `MEDISYNC_CLIENT_GEMINI_ENABLED=true`, `MEDISYNC_CLIENT_GEMINI_APPROVAL=APPROVED_FIXED_PUBLIC_HELP`, `MEDISYNC_CLIENT_GEMINI_KEY_FILE=/run/medisync/gemini-api-key`, and select the server-side model. Do not paste credentials into repository files. All other external services remain disabled.

It exposes HTTPS only on the host loopback port 5443. The client's approved ingress must preserve its reviewed HTTPS origin; do not expose the container or database publicly. Check `/health/ready` with the client CA and verify the capability status and reviewed accounts before allowing access. The starter configuration deliberately does not enable real payments, prescriptions, clinical records, laboratory reports, pharmacy dispensing, telemedicine or emergency dispatch. Those modules require separate engineering, provider credential verification, privacy, clinical and legal approvals, as well as authorized service credentials.

## Run the local demo

Use Node.js 24, npm, Bash, OpenSSL and a local Docker daemon. From the repository root, initialize the demo once. Setup creates a private MySQL 8.4 database on loopback port 3308 and generates credentials in `rebuild/.sample-local/`.

```bash
cd rebuild
npm ci
MEDISYNC_SAMPLE_SETUP_ACK=CREATE_ISOLATED_SAMPLE_DEMO bash scripts/setup-sample-demo.sh
```

Then launch both services from the repository root in one terminal:

```bash
make -f rebuild.mk sample-run
```

Or run `bash scripts/run-sample-demo.sh` from `rebuild/`. The launcher checks the private sample configuration, starts the API, waits for database readiness, and starts the frontend on loopback only. Press Ctrl+C to stop both app servers; the isolated MySQL database remains available. Run `bash scripts/run-sample-demo.sh --check` from `rebuild/` for a configuration-only check without starting services. If port 5000 or 5173 is occupied, stop the occupying process yourself before retrying.

Open <http://localhost:5173>. Sign in as `patient@demo.invalid` or `doctor@demo.invalid` with the generated `DEMO_PASSWORD` from `rebuild/.sample-local/runtime.env`. Keep this file private. Setup never overwrites an existing sample. If the previously generated database is stopped, inspect its saved local Docker container name in `rebuild/.sample-local/container-name` and restart only that identified synthetic container; do not rerun setup over the existing state.

### Five-minute portfolio walkthrough

1. Sign in as the fictional patient, visit Dashboard and Doctors, and explore the imported provider directory.
2. Visit Appointments and Records; show appointment history and create a fictional personal note. Avoid real identity or clinical details.
3. Open Profile to demonstrate synthetic identity, language and accessibility preferences.
4. Sign out and sign in as the fictional doctor to show role-scoped appointment access.
5. Use the repository GitHub Actions checks to discuss persistent MySQL, owner-scoped API authorization, recovery tests, and the encrypted sample backup/restore.

This is a local synthetic demonstration, not a real clinical service. No payment, dispatch, external provider verification or clinical authority is implied.

## Repository layout

| Path | Purpose |
| --- | --- |
| `rebuild/frontend/src/` | React entry point, routes, shared UI and feature components with their styles |
| `rebuild/backend/src/` | Express entry points, domain modules, database access and background jobs |
| `rebuild/database/` | Ordered migrations, seed SQL and fictional import fixtures |
| `rebuild/scripts/`, `rebuild/docker/` | Database operations, verification and container builds |
| `rebuild/openapi*.json` | API contracts for the demo, restricted accounts and restricted scheduling |
| `frontend/`, `backend/` | Legacy Next.js and FastAPI services. The root Compose, Vercel and Render files target this PostgreSQL stack. |

For legacy Compose on Windows, configure the root `.env` from `.env.example`, then use `scripts/start_project.bat` and `scripts/stop_project.bat`.

For the restricted deployment, use `rebuild/docker/production.Dockerfile` with `rebuild/` as its build context. Runtime settings and required secret mounts are listed in `rebuild/.env.production.example`. The profile requires a separately provisioned database. [Deployment and database provisioning reference](https://github.com/Parths01/MediSync/blob/a0effebf21fc437be7fbe2d3d0947acc9e7424fa/docs/production-deployment.md)

## Verify changes

From `rebuild/`, run `npm run typecheck`, `npm test`, `npm run lint:eslint -- --max-warnings=0` and `npm run build`. From the repository root, `make -f rebuild.mk help` lists dataset, API contract and database verification commands. GitHub Actions runs the database integration and browser suites.
