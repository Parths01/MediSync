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
