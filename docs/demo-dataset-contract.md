# MediSync demo dataset contract — version 1

**Synthetic-only, offline validation contract.** This is not medical data, verified provider information, patient testimony, real pricing, diagnosis, treatment, dispensing, payment or booking at an actual service. Generate invented workflow fixtures from the rules below. Do not retrieve any source datasets, scrape a directory, use real persons, import actual records, or provide credentials.

The validator checks a bounded JSON document entirely offline, using no DB, provider credentials, external services or network. It validates shape, content, references and relationships and reports counts plus structural issue codes. A successful dry run is **not** authorization for database import or proof that a separate database has accepted the fixture. Any actual import must be independently gated to an isolated synthetic schema, checked for existing-ID conflicts and recorded; it may never write into `medisync_production` or the old application database.

## File format and privacy rules

- One UTF-8 JSON object, no Markdown fences. Maximum 8 MiB, 10,000 total data rows, max 32 JSON nesting depth. Duplicate JSON object keys, including escaped-equivalent keys, are rejected. All 14 arrays must be present (empty arrays are permitted but the whole dataset must not be empty).
- Exact top-level fields: `schemaVersion: "medisync-demo-dataset/1"`, `datasetId: "demo_dataset_000001"` (stable six-digit synthetic identifier, not all zero), `isDemo: true`, `referenceDate` and the arrays below. No other fields or arrays are accepted. The date is a valid UTC calendar date YYYY-MM-DD, year 2020–2099; choose the desired fixture date explicitly. The validator does not depend on the current wall clock or rewrite dates.
- Every row must have its exact listed fields, `id` (correct synthetic prefix plus six digits, not 000000) and `isDemo: true`. IDs must be unique throughout the dataset and references must resolve inside that same document. Do not reuse IDs for different records. These are fictional external IDs, never government, hospital or medical identifiers.
- Every patient or doctor email must be precisely its synthetic row ID followed by `@demo.invalid`. All labels use the exact deterministic strings below, with the row's six-digit suffix. No real names, email addresses, phones, street addresses, actual provider identities, registration numbers, IDs, passwords, tokens, URLs, attachment content or personal details. No arbitrary free text; exact educational literals/templates avoid accidental private data and clinical claims.
- The generic city vocabulary is only Pune, Mumbai, Bengaluru, Hyderabad, Delhi, Chennai, Kolkata, Ahmedabad, Jaipur, Nagpur. Languages: en, hi, mr, ta, te, bn, gu, kn, ml, pa, or. Specialties are generic directory categories only: General Practice, Cardiology, Dermatology, Pediatrics, Orthopedics, Neurology, Ophthalmology, Psychiatry. They do not identify real providers or qualifications.

## Exact array shapes

Each row includes `id` and `isDemo:true` in addition to the fields listed in the table; all listed fields are required. CamelCase keys are part of the exact contract. Use JSON numbers and booleans, not string approximations. Prefixes append underscore + six digits, e.g. `demo_patient_000001`.

| Array | ID prefix | Max rows | Other fields |
|---|---|---:|---|
| patients | demo_patient | 500 | email, displayName, city, preferredLanguage |
| doctors | demo_doctor | 200 | email, displayName, city, hospitalId, specialty, bio, consultationFeePaise |
| hospitals | demo_hospital | 100 | name, city |
| pharmacies | demo_pharmacy | 100 | name, city |
| laboratories | demo_lab | 100 | name, city |
| insurers | demo_insurer | 100 | name, city |
| appointment_slots | demo_slot | 2500 | doctorId, startsAt, endsAt, enabled |
| appointments | demo_appointment | 2500 | patientId, slotId, consultationType, status, reason |
| lab_test_catalog | demo_test | 1000 | laboratoryId, name, category |
| medicine_catalog | demo_medicine | 1000 | pharmacyId, name, category, prescriptionRequired |
| health_logs | demo_health | 3000 | patientId, metric, value, unit, measuredAt |
| support_tickets | demo_ticket | 500 | patientId, subject, message, status, shareWithSupport |
| help_articles | demo_article | 100 | title, summary, body, category, status |
| reviews | demo_review | 1000 | appointmentId, rating, comment, status |

### Deterministic labels and constrained data

For suffix `000001` the exact strings are:

- patient displayName `Demo Patient 000001`; doctor displayName `Demo Doctor 000001`; email for either = its full row ID + `@demo.invalid`.
- organization names: `Demo Hospital 000001`, `Demo Pharmacy 000001`, `Demo Laboratory 000001`, `Demo Insurer 000001`.
- doctor references a hospitalId and matching city in this document; specialty uses the closed vocabulary. Bio is exactly `Synthetic educational profile. Not a real practitioner.` The synthetic consultationFeePaise is an integer 0–1000000 and does not represent an actual fee.
- lab catalog name `Demo Laboratory Exercise 000001`, laboratoryId references a listed laboratory, category exactly `Educational example`.
- medicine catalog name `Demo Catalog Item 000001`, pharmacyId references a listed pharmacy, prescriptionRequired is a boolean. Category is `Restricted example` when true or `Educational example` when false; nothing is a real medicine.
- support subject `Demo platform support request`, message `Synthetic workflow exercise only. No patient or clinical data.`, status `OPEN`, shareWithSupport false. Only listed patientId; these fixtures remain private.
- appointment reason `Synthetic scheduling exercise only`, consultationType `in_person` or `online` (online is a synthetic workflow label, not real video care); statuses PENDING, CONFIRMED, COMPLETED, CANCELLED, NO_SHOW only.
- review comment `Synthetic workflow feedback only. Not a genuine patient testimonial.`, rating integer 1–5, status PENDING. A review must reference a listed COMPLETED appointment, one per appointment. It is not a fabricated public review or automatically published rating. Patient/doctor identities derive from the appointment relation, not input fields.

### UTC timestamps and relationship gates

All timestamps use the exact format `YYYY-MM-DDTHH:mm:ssZ` with no milliseconds or offsets. Calendar dates must actually exist. Appointment slots are aligned on UTC half-hour boundaries (:00 or :30, seconds zero), precisely 30 minutes long, and have enabled Boolean. Their date window is from referenceDate minus 30 days through the end of referenceDate plus 90 days. No same-doctor slot overlap (including disabled slots); no duplicate appointment per slot, and each appointment references just one patient and slot. Active PENDING/CONFIRMED appointments require an enabled slot starting on/after referenceDate midnight UTC. COMPLETED/NO_SHOW slots must have ended on/before that midnight. CANCELLED may be past or future. No non-cancelled/non-no-show overlapping patient appointments across doctors.

Health logs must have timestamps between referenceDate minus 365 days and the end of referenceDate. No duplicate patient+metric+measuredAt, no invented source verification, and at most 3 decimal places. If systolic and diastolic values exist for the same patient/time, systolic must not be less than diastolic. The numeric bounds below are **input safety bounds used by the application**, not recommended, healthy, normal or diagnostic ranges. Choose clearly synthetic numbers only; never infer any medical result.

| metric | unit | accepted inclusive numeric bounds |
|---|---|---|
| weight | kg | 0.1–1000 |
| heart_rate | bpm | 1–350 |
| blood_glucose | mg/dL | 1–2000 |
| temperature | °C | 20–50 |
| oxygen_saturation | % | 0–100 |
| sleep | h | 0–24 |
| water | mL | 0–30000 |
| steps | steps | 0–200000 |
| systolic_bp | mmHg | 1–350 |
| diastolic_bp | mmHg | 1–300 |

### Help-article exact templates

All articles remain DRAFT. Select one category; title is the template title plus space and six-digit ID suffix, summary and body are exact strings (not generated clinical instructions).

| category | title base | summary | body |
|---|---|---|---|
| platform_help | Demo platform navigation | Synthetic help for navigating the demonstration platform. | Use the demo navigation to explore fictional workflows. No real services are offered. |
| privacy | Demo privacy notice | Privacy instructions for synthetic demo data. | Use fictional identifiers only. Do not enter real names, contact details, medical records or credentials. |
| account | Demo account navigation | Synthetic help for account and session navigation. | Use synthetic accounts to explore sign-in and session controls. Do not reuse credentials. |
| demo_workflow | Demo workflow practice | A fictional coordination workflow exercise. | Practice fictional coordination requests. A demo status does not mean a real service was booked or delivered. |

The import implementation may use the separately seeded verified synthetic `super_admin@demo.invalid` for article authorship, subject to its checks. Never supply an author email/ID, publish status or elevated role in the JSON.

## Unsupported inputs

The validator rejects unrecognized arrays or fields rather than discarding or silently converting them. This includes users/roles/passwords, hospital members or actual verification, addresses/phone/real provider lists, private documents and prescriptions, full medical history/diagnoses, clinical consultation notes, support-sharing consent, payment/order/claim records, actual emergency contacts or dispatch, real user reviews, attachments and arbitrary external-source URLs. Other workflows and alternate date/status/unit formats are outside version 1. If another dataset format is desired, revise the schema and importer together; do not remove checks to make the file pass.

## Copy this Gemini instruction to generate a fixture later

```text
Generate exactly one UTF-8 JSON object for a fictional MediSync demonstration dataset, version "medisync-demo-dataset/1". Do not retrieve or scrape data, browse online, use real person names, addresses, doctors, patient information, identifying numbers, medical advice, credentials, URLs or actual medication/diagnostic names. Do not include Markdown, code fences or commentary.

Use the exact version-1 contract, field list, prefixes, limits, deterministic labels, allowed generic city/language/specialty vocabularies, educational text literals, article templates, status/time/metric rules and JSON example below. Keep all 14 arrays present and the top-level and row isDemo booleans true. Choose referenceDate as [INSERT DESIRED UTC YYYY-MM-DD], and datasetId as [INSERT UNUSED demo_dataset_XXXXXX]. Use stable IDs with the specified prefix and exactly six nonzero-as-a-whole digits, unique across the dataset. Use deterministic synthetic email = full patient/doctor ID + @demo.invalid. Do not invent names or free-text fields.

Produce [INSERT NUMBER OF PATIENTS], [INSERT NUMBER OF DOCTORS], [INSERT NUMBER OF ORGANIZATIONS PER TYPE], up to [INSERT NUMBER OF SLOTS/APPOINTMENTS], [INSERT NUMBER OF CATALOG ITEMS], [INSERT NUMBER OF LOGS], [INSERT NUMBER OF TICKETS/ARTICLES/REVIEWS], with all relationships valid. Keep within the per-array and 10,000-row limits. If counts would violate relationships/limits, use fewer valid rows and keep the arrays present, rather than create invalid references. Include historical COMPLETED appointment(s) for each pending review and separate non-overlapping future slots for active bookings. Exact UTC 30-minute slot timestamps, no patient/doctor time overlap, no duplicate ID, no duplicate slot booking/measurement/review. Support tickets OPEN and private, articles DRAFT, reviews PENDING. Ensure artificial measurements follow the input bounds and unit mapping, not medical conclusions.

Return only the JSON document. Check exact field names, required arrays, deterministic strings, IDs, references, timestamps, numbers and booleans before answering. Do not add keys beyond the contract.
```

Paste the complete contract sections and the example below after the instruction. An example with all 14 arrays and two appointment states is generated from `exampleDataset()` (it is a fixture, not real content). The numeric suffix/name/email patterns and fixed strings are intentional; change suffixes and reference dates consistently rather than replacing these with personal-looking data.

```json
{
  "schemaVersion": "medisync-demo-dataset/1",
  "datasetId": "demo_dataset_000001",
  "isDemo": true,
  "referenceDate": "2026-12-28",
  "patients": [
    {
      "id": "demo_patient_000001",
      "isDemo": true,
      "email": "demo_patient_000001@demo.invalid",
      "displayName": "Demo Patient 000001",
      "city": "Pune",
      "preferredLanguage": "en"
    }
  ],
  "doctors": [
    {
      "id": "demo_doctor_000001",
      "isDemo": true,
      "email": "demo_doctor_000001@demo.invalid",
      "displayName": "Demo Doctor 000001",
      "city": "Pune",
      "hospitalId": "demo_hospital_000001",
      "specialty": "General Practice",
      "bio": "Synthetic educational profile. Not a real practitioner.",
      "consultationFeePaise": 0
    }
  ],
  "hospitals": [
    {
      "id": "demo_hospital_000001",
      "isDemo": true,
      "name": "Demo Hospital 000001",
      "city": "Pune"
    }
  ],
  "pharmacies": [
    {
      "id": "demo_pharmacy_000001",
      "isDemo": true,
      "name": "Demo Pharmacy 000001",
      "city": "Pune"
    }
  ],
  "laboratories": [
    {
      "id": "demo_lab_000001",
      "isDemo": true,
      "name": "Demo Laboratory 000001",
      "city": "Pune"
    }
  ],
  "insurers": [
    {
      "id": "demo_insurer_000001",
      "isDemo": true,
      "name": "Demo Insurer 000001",
      "city": "Pune"
    }
  ],
  "appointment_slots": [
    {
      "id": "demo_slot_000001",
      "isDemo": true,
      "doctorId": "demo_doctor_000001",
      "startsAt": "2026-12-27T09:00:00Z",
      "endsAt": "2026-12-27T09:30:00Z",
      "enabled": true
    },
    {
      "id": "demo_slot_000002",
      "isDemo": true,
      "doctorId": "demo_doctor_000001",
      "startsAt": "2026-12-30T09:00:00Z",
      "endsAt": "2026-12-30T09:30:00Z",
      "enabled": true
    }
  ],
  "appointments": [
    {
      "id": "demo_appointment_000001",
      "isDemo": true,
      "patientId": "demo_patient_000001",
      "slotId": "demo_slot_000001",
      "consultationType": "in_person",
      "status": "COMPLETED",
      "reason": "Synthetic scheduling exercise only"
    },
    {
      "id": "demo_appointment_000002",
      "isDemo": true,
      "patientId": "demo_patient_000001",
      "slotId": "demo_slot_000002",
      "consultationType": "online",
      "status": "PENDING",
      "reason": "Synthetic scheduling exercise only"
    }
  ],
  "lab_test_catalog": [
    {
      "id": "demo_test_000001",
      "isDemo": true,
      "laboratoryId": "demo_lab_000001",
      "name": "Demo Laboratory Exercise 000001",
      "category": "Educational example"
    }
  ],
  "medicine_catalog": [
    {
      "id": "demo_medicine_000001",
      "isDemo": true,
      "pharmacyId": "demo_pharmacy_000001",
      "name": "Demo Catalog Item 000001",
      "category": "Restricted example",
      "prescriptionRequired": true
    }
  ],
  "health_logs": [
    {
      "id": "demo_health_000001",
      "isDemo": true,
      "patientId": "demo_patient_000001",
      "metric": "steps",
      "unit": "steps",
      "value": 400,
      "measuredAt": "2026-12-27T08:00:00Z"
    }
  ],
  "support_tickets": [
    {
      "id": "demo_ticket_000001",
      "isDemo": true,
      "patientId": "demo_patient_000001",
      "subject": "Demo platform support request",
      "message": "Synthetic workflow exercise only. No patient or clinical data.",
      "status": "OPEN",
      "shareWithSupport": false
    }
  ],
  "help_articles": [
    {
      "id": "demo_article_000001",
      "isDemo": true,
      "title": "Demo platform navigation 000001",
      "summary": "Synthetic help for navigating the demonstration platform.",
      "body": "Use the demo navigation to explore fictional workflows. No real services are offered.",
      "category": "platform_help",
      "status": "DRAFT"
    }
  ],
  "reviews": [
    {
      "id": "demo_review_000001",
      "isDemo": true,
      "appointmentId": "demo_appointment_000001",
      "rating": 4,
      "comment": "Synthetic workflow feedback only. Not a genuine patient testimonial.",
      "status": "PENDING"
    }
  ]
}
```

## Offline dry run and tests

Save the generated JSON privately outside Git. Validate locally without sending it to any remote service:

```sh
cd rebuild
node scripts/validate-demo-dataset.mjs /path/to/synthetic-demo-dataset.json
node --test backend/tests/dataset-validation.test.mjs
```

Exit 0 means the version-1 shape and relationships pass; exit 1 means content validation refused (including syntax, duplicate keys, depth); exit 2 means file access/usage/UTF-8 or outer size refusal. The report contains known array counts, total rows, issue count and at most 200 redacted structural issue codes/paths (array index and known field only). A truncated issue list still includes the actual counted total. Unknown key names, row contents, IDs, filenames and private values are never printed. A valid report does not emit the dataset itself. Fix the contract rather than attempting a partial import, and revalidate the full file.

The importer may import the exact validated data in-process from `parseDatasetJson(text)` or `validateDataset(object)`. Both return `ok`, counts, structural issues, and `data` only when valid; always check `ok` first. Use `publicReport(result)` for redacted output. Use the JSON parser entrypoint for a raw file because it additionally refuses duplicate object keys and file/depth limits. The input object has no normalized replacement values: if it passes, the original fields already match the contract. External ID collisions against an existing database, access controls and transaction/rollback remain the importer's separate responsibility.

The offline test suite includes a deterministic all-array sample, invalid references, duplicate IDs/JSON keys, date and overlap checks, metric bounds, privacy and clinical-text constraints, size/depth, and CLI redaction. No real data or DB is accessed during this dry run.

## Transactional import (explicit local demo opt-in)

The separate importer validates the entire file **before** connecting to a database. Default invocation is a dry-run and emits only bounded issue codes/paths and aggregate counts:

```sh
cd rebuild
node scripts/import-demo-dataset.mjs /private/synthetic-dataset.json
```

Only after reviewing the exact complete synthetic dataset and its valid dry-run report, use the isolated demo configuration already described in the rebuild README (`NODE_ENV=development` or `test`, explicit `DB_NAME=medisync_rebuild` or `medisync_rebuild_test`, `DB_HOST=localhost` with certificate SAN DNS localhost, trusted TLS CA and TLS≥1.2, no insecure TLS bypass, `ENABLE_DEMO_DATA=true`, private configured synthetic `DEMO_PASSWORD`). Stop the API and any other writers for this exclusive maintenance window. Refuses mixed databases with any non-demo account/catalog/provider/org or production provisioning/scheduling state, refuses missing acknowledgements, verifies TLS identity and exact selected schema, serializes with demo seed lock and locks parent rows/ranges, and performs one atomic transaction. Existing entities are never overwritten. Not a production operation; never pass real health data or passwords in the dataset.

```sh
DEMO_DATASET_APPLY_ACK=IMPORT_SYNTHETIC_DEMO_DATASET \
DEMO_DATASET_MAINTENANCE_ACK=API_STOPPED_EXCLUSIVE_MAINTENANCE \
  node --env-file=.env scripts/import-demo-dataset.mjs /private/synthetic-dataset.json --apply
```

A new import records a SHA-256 canonical dataset fingerprint, dataset ID, row count and source-ID-to-local-ID mappings. Repeating identical content under the same ID returns `already_imported` without changes; reuse with changed content or colliding external IDs, names or email addresses fails and rolls back. Imported accounts are synthetic and use configured private demo credential (never a source-supplied password). Providers/organizations remain unverified, articles DRAFT, reviews PENDING only for completed synthetic appointments; support tickets private, no support-sharing consent. No clinical suggestions or treatment recommendations, actual transactions, public publication, external notifications or data delivery. Receipts are not recovery backups; no destructive cleanup command. Actual user-supplied malformed/incomplete datasets are rejected; request the complete original file rather than fabricating missing records. Keep raw/normalized data in private workspace outside Git.

CI imports a deterministic independent full 16-row synthetic fixture into a separate disposable actual MySQL 8 test database; validation, transaction, mapping, idempotent retry and collision rollback are exercised. This is not proof any user dataset has been imported.


The owner-approved public [fictional 267-row fixture](../rebuild/database/examples/fictional-demo-dataset.json) is separately normalized/generated fictional data, not a recovered original. Use the [portfolio quickstart](../rebuild/README.md) for the one-command isolated Docker/TLS setup. Only the approved canonical fixture is public; do not commit arbitrary private input or repair reports.
