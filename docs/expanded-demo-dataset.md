# Expanded original fictional dataset rehearsal

This is a separate opt-in **synthetic-only** scale fixture from the existing sample and ordinary 14-array [demo dataset contract](demo-dataset-contract.md). It is not a medical dataset, verified clinician directory, patient record, actual prescription, clinical report, actual charge, notification delivery or an authorized external collection pipeline. No real persons, copyrighted external records, restricted sites or actual patient data are used. The ordinary sample and its identifiers remain unchanged.

## Deterministic relationship model

The exact original source `medisync-original-expanded-generator-v1` registers `LOCAL_FICTIONAL_GENERATOR`, permission `ORIGINAL_SYNTHETIC_ONLY`, explicit original-fictional license note, no external URL, and a required valid calendar reference date. Each row is labeled fictional; accounts use `@demo.invalid` addresses. Source external IDs are stable in the distinct 820001 suffix range, with fixed dataset ID `demo_dataset_820001`. The same reference date produces the same canonical SHA-256 fingerprint and exact manifest. A changed date with the same dataset ID is a different manifest and cannot overwrite an existing import.

| Requested domain | Generated mapped rows | Scope |
|---|---:|---|
| Patient profiles | 100 | Synthetic accounts and profiles |
| Doctor profiles | 30 | Synthetic accounts, specialty and hospital relationships, no credential verification |
| Hospitals | 10 | Fictional organizations |
| Pharmacies | 10 | Fictional organizations |
| Laboratories | 10 | Fictional organizations |
| Appointments | 200 | Matching 200 unique slots, 100 historical COMPLETED and 100 future PENDING relative to the chosen date |
| Educational prescription drafts | 100 | Own completed synthetic appointment/doctor relationships, DRAFT only, no medication/dose/treatment |
| Educational report metadata | 100 | DRAFT linked to 100 reviewed synthetic lab requests, scoped 10 synthetic lab staff; no specimen, values or result |
| Payment exercises | 100 | 50 simulated success/50 declined, fixed illustrative INR minor units, no real charge |
| In-app notification records | 50 | Fixed generic fictional notification body; no actual external delivery |

Additional base categories include five insurers, twenty lab-test and twenty medicine catalog records, 100 synthetic health log rows, ten private support tickets, four DRAFT platform-help articles and ten PENDING fictional reviews tied to completed appointments. The base canonical dataset accounts for **729 mapped domain rows**; six supplemental mapping kinds account for **460** (10 lab staff, 100 educational drafts, 100 lab requests, 100 educational reports, 100 payment exercises, 50 notifications). The total **1,189** is mapped domain rows, not all physical relational inserts: accounts, profile/organization junction rows and import/source metadata can require extra physical rows. No source-supplied password. The isolated write tool uses its configured private demo credential hashed by bcrypt; the portable snapshot contains no credentials.

## Generate and validate offline

Run from `rebuild` using its installed dependencies. The directory must be privately owned and not tracked or shared.

```sh
umask 077
private_fixture_dir="$(mktemp -d)"
reference_date="$(date -u +%F)"
node scripts/expanded-dataset-cli.mjs --generate "$reference_date" "$private_fixture_dir/expanded.json"
node scripts/expanded-dataset-cli.mjs --check "$private_fixture_dir/expanded.json"
```

Generate writes a private mode-0600 temporary file, syncs it, and links it to the requested new name without overwriting an existing file; it removes the temporary link. Check reads a bounded regular file (2 bytes through 5 MiB, no final symlink), validates strict JSON with duplicate/depth protection, reconstructs the deterministic original manifest and requires exact canonical SHA-256 equivalence. It rejects altered source registration, unknown fields, foreign relationships, partial records or any invented replacement. Only reference date is a supported input; do not hand-edit source data or bypass validation. Both commands are offline, no network/DB connection. Their output gives status, checksum, mapped counts only; failures output a redacted generic code/notice, never raw input, secrets, path or connection errors. A failed generation/check does not apply any data.

## Apply only to explicitly stopped isolated TLS demo database

Do **not** run apply against live/production, a mixed database, shared network, actual patient data or while API/worker processes can mutate the same demo DB. Use a dedicated private development schema `medisync_rebuild` or isolated test schema `medisync_rebuild_test`, localhost only, migrations applied (including 048), configured trusted server CA and certificate hostname verification, private demo credentials and least-privilege authorized import user. Stop the entire local API and any optional background queue/timers before authorizing exclusive maintenance. Check the current private configuration and existing database's intended scope first. The ordinary sample need not be replaced. Existing ordinary sample IDs and mappings remain independent.

Only after those real conditions are met, from `rebuild`, use the private environment file prepared for the isolated demo:

```sh
DEMO_DATASET_MAINTENANCE_ACK=API_STOPPED_EXCLUSIVE_MAINTENANCE \
DEMO_DATASET_APPLY_ACK=IMPORT_SYNTHETIC_DEMO_DATASET \
node --env-file=.env scripts/expanded-dataset-cli.mjs --apply "$private_fixture_dir/expanded.json"
```

The existing import gate requires development/test, explicit demo enablement, exact local schema/localhost, trusted CA path, disabled insecure TLS override, private demo password at least 12 characters and maximum 72 UTF-8 bytes, both explicit acknowledgments; it checks server identity and rejects mixed/non-demo catalogs and production coordination/provisioning records. Do not set acknowledgments unless the API/worker really are stopped. Acks are not credentials and do not override controls. Actual import validates base and full manifest again, uses bounded parameterized inserts under one exclusive transaction and records canonical base receipt/map plus original synthetic source, expanded receipt/checksum/reference date and supplemental mappings in migration 048. A conflicting ID, content, map or relationship errors rolls back. Repeat exact manifest verifies its stored source, counts, mappings and exact base plus supplemental content against current rows and returns `already_imported` without inserts. A base-only replay of an expanded dataset is rejected. If the synthetic records have been altered by workflow use, the repeat check can reject drift; it never overwrites or resets them. This is not refresh of external sources, not an automatic scheduled refresh, not a restore/backup or destructive reset procedure. To rehearse a changed-date version, use a different freshly authorized isolated database rather than replacing records.

## Validation evidence

- `rebuild/backend/tests/expanded-dataset.test.mjs`: two declared offline cases check exact counts/determinism, altered/malformed provenance and source content, reference date and private atomic no-overwrite file.
- `rebuild/backend/tests/expanded-dataset.integration.mjs`: separate CI-only actual disposable TLS MySQL case checks 729 base/460 extra mapping receipt, all six extension counts joined to actual target records, idempotent replay, changed/base-only mismatch refusal, actual base-row drift detection and restored disposable test row, and no published clinical report/prescription or real transaction exposure. It requires isolated test scope; do not set CI markers in a normal database.
- Existing 16-row independent importer and 14-row legacy fictional projection remain separate. CI execution/green result must be confirmed at the exact revision; source declaration alone is not a pass claim.
