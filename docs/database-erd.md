# Core MySQL entity relationships

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : authenticates
 USERS ||--o| PATIENT_PROFILES : owns
 USERS ||--o| DOCTORS : provider_account
 SPECIALTIES ||--o{ DOCTORS : categorizes
 ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : membership
 USERS ||--o{ ORGANIZATION_MEMBERS : belongs
 ORGANIZATIONS ||--o{ DOCTORS : affiliation
 DOCTORS ||--o{ APPOINTMENT_SLOTS : opens
 APPOINTMENT_SLOTS ||--o{ APPOINTMENTS : reserves
 USERS ||--o{ APPOINTMENTS : patient
 USERS ||--o{ HEALTH_MEASUREMENTS : tracks
 USERS ||--o{ MEDICATION_REMINDERS : sets
 MEDICATION_REMINDERS ||--o{ MEDICATION_LOGS : tracks
 USERS ||--o{ MEDICAL_RECORDS : owns
 USERS ||--o{ CONSENT_RECORDS : grants
 USERS ||--o{ CONSENT_RECORDS : receives
 USERS ||--o{ NOTIFICATION_EVENTS : receives
 USERS ||--o{ SUPPORT_TICKETS : opens
 USERS ||--o{ AUDIT_LOGS : actor
```

See versioned SQL in rebuild/database/migrations for complete columns, types, constraints. Core only; full master entity list is not yet implemented.

## Phase 2 relations

- Organizations link to medicines via pharmacy_catalog and lab_tests through lab_catalog. Requests reference the exact catalog pair and an owning patient. Reviewers are restricted to organization membership and matching role.
- Insurance inquiries reference an owning demo patient and optionally a matching demo insurer.
- Organization applications reference an applicant; review never creates a verified provider, role or membership.
- All phase 2 requests are explicitly synthetic.

## Phase 3 relations

- appointment_reschedules references an owned appointment, its previous and new provider slots and patient.
- family_profiles references one demo owner; profiles are not independent user accounts or delegated clinical access.
- passport_shares references one patient, stores only a cryptographic hash of the bearer token and expiry/revocation; passport_access_events records share access without token/IP/PHI.
- Hospital → ward → bed; hospital_intake_requests links demo patient, hospital and bed. Generated unique reserved_bed prevents concurrent active reservation; scope authorization controls review and release. Date is a request coordination field, not day-level capacity.

## Phase 4 collaboration relations

- appointment_messages, consultation_demo_notes and prescription_demo_drafts reference an appointment and authorized sender/author. Demo patient/doctor scope checked from actual appointment and active accounts. Only shared drafts visible to owning patient.
- lab_demo_reports references a reviewed synthetic laboratory request and authorized technician.
- support_demo_scope records explicit demo ticket owner opt-in; support_messages belongs to a ticket, with owner or support role. Revocation deletes scope but retains historical messages.
- record_demo_attachments references an owned patient note, persists bounded UTF-8 text with SHA-256 and safe filename. No real upload/clinical data.

## Phase 5 editorial and training relations

- demo_help_articles references demo super-admin author and explicit draft/publish/archive state.
- demo_appointment_reviews references exactly one completed appointment, owning patient and demo provider; one review per appointment; anonymized publication requires moderation, withdrawal removes public visibility.
- demo_emergency_exercises references demo patient and education-only ambulance organization; fixed scenario choices, scoped reviewer and training log state only, no real location or dispatch.


Phase 6: users 1:N sessions (generation, coarse browser, last activity), users 1:N login_history; patients N:M doctors via favorite_doctors and N:M hospitals via favorite_hospitals. Both link tables enforce unique composite primary keys; read/write scopes check role and visibility. See [database dictionary](database-dictionary.md) for all implemented tables.


Phase 7: patients and doctors 1:N demo_appointment_waitlist with generated active-date uniqueness; appointments 1:N demo_appointment_queue historical tickets, generated unique active_appointment_id only for WAITING/CALLED. Completed training exercise cannot be recreated; cancelled ticket may be rejoined if eligible. Users 1:1 notification_preferences for own unread/page size. No clinical state altered from administrative queue.


Phase 8: patient users 1:N demo_payment_simulations, unique synthetic reference, fixed 10000 paise INR check, enum SIMULATED_SUCCESS/SIMULATED_DECLINED. No foreign key to actual appointments/orders/payment provider, no financial settlement, no clinical effect. Gemini fixed-topic optional provider preview is not stored in database.


Phase 9: users 1:N account_action_tokens (purpose-separated hash, expiry, consumed/revoked metadata). Never return hash or raw token. Doctors 1:N demo_provider_leaves (inclusive IST range, ACTIVE/CANCELLED, transaction overlap/appointment guard). Leave filters availability, no automatic booking/cancellation. ICS is a read-only authorized export derived from appointment and slot, no stored export artifact.


Phase 10: one optional synthetic demo_mfa_credentials row per user (PENDING/ENABLED, AES-GCM encrypted secret/IV/tag, pending expiry, last accepted TOTP step); 1:N demo_mfa_backup_codes with keyed account-bound unique digests and used_at. No plaintext seed, backup codes or auth URI in schema, logs, exports or seed. Credential deletion on explicit verified disable cascades backup hashes; enrolled account fails closed when configuration unavailable.
