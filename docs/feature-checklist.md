# Feature checklist (master sections)

Statuses distinguish implementation from verification. See implementation-status.md for exact run results.

| Section | Area                                                                | Status                                                                                                                                        |
| ------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 2–6     | Audit, architecture, stack, design                                  | IN_PROGRESS                                                                                                                                   |
| 7       | Landing + directories                                               | IN_PROGRESS                                                                                                                                   |
| 8–9     | Role model, patient register/login/rotate/logout                    | IMPLEMENTED; OTP/OAuth/email verification/devices/2FA BLOCKED_EXTERNAL/PENDING                                                                |
| 10, 13  | Patient profile and appointment/availability/cancel/provider status | IMPLEMENTED; queues, reschedule, QR, payment, waitlist pending                                                                                |
| 11      | Health passport                                                     | PENDING                                                                                                                                       |
| 12      | Doctor directory/availability and appointment status                | IMPLEMENTED; verification and broader dashboard pending                                                                                       |
| 14      | Patient notes, access consent/revocation/audit                      | IMPLEMENTED; full clinical record versioning/uploads PENDING                                                                                  |
| 15–16   | Prescriptions, AI/OCR, translations                                 | PENDING / BLOCKED_EXTERNAL                                                                                                                    |
| 17      | Patient-entered measurements                                        | IMPLEMENTED; trend charts/exports and wearable pending                                                                                        |
| 18      | Family and delegated profiles                                       | PENDING                                                                                                                                       |
| 19      | Reminder CRUD and taken/skipped logs                                | IMPLEMENTED; delivery scheduling pending                                                                                                      |
| 20–23   | Pharmacy, laboratory, hospital, telemedicine                        | IMPLEMENTED for synthetic pharmacy/lab request and scoped review only; hospital/telemedicine and actual fulfillment PENDING; no live services |
| 24      | Emergency assistance                                                | PENDING except direct verified-number navigation where displayed in UI; no dispatch                                                           |
| 25–27   | Payments, insurance, ABDM                                           | Synthetic insurance inquiry/review IMPLEMENTED; real payments, insurance claims and ABDM BLOCKED_EXTERNAL/PENDING                             |
| 28–29   | Doctor/specialty search, notifications                              | IMPLEMENTED for limited scopes; maps and external notification delivery pending                                                               |
| 30–33   | Admin, analytics, support, articles, reviews                        | Patient support tickets and synthetic organization onboarding review IMPLEMENTED; broader admin/content/reviews pending                       |
| 34–35   | MySQL schema/migration/seed                                         | IMPLEMENTED core only; licensed public collection pending                                                                                     |
| 36–41   | APIs, PWA, privacy/security, accessibility, performance, SEO        | IN_PROGRESS; no certification or Lighthouse claims                                                                                            |
| 42–48   | Environment, tests, commands, Docker, GitHub, docs                  | IN_PROGRESS                                                                                                                                   |
| 49–52   | Full acceptance / final delivery                                    | IN_PROGRESS — not full platform                                                                                                               |
