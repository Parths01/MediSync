# MediSync

MediSync is a healthcare coordination portfolio app built with React, Vite, Express, TypeScript and MySQL. The local demo uses fictional patients, providers and appointments. The restricted deployment supports account access and opt-in nonclinical scheduling.

## Run the local demo

Use Node.js 24, npm, Bash, OpenSSL and a local Docker daemon. From the repository root, initialize the demo once. Setup creates a private MySQL 8.4 database on loopback port 3308 and generates credentials in `rebuild/.sample-local/`.

```bash
cd rebuild
npm ci
MEDISYNC_SAMPLE_SETUP_ACK=CREATE_ISOLATED_SAMPLE_DEMO bash scripts/setup-sample-demo.sh
```

Start the API from `rebuild/` using the generated environment.

```bash
env -i PATH="$PATH" HOME="$HOME" node --env-file=.sample-local/runtime.env --import tsx backend/src/server.ts
```

In a second terminal, start the frontend from `rebuild/frontend/`.

```bash
npx vite --host 127.0.0.1 --strictPort
```

Open <http://localhost:5173>. Sign in as `patient@demo.invalid` or `doctor@demo.invalid` with the generated `DEMO_PASSWORD` from `rebuild/.sample-local/runtime.env`.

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
