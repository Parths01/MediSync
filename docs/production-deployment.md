# Restricted account-only production foundation

**Not a clinical production release.** This document covers a restricted deployment profile for verified, separately provisioned, non-demo accounts and account security only. No real public signup, appointments, medical records, patient documents, providers, diagnosis, prescriptions, labs, pharmacy, payments, emergency dispatch, AI, location, messaging, or other clinical operations may be enabled. No production database, host, secrets, DNS, or existing application have been modified by providing this package.

## Release and data boundaries

- The legacy Next.js/FastAPI application and its PostgreSQL data are a **separate system**. The new React/Vite and Express application uses MySQL 8.4; it is not an in-place upgrade or data migration of the old database. Keep the legacy application and its backups untouched until an independently reviewed migration plan exists.
- The restricted profile is explicit: `NODE_ENV=production`, `PRODUCTION_PROFILE=restricted_account`, and a dedicated, newly provisioned `medisync_production` MySQL schema. Do not point this application at `medisync_rebuild`, `medisync_rebuild_test`, a legacy schema or a development Docker volume.
- Disable synthetic demo/provider flags and external integrations. The separate `docker-compose.demo.yaml` is educational only and must **never** be used for production.
- Use only vetted, explicitly authorized, verified **non-demo** accounts for the restricted pilot. Do not use the demo seed script or create a privileged user via browser registration. Account vetting and identity verification are operator responsibilities, not an automated medical-provider verification claim.
- Complete the independent privacy, security, legal, operational, and clinical review before considering any expansion beyond this account-only boundary. The app must refuse disabled workflows rather than silently simulate services.

## Build the restricted image

Prerequisites: trusted Docker/BuildKit builder, Node-compatible public image registry/npm access during build, reviewed repository commit, and an independently approved MySQL environment. Build from the project root:

```sh
cd rebuild
docker build --file docker/production.Dockerfile --tag medisync-restricted:reviewed .
```

Use a release-specific version/digest in an actual approved deployment. This multi-stage build compiles both workspaces, installs only backend runtime dependencies in the final image, and bundles the React static distribution for same-origin Node HTTPS. The runtime user is nonroot. The immutable migration SQL files are included solely for startup schema-ledger checksum verification. The build context allow-list excludes local credentials, private files, development databases, seed scripts, migration helpers, build outputs and legacy source. The image does **not** auto-migrate, seed, provision accounts, change DNS or deploy.

Before publishing an image to any registry, verify the exact source commit and image contents, review dependencies/base-image vulnerability findings and the software bill of materials, and confirm no credentials or real patient data are included. Publish only to an approved destination after its audience/access has been reviewed. Actual registry publishing has not been performed.

## DBA bootstrap: separate schema, principals and trust

The DBA must create an empty `medisync_production` schema on a separately authorized MySQL 8.4 server. For reference only, in the intended server's reviewed, privileged DBA session:

```sql
CREATE DATABASE medisync_production CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Do not use `IF NOT EXISTS` to hide an unexpected preexisting target. A reused or nonempty database requires a separate reviewed migration/backup plan. Create a short-lived schema installer principal limited to this schema, and a separate runtime account named `medisync_account_app` restricted to the minimum table/column-level SQL privileges below. The installer alone may perform the approved DDL/migrations; the runtime account must not have CREATE, ALTER, DROP, GRANT, administrative or other-schema privileges. Require MySQL TLS for both. The dedicated reviewed server itself must report `require_secure_transport=ON` in addition to the runtime account's REQUIRE SSL; configure this before the pilot on the dedicated server, not by changing an unrelated shared DB's global settings. Do not use the server root account from the application. Generate account credentials with the approved secret manager, not a plaintext script or Git.

Set up a trusted server certificate for the actual DB DNS hostname and mount its public CA chain in the application container. Require MySQL TLS transport and server hostname verification; never enable unverified public-key retrieval or bypass cert validation. Mount **only** a trusted public CA bundle, not the MySQL server private key or data directory.

After a separate explicit DBA authorization, invoke the operator-only bootstrap from the reviewed source tree, not the runtime image, with the independently authorized installer credentials. The script checks the exact acknowledgement, accepts only the empty dedicated production schema, verifies server identity and TLS, records migration checksums and does not seed. Example placeholder environment file for the bootstrap (outside Git):

```dotenv
PROD_SCHEMA_ACK=CREATE_EMPTY_MEDISYNC_PRODUCTION_SCHEMA
PROD_MIGRATION_HOST=reviewed-mysql.example
PROD_MIGRATION_PORT=3306
PROD_MIGRATION_USER=medisync_schema_migrator
PROD_MIGRATION_PASSWORD_FILE=/approved/secrets/schema-installer-password
PROD_MIGRATION_CA_PATH=/approved/trust/mysql-ca.pem
```

```sh
cd rebuild
npm ci
node --env-file=/approved/config/medisync-schema-bootstrap.env scripts/provision-production-schema.mjs
```

Do **not** invoke this script during a runtime container start. Remove/revoke the short-lived installer principal after a successful reviewed bootstrap. Next, the DBA creates the separate runtime user through the approved credential workflow (exact username `medisync_account_app`, narrow approved host restriction, REQUIRE SSL and no role memberships). Replace the host placeholder in this grant reference with the actual reviewed runtime host identity; no schema wildcard or global grants are permitted:

```sql
GRANT SELECT ON medisync_production.schema_migrations TO 'medisync_account_app'@'<approved-runtime-host>';
GRANT SELECT, UPDATE (password_hash) ON medisync_production.users TO 'medisync_account_app'@'<approved-runtime-host>';
GRANT SELECT, INSERT, UPDATE ON medisync_production.sessions TO 'medisync_account_app'@'<approved-runtime-host>';
GRANT SELECT, INSERT ON medisync_production.login_history TO 'medisync_account_app'@'<approved-runtime-host>';
GRANT SELECT ON medisync_production.demo_mfa_credentials TO 'medisync_account_app'@'<approved-runtime-host>';
GRANT SELECT, UPDATE (revoked_at) ON medisync_production.account_action_tokens TO 'medisync_account_app'@'<approved-runtime-host>';
```

There must be no demo users or synthetic MFA rows in production. Verify `SHOW GRANTS` from the runtime account itself. The profile's startup preflight checks TLS, migration checksums, runtime grants and absence of demo rows before accepting traffic. The approved DBA identity workflow separately vets and provisions verified non-demo accounts; **no public registration and no demo seeding**. Do not migrate or seed the old application, demo users, sample providers or real patient data. Inspect the resulting schema and grants and test restore of synthetic data in a separate test environment first. The checksum ledger covers the complete reviewed migration set. The inactive clinical tables must stay empty and inaccessible to the runtime principal; their structural existence is not approval to handle health data. An independently approved migration plan is required before any real health-data handling.

## Configuration and external secret mounts

Prepare configuration on the approved host or orchestrator only. Store credentials and certificate private keys in its approved secrets manager. Never copy them into the repository, image, startup logs, Dockerfile, or conversational message. Ensure the nonroot runtime can read only the explicitly mounted secret files (e.g. service UID/group and restrictive permissions; account for user namespace mapping). Record/configure secret rotation and revocation outside this repository. No actual production credentials are provided here.

A non-secret environment file, stored **outside** the repo, should include the production gate, actual canonical HTTPS origin and certificate/CA paths, for example:

```dotenv
NODE_ENV=production
PRODUCTION_PROFILE=restricted_account
CLIENT_URL=https://reviewed-host.example:5443
PORT=5443
BIND_HOST=0.0.0.0
PRODUCTION_PRIVATE_CONTAINER=true
PRODUCTION_SINGLE_INSTANCE=true
DB_HOST=reviewed-mysql.example
DB_PORT=3306
DB_NAME=medisync_production
DB_USER=medisync_account_app
DB_TLS_CA_PATH=/run/secrets/medisync/mysql-ca.pem
DB_PASSWORD_FILE=/run/secrets/medisync/db-password
JWT_ACCESS_SECRET_FILE=/run/secrets/medisync/jwt-access-secret
JWT_REFRESH_SECRET_FILE=/run/secrets/medisync/jwt-refresh-secret
HTTPS_CERT_PATH=/run/secrets/medisync/https-cert.pem
HTTPS_KEY_PATH=/run/secrets/medisync/https-key.pem
DB_CONNECTION_LIMIT=10
ENABLE_DEMO_DATA=false
ENABLE_DEMO_TOTP=false
ENABLE_DEMO_SMTP=false
ENABLE_GEMINI_PLATFORM_HELP=false
ENABLE_AI=false
ENABLE_PAYMENTS=false
ENABLE_SMS=false
ENABLE_WHATSAPP=false
```

Replace the example hostnames with the exact reviewed HTTPS origin and real DB DNS name (the DB hostname must match its certificate). The client origin has no path/query. The three credential file variables are mutually exclusive with their corresponding direct-value environment variables. Supply regular private files with mode 0400 or 0600, no group/world permissions; the nonroot runtime must be able to read them. Use two independent random 32-byte hex token secrets (each exactly 64 hexadecimal characters) and a strong, separately generated database password of at least 20 characters. The HTTPS key is likewise a private regular file with restrictive mode. Only approved trust/certificate files and the three exact secret files belong in the dedicated mount. No actual database or HTTPS certificate/key is bundled.

## Start only after explicit operational approval

By default the image binds loopback inside the container; a plain Docker bridge port mapping will not reach that loopback listener. For a reviewed host, an explicit container-only bind (`BIND_HOST=0.0.0.0` plus `PRODUCTION_PRIVATE_CONTAINER=true`) can be combined with a host-loopback port mapping, an approved isolated network that reaches only the authorized MySQL service, and read-only secret mounts. Example command for an operator reviewing the configuration (the paths and network must already have been independently provisioned):

```sh
docker run --name medisync-restricted-review \
  --network medisync-restricted-private \
  --publish 127.0.0.1:5443:5443 \
  --read-only --cap-drop ALL --security-opt no-new-privileges:true \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  --env-file /approved/config/medisync-restricted.env \
  --mount type=bind,src=/approved/secrets/medisync-restricted,dst=/run/secrets/medisync,readonly \
  medisync-restricted:reviewed
```

The host, network and files above are examples, not provisioned infrastructure. `PRODUCTION_SINGLE_INSTANCE=true` is an explicit acknowledgement that the restricted foundation uses instance-local rate limits; operate only one runtime instance. Do not scale laterally or put multiple workers behind a shared ingress without a separately reviewed distributed-security design. Do not use a public port mapping, broad shared network, public HTTP reverse proxy or mount a broad host secrets directory. The container cannot expose database ports; it needs only the explicitly authorized database connection. For public or wider organizational reach, separately approve the ingress/firewall/access model, authenticating proxy or gateway, TLS/dns ownership, monitoring, audit and privacy controls. Do not expand reach simply because the image starts.

Use the reviewed same-origin HTTPS certificate chain and hostname. Never accept a certificate mismatch, use `--insecure` probes, or forward authentication cookies to a different origin. Account security should be verified against the exact deployed origin. The loopback publication allows a host-local probe; external reach is deliberately not part of this configuration. For example, if the reviewed origin is `https://reviewed-host.example:5443`, use a local-resolution override without disabling TLS:

```sh
curl --fail --resolve reviewed-host.example:5443:127.0.0.1 \
  https://reviewed-host.example:5443/health/ready
```

Use the explicitly approved `--cacert` bundle if the staging certificate is issued by a private organization CA. The hostname must still match. Never use `-k` or `--insecure`.

## Operational gate and rollback

1. Verify the exact branch/commit and CI, review tests of production-only route blocking, verified-account login, session revocation/password change, disabled registration, distinct secrets and fail-closed configuration. Verify a signed deployment artifact and external config without revealing credentials.
2. Verify DB server identity/TLS, empty-schema approval and actual runtime grants. Confirm no unverified or demo accounts can sign in. Backups must be encrypted, access-controlled, and tested for restoration on a disposable separate host.
3. With approved staging certificate and test accounts only, probe `/health` and `/health/ready` over trusted HTTPS. Check the React shell and account-only flows (capabilities, vetted login, account session history/revocation, password change and own latest-100 session and login-history metadata export), inspect secure cookie attributes and origin enforcement, and require denied responses for every non-account/API surface.
4. Review log redaction and access, bounded restart strategy/monitoring, alerting, OS patching, vault operations, incident response and account recovery. No PHI may be present in logs, analytics, errors or attachments.
5. Stop if any gate fails. Preserve the previous reviewed release/image and repository main branch; never roll back schema with destructive commands automatically. Do not cut over the legacy PostgreSQL application or move data to the new MySQL database without a separate approved migration plan. Do not enable a public real signup flow or any clinical feature because a health probe succeeds.

For any actual production use, assign an operator, security reviewer and privacy owner and obtain their recorded sign-off. Actual container execution and production infrastructure are unverified here; no production host has been selected or deployed.

## Optional nonclinical scheduling profile (not activated by default)

The production account profile remains the default. `restricted_scheduling` is an independently reviewed opt-in for verified, pre-provisioned accounts only. It provides administrative coordination of 30-minute time slots; it does not verify clinicians against a regulator, provide clinical consultations, collect symptoms, diagnose, issue prescriptions, guarantee care or collect payments. Do not enable it without documented provider consent and human credential review, privacy and retention policy, appropriate local legal/security review, approved operating contacts, trained support, and a trusted deployment environment. Patient booking metadata is sensitive even without clinical text.

The same nonroot production image may be used, with these **additional/changed** variables instead of the account-only values (all other TLS, HTTPS, single-instance, secret and networking controls remain mandatory):

```dotenv
PRODUCTION_PROFILE=restricted_scheduling
PRODUCTION_SCHEDULING_ACK=APPROVED_NONCLINICAL_SCHEDULING
DB_USER=medisync_schedule_app
```

Use the dedicated scheduling principal with the exact account-only grants documented above (substitute the new principal) plus these four table grants, with a separately approved host and independent runtime password. No clinical tables, broader grants, roles, grant options, `DELETE`, DDL or schema wildcards are authorized for the runtime principal.

```sql
GRANT SELECT, INSERT, UPDATE (status,evidence_ref,reviewed_by,reviewed_at) ON medisync_production.scheduling_providers TO 'medisync_schedule_app'@'REVIEWED_HOST';
GRANT SELECT, INSERT, UPDATE (enabled) ON medisync_production.scheduling_slots TO 'medisync_schedule_app'@'REVIEWED_HOST';
GRANT SELECT, INSERT, UPDATE (slot_id,status) ON medisync_production.scheduling_bookings TO 'medisync_schedule_app'@'REVIEWED_HOST';
GRANT SELECT, INSERT ON medisync_production.scheduling_audit TO 'medisync_schedule_app'@'REVIEWED_HOST';
```

Migration 011 introduces only separate coordination tables. A new empty schema can be provisioned by the operator-only empty-schema script. **Existing deployed 010 schemas must not be automatically upgraded or repurposed:** startup refuses a missing/unexpected ledger version, even in account-only mode. A DBA must authorize, rehearse and back up the 011 migration in an isolated clone, review migration SQL and checksum, apply the DDL and record checksum through a reviewed procedure, verify all data and rollback/restore, and rotate to the scope-appropriate runtime principal. No code here performs that upgrade against a live DB.

Review rejects any unauthorized use of a professional identity. An authenticated pre-provisioned doctor can request a public name/city listing; only a pre-provisioned verified super-admin may publish it after an independent real-world operator review. The stored evidence reference is a bounded internal reference to the operator's approved review record, not the document or proof of verification. Store supporting credentials outside this app, securely under the operator's control. No personal clinical notes, identity document images, phone numbers, email addresses, patient names or clinical advice appear in public listing or booking coordination. Suspension blocks new reservations and hides public time slots immediately; existing bookings remain cancelable, marked unavailable, and require operator resolution. No automatic cancellation or external notification is performed.

Only future aligned 30-minute slots up to 90 days ahead may be published; patient and doctor booking views are owner-scoped and bounded (latest 100, 90-day historical window). Public lists show at most 100 approved listings/available slots. The last 30 days of counts are the only scheduling audit data exposed to super-admin; actor and opaque resource references are internal restricted audit provenance. **These are retrieval limits, not storage deletion.** Before actual activation the operator must define and implement a lawful retention/deletion/export procedure for booking, provider, audit and backup metadata with independent privileged DBA access, rehearsed restores and approved legal/security governance. No automatic purge or full legal export claim; the account export remains latest account/session metadata only. The application principal has no deletion privileges. Keep the profile off if these operational gates are unmet.

## Reviewed account provisioning (operator only, never public registration)

The runtime refuses a verified active non-demo account without independent review provenance in `production_account_provisioning`. Migration 013 adds this metadata (012 adds isolated demo-only import receipts); an existing deployment must not be upgraded without an approved schema and independently reviewed account reconciliation plan. Exact startup ledger now includes all 13 immutable migrations. The app does not infer identity, professional licence or consent from an email address. Existing account and scheduling profiles remain fail-closed; the operator provisioning process does not activate scheduling, clinical services or external mail.

Create a separate short-lived `medisync_account_provisioner` account on the dedicated approved MySQL host with REQUIRE SSL, no roles/grant options and **only** these grants (substitute reviewed host):

```sql
GRANT SELECT ON medisync_production.schema_migrations TO 'medisync_account_provisioner'@'REVIEWED_HOST';
GRANT SELECT, INSERT ON medisync_production.users TO 'medisync_account_provisioner'@'REVIEWED_HOST';
GRANT SELECT, INSERT ON medisync_production.production_account_provisioning TO 'medisync_account_provisioner'@'REVIEWED_HOST';
```

Both production runtime principals also need the deliberately narrow additional grant `SELECT, UPDATE (must_rotate,rotated_at)` on `medisync_production.production_account_provisioning`. The runtime cannot insert, delete or update evidence references or expiry. Database startup requires exact schema ledger and runtime grants. Separate provisioner verifies independent DNS-matched TLS, dedicated account, exact grants and ledger, and refuses overwriting an existing email. It records operator-supplied opaque identity-review reference; no documents, raw passwords, external calls or actual identity verification performed by the script.

After independently verifying the person's email control, role/authorization, consent and identity through an approved secure process, prepare three private regular files owned by the operator (mode 0400/0600): a flat JSON object `{ "email": "reviewed-user@approved-domain.example", "displayName": "Reviewed User", "role": "patient", "evidenceRef": "REVIEW-ABC123" }` (illustrative placeholder only; reserved example/invalid/test/localhost domains are rejected outside isolated CI), a distinct random initial password of 20–72 UTF-8 bytes, and a separate strong database provisioner password. The initial password must be delivered through a separately approved confidential channel, never chat logs, code, email plaintext or source. Operators may provision `patient` or `doctor`; `super_admin` additionally requires a separate `PROD_PROVISION_ADMIN_ACK=APPROVED_SUPER_ADMIN_ACCOUNT`. Do not provision actual users from generated/synthetic datasets or grant professional roles without real review.

Invoke from the reviewed source tree **only after separate explicit authorization for the specific account**. Environment file outside Git, references only:

```dotenv
PROD_ACCOUNT_PROVISION_ACK=CREATE_REVIEWED_VERIFIED_ACCOUNT
PROD_PROVISION_DB_HOST=reviewed-mysql.example
PROD_PROVISION_DB_PORT=3306
PROD_PROVISION_DB_USER=medisync_account_provisioner
PROD_PROVISION_DB_CA_PATH=/approved/trust/mysql-ca.pem
PROD_PROVISION_DB_PASSWORD_FILE=/approved/secrets/provisioner-password
PROD_PROVISION_ACCOUNT_FILE=/approved/private/reviewed-account.json
PROD_PROVISION_INITIAL_PASSWORD_FILE=/approved/secrets/initial-password
```

`cd rebuild && node --env-file=/approved/private/provisioner.env scripts/provision-reviewed-account.mjs`

Initial credential expires after 24 hours. Until changed, only sign-in/me, refresh, logout and password change are permitted; normal account/session/export/scheduling access is blocked. Password change rotates hash, marks initial rotation complete and revokes every existing session transactionally. Expiry requires manual reviewed credential recovery outside this CLI; no overwrite or generalized recovery bypass. Remove temporary secrets and revoke short-lived provisioner access after operation. This repository contains no live account provisioning action, no live email/SMS/OAuth integration, no real identity records. CI creates only reserved disposable fixture accounts, separately to the educational dataset importer.
