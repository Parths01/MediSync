# Local synthetic backup and restore rehearsal

**Development/test fixture only. Not a production backup system.** This tool works exclusively with the reviewed, already generated private sample under `rebuild/.sample-local`, running in its labelled localhost-only Docker MySQL container. Never enter or back up real patients, clinician records, real credentials, identifiable health data or mixed datasets. It does not target the restricted account or scheduling production database, the old PostgreSQL application or arbitrary MySQL hosts. It does not deploy anything.

## Run a full rehearsal

Prerequisites: Docker Engine with a conventional local Unix socket, MySQL 8.4 image, Node 24/npm, OpenSSL, current rebuild dependencies and a **fresh synthetic sample** created using the documented `scripts/setup-sample-demo.sh`. Stop the sample frontend/backend/API and every DB client before running. The source must still be the verified checked-in fictional sample import (exact canonical receipt, row count and entity-map count). If you have entered anything non-fictional, do not run this tool. The controls cannot algorithmically certify that arbitrary text has been de-identified.

From `rebuild/`, after reviewing the above:

```sh
MEDISYNC_BACKUP_REHEARSAL_ACK=REHEARSE_NEW_LOCAL_SYNTHETIC_RESTORE \
MEDISYNC_BACKUP_MAINTENANCE_ACK=API_STOPPED_EXCLUSIVE_MAINTENANCE \
MEDISYNC_BACKUP_SYNTHETIC_ACK=ALL_ROWS_FICTIONAL_SAMPLE_ONLY \
bash docker/demo-backup-rehearsal.sh
```

The helper makes a fresh private temporary directory, generates a random private 32-byte AES key, takes a bounded encrypted backup, deliberately tampers with one copy and confirms authentication failure, then authenticates the unmodified artifact **before** creating another container. The new target uses its own TLS trust root, credentials, volume and localhost port (default 3309; `MEDISYNC_RESTORE_DB_PORT` may choose another valid free local port distinct from source). It applies the exact migrations plus the normal control/reference vocabulary, without demo data seed. It creates a narrowly scoped SELECT/INSERT restore writer, removes the fresh target's schema migrator, and proves an authenticated invalid foreign-key snapshot rolls back to an empty migrated target. It then restores the unmodified archive, checks exact content, counts and checksums, verifies the synthetic sample password hash without printing it or creating an authenticated session, and confirms that a second apply refuses the now populated target.

The target container and volumes created by this invocation are removed on exit, checked by their generated names and restore label. Source resources are never removed or altered by this helper. Local successful rehearsal preserves only the encrypted archive and its separate private key in the printed private directory; its temp target secrets and test copies are removed. CI removes even those artifacts and the key from its disposable runner. Do not upload the backup key or artifact to a public service. Keep the two under separate approved access controls if retaining a synthetic backup. Failure cleanup is scoped to this invocation, never broad Docker prune or sample deletion.

## Independent backup and verify-only commands

For a private output directory outside the repository (create a new mode-0700 directory, use an absolute path and fresh output name), and a fresh local synthetic source only:

```sh
umask 077
private_dir=$(mktemp -d)
openssl rand -hex 32 > "$private_dir/key.hex"
MEDISYNC_BACKUP_ACK=BACKUP_LOCAL_SYNTHETIC_SAMPLE_ONLY \
MEDISYNC_BACKUP_MAINTENANCE_ACK=API_STOPPED_EXCLUSIVE_MAINTENANCE \
MEDISYNC_BACKUP_SYNTHETIC_ACK=ALL_ROWS_FICTIONAL_SAMPLE_ONLY \
node scripts/demo-backup.mjs "$private_dir/fixture.aead" "$private_dir/key.hex"
node scripts/demo-restore.mjs --verify "$private_dir/fixture.aead" "$private_dir/key.hex"
```

The verify-only path does not inspect hosts, connect to MySQL, or create a container. It authenticates and decrypts the complete artifact in bounded memory, validates the manifest, its internal checksum, exact current migration ledger and checked-in sample receipt, and synthetic account/provider/identifier checks, and emits redacted counts. There is no plaintext export or SQL dump. No embedded or default keys/passwords exist. The local credential files and key must be private regular files, not symlinks; never paste or log their contents. Write uses exclusive creation and refuses an existing filename.

Use the full guarded helper for actual restore rehearsal. The lower-level `demo-restore.mjs --apply <artifact> <key> <fresh-target-state>` is for that helper-generated distinct private target only; it refuses arbitrary connection strings and requires the same stopped-API acknowledgement and `MEDISYNC_RESTORE_ACK=RESTORE_INTO_NEW_ISOLATED_DEMO`. The fresh target is verified as a separate labelled local Docker MySQL container and port. Its runtime restore account has SELECT/INSERT only after migration. No arbitrary DDL SQL, drop/truncate or overwrite of the source/target is used by the restore path. A precondition failure leaves target rows untouched.

## Data scope and integrity

- Source state must be a private regular generated sample state, exact `medisync_rebuild` database and dedicated `medisync_sample` account, verified conventional local Unix Docker socket recorded by sample setup, independently checked running container ID/name/label, exact loopback port binding and dedicated volume names. Restore target is distinct `medisync_rebuild_test`, separate `medisync_restore` user, container/port/volumes and TLS trust; the same originating local Docker daemon must match. No context/host override or remote daemon. No public port binding. The source and target use actual MySQL TLS with trusted CA, hostname verification, TLS 1.2+, required secure transport and reviewed grants. The script refuses non-demo accounts/providers, verified synthetic provider claims, populated real-like phone/registration identifiers, missing/mismatched synthetic sample receipt, and any production/scheduling coordination table with data. It requires the API-stopped exclusive-maintenance acknowledgement, checks for other same-account sessions and obtains an advisory lock.
- The source snapshot is read-only and consistent; no seed/migration writes are done by backup. A structured logical snapshot (not executable SQL) covers all expected InnoDB tables from reviewed migrations and their exact column/PK/FK metadata, except explicit exclusions. Column names are constrained; generated fields aren't exported as insertable columns. Unknown secret-bearing columns and cycles/unreviewed cross-schema references fail closed. No data returned by queries is logged. Bounded limits: 16 MiB plaintext manifest budget, maximum 5,000 rows per included table / 20,000 total and bounded encoded cells; only permitted scalar/binary serialization. The script may refuse a larger sample rather than truncate it.
- Explicit **no resurrection** exclusions: sessions, account_action_tokens, demo_checkin_tokens, demo_mfa_credentials, demo_mfa_backup_codes, passport_shares, passport_access_events, login_history, demo_security_login_state, demo_security_alerts. Their counts are noted but no rows are copied or restored. All `production_*` and `scheduling_*` tables must be empty; their rows are not copied. Unknown token/credential/password-secret columns are refused, except the synthetic users' existing password_hash inside ciphertext. The complete migration ledger is authenticated, not overwritten. The separately migrated target's generic specialty vocabulary must be exactly identical; it is verified, not overwritten. Ordinary synthetic data and import receipt/entity mappings are preserved. No real email/OTP, MFA key, passport token, real provider verification or external service is restored.
- Versioned AES-256-GCM with fresh random 96-bit IV and 128-bit authentication tag authenticates both format and encrypted payload. The integrity/checksum metadata, schema and row values remain inside the ciphertext. Key is external mode-0400/0600 file with exactly 64 hex characters. No plaintext backup file, temp SQL, compression/decompression or untrusted executable restore text. Authentication is complete before JSON decode/manifest use or target connection. Manifest shape, table/row/size bounds, identifier and checksum are checked again. Encryption keys and plaintext necessarily exist in process memory during operation; do not claim crash-dump protection or production incident readiness.
- Restore checks exact migration checksums and schema fingerprint, FK topological ordering and preexisting emptiness (except identical ledger/control reference vocabulary). Inserts are parameterized in one transaction, with FK enforcement on and no DDL/DML overwrite. Before commit the live target's ordered rows must match every copied row and count exactly; excluded tables remain empty, sample metadata remains valid. A failed insertion/verification rolls back and verifies empty target again. Reapply to already populated target is refused.

## Verification and limits

Offline, run:

```sh
node --test backend/tests/demo-backup.test.mjs
bash -n docker/demo-backup-rehearsal.sh
```

Those tests cover AES-GCM roundtrip, wrong key, tag/header/ciphertext tamper, checksum/shape/unsafe table or row rejection, FK ordering/cycle rejection, private key/file mode and exclusive no-overwrite behavior. No database or network used. The full helper is the runtime gate on a Docker-capable runner; no claim of an actual local MySQL restore is made here because Docker is unavailable in the cloud editing sandbox. CI must separately show its real MySQL roundtrip, tamper, rollback, exact content verification and second-restore refusal results. Do not mark production data durability, disaster recovery, credential rotation, compliance, backups for actual patient data, or service continuity complete based on this synthetic rehearsal.

### Local operator rehearsal evidence

A completed synthetic TLS backup/restore rehearsal writes one bounded owner-only evidence receipt into the generated local sample state's private receipt directory, only after ciphertext authentication, fresh-target rollback and exact-content restore, demo credential-hash verification, and populated-target repeat refusal have succeeded. The receipt stores only verification time, table count, row count, and private source-matching metadata; no archive key, file path, patient data or content. The writer re-authenticates the retained encrypted artifact and matches the actual restore command's checksum and counts before recording the receipt. If evidence recording fails, a successful local encrypted archive is retained; the rehearsal reports the evidence failure.

The synthetic administrator's operations-control view displays **operator-local rehearsal evidence** only for the matching generated loopback sample workspace and current sample account/port, or `NOT_RECORDED` if no matching private receipt is available. It does not independently certify a backup, inspect the archive or key from the web process, run shell commands, create a backup from the web, or provide production/clinical backup assurance. No backup evidence is exported to other accounts or included in HTTP path/credential disclosure.

## Recovery boundaries and evidence

- Source must be explicitly authorized isolated synthetic sample, not production, mixed or actual private data; stop API/worker for exclusive maintenance. Source and restore target identity, account grants, schema/migration metadata and synthetic-only checks are required before reading/writing. Set explicit acknowledgments only when conditions are met.
- Generated backup is private encrypted artifact, never raw dump/key in Git/share/logs. Disallowed auth/token records, share/check-in/recovery credentials and sensitive session/security state are excluded as documented. Restore into separate fresh disposable TLS target, never replace source or live database. Validate exact receipt, comparable mapped/row content and schema, wrong/tampered artifact refusal, transactional rollback and repeat target refusal.
- A protected local matching rehearsal receipt may be displayed to authorized synthetic admin as metadata or NOT_RECORDED. It is not access to an archive, actual production backup, recovery guarantee, continuous monitoring or certification.
- Do not confuse deterministic expanded fictional dataset snapshot or import receipt with a backup: [expanded fixture](expanded-demo-dataset.md) restores generated source shapes only, rejects drift and never restores arbitrary user mutations. Preserve private source and archived receipts separately.
- Actual restricted production storage, key rotation/recovery, authorized cloud backup, retention, RPO/RTO, regular restoration drills, audit, incident access, data-subject deletion and independent compliance must be approved for the real hosting environment; do not use demo backup for real clinical data.

Exact test runs and counts appear in [testing/evidence](testing.md) and the [master matrix](master-acceptance-matrix.md). Screenshots/logs from demo are not actual production recovery evidence.
