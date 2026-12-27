# Offline fictional legacy mapping rehearsal

This is a reproducible, **synthetic-only projection**, not a tool to read or migrate actual PostgreSQL data. It was designed from the declared source models in [legacy User](../backend/app/models/user.py), [Doctor](../backend/app/models/doctor.py) and [Appointment](../backend/app/models/appointment.py). No database connection, network call, actual patient data, contact details, credential, clinical record or deployment is required or accessed. Actual legacy backup/migration/retention/consent and compatibility require a separate approved plan and review.

## Exact input

Use the committed [fictional rehearsal fixture](../rebuild/database/examples/legacy-fictional-rehearsal.json). The strict top-level fields are `schemaVersion: "medisync-legacy-fictional-projection/1"`, `isDemo: true`, numeric `fixtureId` 1..99999, valid UTC calendar `referenceDate` in 2020–2099, and exactly these three nonempty arrays. Input is a local regular file at most 1 MiB, no final symlink, strict UTF-8, duplicate object keys (including escaped equivalents) rejected and JSON depth bounded to 20. No free text is accepted.

| Array / limit | Exact projected fields | Constraints |
|---|---|---|
| users / 500 | user_id, name, email, role, fixtureCity, fixtureLanguage | Stable positive integer ID 1..99999; `Legacy Demo Patient 000001` and `legacy_patient_000001@demo.invalid` for ID 1; patient role only. Explicit fixture-only city/language from canonical allowlists. |
| doctors / 200 | doctor_id, name, specialization, fixtureCity | Stable numeric ID; `Legacy Demo Doctor 000001` for ID 1; exact canonical specialty and city allowlists. No assigned real hospital or identity verification. |
| appointments / 2500 | appointment_id, user_id, doctor_id, appointment_date, status, assigned_by, fixtureConsultationType | Stable numeric IDs and in-file references; explicit UTC ISO Z at half-hour boundary, fixed 30-minute synthetic interval; status mapping below. assignment source user/admin only; explicit consultation type in_person/online. |

The `fixtureCity`, `fixtureLanguage` and `fixtureConsultationType` annotations are explicitly chosen synthetic rehearsal attributes, **not** fields asserted to exist on the original models. Any unknown field, invalid label/email, invalid date/reference, duplicate ID, noncanonical specialty, malformed value, unsupported role or status fails the entire fixture. Never supply a raw table export.

### Mapping decisions and exclusions

- Target dataset ID is `demo_dataset_` + (700000 + fixtureId). Patient, doctor, appointment and slot identifiers use their own canonical prefixes and 700000 + stable input numeric ID. Arrays sort by input ID, so reordering the same fixture does not alter canonical checksum. This reserved suffix block is distinct from the existing independent demo and 267-row sample fixtures, but other fixtures in this block must not reuse IDs.
- A fictional same-city hospital is generated deterministically per distinct doctor fixture city (canonical city index + 1 in the 700000 block). Doctor is explicitly demo/unverified using the importer, canonical synthetic bio and zero educational fee. No assertion of a real institution, provider affiliation, verified practitioner, price or credential. One 30-minute slot per appointment; no timestamp rounding or invented alternative appointment. Doctor/patient and appointment/slot overlap is refused by the canonical validator even where the old database allowed inactive overlap.
- Status mapping is explicit: pending → PENDING; confirmed → CONFIRMED; completed → COMPLETED; cancelled → CANCELLED. Rejected has no equivalent: **entire fixture refused**, with an unsupported rejected count and issue. Admin users likewise refused (no privilege conversion); unrecognized roles/statuses count separately. Both assignment sources are counted; target canonical schema has no assignment-source field, and no admin attribution is inferred. An assigned_by admin appointment field does not create a privileged target account. Every entered appointment must pass the canonical reference/time bounds and active/completed date consistency checks, not just legacy SQL constraints.
- Excluded legacy User fields: DOB, gender, contact, password hash, blood group, registration timestamp; never requested or accepted. Excluded Doctor fields: experience, contact details, photo, created_at; no clinical credentials, real identities or images. Excluded Appointment fields: description and created_at; use only fixed educational reason. All other legacy tables/fields (medical records, personal data, AI chats, credentials, sessions, unknown fields) are outright rejected; no hidden raw-data conversion. Input labels/emails are exact invented strings; output uses canonical fictional labels and .invalid emails.
- All 14 canonical arrays are present; only synthetic patients, doctors, generated hospitals, slots and appointments populated. Other arrays deliberately empty; no fabricated medical reports, clinical measurements, reviews, AI history or payment records. Output is checked by both `validateDataset` and strict canonical JSON parser before reporting or writing.

## Run from rebuild workspace

```bash
node scripts/legacy-demo-rehearsal.mjs database/examples/legacy-fictional-rehearsal.json --dry-run
node --test backend/tests/legacy-demo-rehearsal.test.mjs
```

Default dry-run prints only counts, fixed issue codes/known paths and assignment/unsupported counters. The included fixture yields 2 users, 2 doctors, 4 appointments, **14 canonical rows** (2 patients, 2 doctors, 2 hospitals, 4 slots, 4 appointments), zero issues, 3 user/1 admin appointment assignment sources, all unsupported counters zero. The CLI never echoes raw rows, private filenames, unknown input keys, exceptions, credentials or secret values. Invalid input exits 2 with no canonical result/output. The tool never opens a database.

An explicit local private output is possible; choose a new file under a private directory. Output is constructed with mode 0600 and linked exclusively after validation; an existing path (including symlink) is refused without modification. Invalid input cannot create an output.

```bash
mkdir -m 700 /tmp/medisync-fictional-rehearsal
node scripts/legacy-demo-rehearsal.mjs database/examples/legacy-fictional-rehearsal.json --output /tmp/medisync-fictional-rehearsal/canonical.json
node scripts/validate-demo-dataset.mjs /tmp/medisync-fictional-rehearsal/canonical.json
```

An independently authorized **disposable loopback TLS MySQL demo/test** environment may then pass that canonical file to the existing guarded `import-demo-dataset.mjs ... --apply` under its existing synthetic-only environment controls. Use its documented dedicated test schema, certificate and acknowledgment, not production or legacy schema. Reuse the exact file to verify import idempotence (14 rows, no collision with independent fixture IDs). No actual DB import performed by this offline rehearsal, and no actual legacy migration, URL compatibility or backup/restore of real records is claimed.
