# Remaining completion and deployment blockers

## Measured baseline

The original 52-section master prompt is tracked as 177 distinct acceptance outcomes in the [stable matrix](master-acceptance-matrix.md). Only entire bounded outcomes with exact green evidence and promoted main receive credit; no arbitrary partial percentages. At the latest tested P20 main source (564f8c49c26f4aa18c000400c62553043de9e9af), **121/177 = 68.4% verified**, 10 incomplete first-party outcomes, 46 external prerequisites, zero scored-but-unverified outcomes. Excluding current external blockers, **121/131 = 92.4%**. That is an equal-unit acceptance measure, not effort, clinical safety, deployment or production compliance. A separate earlier percentage is not comparable.

Verified progression (each exact candidate had all seven rebuild jobs plus legacy checks green):

| Phase | Exact candidate | Verified main | Rebuild / legacy CI | Bounded evidence |
|---|---|---|---|---|
| P17 | 3c730d6 | 8f21f4570f73cf824fc0fba7352225871a39f433 | [52194587873](https://github.com/Parths01/MediSync/actions/runs/52194587873) / [52194588028](https://github.com/Parths01/MediSync/actions/runs/52194588028) | Native two-way generated canvas, independent consent and watchdog; 97 core source cases and 88 browser declarations |
| P18 | 74963d7 | 78c49ac822283c01781f7a703e54669479af7509 | [52194598129](https://github.com/Parths01/MediSync/actions/runs/52194598129) / [52194598324](https://github.com/Parths01/MediSync/actions/runs/52194598324) | Full synthetic bento, all roles, immutable fee and 11 paginated owner lists; 101 core source cases and 92 browser declarations |
| P19 | f07d387 | 0bff5d73271f19e04ca38f9773ccfe9ac33c9ebb | [52194619079](https://github.com/Parths01/MediSync/actions/runs/52194619079) / [52194619142](https://github.com/Parths01/MediSync/actions/runs/52194619142) | Fixed fictional profile presets, locale preference, dedicated actual 240-note list fixture and 240/240 HTTP200 GET samples, concurrency6; p50 5.37ms, p95 14.27ms, max32.19ms and logoutOk true |

| P20 | 41173329b59148ee07801018fc796ffc05834504 | 564f8c49c26f4aa18c000400c62553043de9e9af | [52199802297](https://github.com/Parths01/MediSync/actions/runs/52199802297) / [52199802366](https://github.com/Parths01/MediSync/actions/runs/52199802366) | 23 durable events and actual due preferences/freshness; 106/106 core MySQL/API and 94/94 Chromium (93 regular/compiled +1 native), 240/240 HTTP200, concurrency6, p50 6.77ms, p95 17.86ms, max50.65ms, logoutOk true |

The P19/P20 workload differs from P16 180-GET rehearsal, is scoped to isolated CI and is not a capacity/uptime SLA.

P20 exact tested source includes 23 durable local event kinds, independent reminder/saved-provider subscription preferences, freshness-locked due discovery, and baseline fallback versus durable opt-in without duplicate messages. Current source contract: 382 demo HTTP operations /320 paths, 158 domain tables plus migration ledger, actual 106/106 core MySQL/API and 94/94 browser (93 regular/compiled +1 native). Exact candidate CI all seven green and normal main promotion verified. Additional actual passes: 16/16 base unit; 11/11 offline backup/Postman/load; 21/21 dataset offline; 1/1 Redis/MySQL worker. P20 verifies more subcriteria, not a new full acceptance unit. Separate restricted account-only and opted-in scheduling API profiles are unchanged. See [API/test matrix](api-route-matrix.md) and [database dictionary](database-dictionary.md).

## Ten incomplete grouped outcomes

| ID | What is already verified | What would close the grouped outcome |
|---|---|---|
| A003 | Offline strict fictional legacy projection, 14 mapped canonical rows, isolated repeat-safe MySQL import. | Inventory legacy URL/API compatibility, add meaningful compatibility where safe, rehearse exact authorized legacy source extraction/mapping/backup/rollback. Actual legacy production access requires authority (A004). No live database migration or reset. |
| A006 | Actual core React/Vite/TS/Express/MySQL stack, isolated profiles, domain modules, lazy chunks, Redis worker, secure session/auth/SQL validation, quality tests. | Requested exact libraries and scalable nested presentation/controller/service/repository boundaries are not all adopted. Document architectural trade-offs and incrementally refactor actual complexity; no unused dependency installation, no fake scaffolds. See [architecture](architecture.md). |
| A032 | Owner profile, fictional contacts, timezone/accessibility/address, fixed avatars/DOB/body/allergy/condition/history presets and linked preferences/insurance metadata. | Full user-directed identity/profile-photo/phone fields, appropriately authorized genuine clinical history and privacy-safe storage/consent where applicable. Fixed fictional presets are not real profile documents or clinical records. |
| A113 | Selected English/Hindi/Marathi/Gujarati interface labels, explicit own locale and fictional city/state/PIN-prefix validation; INR/IST formatting. | Complete localized public and role UI, including errors, navigation and workflow strings, accessible language regression suite, full tested Indian locality/address/phone formatting; authoritative state/district/PIN data requires licensed sources (A114). No fabricated locality accuracy. |
| A121 | Local inbox, opt-in realtime metadata, actual durable medicine reminder and 12 local event kinds, optional queue monitor/worker/retry. | P20 exact tested CI adds 11 further actual kinds, automatic and manual due checks with separate consent, lock/retry/dedup and no duplicate baseline notices. Registration is deliberately non-demo and cannot be counted as synthetic; full original catalogue still needs appropriate successful-registration delivery, no invented seed event. External transports are separately blocked (A083). |
| A142 | Original expanded deterministic fixture, strict validation, mapping, transactional receipt/idempotence/drift, private snapshot and actual isolated importer. | Source-specific permitted HTTP ingestion, pagination/rate/retry/timeouts, normalization and sanitized errors, scheduled refresh and authoritative licence/provenance/last-verified data. Real data source permission external (A141); no scraping or fabricated public data. |
| A144 | Normalized source-derived MySQL schema, real uniqueness/FKs/checks/transactions and current dictionary. | Complete logical entity coverage from the original healthcare, billing, clinician, lab, telemedicine, emergency, insurances and integration domains requires actual permitted workflows, not empty tables. Many entities require externally approved authority/clinical storage. |
| A147 | Versioned REST/Zod/auth/ownership, actual OpenAPI/Postman, 11 owner metadata domains with true server paging/total/filter/search/sort and scoped public advanced search. | Comprehensive remaining implemented-domain CRUD/pagination/search/filter/sort and meaningful legacy route compatibility; clinical/payment/dispatch/gateway routes need permissions and safe actual implementation, not placeholder aliases. |
| A160 | Lazy chunk reduction, Lighthouse under documented conditions, actual 180 and 240 local GET rehearsals, owner list deep pages. | Complete appropriate non-sensitive Redis caching, bounded/virtualized long lists, cancellation/slow-query observability and representative reproducible load conditions; production deployment and scale environment not available. Never cache private results or weaken auth. |
| A166 | Extensive actual unit/API/MySQL/Redis/browser/security/accessibility/PWA/backup/import/native-video tests in isolated CI. | Full master cross-domain reliability matrix including unresolved real integrations, authorized non-fictional workflows, independent risk/security/privacy/clinical gates and real operational tests when permitted; do not manufacture pass results for unavailable services. |

## 46 external prerequisites

These are not suppressed from the denominator and cannot be satisfied by fake success, synthetic records presented as real, or provider credentials assumed to exist. Exact IDs below map to the stable matrix.

### Existing data and real identity/onboarding

- **A004** Authorized existing database migration and recovery: No authorized live legacy database access.
- **A020** Actual credential/identity verification and professional onboarding: Approved identity/licensure authority.
- **A022** Real verification/recovery email service: SMTP and recipient authority.
- **A023** Google OAuth: Authorized client credentials.
- **A024** Mobile OTP verification: SMS provider/phone authority.
- **A026** Production-grade MFA recovery/key management: Independent operational security and KMS.
- **A030** Legal account deletion and retention/disposition policy: Independent governance.
- **A038** Actual passport with governed identification/medical information: Clinical data/consent/identity authority.
- **A041** Verified professional qualification documents: Licensed professional authority/private storage.
- **A077** Verified guardian/delegation and family record consent: Actual guardian verification.

### Authorized healthcare, clinical AI, labs, pharmacy and medication

- **A044** Actual clinician documentation/certificate/payout: Licensed clinician and financial/signature authority.
- **A056** Actual private PDF/images storage/scanner/signed URLs: Authorized private infrastructure.
- **A057** Governed clinical diagnoses and reports/imaging/history: Clinical authority/privacy review.
- **A060** Clinical prescription finalization/authorized amendment/signature: Licensed authority.
- **A061** Validated drug interaction/allergy data: Licensed data, qualified clinical validation.
- **A063** Actual live AI call consent/audit/deletion workflow: Restricted key and safeguards.
- **A065** Symptom education/urgency/warning sign model: Qualified clinical validation.
- **A066** Medical report OCR/confidence/review: Approved private records/clinical validation.
- **A067** Prescription extraction/verification before reminders: Pharmacist validation.
- **A070** Clinical health summary and diagnosis inference validation: Authorized clinical review.
- **A071** AI voice/medical translation and consultation summary: Approved provider/clinician review.
- **A075** Wearable integration: Authorized wearable API consent.
- **A087** Real pharmacy licensing/dispensing/prescription approval: Licensed regulator/provider authority.
- **A091** Actual verified results/ref ranges/report/home collection: Lab authority.
- **A096** Actual admissions/ICU/blood bank/treatment/billing: Authorized healthcare facility.
- **A100** Operational telemedicine/authorized TURN/STUN: Media/clinical/privacy review.
- **A103** GPS sharing and actual emergency/ambulance dispatch: Permissions and verified dispatch operators.
- **A104** Actual blood donor/bank information network: Trusted sources/consent.
- **A111** Actual coverage/settlement/document review: Approved insurer.

### External delivery, financial and calendar providers

- **A051** Google Calendar synchronization: Authorized OAuth/calendar integration.
- **A052** Payment reservation/refund and actual consultations: Gateway/verified providers.
- **A083** External browser push/email/SMS/WhatsApp delivery: Credentials and recipient consent.
- **A106** Merchant sandbox signature/webhook/reconcile/refund test: Authorized merchant sandbox credentials.
- **A108** Real payment/payout/refund/UPI: Provider approval.

### Licensed public/clinical datasets, government/location and content

- **A013** Trusted real medical landing content verified stats and reviews: Requires verified provider/content sources.
- **A114** Authorized govt directory/state-district-PIN sources: Licensing and authoritative data.
- **A115** ABHA/ABDM sandbox/FHIR governed exchange: Authorized APIs and review.
- **A119** Map provider and real location consent: Approved mapped datasets/permission.
- **A132** Trusted clinical editorial library and reviewer credentials: Independent qualified review.
- **A135** Genuine eligible real provider/service testimonials: Actual services and consent.
- **A141** Licensed real public source registration/import: Permitted source review and data authority.

### Independent security, accessibility, production and deployment

- **A156** Field-level encryption production KMS/PHI retention/private upload safety: Independent review/approved infrastructure.
- **A158** Manual screen reader and independent WCAG 2.2 AA assessment: Qualified independent review.
- **A164** Complete external integration settings and live secrets: Provider credentials.
- **A171** Approved live deployment/HTTPS domain/monitoring: No hosting activation.
- **A175** Protected deployment with live credentials and independent review: Authorized environments.

## What to do next

1. Retain exact tested main, preserve historical legacy work and source-derived contracts. P20 exact CI and normal main promotion have been verified; preserve this source baseline.
2. If the owner wants the remaining literal features, first agree to specific, realistic acceptance scope: incremental architecture/refactoring and localization/list/test improvements can proceed locally. Never fill missing regulated features with stubs, invented patient information or unverified public listings.
3. Obtain independent privacy/security/clinical governance and approved accounts/credentials/consents for actual provider integrations; maintain secrets out of source, separate test/sandbox accounts and production allowlists. Real external payments, messaging, clinical services and hosting remain disabled until separately authorized and independently assessed.
4. Any actual legacy migration requires authorized source access, encrypted backup and tested rollback; any deployment requires explicit environment approvals, safe domain/TLS/monitoring and appropriate governance. Verified CI is not an authorization to activate real healthcare services.

This is a persistent, tested synthetic education/portfolio application with a restricted production account/coordination foundation, not an operational clinical product or legal certification.


## P21 candidate (not scored until exact CI and main promotion)

- Browser GET cancellation on superseded filters/reloads and unmount; explicit cancellation for the private list, with sequence guards retained. Auth refresh remains single-flight and cancellation does not cancel another caller's refresh.
- Server-bounded 10/20/50 page size and visible page-limit guidance. No private caching, persistence, or claims of cancelled database work.
- Process-local rolling observation of up to 256 SQL wrapper call latencies and failures, exposed only through the existing authorized synthetic aggregate report. Includes threshold count and p95; no SQL text, bind values, identity, paths, errors, or row content. Not a distributed monitor or production SLA.
- Three further domains use actual owner-scoped metadata pagination: fictional vaccination, policy tracking, and claim exercises; cross-owner and non-demo access remain denied.
- Unit tests exercise ring eviction, error preservation and empty results; integration and browser checks cover report fields, cancellation and actual list paging. This is bounded progress on A147 and A160; it does not close the grouped outcome or alter the frozen 177-unit denominator.

## P22 candidate (not scored until full exact CI and main promotion)
- Fixed allowlisted legacy browser bookmarks, scoped private login return and explicit retirement of unsupported historical clinical/admin pages; inventory and migration caveats in [database migration](database-migration.md).
- Hindi, Marathi and Gujarati labels, controls, result statuses and locale-aware timestamp formatting in the private 14-domain list explorer; original data/title content unchanged. Browser tests use actual authenticated results and locale preference; no claims of all-interface translation.
- Meaningful partial delivery on A003 and A113 only. Original 177 outcomes remain frozen until full row criteria have verified evidence.

## P23 candidate (not scored until exact CI/main promotion)
- Actual isolated loopback HTTP fetch for the deterministic expanded fictional source; bounded transient retry, response type/size/deadline/redirect guards, exact reference-date and provenance validation, atomic private snapshot and redacted result.
- Actual local HTTP test passes synthetic success, transient retry, invalid data, redirect refusal, oversize refusal, wrong reference date and no-clobber/isolation. A142 remains partial: no licensed real external sources or operational production scheduling authorized.

## P24 candidate (not scored until exact CI/main promotion)
- Split private 14-domain owner list into tested controller, policy service, typed query parser, fixed catalog and transaction-backed repository without route or response changes. Preserves synthetic role/active owner checks and literal parameter binding. New input validation unit case passed. A006 remains partial, not all libraries or modules adopted.

## P25 candidate (visual redesign and CI regression fixes)
- Original generated glass-heart art optimized locally to responsive WebP, new ECG accent and full-bleed hero ground, refreshed sign-in, dashboard shell/bento and landing cards. No functional or data rewrite, no fake status metrics.
- P22 browser failure regression: use exact Gujarati accessible combobox label and return to normal overview after security-session revocation. Exact CI still required; do not score or merge before passed.

## Original implementation sequence (historical)

1. Source audit and separate npm workspaces.
2. MySQL core schema, guarded migration, synthetic accounts; actual integration test.
3. Auth and session security; public directory; doctor availability; patient booking, cancellation, status.
4. Responsive frontend and patient workspace: profile, notes, consent, measurement tracking, reminders, notifications/support.
5. Expand verified clinical workflows: provider applications, organization admin isolation, records history, prescriptions and uploads, family permissions, health passport, queues.
6. Implement licensed pharmacy/lab/hospital/ambulance/insurance pathways with role-specific permissions and explicit no-fake status.
7. Integrate approved sandbox external services for payment, OAuth, email, notifications, AI, WebRTC, ABDM and maps only with proper credentials and consent.
8. Safe data collection source registry, attribution and idempotent imports; do not scrape private or unlicensed data.
9. Accessibility, responsive Playwright, security testing, independent privacy/regulatory review, operational backup/recovery and deployment readiness.

## P29 candidate: owner metadata coverage

- Four additional actual owner-scoped domains cover health goals, descriptive goals, measurement reminders and patient-entered basic measurements (18 total). Generic titles omit values, metric names and other sensitive material; clinician-verified records are excluded from the measurement list. No changes to data permissions or restricted production profiles.
- The query-kind validator derives its vocabulary from the typed SQL catalog; OpenAPI, offline Postman and English/Hindi/Marathi/Gujarati list labels follow the expanded contract.
- Actual non-production, non-demo account registration writes a single owner-only in-app account notice atomically with account/profile creation. Duplicate signup cannot create another receipt; cross-owner read is denied. No synthetic event, email or production signup activation.
- Unit, real MySQL owner-isolation and real-browser exercise coverage added; exact CI and normal main promotion required. Partial A006/A113/A121/A147 progress only; frozen outcomes unchanged.

## P30 candidate: measured owner-list performance

- Add one composite measurement source/time index, scoped by patient and source, with guarded migration replay; no private response caching.
- Expand the isolated CI load fixture by 240 basic patient-entered measurements and an excluded clinician-source row. New 300-GET workload checks exact first/deep metadata pagination, timestamp order, redaction and no-store; no claim of production capacity. Prior 240-GET measurements are a different workload.
- Exact CI needed; partial A160 only.

## P31 candidate: bounded account and search localization

- Hindi, Marathi and Gujarati translations cover the main global-search dialog's accessible names, categories, results status, errors with known keys, paging, and account profile form labels/help/success. Search values, provider names, user-entered text and clinical content remain untouched.
- Added actual browser localization assertions on public search and signed-in profile; the original English layout, data routes and account permissions remain unchanged. Partial A113 only; exact CI pending.

## P32 candidate: self-managed patient display name

- Owner-only patient profile accepts an optional self-managed display name and validates phone digit count, with backward-compatible old payloads, persisted transactional account/profile updates, and live auth/profile refresh. Display name is not verified identity, and phone is not OTP-verified.
- Actual MySQL test covers own update, cross-owner isolation, forbidden role, invalid payloads and old-client compatibility; localized profile controls remain covered by browser suite. Partial A032/A113 only; no real photo/clinical-data authority added.

## P33 candidate: browser fixture correction

- P30 exact CI verified 300/300 HTTP 200 load samples, concurrency six (p50 6.26 ms, p95 12.95 ms, max 40.5 ms, logout successful). Six other rebuild jobs and the MySQL integration step passed; overall candidate failed only the browser test's incorrect measurement creation endpoint.
- Browser creates the basic steps fixture through the actual health-tracking endpoint (correct unit) and checks that the exact new ID appears in the redacted owner list. No validation or business rule weakened. Exact rerun required.
