# MediSync

<img src="rebuild/frontend/public/assets/medisync-mark.svg" alt="MediSync portfolio logo" width="72">

MediSync is a healthcare technology portfolio application built with **React, Vite, TypeScript, Express, and MySQL 8**. It demonstrates real database-backed, role-scoped appointment and healthcare coordination workflows using explicitly fictional data.

**This is not a clinical service.** No real patient records, licensed-provider certification, live payments, diagnosis, prescription, or emergency dispatch is provided. Restricted production account and opt-in nonclinical scheduling foundations are separate from the synthetic demo.

## Start here

See the [current rebuild README](rebuild/README.md) for complete setup, local test accounts, environment configuration, architecture and demo instructions.

```bash
cd rebuild
npm ci
MEDISYNC_SAMPLE_SETUP_ACK=CREATE_ISOLATED_SAMPLE_DEMO bash scripts/setup-sample-demo.sh
```

The setup creates a new isolated synthetic database, not an existing or live database. Follow the rebuild README for the API and frontend start commands. The local UI runs on `http://localhost:5173`.

## What the portfolio demonstrates

- Authenticated patient and provider workspaces with role and ownership restrictions.
- Transactional appointment booking, scheduling, reminders, consent-scoped records and service coordination.
- Synthetic pharmacy, lab, hospital, insurance, support and emergency-training workflows.
- Responsive interface, original brand assets, local-only PWA public caching and automated accessibility checks.
- MySQL migrations, strict sample-data validation, automated API/browser tests, CI, isolated backup and recovery.

## Documentation

| Topic | Reference |
|---|---|
| Setup and overview | [Rebuild README](rebuild/README.md) |
| Architecture, schema and import | [Architecture](docs/architecture.md), [ER diagram](docs/database-erd.md), [database dictionary](docs/database-dictionary.md), [data sources](docs/data-sources.md) |
| API, access and privacy | [API documentation](docs/api-documentation.md), [API route matrix](docs/api-route-matrix.md), [authentication](docs/authentication.md), [permissions](docs/permissions-matrix.md), [security](docs/security.md), [privacy](docs/privacy.md) |
| Interface and evidence | [Design system](docs/design-system.md), [testing and screenshot artifacts](docs/testing.md) |
| Operations | [Deployment](docs/deployment.md), [backup and recovery](docs/backup-restore.md) |
| Original specification and remaining work | [52-section checklist](docs/feature-checklist.md), [177-outcome acceptance matrix](docs/master-acceptance-matrix.md), [remaining requirements](docs/remaining-completion.md) |

[GitHub Actions](https://github.com/Parths01/MediSync/actions) contains actual CI and screenshot artifacts. Do not equate a green candidate with a promoted or deployed clinical product.

## Repository layout

- `rebuild/` — current React/Express/MySQL application, migrations, fixtures, scripts and container profiles.
- `docs/` — canonical technical and acceptance documentation.
- `.github/workflows/` — automated rebuild checks and separate legacy checks.
- `frontend/`, `backend/` — preserved original Next.js/FastAPI/PostgreSQL implementation. Run its legacy stack only with its own documented environment, never with the rebuild database.

The original implementation, historical setup, credentials boundaries and verification records remain accessible in [the previous README and Git history](https://github.com/Parths01/MediSync/blob/96674e14b344d4ec35e32b0ed654870c935f0b48/README.md). Legacy [Neon](NEON_SETUP.md), [Vercel](VERCEL_DEPLOYMENT.md), [privacy inventory](PRIVACY_DATA_FLOWS.md) and [RAG architecture](AI_RAG_ARCHITECTURE.md) are retained as references only, not current rebuild requirements.
