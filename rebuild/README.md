# MediSync rebuild — development and restricted account production foundation

This is the revised React/Vite TypeScript + Express/TypeScript + MySQL 8 implementation, isolated from the original Next.js/FastAPI application in parent folders. No real patient data, licensed provider, medical recommendation, or transaction is represented by demo records.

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

Use the dedicated unverified `verification_patient@demo.invalid` seed account with configured DEMO_PASSWORD to see verification controls, or request synthetic recovery at login. Open the one-time link in the private local capture mailbox at 127.0.0.1:8025; the browser clears token fragment immediately. Account recovery changes the demo account password and revokes all its sessions; seed does not overwrite password on restart. Actual SMTP delivery into capture has not been tested here; isolated CI uses injected in-memory transport for the complete lifecycle. No real email, SMS, OTP/MFA or OAuth integration implemented.

Active future own appointments support private ICS download (generic event and UTC dates only, no reason/names); import it manually in your own calendar. Existing remote events are never automatically created, updated or deleted. Demo doctor can create/cancel date-range leave without altering active bookings.


## Optional synthetic two-factor authentication

Default off; local container profile remains disabled. In separate loopback-bound Node development demo, explicitly configure `ENABLE_DEMO_TOTP=true` and a **separate, securely generated 32-byte hexadecimal** `DEMO_TOTP_KEY` in the private (ignored) local environment. Keep this key securely for the life of enrolled accounts; do not regenerate while retaining database. Never put it in Git, client Vite env, logs or chat. For example, generate 32 random bytes with a trusted local secret manager or `openssl rand -hex 32` in a private terminal, save directly in private local configuration. Do not use a JWT key. Requires ENABLE_DEMO_DATA=true and loopback CLIENT_URL/BIND_HOST.

Sign in as the dedicated synthetic `mfa_patient@demo.invalid` (configured demo password), open Security → Two-factor authentication, verify current password, scan locally rendered QR with an authenticator, enter current 6-digit OTP. Save the eight one-time backup codes privately before leaving the enable confirmation; never send them to anyone. All sessions are revoked after enable/disable. Login again with authenticator code (wait for a new 30-second step if just used to enroll) or unused backup. Recovery changes password but **does not disable MFA**; if authenticator and every backup are lost there is no bypass. Disabling requires current password plus OTP/unused backup and revokes sessions. If the enrolled feature is disabled or required key unavailable, login/access/refresh fail closed.

The isolated `medisync_rebuild_test` integration suite additionally enables synthetic MFA with its own randomly generated `DEMO_TOTP_KEY` and isolated test settings; CI supplies an ephemeral independent key, never logs raw credentials. [OTPAuth library](https://github.com/hectorm/otpauth), [RFC 6238 TOTP](https://datatracker.ietf.org/doc/html/rfc6238). These are demo account security flows, not production security/compliance review.


### Latest verified source

Code commit [4ffa6e8](https://github.com/Parths01/MediSync/commit/4ffa6e816046fe4978e343ff6dc2a5c616bc9334) passed [CI 52154118907](https://github.com/Parths01/MediSync/actions/runs/52154118907): 11 unit, 37 isolated actual MySQL integration, 19 real browser scenarios, all ten migrations/repeated seed and real local Docker runtime smoke; zero reported dependency vulnerabilities. See [exact implementation scope](../docs/implementation-status.md) and [master checklist](../docs/feature-checklist.md) for remaining requirements and blocked production use.


## Optional private synthetic dataset import

[Offline dataset contract and guarded importer](../docs/demo-dataset-contract.md): default dry-run validates the complete source JSON without DB connection; explicit local demo-only apply uses a transaction and stable import receipts, never real health records or production. Do not commit raw data or credentials. For operator-only reviewed production account provisioning (not public signup or live activation), see [deployment prerequisites](../docs/production-deployment.md).
