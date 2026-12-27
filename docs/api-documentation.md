# Working API contracts (core rebuild)

All endpoints are /api/v1-relative and return `{success,message,data}`; failures return `{success:false,message}`. JSON mutations require the exact configured Origin. The HttpOnly `ms_access` and rotating `ms_refresh` cookies are scoped to /api/v1. A missing/expired session is 401; role denial 403; missing or nonowned resource 404; conflict 409; unavailable feature 503 or not implemented 404. Lists are capped to 100 or 250 rows as appropriate; full pagination pending.

| Verb/path                        | Authorization / request                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| POST /auth/register              | public `{displayName,email,password}`, creates patient only; email verification unavailable     |
| POST /auth/login                 | public `{email,password}`                                                                       |
| GET /auth/me                     | any authenticated role                                                                          |
| POST /auth/refresh, /auth/logout | cookies                                                                                         |
| GET /doctors                     | public filters q, city, specialty                                                               |
| GET /doctors/:id/slots           | eligible verified provider or labeled demo only                                                 |
| GET /specialties, /hospitals     | public reference/directory                                                                      |
| GET /appointments                | own patient appointments or qualified own doctor schedule                                       |
| POST /appointments               | patient `{slotId,consultationType,reason}`; transaction + conflict guard                        |
| PATCH /appointments/:id/cancel   | owning patient, PENDING or CONFIRMED                                                            |
| PATCH /appointments/:id/status   | owning eligible doctor, allowed transition `{status}`                                           |
| GET /availability                | doctor own slots                                                                                |
| POST /availability               | doctor `{startsAt,endsAt}` UTC ISO dates, overlapping denied                                    |
| GET /patients/profile            | owning patient                                                                                  |
| PATCH /patients/profile          | patient `{phone,city,preferredLanguage}`, optional values nullable                              |
| GET /health-tracking             | patient own measurements                                                                        |
| POST /health-tracking            | patient `{metric,value,unit,measuredAt}`, number strictly typed                                 |
| GET /reminders                   | patient own medicine reminders                                                                  |
| POST /reminders                  | patient `{medicineName,doseText,instructions,reminderTime,startDate,endDate}`, endDate nullable |
| PATCH /reminders/:id             | patient `{enabled}`                                                                             |
| POST /reminders/:id/log          | owning patient `{date,status:taken                                                              | skipped}` |
| GET /medical-records             | self patient, doctor needs patientId, current consent and provider verification                 |
| POST /medical-records            | patient `{title,category:"patient_note",content}` only                                          |
| GET /consents                    | patient own grants                                                                              |
| POST /consents                   | patient `{doctorId,scope,expiresAt}` within 30 days                                             |
| PATCH /consents/:id/revoke       | owning patient, immediately revokes                                                             |
| GET /notifications               | user own notifications                                                                          |
| PATCH /notifications/:id/read    | owner                                                                                           |
| GET /support                     | user own tickets                                                                                |
| POST /support                    | user `{subject,message}`                                                                        |

Operational health paths /health and /health/ready. Swagger/OpenAPI machine-readable and Postman collection for completed module contracts still pending. No undocumented endpoint is represented as functional.

## Phase 2 — synthetic service operations

All service mutation endpoints require a demo account in an isolated non-production environment. Catalog entries and organizations are explicitly synthetic; requests do not purchase medication, book clinical tests, determine insurance coverage, dispatch ambulances, verify clinicians or assign roles.

| Verb/path                                             | Authorization / request                                                                                                             |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GET /pharmacies, /laboratories, /hospitals, /insurers | Public verified or explicitly marked demo organizations                                                                             |
| GET /medicines?pharmacyId=, /lab-tests?labId=         | Demo catalog only, optional organization filter                                                                                     |
| GET /orders                                           | Demo patient owns requests; demo pharmacist scoped to membership in requested pharmacy                                              |
| POST /orders                                          | Demo patient {pharmacyId,medicineId,quantity}; nonprescription synthetic catalog item, 1–10                                         |
| PATCH /orders/:id/status                              | Patient can cancel REQUESTED; scoped pharmacist may REVIEWED/DECLINED; no dispensing/fulfillment                                    |
| GET /lab-bookings                                     | Demo patient or scoped lab technician                                                                                               |
| POST /lab-bookings                                    | Demo patient {labId,testId,requestedDate}; synthetic date request only                                                              |
| PATCH /lab-bookings/:id/status                        | Patient cancel; scoped lab technician review/decline                                                                                |
| GET /insurance                                        | Demo patient own requests, scoped demo insurance manager                                                                            |
| POST /insurance                                       | Demo patient {insurerId?,providerName,policyReference,description}, exact selected insurer, DEMO- reference only; inquiry not claim |
| PATCH /insurance/:id/status                           | Patient cancel; scoped insurance manager review/decline if linked to demo insurer                                                   |
| GET /organizations/applications                       | Demo patient own, demo super_admin all synthetic applications                                                                       |
| POST /organizations/applications                      | Demo patient {name,type,city,requestedRole,documentsNote}, typed organization-role compatibility; name begins Demo                  |
| PATCH /organizations/applications/:id/status          | Demo super_admin records review/decline; no credential verification, membership or elevation                                        |
| GET /workspace                                        | Authenticated role, own organization memberships, scope-safe DB counts only                                                         |

Service status states REQUESTED, REVIEWED, DECLINED, CANCELLED are deliberately not payment, fulfillment or clinical confirmation.

## Phase 3 — private workspace and synthetic intake

| Verb/path                          | Authorization / request                                                                                                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PATCH /appointments/:id/reschedule | Owning patient, future PENDING/CONFIRMED, same provider, {slotId}; atomic and audit/history, new status PENDING                                                            |
| GET/POST /family                   | Demo patient own fictional name beginning Demo, {name,relationship,ageBand}; no guardian/dependent authority                                                               |
| PATCH/DELETE /family/:id           | Owning demo patient, update all fields or remove profile                                                                                                                   |
| GET /health-passport               | Owning demo patient's metadata only, no plaintext bearer token                                                                                                             |
| POST /health-passport              | Demo patient {label,expiresMinutes:5–60}, label begins Demo; random opaque token returned once                                                                             |
| GET /health-passport/share         | Public Bearer token in Authorization header, no query token, expires/revokes; label, expiry, notice only                                                                   |
| PATCH /health-passport/:id/revoke  | Owning demo patient revokes immediately                                                                                                                                    |
| GET /hospital-beds?hospitalId      | Demo-only ward/bed catalog and synthetic occupancy                                                                                                                         |
| GET/POST /hospital-intake          | Own demo patient/scope-limited hospital admin/receptionist; {hospitalId,bedId,requestedDate,notes}; no actual medical admission                                            |
| PATCH /hospital-intake/:id/status  | Patient cancel REQUESTED; scope-limited reviewer reserve/decline REQUESTED, release RESERVED; one active demo reservation per bed                                          |
| GET /users/me/export               | Authenticated owner only, JSON snapshot; maximum 1000 rows per section with limitedSections; no hashes, refresh secrets, other patients' records or passport token         |
| POST /users/me/deactivate          | Owning patient, password + confirm DEACTIVATE, unresolved requests or active future appointments conflict; disable account, revoke sessions/consents/passport; retain data |

Passport share links use browser URL fragment and client-side QR for opaque bearer token; fragment is not sent as part of HTTP URL; no identity, medical data or patient ID is encoded. The receiver sends explicit Authorization header to no-store endpoint; revoked, expired, invalid or inactive-owner token denied. No external QR analytics.

Hospital reservation is synthetic bed-wide until released, not a date-based real availability calendar. Requested date is coordination metadata; there is no medical triage, admission, discharge or ambulance dispatch.

## Phase 4 — synthetic collaboration and owner-scoped support

| Verb/path                                               | Authorization / request                                                                                                                                                    |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET/POST /appointment-messages/:appointmentId           | Only active owning demo patient/doctor; {message}; persisted latest 250 messages in chronological order (older history not yet paginated), no real telemedicine or sockets |
| GET/POST /consultation-notes/:appointmentId             | Demo doctor authored drafts; owning patient SHARED only; {title,summary}, title begins Demo and appointment IN_PROGRESS/COMPLETED                                          |
| PATCH /consultation-notes/:appointmentId/:id/share      | Author and scoped demo doctor, DRAFT→SHARED, no diagnosis or signed clinical note                                                                                          |
| GET/POST /prescription-drafts/:appointmentId            | Same scope; {label,demoItem,instructions} all fictional prefix Demo; never actual medicine or dose                                                                         |
| PATCH /prescription-drafts/:appointmentId/:id/share     | Author shares educational metadata, not a valid prescription                                                                                                               |
| GET/POST /lab-bookings/:id/report                       | Scoped demo lab technician, REVIEWED request; drafts author-only, shared visible to scoped techs and patient; {title,summary}, title begins Demo                           |
| PATCH /lab-bookings/:id/report/:reportId/share          | Scoped author only, synthetic metadata, no actual test result                                                                                                              |
| GET/POST /support                                       | Own ticket; {subject,message,shareWithSupport?}; explicit demo-only staff access opt-in                                                                                    |
| GET /support/demo-queue                                 | Demo support executive, only opted-in active synthetic owners                                                                                                              |
| PATCH /support/:id/status                               | Demo support executive; OPEN→IN_PROGRESS→RESOLVED, explicit share required                                                                                                 |
| GET/POST /support/:id/messages                          | Owner or consented demo support executive, {message}, latest 250 in chronological order, resolved ticket read-only                                                         |
| PATCH /support/:id/revoke-share                         | Owning demo account revokes staff access; retains existing conversation                                                                                                    |
| GET/POST /medical-records/:id/attachments               | Owning demo patient note metadata; {fileName,content}; filename Demo-[safe chars].txt, 1–8192 bytes UTF-8                                                                  |
| GET /medical-records/:recordId/attachments/:id/download | Owning demo patient, SHA integrity checked, no-store text/plain attachment, no arbitrary file path                                                                         |

No live diagnosis, prescribing, clinical document upload, lab measurement, medicine dispensing, telemedicine media connection or external service. Attachment text persisted only in synthetic sandbox; actual clinical-file upload requires audited storage, malware scanning, encryption and operating approvals.

## Phase 5 — nonclinical demo editorial, reviews and emergency education

| Verb/path                                           | Authorization / request                                                                                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /articles?category; GET /articles/:id           | Public published demo platform-help only; detail plain body; no generated medical articles                                                                                                                          |
| GET/POST /admin/articles                            | Demo super_admin; {title,summary,body,category}, title starts Demo, category platform_help/privacy/account/demo_workflow                                                                                            |
| PATCH /admin/articles/:id                           | Demo super_admin edits DRAFT only                                                                                                                                                                                   |
| PATCH /admin/articles/:id/status                    | Demo super_admin DRAFT→PUBLISHED or ARCHIVED, PUBLISHED→ARCHIVED; public archived hidden                                                                                                                            |
| GET /reviews; GET /reviews/summary?doctorId         | Public anonymous moderated synthetic completed-appointment reviews, actual count/average null if none                                                                                                               |
| GET /reviews/mine; POST /reviews                    | Demo patient own; {appointmentId,rating,comment}, rating integer1–5, own COMPLETED synthetic appointment only, one per appointment                                                                                  |
| PATCH /reviews/:id/withdraw                         | Owning demo patient only, PENDING/PUBLISHED→WITHDRAWN                                                                                                                                                               |
| GET /admin/reviews; PATCH /admin/reviews/:id/status | Demo super_admin, PENDING→PUBLISHED/REJECTED; no fabricated ratings                                                                                                                                                 |
| GET /emergency/info                                 | Official India 112 resource, clear warning use real emergency service; no automatic call                                                                                                                            |
| GET /emergency/training-centers                     | Demo educational centers only                                                                                                                                                                                       |
| GET/POST /emergency/exercises                       | Demo patient own or scoped demo ambulance operator; POST {organizationId,scenario,trainingOnly:true}; scenario fixed practice_navigation/practice_contact/practice_checklist, no actual location/clinical/free-text |
| PATCH /emergency/exercises/:id/status               | Patient RECORDED→CANCELLED or assigned demo operator RECORDED→REVIEWED training log, explicitly NO alert/response/dispatch                                                                                          |


### Phase 6 account and dashboard APIs

- GET /api/v1/auth/sessions: self account only; stable opaque session id is for revocation actions, not credential, device is coarse browser label. GET /api/v1/auth/login-history recent own login/security events.
- PATCH /api/v1/auth/sessions/:id/revoke: only own other active session, 400 current use sign-out, 404 unknown/not owned. POST /api/v1/auth/logout-all {password} and POST /api/v1/auth/password/change {currentPassword,newPassword} reauthenticate, revoke all sessions and clear cookies. New password 12–72 UTF-8 bytes, different from previous. Refresh generation prevents old access credential reuse.
- GET/POST /api/v1/favorites for patient only; POST {entityType:"doctor"|"hospital",entityId}; idempotent save. DELETE /api/v1/favorites/:entityType/:entityId scope owner; visible verified non-demo vs synthetic demo targets only.
- GET /api/v1/health-tracking/trends?metric=weight&periodDays=7 (7/30/90, default 30): own patient-entered metrics, numeric average/min/max/count by IST calendar date, no diagnosis or advice.
- Raw OpenAPI 3.1 spec GET /api-docs or /openapi.json; [route matrix](api-route-matrix.md), [database dictionary](database-dictionary.md). No external docs CDN, authentication tokens, or fabricated endpoints.


### Phase 7 administrative and notification operations

See raw OpenAPI and route matrix for all status/error contracts. Demo-only GET/POST /api/v1/appointment-waitlist and PATCH /:id/status are administrative coordination, no booking or medical service. Demo-only GET/POST /api/v1/appointment-queue and PATCH /:id/status link an eligible own appointment to training ticket with scoped staff or own-provider review. No auto booking, actual day-of check-in, dispatch or clinical status change. Persistent GET/PATCH /api/v1/notifications/preferences controls own unread/page size; PATCH /api/v1/notifications/read-all is owner only. GET /api/v1/admin/audit/summary?periodDays=7|30|90 is demo super-admin only, aggregated counts from demo actors, no record identifiers.


### Phase 8 optional integrations and payment training

GET /api/v1/integrations/status for signed-in roles reports configuration/availability only, no credential or model key. POST /api/v1/integrations/ai/help-preview for demo super-admin requires explicit confirmProviderRequest: true and one topic appointments/privacy/navigation. Disabled by default, 503 if unavailable, 502 for provider or invalid approved ID result; 429 quota guard. Only reviewed local platform help shown; no generated clinical advice. GET/POST /api/v1/integrations/payments/demo for demo patient; POST requires confirmDemo: true only, random training reference/status, fixed INR100 educational amount, simulationOnly true. No actual money, gateway or delivery/appointment effect.


### Phase 9 local account verification, calendar and leave

Public GET /api/v1/auth/action-status reports isolated sandbox availability. Demo-only POST /auth/email-verification/request and public /auth/email-verification/confirm use hash-only, purpose-bound, expiring single-use captured link. Public /auth/password-recovery/request returns identical conditional message for eligible/unknown addresses, one-minute valid-link cooldown; /auth/password-recovery/confirm consumes token and revokes all sessions. No token emitted in HTTP response, only private local captured email fragment. Default disabled 503. Actual capture SMTP not verified against external mail; fixture transport only in isolated tests.

GET /api/v1/appointments/:id/calendar.ics downloads private generic UTC calendar event for eligible own patient/doctor appointment, no names/reason. GET/POST /api/v1/availability/leave and PATCH /availability/leave/:id/cancel are demo doctor only, inclusive IST date range up to 30 days within next 90, overlapping leave or active booking rejects, no automatic appointment changes. Manual calendar import only.


### Phase 10 optional synthetic TOTP

GET /api/v1/auth/mfa/status authenticated status/count only. POST /auth/mfa/enroll {password} creates a 10-minute pending enrollment, owner-only no-store URI; POST /auth/mfa/enable {code} verifies current 6-digit OTP, returns 8 one-time backup codes then revokes all sessions; POST /auth/mfa/cancel {} removes pending enrollment; POST /auth/mfa/disable {password,code} verifies password + valid OTP/unused backup, deletes credential and revokes sessions. Login accepts optional mfaCode; valid password without required factor 428, invalid/reused factor 401, unavailable enrolled config 503. Access/refresh for enabled account also 503 if configuration off. Hash-only recovery changes password but retains MFA. No raw authenticator/backup data in exports/logs; intended local UI only.
