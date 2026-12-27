# MediSync rebuild — development only

This is the revised React/Vite TypeScript + Express/TypeScript + MySQL 8 implementation, isolated from the original Next.js/FastAPI application in parent folders. No real patient data, licensed provider, medical recommendation, or transaction is represented by demo records.

## Setup

Node 22+ and MySQL 8.4 (Docker Compose optional). In this folder copy .env.example to .env, set a dedicated DB account/password, separate long random token secrets, and a separate MySQL root password only if using Compose. Start MySQL: `docker compose up -d mysql`. Or provision empty schema **medisync_rebuild** via a local administrator and grant dedicated account DDL rights for initial migration; for production split migration account from runtime DML account. Do not point at the legacy database. MySQL 8 caching_sha2 authentication requires secure TLS: configure DB_TLS_CA_PATH in .env to the trusted CA certificate for the local database. With the isolated Compose service, after startup obtain the expected generated CA using `docker compose cp mysql:/var/lib/mysql/ca.pem ./mysql-ca.pem` (store outside Git; *.pem is ignored). Keep certificate verification enabled; do not enable unauthenticated public key retrieval. For managed database use the provider trust bundle.

```bash
npm ci
npm run db:migrate
npm run data:verify
npm run dev
npm run typecheck
npm test
npm run build
```

Web http://localhost:5173; API http://localhost:5000/api/v1; health http://localhost:5000/health/ready. For test-only demo, set NODE_ENV=development, ENABLE_DEMO_DATA=true and a unique >=12-character DEMO_PASSWORD in .env; run npm run db:seed:demo. Accounts are role_name@demo.invalid for ten roles (patient, doctor, hospital_admin, receptionist, pharmacist, lab_technician, ambulance_operator, insurance_manager, support_executive, super_admin), with your configured demo password. They are deliberately fictional and may not be enabled in production. The doctor has not been clinically verified; synthetic patient can interact with demo-only availability. Public registration does not grant elevated roles.

The integration suite requires separate empty **medisync_rebuild_test**, NODE_ENV=test, ENABLE_DEMO_DATA=true; migrate before running `npm run test:integration`. The suite writes synthetic unique rows, never run it on a live database.

See ../docs/existing-project-analysis.md, architecture.md, database-migration.md, feature-checklist.md, implementation-status.md, design-system.md and security.md. Full master feature scope remains tracked; unimplemented integrations must never be represented as working.
