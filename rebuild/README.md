# MediSync rebuild — development and restricted account production foundation

This is the revised React/Vite TypeScript + Express/TypeScript + MySQL 8 implementation, isolated from the original Next.js/FastAPI application in parent folders. No real patient data, licensed provider, medical recommendation, or transaction is represented by demo records.

## Local demo quickstart (real MySQL, fictional sample)

The public owner-approved [267-row fictional sample](database/examples/fictional-demo-dataset.json) is deliberately synthetic: 30 patients, 15 doctor listings, 20 organizations (five each hospital/pharmacy/laboratory/insurer), 45 slots, 30 bookings, 10 lab and 10 medicine catalog examples, 90 patient-entered training measurements, 10 private support tickets, four draft platform-help articles, and three pending feedback records. Imported providers are **not** clinically verified, and generated examples/reviews are never published as genuine. The fixed reference date is 2026-12-27 UTC; the seed also provides current future sample slots. The app uses actual SQL persistence and API calls, not static frontend mocks.

**Requirements:** Node.js 22+ (CI uses 24), Docker with the official MySQL 8.4 image available, OpenSSL, and a Linux/macOS shell with local Docker access. Run from the repository:

```sh
cd rebuild
npm ci
MEDISYNC_SAMPLE_SETUP_ACK=CREATE_ISOLATED_SAMPLE_DEMO bash scripts/setup-sample-demo.sh
```

This creates a **new** loopback-bound persistent Docker database, generated private user/password/JWT secrets and hostname-verified local TLS, migrates all SQL, seeds synthetic role accounts, validates and imports the sample in one transaction, and prints aggregate counts. It refuses an existing state or database overwrite, never modifies your `.env`, never exposes a public listener, and never enables production, Gemini, payment or actual clinical services. Default DB port 3308 (set `MEDISYNC_SAMPLE_DB_PORT` to an unused local port before first setup if necessary). The private `.sample-local/` state is ignored by Git. Docker admins can inspect their own local container; do not use this sample setup with real data.

Then run two terminals from `rebuild/`:

```sh
# Terminal 1: API bound to 127.0.0.1:5000
env -i PATH="$PATH" HOME="$HOME" node --env-file=.sample-local/runtime.env --import tsx backend/src/server.ts
```

```sh
# Terminal 2: React app bound to 127.0.0.1:5173
cd frontend
npx vite --host 127.0.0.1 --strictPort
```

Open **http://localhost:5173**. Private generated demo password is the `DEMO_PASSWORD` value in `rebuild/.sample-local/runtime.env` on your own computer; never paste it in Git or chat. Seeded fictional role emails are:

| Demonstrate | Sign in as |
| --- | --- |
| Patient appointments, health measurements, records, passport, requests | `patient@demo.invalid` or `demo_patient_000001@demo.invalid` |
| Doctor availability, consultation workspace and scoped appointments | `doctor@demo.invalid` or `demo_doctor_000001@demo.invalid` |
| Hospital and reception coordination | `hospital_admin@demo.invalid`, `receptionist@demo.invalid` |
| Pharmacy, laboratory and insurer coordination | `pharmacist@demo.invalid`, `lab_technician@demo.invalid`, `insurance_manager@demo.invalid` |
| Support and emergency training | `support_executive@demo.invalid`, `ambulance_operator@demo.invalid` |
| Editorial/review moderation, organization workflow, redacted audit | `super_admin@demo.invalid` |

All use only the uniquely generated local demo password. Imported doctor and organization data are visibly synthetic, not official credential records. You can stop the app terminals, stop/restart the sample database without deleting the persistent data (`docker stop "$(cat .sample-local/container-name)"` / `docker start "$(cat .sample-local/container-name)"`). Do not rerun setup over existing state. To validate the sample without any DB, `node scripts/validate-demo-dataset.mjs database/examples/fictional-demo-dataset.json`. See [safe importer contract](../docs/demo-dataset-contract.md) for other fictional files and the explicit stopped-API maintenance step, including repeated import receipts.

### What to show an interviewer

1. Open the public doctor directory (imported synthetic listings) and sign in as an imported sample patient. The database-backed appointments/measurements appear from the imported rows. Open a seeded patient and reserve a future demo slot; cancel or reschedule it and refresh to verify persistence. Concurrent slot booking and cross-owner tests protect this workflow.
2. Switch roles to doctor, administrator, pharmacy/lab or support and demonstrate actual server-side role and membership checks, not just hidden UI controls. All demo requests and feedback remain synthetic; draft articles and pending sample reviews are not public until explicit valid moderation.
3. Explain the original data import: strict synthetic JSON envelope, foreign refs, size/type/duplicate validation, all-or-nothing transaction, SHA-256 receipt and stable local ID mapping, identical retry no-op. No frontend fake data, no real credentials in source.
4. Explain production engineering separately: strict HTTPS/least-privilege MySQL, account-only default, opt-in nonclinical scheduling, reviewed account provisioning and mandatory initial password rotation, no clinical endpoints enabled. The actual production runtime needs authorized hosting, independent verification and operational/privacy/legal review.

| Feature | Working scope | Remaining / intentionally gated |
| --- | --- | --- |
| React/Vite and Express TypeScript | Responsive real API app, 10 demo roles, explicit capability gates | Independent full accessibility/performance/security review |
| MySQL 8 | Immutable migrations, demo fixtures, transaction/ownership checks, import receipts | Approved real data migration/retention/export plan |
| Auth & security | Cookie JWT, refresh rotation, sessions/revocation, password change, local demo TOTP, reviewed restricted production provisioning | Real email/SMS/OAuth and broader production MFA/identity operations |
| Appointments & workspace | Demo appointments/queue/waitlist/leaves, messaging, patient records/measurements, family and passport; optional restricted nonclinical scheduling | Actual clinical care, licensed professional verification, clinical data handling |
| Healthcare service modules | Synthetic pharmacy/lab/insurance/hospital/support, editorial and review moderation, emergency training only | Real dispensing, lab diagnostics, clinical recommendations, settlement, dispatch, ABDM |
| External integrations | Optional server-only Gemini fixed-topic platform help (disabled by default); explicit synthetic payment simulation | Live keys/provider authorization, real payments, real clinical AI and delivery |
| Testing & deployment | Automated unit/MySQL/Chromium, local TLS Compose and restricted TLS production containers, sample data persistence checks | Clinical validation/certification, approved production activation |

Architecture and evidence: [architecture](../docs/architecture.md), [database dictionary](../docs/database-dictionary.md), [demo API matrix](../docs/api-route-matrix.md), [restricted APIs](../docs/production-api.md), [restricted scheduling](../docs/scheduling-api.md), [test checkpoints](../docs/implementation-status.md), [all 52 original sections](../docs/feature-checklist.md). The optional Gemini integration instructions below require a securely configured server-side key and actual owner-approved call, never paste a key into code. No claim that the full regulated healthcare master specification is production ready.

## Setup

For the isolated complete local container demo (no public deployment), see [development-deployment](../docs/development-deployment.md). It is separate from the legacy stack and the database-only Compose service. Use the demo environment with synthetic data only; clinical and external production services remain blocked. For the separate restricted account-only production profile see [production deployment](../docs/production-deployment.md) and [production API](../docs/production-api.md).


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

Web http://localhost:5173; API http://localhost:5000/api/v1; health http://localhost:5000/health/ready; raw OpenAPI 3.1 JSON http://localhost:5000/api-docs (import into tools such as Postman; no tokens included). For test-only demo, set NODE_ENV=development, ENABLE_DEMO_DATA=true and a unique >=12-character DEMO_PASSWORD in .env; run npm run db:seed:demo. Accounts are role_name@demo.invalid for ten roles (patient, doctor, hospital_admin, receptionist, pharmacist, lab_technician, ambulance_operator, insurance_manager, support_executive, super_admin), with your configured demo password. They are deliberately fictional and may not be enabled in production. The doctor has not been clinically verified; synthetic patient can interact with demo-only availability. Public registration does not grant elevated roles.

The integration suite requires separate empty **medisync_rebuild_test**, NODE_ENV=test, ENABLE_DEMO_DATA=true; migrate before running `npm run test:integration`. The suite writes synthetic unique rows, never run it on a live database.

See ../docs/existing-project-analysis.md, architecture.md, database-migration.md, feature-checklist.md, implementation-status.md, design-system.md and security.md. Full master feature scope remains tracked; unimplemented integrations must never be represented as working.

See the [API route matrix](../docs/api-route-matrix.md) and [database dictionary](../docs/database-dictionary.md) for implementation coverage, response contracts and schema. Browser/login session metadata and saved providers are owner-specific; password change and logout-all revoke all active sessions, requiring a fresh login. Clinical/integrated services remain gated; no actual care, prescription, diagnosis or dispatch.


## Optional Gemini platform-help preview

The core demo requires no AI key and no provider calls. The local Compose profile deliberately keeps the backend network isolated and Gemini disabled. For a separately authorized local development preview, use the Node-based setup above, and set these server-only environment variables privately (never Vite/client or Git):

- `ENABLE_GEMINI_PLATFORM_HELP=true` (development + ENABLE_DEMO_DATA=true only; test and production reject it)
- `GEMINI_API_KEY`: a restricted key from [Google AI Studio](https://aistudio.google.com/apikey). Enter locally via a private environment variable/ignored .env; do not paste into chat, source, CI logs or browser client.
- `GEMINI_MODEL`: a currently accessible Gemini model ID, selected using the official model documentation; the application validates the `gemini-...` format.

Login as `super_admin@demo.invalid` and open Integration status. Choose one fixed platform-help topic and explicitly agree to the optional provider call (may consume quota or create charges depending on account). Only the fixed topic request is sent. Gemini's response is validated as the requested topic ID, and local curated help is displayed. There is no free-text clinical request, medical recommendation, record upload or provider output disclosure. Actual provider call remains **unverified** until the owner elects to configure and test it; fixture tests exercise request validation without network.

Primary documentation: [Gemini generateContent API](https://ai.google.dev/api/generate-content) and [server-side API key guidance](https://ai.google.dev/gemini-api/docs/api-key). For **local payment practice**, sign in as the demo patient and open Integration status; explicitly create a fixed ₹100 randomized synthetic scenario. No real funds, card data, provider calls, payment settlement or service fulfillment.


## Optional local synthetic email capture and private calendar export

Normal development and CI run with account email sandbox off. To explicitly exercise email verification and password recovery without sending real email, install and run [Mailpit](https://mailpit.axllent.org/docs/install/) under the trusted local operator account, with loopback-only listeners, no forwarding/relay and synthetic recipients only (see [runtime options](https://mailpit.axllent.org/docs/configuration/runtime-options/)):

```sh
mailpit --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025 --smtp-allowed-recipients '@demo\.invalid$' --disable-version-check --quiet
```

Do not expose either listener publicly. Protect the UI/API with local operator access (on a shared machine, configure UI authentication according to Mailpit documentation). Account email recovery tokens are privileged. Do not forward capture messages, publish links, or retain them longer than needed. In the separate Node-based development setup (not the isolated Compose network), enable `ENABLE_DEMO_SMTP=true`, `DEMO_SMTP_PORT=1025`, the existing `ENABLE_DEMO_DATA=true` and loopback `CLIENT_URL`/`BIND_HOST`. No real user emails are eligible; only synthetic @demo.invalid accounts.

Use the dedicated unverified `verification_patient@demo.invalid` seed account with configured DEMO_PASSWORD to see verification controls, or request synthetic recovery at login. Open the one-time link in the private local capture mailbox at 127.0.0.1:8025; the browser clears token fragment immediately. Account recovery changes the demo account password and revokes all its sessions; seed does not overwrite password on restart. Actual SMTP delivery into capture has not been tested here; isolated CI uses injected in-memory transport for the complete lifecycle. No real email, SMS or OAuth integration implemented; optional synthetic TOTP is described below.

Active future own appointments support private ICS download (generic event and UTC dates only, no reason/names); import it manually in your own calendar. Existing remote events are never automatically created, updated or deleted. Demo doctor can create/cancel date-range leave without altering active bookings.


## Optional synthetic two-factor authentication

Default off; local container profile remains disabled. In separate loopback-bound Node development demo, explicitly configure `ENABLE_DEMO_TOTP=true` and a **separate, securely generated 32-byte hexadecimal** `DEMO_TOTP_KEY` in the private (ignored) local environment. Keep this key securely for the life of enrolled accounts; do not regenerate while retaining database. Never put it in Git, client Vite env, logs or chat. For example, generate 32 random bytes with a trusted local secret manager or `openssl rand -hex 32` in a private terminal, save directly in private local configuration. Do not use a JWT key. Requires ENABLE_DEMO_DATA=true and loopback CLIENT_URL/BIND_HOST.

Sign in as the dedicated synthetic `mfa_patient@demo.invalid` (configured demo password), open Security → Two-factor authentication, verify current password, scan locally rendered QR with an authenticator, enter current 6-digit OTP. Save the eight one-time backup codes privately before leaving the enable confirmation; never send them to anyone. All sessions are revoked after enable/disable. Login again with authenticator code (wait for a new 30-second step if just used to enroll) or unused backup. Recovery changes password but **does not disable MFA**; if authenticator and every backup are lost there is no bypass. Disabling requires current password plus OTP/unused backup and revokes sessions. If the enrolled feature is disabled or required key unavailable, login/access/refresh fail closed.

The isolated `medisync_rebuild_test` integration suite additionally enables synthetic MFA with its own randomly generated `DEMO_TOTP_KEY` and isolated test settings; CI supplies an ephemeral independent key, never logs raw credentials. [OTPAuth library](https://github.com/hectorm/otpauth), [RFC 6238 TOTP](https://datatracker.ietf.org/doc/html/rfc6238). These are demo account security flows, not production security/compliance review.


### Latest verified source

Code commit [4ffa6e8](https://github.com/Parths01/MediSync/commit/4ffa6e816046fe4978e343ff6dc2a5c616bc9334) passed [CI 52154118907](https://github.com/Parths01/MediSync/actions/runs/52154118907): 11 unit, 37 isolated actual MySQL integration, 19 real browser scenarios, all ten migrations/repeated seed and real local Docker runtime smoke; zero reported dependency vulnerabilities. See [exact implementation scope](../docs/implementation-status.md) and [master checklist](../docs/feature-checklist.md) for remaining requirements and blocked production use.


## Optional private synthetic dataset import

[Offline dataset contract and guarded importer](../docs/demo-dataset-contract.md): default dry-run validates the complete source JSON without DB connection; explicit local demo-only apply uses a transaction and stable import receipts, never real health records or production. Do not commit raw data or credentials. For operator-only reviewed production account provisioning (not public signup or live activation), see [deployment prerequisites](../docs/production-deployment.md).

### Completion P1 development tools

Private demo-patient tools now include user-entered goals, date-range CSV/PDF measurement exports, current-schedule reminder adherence, snooze/refill tracking, and explicit opt-in local notification delivery with IST quiet hours. These are nonclinical tools for fictional exercises. No actual medication reminder delivery guarantee. Typed public directory/catalog/help search and owner-only synthetic patient metadata search use literal escaping and bounded pagination. The educational PWA caches only six static public offline resources and never API/private or authenticated data; restricted production profiles do not enable it.

```bash
npm run lint:eslint -- --max-warnings=0
npm run scan:secrets
node scripts/generate-postman.mjs --check
node --test backend/tests/demo-backup.test.mjs backend/tests/postman-collection.test.mjs
```

See [encrypted synthetic backup and isolated restore rehearsal](../docs/backup-restore.md) and [offline Postman templates](../docs/postman-validation.md). The backup tooling requires explicit exclusive maintenance acknowledgement and never operates against a production account or schema. Current P1's exact runtime CI results are tracked in [implementation status](../docs/implementation-status.md).

### Completion P2 synthetic editorial and support operations

The demo support worker queue adds consented administrative priority/claim/release/escalation and explicit demo administrator assignment. Owner revoke removes all shared workflow metadata and denies previous support access; administrator sees aggregate/import receipts and assignment metadata only. No emergency triage. Platform-help drafts can be published immediately or scheduled using an exact reviewed content hash. Optional local automatic due publication is off by default (`ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION=false`); enable only in isolated loopback demo development. Due checks revalidate active reviewer and exact reviewed draft; edits cancel active schedule. Signed demo users can explicitly bookmark or mark a published platform help read. Feedback remains synthetic, completed-appointment-linked; edited reviews and replies await independent revision-bound moderation and reporting is private.

### Completion P3 isolated practice and explicit root commands

From repository root: `make -f rebuild.mk help`, `make -f rebuild.mk typecheck`, `make -f rebuild.mk test`, `make -f rebuild.mk build`, `make -f rebuild.mk validate-dataset`, `make -f rebuild.mk postman-check`. These aliases do not modify legacy package scripts. Database aliases remain guarded by separate schema configuration and explicit sample setup acknowledgement.

Synthetic provider calendar/availability and one-use owner check-in QR practice, administrative pharmacy batch stock, lab sample chain and hospital shift/equipment/bed count views are demo-only. QR secrets are opaque and never backed up or exported; no actual arrivals, treatment, medicine fulfillment, diagnostic specimens, healthcare equipment readiness or employment scheduling. Public educational PWA update requires explicit activation and only caches static public fallback; restricted mode does not expose public sitemap or indexable structured data.

### Completion P4 optional local realtime and account preferences

`ENABLE_DEMO_REALTIME=true` is only permitted in explicit loopback development or isolated test schema, synthetic-only (`medisync_rebuild` / `medisync_rebuild_test`). Default disabled, private scoped REST persists all messages; WebSocket sends only bounded metadata signals, not message bodies. See [contract and safety limits](../docs/demo-realtime-api.md). English, Hindi and Marathi selected interface labels are preference-driven, with user content unchanged. Private profile summary PDF contains redacted synthetic metadata; temporary share QR PDF is explicit bearer export, not identity. The [offline fictional legacy rehearsal](../docs/legacy-demo-rehearsal.md) validates projected sample JSON before isolated MySQL import; never connect it to real legacy PostgreSQL.

## Professional documentation index (master §48)

<img src="frontend/public/assets/medisync-mark.svg" alt="Original MediSync fictional portfolio brand mark" width="72">

**Current stack:** React / Vite / TypeScript, Express / TypeScript, MySQL 8, Socket.IO metadata-only optional local realtime, optional isolated Redis/BullMQ local job worker; legacy Next.js/FastAPI/PostgreSQL remains preserved separately. The [architecture](../docs/architecture.md) describes trust boundaries and current modular runtime.

**Repository structure:** `rebuild/frontend/` public and role-based app, `rebuild/backend/` authorized API, `rebuild/database/migrations/` immutable SQL and fictional examples, `rebuild/scripts/` validation/seed/import/verification/backup, `rebuild/docker/` and Compose deployment, `docs/` architecture and evidence, `.github/workflows/` legacy and rebuild gates. Root historical frontend/backend stay unchanged.

| Topic | Standalone reference |
|---|---|
| Architecture and original scope | [Architecture](../docs/architecture.md), [existing project analysis](../docs/existing-project-analysis.md), [52-section checklist](../docs/feature-checklist.md) |
| Database design and setup | [ER diagram](../docs/database-erd.md), [data dictionary](../docs/data-dictionary.md), [migration](../docs/database-migration.md) |
| Synthetic provenance and scale | [Data sources and licensing](../docs/data-sources.md), [strict ordinary import](../docs/demo-dataset-contract.md), [expanded original fixture](../docs/expanded-demo-dataset.md) |
| Brand, design tokens, typography and palette | [Design system](../docs/design-system.md), [Canva brief/local equivalent](../docs/canva-design-brief.md), [original brand assets](frontend/public/assets/brand/BRAND-GUIDE.md) |
| Authentication, roles and privacy | [Authentication](../docs/authentication.md), [permissions matrix](../docs/permissions-matrix.md), [privacy](../docs/privacy.md), [security](../docs/security.md) |
| API | [API documentation](../docs/api-documentation.md), [full route contract](../docs/api-route-matrix.md), [Postman](../docs/postman-validation.md), [Socket.IO](../docs/demo-realtime-api.md) |
| Integration limits | [AI safety](../docs/ai-safety.md); optional local fake payment is not payment setup; email capture is not SMTP; local metadata signals are not WebRTC calls or an external notification service |
| Deployment, recovery and tests | [Deployment](../docs/deployment.md), [test commands and actual screenshot artifacts](../docs/testing.md), [backup and recovery](../docs/backup-and-recovery.md), [optional local Redis worker](../docs/demo-queue.md), [bounded local load rehearsal](../docs/demo-load-rehearsal.md) |
| Current verified coverage and known gaps | [Implementation status](../docs/implementation-status.md), [master acceptance matrix](../docs/master-acceptance-matrix.md), [remaining completion and prerequisites](../docs/remaining-completion.md), [roadmap](../docs/rebuild-roadmap.md) |

### Screenshots

Original brand illustration and other optimized assets are in the repository; actual public and logged-in synthetic application screenshots are CI artifacts, not invented mockups. Open the [verified P12 run](https://github.com/Parths01/MediSync/actions/runs/52185315849) and its browser evidence artifact (repository access may be required). It includes desktop/mobile landing, desktop patient/doctor/admin and appointment captures, documented in [testing](../docs/testing.md). Later mobile-role evidence is verified independently on exact promoted builds.

### Troubleshooting and contributing

- Startup refuses incompatible schema/mode/host/secret/CA configuration by design. Verify the private local environment, exact demo schema and certificate hostname; never disable TLS verification or cross-origin checks to make a test pass.
- If migration or fixture verification fails, inspect redacted output, validate the intended fixture and environment, and correct the code or configuration. Never import against live or mixed data or force a repeated import.
- If an optional feature is unavailable, keep its flag off and check the matching private local profile guide. Do not configure live payment/communications/clinical AI/WebRTC merely to exercise a screen. Use the explicit synthetic workflow safely.
- Make ordinary branch changes and review source-derived contracts, migrations, role boundaries, secret scanning and exact unit/integration/Playwright gates. Existing migrations are immutable; add numbered migration files and verify repeat seed/import in disposable MySQL. Never commit private env files, tokens, backup keys, real data or public claims beyond tested scope. Preserve Git history and use normal reviewed merges. Contribution must remain synthetic by default; actual clinical/legal/security requirements need separate authorized review.

Known gaps are intentionally preserved in the acceptance matrix; no percentage should be interpreted as regulated production readiness or clinical validation.
