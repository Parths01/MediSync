# Database migration and recovery

Do not run any command against the existing PostgreSQL or production data. The new migration tool refuses all schemas except `medisync_rebuild` and `medisync_rebuild_test`, checks migration SHA-256 and never drops a database. MySQL DDL auto-commits; migration files use idempotent CREATE statements and records are checkpointed only after the file succeeds. Never edit an applied migration; append a new one. Before future alterations, take a separately encrypted, verified backup and rehearse restore on a throwaway database.

Legacy mapping: users.user_id→new users.id via separate migration ID map; normalize emails and reject collision, map patient role but send admin to security review; transfer profile fields after consent and field-level protection review. Doctor rows had no verified professional account: import only with permitted data license, link after provider verification, never synthesize licensed status. Appointment old timestamps to UTC, map statuses, resolve active duplicates before adding slot constraint. Preserve patient medical history and provenance; do not silently reclassify old diagnoses as patient-entered notes. Revoke all old sessions at migration cutover and use a verified reset/rehash flow rather than trusting incompatible hashes. AI conversations and audit logs require a retention/consent review, not blindly transposed.

Reconciliation plan: source export in a restricted encrypted location; run mapping in an isolated copy; compare counts, checksums and patient-level authorization; validate time zones and statuses; test rollback via restored snapshot; obtain owner approval before a live cutover. No actual legacy patient exports, imports, password migration, or production DB mutation occurred.


## Migration 006 recovery

Migration 006 changes the sessions table before adding login_history, favorite_doctors and favorite_hospitals. MySQL DDL implicitly commits: if interrupted between statements, the checksum journal will not mark 006 applied even if its initial ALTER succeeded. Do not modify an applied migration or manually insert a journal entry. Check schema_migrations and information_schema.columns for device_label, last_seen_at, generation; compare the three new tables/constraints to 006. On an isolated disposable synthetic DB, recreate the DB and reapply all migrations and synthetic seed; for non-disposable databases restore a verified pre-migration encrypted backup in a separate authorized recovery environment, validate data/counts and constraints before retry. Do not blindly rerun partially applied ALTER or drop live tables. No actual legacy or live data has been migrated.

## P22 legacy browser route inventory (candidate, not yet CI-scored)

Historical Next.js public routes `/`, `/doctors`, `/login`, `/register` and `/dashboard` already exist in the rebuilt demo. Fixed legacy aliases in educational/development mode:

| Historical path | Rebuilt destination | Scope |
|---|---|---|
| /profile | /dashboard/profile | authenticated patient |
| /history | /dashboard/records | patient's own educational notes; no historic diagnoses imported |
| /appointments/new | /dashboard/doctors | authenticated patient; select actual demo directory slot |
| /contact | /help | public platform help; no submission by redirect |
| /admin | /dashboard | synthetic super-admin only |
| /admin/reports, /admin/insights | /dashboard/audit | synthetic super-admin, aggregates not old report objects |

`/symptoms`, `/ai-assistant`, `/admin/ai`, `/admin/doctors`, `/admin/appointments`, and `/admin/feedback` explicitly display unavailable instead of simulating legacy medical functionality, data or authority. Old IDs, parameters, fragments and session tokens are never forwarded. Protected bookmarked routes retain only a fixed internal destination through login. Restricted production portal remains separate and unchanged.

Legacy FastAPI contract inventory: `/api/v1/auth/*`, `/doctors[/{id}]` and photo endpoints, `/patient/profile`, `/patient/appointments` and cancel, `/patient/history`, contact/feedback, symptom-check, `/conversations`, `/chat`, `/chat/stream`, and `/admin/{dashboard,appointments,reports,feedback,insights,ai-analytics}`. Existing newer endpoints are versioned under `/api/v1` but payloads, legacy IDs, role and consent models differ. Do not silently alias those legacy mutations, expose old private data, or claim wire compatibility. Exact authoritative historical data extraction and compatibility for actual clients remains pending separate authorization and mapping review.
