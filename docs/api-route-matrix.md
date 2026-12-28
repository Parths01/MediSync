# Implemented API route matrix and verification guide

This is the source-derived contract for isolated development/demo use, not a clinical readiness claim. Routes below are mounted in the rebuilt Express app, not the legacy server. The machine-readable [OpenAPI 3.1 definition](../rebuild/openapi.json) declares request constraints, success envelopes and error shapes, role/ownership and synthetic-only boundaries. Generated-state transitions and SQL visibility predicates still apply. Runtime tests are authoritative. Structural validation checks 382 documented method/path operations (including shared capabilities, P1–P20 extensions and two non-API SEO routes), local references, unique operation IDs, matching path parameters and JSON Schema Draft 2020-12 shapes. This does not replace full OpenAPI validator or runtime contract testing.

## Consumption

- Import `rebuild/openapi.json` in Postman (Import → File) or local Swagger Editor/UI with demo data; the spec is portable and creates no external service. Use a trusted local editor rather than uploading a medical dataset.
- Set server URL to backend port from `rebuild/.env.example` / local configuration, not the legacy server. The standard local server defaults to port 5000. The backend serves the same raw OpenAPI document at `/api-docs` and `/openapi.json`. Importing creates a contract, not working credentials.
- Use cookies from a legitimate demo login. `ms_access` is HttpOnly, rotating `ms_refresh` is needed for refresh. Swagger running on a different origin may be unable to set/send these cookies; prefer same-origin client or cookie-aware local Postman/curl. Mutations require exact configured `CLIENT_URL` Origin and JSON body where applicable. Do not disable protections to make a test pass. Enabled demo MFA accounts fail closed with HTTP 503 on login, refresh and protected session requests if MFA configuration is unavailable. MFA runs only on configured localhost/127.0.0.1 HTTP client origin and loopback backend bind in isolated demo development/test. Do not use actual patient data, external payment credentials or real provider identity.
- OPs are API-relative to `/api/v1` except health and documentation endpoints. Success: `{success:true,message,data}`; normal failure: `{success:false,message}`, validation may include issues. Downloads may return text/plain (synthetic attachment), text/calendar (local ICS), text/csv or application/pdf (private synthetic measurement exports); documentation endpoints return raw JSON; all errors remain JSON. ID strings or positive safe integers accepted as validated. Database boolean fields may arrive as 0/1; DECIMAL measurement values may be strings. Lists bounded (usually 100, 250, export 1,000); not a pagination guarantee. API responses under /api/v1, including case variants in development, set Cache-Control no-store; private exports never enter public offline caches.
- Clinical records, official prescriptions, real dispensing, emergency dispatch, insurer claims, live payments and required external integrations are not implemented as operational services. SMS and OAuth are not implemented. Local synthetic account actions use private one-time links from a local mail capture only (not actual email delivery). Optional Gemini is limited to a fixed platform-help ID selection, development only with explicit confirmation; no clinical inference or unrestricted AI. Payment training is explicitly local and simulated.

Optional scheduled in-app reminder delivery runs only in explicitly enabled development demo mode (minute ticker; at most 100 opted-in synthetic patients per scan). Tests and API manual check can invoke the same transactional due-occurrence logic. No background process in production, no external alert and no claim of an SLA. Quiet hours, snooze, logs and existing receipt suppress creation.

Optional local publication scheduler operates only when explicitly enabled in development demo (minute ticker, up to 50 due reviewed drafts per check); manual synthetic admin check also available. Private admin listing supplies exact content hash; manual publication and scheduling require matching reviewed draft hash (stale 409, absent hash on publish 400). Schedule binds exact content hash, cancels after manual edit/status or ineligible reviewer, never publishes a medical article or actual clinical advice. Support metadata queues omit identities/content; legacy support read/message/status access respects active assignment and consent. Review edits advance revision and return PENDING; reports/replies bind exact revision, and only moderated current-revision published reply may be public. No real testimonials, clinical verification or external messages.

P3 synthetic check-in is a short-lived one-time HMAC proof-of-possession only, never real arrival. Only owner may issue/revoke and scoped doctor/receptionist consume; expiry and reissue prevent replay; cancellation/reschedule/status change/deactivation revoke unconsumed token. Never log, export or include token/hash records in backup. Operational tools are scoped training metadata, not medication dispensing, specimens, staff employment, patient admission, live hospital capacity or clinical equipment readiness claims.

Non-API `GET /robots.txt` and `GET /sitemap.xml` are public mode-gated routes, no-store. Educational demo lists eight public canonical paths using configured CLIENT_URL (not Host), excluding account/dashboard/medical/private; restricted production and non-demo get robots Disallow all and sitemap 404. These are not restricted API operation additions; separate account and scheduling allowlists unchanged.

Optional isolated WS-only Socket.IO metadata signaling is separate from the 382 HTTP operations. See [demo realtime event contract](demo-realtime-api.md). Exact Origin/access-cookie and live session+thread authorization required on watch/read/typing, every poll and recipient; no message body or presence identity over socket, actual message send/read remains scoped REST. Default off, no production/WebRTC/TURN/external notifications; one thread per connection, bounded request sizes/rates. Read receipt stores only latest own message ID, no raw authentication material. Local interface preferences en/hi/mr (not translation of arbitrary content), owner-only fictional contacts and redacted summary PDF do not provide real emergency communications or official health passport.

P5 aggregate reports are bounded to an inclusive 31-day IST created-date cohort and current statuses, not historical financial or clinical data. 25 synthetic domains and support analytics, fixed zero-inclusive buckets, role/consent/assignment guards, actual new resolution timestamps only; missing legacy timestamps counted, durations null if no eligible timestamps. CSV/PDF/XLSX no-store and redacted. Fictional readiness card is local non-bearer ID/checklist, never official health ID or dispatch; training simulated payment ledger/report is not a receipt, tax invoice or real charge. Directory match deterministic exact filters on active synthetic profiles (including unverified), excludes any overlapping leave, not AI recommendation. Local VERIFIED/UNVERIFIED flags in aggregate buckets are not credential verification. Queue estimate uses real synthetic preceding same-provider/day entry count times ten illustrative minutes, not measured service time or promise. Separate Socket.IO presence signal reports only current authorized opposite-side watch boolean, no identities.

P6 personal notes are fictional self-authored administrative categories; latest canonical patient_note remains available to existing valid consent readers, never prior history. Legacy unversioned fallback rev1; amendments preserve exact original and append immutable versions, optimistic version cap 100. Doctor-author unshared educational drafts only may amend; exact current locking revision needed at sharing (concurrent stale share refused), patient only final shared version/PDF. Metadata PDF contains no patient identity, directions, prescription, diagnostic or clinical content. Synthetic insurance tracking policy dates/renewal placeholder and one-active claim scenario with role-scoped state transitions are not actual policy eligibility, claim approval, coverage or settlement. No external credentials or communications. Active REQUESTED/NEEDS_INFORMATION synthetic insurance claims block owner deactivation (409). New own export sections use existing 1000-row cap and limitedSections.

P7 hospital service flags are actual synthetic workflow permission gates (new booking/reschedule and slot visibility, new intake, new shift), not real closures; hours remain metadata, existing records unaffected. Retirement refused with planned maintenance; room session completion only after IST session end; cancellation while planned anytime. Maintenance completion is administrative metadata, never device readiness. Branch/department/staff placement and planned room/maintenance exercises are scoped to active synthetic hospital admin only, no actual staff authority or clinical OT. Lab assignment effective active same-org technician enforced on stage mutations; immutable transition metadata, no actual sample custody. Pharmacy fictional supplier and local stock receipt exercise uses explicit expiry and transaction-safe quantity bounds, no real procurement, dispensing, money or contact.

P8 synthetic security imposes five wrong password attempts in five minutes and a five-minute new-signin lock, generic 401 without revealing account status; existing sessions stay active. Valid own current-session password reauth unlocks; successful password change/recovery clear lock, recovery retains MFA and creates private alert. Alerts use coarse browser category only, no real device/location; auth state and security alert records excluded from backup. Fictional vaccination markers are administrative dates, not advice or immunization proof. Synthetic pharmacy cart/wishlist/checkout create local requests and illustrative receipts only, no payment or stock reservation; known shortage rejects all and replay preserves new cart. Lab packages are fixed synthetic catalog administrative date requests with bounded illustrative amounts and generic manual calendar import, no clinical preparation/specimens or test service. Six own export sections inherit 1000-row cap and limitedSections; no checkout key or auth lock state in export.

P9 fictional descriptive measurements have 18 distinct series/options (paired BP components), explicit sources and units; custom and trailing IST ranges with equal-duration historical comparison, weighted adherence, vaccination totals and missing observation null. Cycle marker private opt-in gate for measurement/series/goals/reminders; disable hides dashboard data and disables matching reminders, own private export still permitted. Goal/reminder immutable metric, owner-defined values only. Local measurement reminder manual due check/mark pinned to single IST clock, repeat-safe receipt and generic in-app notification. Medicine expiry metadata and disabled provenance-linked shared fictional draft import do not infer dose/frequency or issue medication instructions. Elapsed adherence denominator includes TAKEN/SKIPPED/MISSED only, excludes future even if logged. Family scope requires current explicit fictional grant and date expiration/revocation, ordinary appointment belongs to booking actor, linked history prevents deleting member; no real guardian or clinical authority. Ten own synthetic patient export sections use existing bounded 1000 rows/limitedSections; excludes delegate identity.

P10 structured nonclinical article bodies remain text or strict normalized MEDISYNC_HELP_V1 serialized JSON blocks/references, safe text rendering; exact content review hash, UTC review time and manual/scheduled method metadata, never clinical reviewer endorsement. Fictional newsletter explicit own local consent and unsubscribe, no external delivery. Service feedback fixed-choice eligible synthetic patient workflow, exact revision independent moderation for review and scoped reply, reports revision-bound, public projection excludes patient/service identity. Local synthetic operations controls optimistic revision and two job flags, not application maintenance or production configuration; run receipts actual bounded attempted check counts distinct from effects, FAILED null counts, BLOCKED zero, up to 500 finished retained. Local verified backup receipt displays only matching protected rehearsal summary, absent NOT_RECORDED (not certification or production backup). Four role-scoped owner export sections bounded by existing 1000/limitedSections.

P11 fictional provider self-profile proposed city/bio/specialty private until exact independent revision approval; approved current affiliation marker metadata is public, not real credential or review. Advanced matching filters exact type/fee/language/accessibility/qualification markers and moderated fictional rating; canonical fee/payment gate unchanged; approved synthetic consultation options enforced at ordinary booking. Calendar actual scoped IST day/week/month slots, periods, counts and trends; no patient identities or provider revenue attribution. Explicit fictional source/target plan does not reserve; patient booking revalidates active source and target, standard slot gates and conflict checks. Training invoice durable fixed minor-unit line and immutable local random scenario, explicit paid/refund simulation status, no legal invoice or actual charge. Admin report adds daily growth, overlapping fictional cohorts (do not sum), observed current DB/migration/local job state, not SLA. Hospital explicit resource allocation and bounded branch reports, appointments always unassigned, no guesses or real revenue/occupancy. Four new role-scoped own export sections: privately proposed provider presentation, coordination plans, fictional invoice exercises and immutable event metadata, existing 1000-row limit/limitedSections.

P12 advanced public synthetic search uses actual MySQL FULLTEXT and deterministic bounded public-row relevance, exact facets/sorts, no private corpus score; city-center anchors explicitly selected (no real location), null unknown distance and no invented measures. Explicit owner public recents only, no raw private search text, visibility rechecked/clear on deactivation. Public landing overview real synthetic counts and bounded public lists/feedback rating only (comment null), not genuine statistics or testimonials. Owner realtime inbox preference independent default off, metadata unread count/latest notification ID only; exclusive thread vs inbox watch, current authorization and opt-out/revocation rechecked on poll; REST authoritative. Two own export sections inherit existing cap/limitedSections.

P13 actual role dashboard redacted own/organization/consented/admin counts and role-specific navigation, owner unread/activity metadata and next own patient appointment. Local exact build emitted 391.46KB minified/101.61KB gzip demo-app chunk (P12 619.46KB minified; ~37% reduction), 21 dynamic dashboard feature entries; actual browser request-graph CI pending, no hardware/network SLA. Explicit optional exact nonclinical shared instruction copy into disabled fictional reminder, immutable provenance, generic default unchanged; no arbitrary instruction extraction or actual medicine/treatment. Synthetic administrative oversight fixed reasons, exact optimistic revision history, immutable superadmin accounts, active/linked workflow blockers; suspension revokes sessions/grants/prefs/recents, reactivation does not restore them; private unshared support history preserved, inactive target consent grants and reminder delivery blocked under account locks. Membership only existing compatible active synthetic role; no global role changes, real licensure or clinical administration. Two own export sections inherit cap/limitedSections.

P14 optional [isolated synthetic Redis/BullMQ worker](demo-queue.md) (only two existing reminder/publication jobs), disabled by default, one serial worker, UTC minute deduplication, bounded queue backlog and expiry, three attempts maximum with backoff, DB advisory lock prevents cross-process overlap; no new HTTP enqueue or production operation. Job effects retain existing transactional idempotence, counts/heartbeat actual or null, retained failed jobs bounded and lazy age pruning; no exactly-once execution or availability SLA. [Expanded original fictional fixture](expanded-demo-dataset.md) adds opt-in deterministic reference-date snapshot and actual isolated import/manifest/source/maps for 729 base +460 extension mapped rows (1,189), not physical insert count. Existing sample unchanged. Strict source validation, private atomic no-overwrite snapshot, explicit stopped API+worker exclusive TLS demo apply; exact repeat checks actual base and extra state and rejects changed content/base-only replay after expanded import. No external collection/medical data/real payment.

P15 owner fictional accessibility/address/timezone preferences persist, selected Gujarati UI labels and synchronized language selection; ten fixed city/state matching PIN-prefix training choices, no real authoritative/geocoded address. Display timezone only (IST scheduling retained). Eight actual opted-in domain transitions enqueue deduplicated local event metadata in same transaction; manual owner due check max20, quiet/maintenance/active lock, atomic generic in-app delivery/receipt, exponential backoff three attempts total, no external transport or automatic worker. Redacted admin aggregate automatic:false. Synthetic walk-in/OPD/admission/discharge metadata lifecycle requires exact revision/current scope and explicit owner confirmation before staff admission; no real bed/clinic/diagnosis/medical issue. Five own export sections inherit 1000 cap/limitedSections; no event hash, actor identities or actual medical data. Existing landing capture test now includes synthetic mobile role screenshots; source only until CI.

P16 fixed synthetic navigation help accepts one of six administrative topics, not free text; typed aliases resolve locally without transmitting raw input. Own versioned history bounded 100 and explicit delete; optional related reviewed public sources require current exact approved hash/title/category, stale or archived references excluded. References are independent, not clinical validation or actual generative AI. Booking preview is non-reserving and expires at earliest ten minutes, slot start or delegated scope expiry; confirm locks and revalidates exact snapshot, ordinary actor-owned appointment PENDING and one booked review only. Own receipts disclose no expired/revoked delegated family snapshot; fixed downloadable text contains no patient or clinical content. Existing patient list adds actor-only hasReviewReceipt, doctor list omits it. Two own export sections retain cap/limitedSections, no review UUID, free text or source hashes. Separate [local load rehearsal](demo-load-rehearsal.md) two offline tests plus CI-local actual HTTP 180 GET requests, no published performance SLA or production load.

P17 optional [local synthetic peer video rehearsal](demo-webrtc.md) adds five HTTP signaling routes. Exact current eligible fictional online appointment participant, current session and dual independent consent; patient initiator and doctor responder. Native standard UI generates moving canvas only, one video track, no audio/devices/recording/external ICE relay; server strict bounded one-video SDP/DTLS, local host ICE only, short idle/absolute expiry, 32 rooms/signals, in-memory only. Standard UI closes/stops peer on revocation, leave, error or six-second heartbeat watchdog; server cannot attest video track or forcibly disconnect arbitrary modified peer clients, mDNS may resolve LAN. No actual telemedicine, no production activation. Event local outbox adds four actual triggers (emergency exercise, waitlist status, queue status, password changed), total twelve; independent automatic owner consent (default false) and configured optional third Redis job event_delivery, cursor scans up to50 owners; current account/consent/quiet/maintenance gates, bounded20 attempts per owner with same retry/backoff and transactional generic receipt. Manual owner check remains, redacted admin status indicates configuration not worker health; see queue status separately. No external transport; no real emergency or healthcare action.

P18 actual comprehensive patient bento uses one consistent owner snapshot and five disclosed profile completion fields, true upcoming appointment, shared educational drafts/reports, descriptive non-cycle measurements and seven-day trends, pinned current due reminders and bounded elapsed adherence, vaccination markers, current family access, simulated invoice/payments, policy/claims, request statuses, unread/support/favourites and own audit metadata, emergency readiness and fixed navigation help. No clinical inference or real service/payment. Eleven own metadata lists have actual server-side total, stable pagination/sort, literal escaped title filter, domain status and paired inclusive IST dates; strict owner and no body/attachment. Provider completed-fee training attribution requires own active patient/doctor, exact approved independent profile revision and fee/current affiliation, one immutable exercise per actual completed synthetic appointment, exact replay 200, new201, changed409. Historical inactive owners counted but cannot record; real/completed fee remains null, training sum/count and unattributed count explicitly separate, no actual charges/revenue/payout. Owner doctor-only export. All ten roles' own settings and responsive navigation browser evidence source pending exact CI.

P19 owner synthetic demographic workspace deliberately accepts only fixed fictional avatar/DOB/gender/blood group/height/weight and generic allergy/condition/history labels; explicit confirmation, full replacement/null clear, owner lock and audit. Linked account verification, language/timezone/accessibility/address/contact/insurer summary reads current own existing data without exposing raw contact/address. Not a real identity or clinical history; no real profile picture upload or clinical advice. One bounded own export section. Load rehearsal extends to 240 actual GETs, dedicated 240-note owner fixture and first/deep metadata pages with exact totals/order, separate offline tests unchanged; previous P16 180-GET measured workload is historical and not directly comparable. P19 source results pending exact CI.

P20 local durable event catalogue 23 explicit synthetic kinds, adding confirmation/reschedule/cancel, appointment reminder, saved-provider availability discovery, educational prescription/lab share, pharmacy status, private message, security and support update. Existing generic baseline direct inbox notices remain when no overall event opt-in; opted-in domain changes choose sole durable event path, no duplicate direct notice. Patient appointment reminder and saved-provider subscriptions separate explicit default-off opt-ins. Confirmed next24h appointment discovery scans ≤100, enqueues ≤20 unseen exact appointment/slot/latest reschedule versions; for ≤20 saved active fictional provider subscriptions choose earliest unseen available next7d slot, never broadcast or repeatedly enqueue same source. Current exact owner consent, favorite/subscription, reservation, latest reschedule, slot, provider/hospital service gate and overlapping leave rechecked under locks before due event delivery/retry; stale CANCELLED. Existing quiet/maintenance/retry/cap/automatic worker retained. Own export adds preference flag and one subscription section; no source key/link, provider raw details or body. Successful registration remains separate non-demo auth, no fabricated synthetic registration event; existing medicine reminder has durable separate schedule receipt. No external transport, live alerts/clinical workflow.

## Verified P20 evidence

Normal main promotion of exact tested source `41173329b59148ee07801018fc796ffc05834504` to `564f8c49c26f4aa18c000400c62553043de9e9af`: [exact rebuild CI 52199802297](https://github.com/Parths01/MediSync/actions/runs/52199802297) all seven jobs green, [legacy CI 52199802366](https://github.com/Parths01/MediSync/actions/runs/52199802366) green. Actual 106/106 core MySQL/API, 93/93 regular/compiled Chromium +1/1 native Chromium (94 total), 16/16 base unit, 11/11 offline backup/Postman/load, 21/21 offline dataset, 1/1 actual Redis worker, 240/240 local HTTP200, concurrency6, p50 6.77ms/p95 17.86ms/max50.65ms and logoutOk true. These are exact isolated source tests, not independent production/clinical safety certification. Remaining original master scope is explicit in [acceptance matrix](master-acceptance-matrix.md) and [remaining completion report](remaining-completion.md).

## Restricted production profiles (separate offline contracts)

This educational/demo contract for 382 documented operations is not the restricted production allowlist. The shared capability endpoint now reports schedulingEnabled by profile. The account-only profile allows [20 method/path operations across 13 paths](production-api.md) (including HEAD); the separately opted-in scheduling coordination profile [allows 41 operations across 24 paths](scheduling-api.md) (including account routes and HEAD). These restricted profiles are account/coordination-only, never clinical or publicly deployed by this documentation. Their offline contracts remain separate. Migration 011 adds four separate coordination tables guarded by profile-specific runtime grants; no access through the default account-only profile. Separate profile source checks include 3 restricted-account API, 4 restricted-account Chromium (including new SEO nonindexing scenario), 1 restricted-scheduling API and 1 restricted-scheduling Chromium scenario, in addition to 16 current unit, 15 offline dataset validation, 106 demo API integration (37 base, 5 P1, 3 P2, 5 P3, 4 P4 including two real Socket.IO scenarios, 4 P5, 3 P6, 3 P7, 4 P8, 4 P9, 4 P10, 4 P11, 3 P12, 5 P13, 4 P15, 2 P16, 3 P17, 4 P18, 2 P19, 3 P20), 3 isolated dataset importer scenarios (16-row independent fixture, 14-row legacy projection and 1,189-row expanded fixture), 1 separate actual Redis/MySQL queue scenario, 2 sample import/API integration, 94 demo/quality Chromium scenarios (19 base, 7 P1, 3 P2, 6 P3, 4 P4, 6 P5, 3 P6, 3 P7, 4 P8, 4 P9, 4 P10, 5 P11, 4 P12, 8 P13, 4 P15, 3 P16, 1 P17, 4 P18, 1 P19, 1 P20), and 1 separate sample Chromium scenario; source declarations are not runtime pass claims. Migrations 012/013 add three tables for demo import receipts/mapping and reviewed production account provenance respectively. Both production profiles require mandatory initial password rotation; the local operator provisioning and synthetic dataset CLI tools do not add any HTTP routes. See the separate profile contracts.

## Access and payload matrix

| Method & path | Access scope | Request fields | Success | Boundary |
|---|---|---|---|---|
| GET `/health` | Public | — | 200 | Standard scope rules |
| GET `/health/ready` | Public | — | 200 | Database SELECT 1 readiness |
| POST `/api/v1/auth/register` | Public | email, password, displayName | 201 | Only patient registration; .invalid email rejected, email verification unavailable. Sets both cookies. |
| POST `/api/v1/auth/login` | Public | email, password, mfaCode | 200 | Public. Password and optional mfaCode. Invalid credentials or invalid/replayed second factor return 401; valid password with enabled MFA but missing code returns 428; enabled MFA without usable configured key returns 503 (fail closed). Sets both cookies only after complete authentication; synthetic active account lock returns generic 401 after five wrong passwords in five minutes; lock expires after five minutes. IP/global limits and account-specific 12 attempts per 5 minutes (isolated test limits differ). |
| GET `/api/v1/auth/me` | Authenticated account | — | 200 | Authenticated account. Returns own user; enabled demo MFA accounts fail closed with 503 if MFA configuration is unavailable. |
| POST `/api/v1/auth/refresh` | Refresh cookie | — | 200 | Refresh cookie. Rotates refresh secret and increments access generation in same session, invalidating previous access/refresh. Enabled demo MFA account without usable configuration returns 503 (fail closed). Sets both cookies. |
| POST `/api/v1/auth/logout` | Public | — | 200 | Revokes matching refresh session if present and clears cookies |
| GET `/api/v1/specialties` | Public | — | 200 | Standard scope rules |
| GET `/api/v1/doctors` | Public | — | 200 | Verified real or explicitly labeled demo directory; active provider only |
| GET `/api/v1/doctors/{id}/slots` | Public | — | 200 | Available future enabled slot; excludes active reservations Active provider leave overlap excluded. |
| GET `/api/v1/appointments` | Patient owner or own qualified doctor | — | 200 | Standard scope rules |
| POST `/api/v1/appointments` | Patient, owner | slotId, consultationType, reason | 201 | Same demo/non-demo cohort; real paid/online and unverified email booking gated. Conflicts and overlaps checked. Active provider leave overlap rejected (409); ordinary booking checks approved synthetic consultation options (409). |
| PATCH `/api/v1/appointments/{id}/cancel` | Patient, owner | — | 200 | Patient, owner. PENDING or CONFIRMED only; cancellation also cancels active synthetic queue entry. |
| PATCH `/api/v1/appointments/{id}/reschedule` | Patient, owner | slotId | 200 | Patient, owner. Future PENDING/CONFIRMED same provider; active synthetic queue ticket must be cancelled before rescheduling. Original unchanged on failure, new appointment status PENDING. Active leave overlap rejected (409). |
| PATCH `/api/v1/appointments/{id}/status` | Doctor, own verified or explicitly eligible demo provider | status | 200 | Doctor, own verified or explicitly eligible demo provider. Server state machine; cannot reopen terminal states. CANCELLED/NO_SHOW/COMPLETED also closes active synthetic queue entry. |
| GET `/api/v1/availability` | Doctor, own schedule | — | 200 | Standard scope rules |
| POST `/api/v1/availability` | Doctor, own verified or explicitly eligible demo provider | startsAt, endsAt | 201 | Nonoverlapping future slot Active provider leave overlap rejected (409). |
| GET `/api/v1/patients/profile` | Patient, owner | — | 200 | Standard scope rules |
| PATCH `/api/v1/patients/profile` | Patient, owner | phone, city, preferredLanguage | 200 | Standard scope rules |
| GET `/api/v1/health-tracking` | Patient, owner | — | 200 | Standard scope rules |
| POST `/api/v1/health-tracking` | Patient, owner | metric, value, unit, measuredAt | 201 | Patient-entered input, not diagnosis. Unit and numeric bounds validated per metric; no future timestamps. |
| GET `/api/v1/reminders` | Patient, owner | — | 200 | Today status uses IST |
| POST `/api/v1/reminders` | Patient, owner | medicineName, doseText, instructions, reminderTime, startDate, endDate | 201 | In-app tracking only; no medication recommendation. |
| PATCH `/api/v1/reminders/{id}` | Patient, owner | enabled | 200 | Standard scope rules |
| POST `/api/v1/reminders/{id}/log` | Patient, owner | date, status | 200 | Date must be within scheduled days and not future IST |
| GET `/api/v1/medical-records` | Patient own notes or doctor with current matching consent and verification | — | 200 | patientId required for doctor, ignored for patient; access audited |
| POST `/api/v1/medical-records` | Patient, owner | title, category, content | 201 | Personal note only |
| GET `/api/v1/consents` | Patient, owner | — | 200 | Standard scope rules |
| POST `/api/v1/consents` | Patient, owner | doctorId, scope, expiresAt | 201 | Same cohort, eligible provider, future expiry within 30 days; prescriptions scope does not enable live prescribing |
| PATCH `/api/v1/consents/{id}/revoke` | Patient, owner | — | 200 | Standard scope rules |
| GET `/api/v1/notifications` | Authenticated account | — | 200 | Saved unreadOnly and pageSize filter; newest first |
| PATCH `/api/v1/notifications/{id}/read` | Authenticated account | — | 200 | Standard scope rules |
| GET `/api/v1/support` | Authenticated account | — | 200 | Standard scope rules |
| POST `/api/v1/support` | Authenticated account | subject, message, shareWithSupport | 201 | Staff sharing only for demo accounts; default private |
| GET `/api/v1/pharmacies` | Public | — | 200 | Verified real or explicitly marked demo labels; no fulfillment |
| GET `/api/v1/laboratories` | Public | — | 200 | Verified real or explicitly marked demo labels; no fulfillment |
| GET `/api/v1/hospitals` | Public | — | 200 | Verified real or explicitly marked demo labels; no fulfillment |
| GET `/api/v1/insurers` | Public | — | 200 | Verified real or explicitly marked demo labels; no fulfillment |
| GET `/api/v1/medicines` | Public | — | 200 | Synthetic catalog, empty if demo disabled |
| GET `/api/v1/lab-tests` | Public | — | 200 | Synthetic catalog, empty if demo disabled |
| GET `/api/v1/orders` | Demo owning patient or organization-scoped pharmacist | — | 200 | Standard scope rules |
| POST `/api/v1/orders` | Demo patient, owner | pharmacyId, medicineId, quantity | 201 | Only synthetic nonprescription item; no purchase/dispensing |
| PATCH `/api/v1/orders/{id}/status` | Demo owning patient or organization-scoped pharmacist | status | 200 | Patient REQUESTED→CANCELLED, scoped reviewer REQUESTED→REVIEWED/DECLINED only |
| GET `/api/v1/lab-bookings` | Demo owning patient or organization-scoped lab_technician | — | 200 | Standard scope rules |
| POST `/api/v1/lab-bookings` | Demo patient, owner | labId, testId, requestedDate | 201 | Date in next 90 days IST; no real clinical test or fee |
| PATCH `/api/v1/lab-bookings/{id}/status` | Demo owning patient or organization-scoped lab_technician | status | 200 | Patient REQUESTED→CANCELLED, scoped reviewer REQUESTED→REVIEWED/DECLINED only |
| GET `/api/v1/insurance` | Demo owning patient or organization-scoped insurance_manager | — | 200 | Standard scope rules |
| POST `/api/v1/insurance` | Demo patient, owner | insurerId, providerName, policyReference, description | 201 | Exactly one synthetic insurer by name/optional id; no coverage, authorization, claim or financial effect |
| PATCH `/api/v1/insurance/{id}/status` | Demo owning patient or organization-scoped insurance_manager | status | 200 | Patient REQUESTED→CANCELLED, scoped reviewer REQUESTED→REVIEWED/DECLINED only |
| GET `/api/v1/organizations/applications` | Demo patient owner or demo super_admin | — | 200 | Standard scope rules |
| POST `/api/v1/organizations/applications` | Demo patient, owner | name, type, city, requestedRole, documentsNote | 201 | Organization type must match role; no actual verification, privilege or membership |
| PATCH `/api/v1/organizations/applications/{id}/status` | Demo super_admin | status | 200 | REQUESTED→REVIEWED/DECLINED only; no role assignment |
| GET `/api/v1/workspace` | Authenticated account | — | 200 | Own memberships and scope-safe live DB totals |
| GET `/api/v1/family` | Demo patient, owner | — | 200 | Standard scope rules |
| POST `/api/v1/family` | Demo patient, owner | name, relationship, ageBand | 201 | Fictional profile only, no guardian/dependent clinical access |
| PATCH `/api/v1/family/{id}` | Demo patient, owner | name, relationship, ageBand | 200 | Standard scope rules |
| DELETE `/api/v1/family/{id}` | Demo patient, owner | — | 200 | Standard scope rules  Linked schedule grant/booking/marker history prevents deletion (409). |
| GET `/api/v1/health-passport` | Demo patient, owner | — | 200 | Metadata only; never returns token hash/plaintext |
| POST `/api/v1/health-passport` | Demo patient, owner | label, expiresMinutes | 201 | Opaque bearer returned once. Keep private; never identity or PHI. |
| GET `/api/v1/health-passport/share` | Bearer opaque demo token | — | 200 | No cookie required; expired/revoked/invalid/inactive owner token returns 404; use no-store, no-referrer. No token query parameter. |
| PATCH `/api/v1/health-passport/{id}/revoke` | Demo patient, owner | — | 200 | Standard scope rules |
| GET `/api/v1/hospital-beds` | Public | — | 200 | Demo availability only (empty if demo disabled) |
| GET `/api/v1/hospital-intake` | Demo patient owner or organization-scoped hospital_admin/receptionist | — | 200 | Standard scope rules |
| POST `/api/v1/hospital-intake` | Demo patient, owner | hospitalId, bedId, requestedDate, notes | 201 | Date within 90 days IST, synthetic request only, no admission |
| PATCH `/api/v1/hospital-intake/{id}/status` | Demo patient owner or organization-scoped hospital_admin/receptionist | status | 200 | Patient cancel REQUESTED; reviewer reserve/decline REQUESTED or release RESERVED. Unique active bed reservation, no clinical admission. |
| GET `/api/v1/users/me/export` | Authenticated account | — | 200 | Bounded own-account snapshot only, new own goals, refill/snooze and delivery preferences/receipts, notification category, own article library/reports/authored provider replies/support metadata (no staff identity), review revision; no credential hashes, tokens or other patients' records. Own actor stock movement/sample-event metadata and own staff shift assignments, own synthetic thread receipt metadata, interface language and fictional contact prefs; check-in tokens/hashes/security records excluded. No-store; each section limited to 1000 with limitedSections. |
| POST `/api/v1/users/me/deactivate` | Patient, owner | password, confirm | 200 | Patient, owner. Resolve active requests first; disable, revoke sessions, consents, passport shares and unconsumed account-action tokens, cancel active synthetic waitlist/queue entries; records retained. |
| GET `/api/v1/appointment-messages/{appointmentId}` | Demo owning patient or owning doctor | — | 200 | Latest 250 in chronological order; audited, synthetic |
| POST `/api/v1/appointment-messages/{appointmentId}` | Demo owning patient or owning doctor | message | 201 | Chat open in PENDING, CONFIRMED, CHECKED_IN, IN_PROGRESS, COMPLETED only |
| GET `/api/v1/consultation-notes/{appointmentId}` | Demo owning patient or owning doctor | — | 200 | Patient sees shared only, doctor authored records only |
| POST `/api/v1/consultation-notes/{appointmentId}` | Demo owning doctor, author | title, summary | 201 | IN_PROGRESS or COMPLETED only; synthetic draft, not clinical recommendation or prescription |
| PATCH `/api/v1/consultation-notes/{appointmentId}/{id}/share` | Demo owning doctor, author | expectedRevision (optional only at revision 1) | 200 | Author shares DRAFT only; synthetic, no clinical effect |
| GET `/api/v1/prescription-drafts/{appointmentId}` | Demo owning patient or owning doctor | — | 200 | Patient sees shared only, doctor authored records only |
| POST `/api/v1/prescription-drafts/{appointmentId}` | Demo owning doctor, author | label, demoItem, instructions | 201 | IN_PROGRESS or COMPLETED only; synthetic draft, not clinical recommendation or prescription |
| PATCH `/api/v1/prescription-drafts/{appointmentId}/{id}/share` | Demo owning doctor, author | expectedRevision (optional only at revision 1) | 200 | Author shares DRAFT only; synthetic, no clinical effect |
| GET `/api/v1/lab-bookings/{id}/report` | Demo patient owner or organization-scoped lab technician | — | 200 | Patient shared only, scoped tech authored drafts and shared only |
| POST `/api/v1/lab-bookings/{id}/report` | Demo lab technician, scoped | title, summary | 201 | REVIEWED request only; synthetic metadata, not clinical result |
| PATCH `/api/v1/lab-bookings/{id}/report/{reportId}/share` | Demo lab technician, scoped author | — | 200 | DRAFT→SHARED and REVIEWED request only |
| GET `/api/v1/support/demo-queue` | Demo support executive, opted-in active demo owner | — | 200 | Only opted-in active demo owners, queue read audited |
| PATCH `/api/v1/support/{id}/status` | Demo support executive, opted-in active demo owner | status | 200 | OPEN→IN_PROGRESS→RESOLVED |
| PATCH `/api/v1/support/{id}/revoke-share` | Demo account, ticket owner | — | 200 | Staff access revoked; prior messages retained |
| GET `/api/v1/support/{id}/messages` | Ticket owner or opted-in demo support executive | — | 200 | Latest 250 chronological, audited |
| POST `/api/v1/support/{id}/messages` | Ticket owner or opted-in demo support executive | message | 201 | Resolved ticket is read-only |
| GET `/api/v1/medical-records/{id}/attachments` | Demo patient, owner | — | 200 | Personal note owner only |
| POST `/api/v1/medical-records/{id}/attachments` | Demo patient, owner | fileName, content | 201 | Text-only, 1–8192 UTF-8 bytes, safe filename; no real clinical documents |
| GET `/api/v1/medical-records/{recordId}/attachments/{id}/download` | Demo patient, owner | — | 200 | SHA-256 checked owner-only synthetic text/plain attachment |
| GET `/api/v1/articles` | Public | — | 200 | Only published synthetic platform-help text |
| GET `/api/v1/articles/{id}` | Public | — | 200 | Standard scope rules |
| GET `/api/v1/admin/articles` | Demo super_admin | — | 200 | Audit queue read |
| POST `/api/v1/admin/articles` | Demo super_admin | title, summary, body, category | 201 | Nonclinical user-authored demo draft, no generated medical article |
| PATCH `/api/v1/admin/articles/{id}` | Demo super_admin | title, summary, body, category | 200 | DRAFT only |
| PATCH `/api/v1/admin/articles/{id}/status` | Demo super_admin | status, expectedContentHash (required to publish) | 200 | DRAFT→PUBLISHED/ARCHIVED; PUBLISHED→ARCHIVED |
| GET `/api/v1/reviews` | Public | — | 200 | Published moderated eligible synthetic reviews. Account/appointment IDs omitted; commenter free text may identify them; not genuine testimonials. |
| GET `/api/v1/reviews/summary` | Public | — | 200 | Actual published synthetic aggregate rounded to 2 decimals, null if none |
| GET `/api/v1/reviews/mine` | Demo patient, owner | — | 200 | Standard scope rules |
| POST `/api/v1/reviews` | Demo patient, owner | appointmentId, rating, comment | 201 | Own completed synthetic appointment, unique review per appointment, PENDING moderation |
| PATCH `/api/v1/reviews/{id}/withdraw` | Demo patient, owner | — | 200 | PENDING or PUBLISHED→WITHDRAWN |
| GET `/api/v1/admin/reviews` | Demo super_admin | — | 200 | Moderation queue audited |
| PATCH `/api/v1/admin/reviews/{id}/status` | Demo super_admin | status | 200 | Eligible PENDING→PUBLISHED/REJECTED |
| GET `/api/v1/emergency/info` | Public | — | 200 | Official India emergency resource; app DOES NOT dispatch |
| GET `/api/v1/emergency/training-centers` | Public | — | 200 | Synthetic only |
| GET `/api/v1/emergency/exercises` | Demo patient owner or organization-scoped ambulance_operator | — | 200 | Standard scope rules |
| POST `/api/v1/emergency/exercises` | Demo patient, owner | organizationId, scenario, trainingOnly | 201 | Fixed-choice training log only; NO alert, location, response or dispatch |
| PATCH `/api/v1/emergency/exercises/{id}/status` | Demo owning patient or scoped ambulance_operator | status | 200 | RECORDED→CANCELLED owner, RECORDED→REVIEWED trainer; no dispatch |
| GET `/api/v1/auth/sessions` | Authenticated account, self only | — | 200 | Active and recently created sessions, limit 100; device label is coarse browser category, no raw UA/IP/token/hash. |
| GET `/api/v1/auth/login-history` | Authenticated account, self only | — | 200 | Latest 100 self security events, no raw UA/IP or password. |
| PATCH `/api/v1/auth/sessions/{id}/revoke` | Authenticated account, self only | — | 200 | Own active other session only; current session uses logout; revocation audited. |
| POST `/api/v1/auth/logout-all` | Authenticated account, self only | password | 200 | Password reauthentication; revokes all sessions, clears both cookies. |
| POST `/api/v1/auth/password/change` | Authenticated account, self only | currentPassword, newPassword | 200 | Authenticated account, self only. Current password required; new password differs; all sessions and outstanding password-recovery tokens revoked, clears both cookies. |
| GET `/api/v1/favorites` | Patient owner | — | 200 | Only currently visible same-cohort doctors and hospitals, capped 200. |
| POST `/api/v1/favorites` | Patient owner | entityType, entityId | 200 | Idempotent save of visible same-cohort provider; no booking. |
| DELETE `/api/v1/favorites/{entityType}/{entityId}` | Patient owner | — | 200 | Idempotent owner removal. |
| GET `/api/v1/health-tracking/trends` | Patient owner | — | 200 | Daily IST aggregate of patient-entered matching metric/unit; no diagnostic inference. |
| GET `/api-docs` | Public | — | 200 | Machine-readable local documentation |
| GET `/openapi.json` | Public | — | 200 | Machine-readable local documentation |
| GET `/api/v1/appointment-waitlist` | Demo owning patient or owning doctor or same-hospital member hospital_admin/receptionist | — | 200 | Only active synthetic patient and provider; owner/provider/org scope, latest 100; no automated booking. |
| POST `/api/v1/appointment-waitlist` | Demo owning patient | doctorId, requestedDate | 201 | Synthetic provider only; requestedDate today through 90 days IST, unique active request per patient/provider/date; no reservation. |
| PATCH `/api/v1/appointment-waitlist/{id}/status` | Demo owning patient or owning doctor or same-hospital member hospital_admin/receptionist | status | 200 | Patient WAITING/REVIEWED → CANCELLED; scoped staff WAITING → REVIEWED/DECLINED; REVIEWED cannot be past date. No appointment reserved. |
| GET `/api/v1/appointment-queue` | Demo owning patient or owning doctor or same-hospital member hospital_admin/receptionist | — | 200 | Active synthetic participants, scope-filtered; ascending created_at then id, limit 100. No clinical status or care guarantee. |
| POST `/api/v1/appointment-queue` | Demo owning patient | appointmentId | 201 | Demo owning patient. Own synthetic CONFIRMED/CHECKED_IN appointment only; one active queue entry per appointment. Rejoin after CANCELLED allowed if still eligible; no rejoin after COMPLETED. No change to booking or care guarantee. |
| PATCH `/api/v1/appointment-queue/{id}/status` | Demo owning patient or owning doctor or same-hospital member hospital_admin/receptionist | status | 200 | Patient WAITING → CANCELLED; staff WAITING → CALLED/CANCELLED, CALLED → COMPLETED/CANCELLED. CALLED requires appointment still CONFIRMED/CHECKED_IN/IN_PROGRESS. No clinical appointment status changes. |
| GET `/api/v1/notifications/preferences` | Authenticated account, self only | — | 200 | Own in-app display defaults unreadOnly false, pageSize 100; no external notification service. |
| PATCH `/api/v1/notifications/preferences` | Authenticated account, self only | unreadOnly, pageSize | 200 | Persist own in-app filtering and page size; no email, SMS or push settings. |
| PATCH `/api/v1/notifications/read-all` | Authenticated account, self only |  | 200 | Idempotently marks all own unread in-app notifications read; empty JSON object or no body accepted. |
| GET `/api/v1/admin/audit/summary` | Demo super_admin | — | 200 | Aggregate-only synthetic actor audit counts grouped by resource/action (top 500), IST days and login event; no raw audit records, actor IDs, health data, or real account events. |
| GET `/api/v1/integrations/status` | Authenticated account | — | 200 | Returns only boolean provider configuration/enablement/availability and notices; no secret values, provider call, or actual payment. |
| POST `/api/v1/integrations/ai/help-preview` | Demo super_admin only in explicitly enabled development environment | topic, confirmProviderRequest | 200 | Optional quota-consuming Gemini request of fixed nonclinical help topic, requires explicit confirmProviderRequest=true, three previews per minute per account. Sends only fixed allowlisted prompt (no free text/account/record/symptoms), accepts only exact selected help ID and renders reviewed local help copy. Disabled in CI/test or unavailable returns 503; provider failure/unapproved response 502. No diagnosis or medical advice. |
| GET `/api/v1/integrations/payments/demo` | Demo patient owner | — | 200 | Latest 100 owner-only randomized local training records; fixed fictitious INR 10000 paise, no financial effect. |
| POST `/api/v1/integrations/payments/demo` | Demo patient owner | confirmDemo | 201 | Requires explicit confirmDemo=true; generates synthetic random status and reference, fixed fictitious INR 10000 paise. No card collection, real gateway, settlement, actual charge, or appointment/order fulfillment. |
| GET `/api/v1/auth/action-status` | Public | — | 200 | Reports local sandbox availability/mode only, not account or provider credentials. |
| POST `/api/v1/auth/email-verification/request` | Authenticated synthetic own account |  | 202 | Active demo.invalid recipient only, local sandbox capture only, no real email. Revokes prior outstanding verification token, 20-minute single-use link. Already verified returns 409; capture absent/failure 503. Empty object or absent body. |
| POST `/api/v1/auth/email-verification/confirm` | Public one-time token holder | token | 200 | Consumes valid purpose-bound nonexpired token and sets synthetic verification timestamp. Invalid/used/revoked/expired or inactive account returns 400; disabled sandbox 503. Token provided in body only. |
| POST `/api/v1/auth/password-recovery/request` | Public | email | 202 | Public. Generic 202 irrespective of eligibility or delivery; only active synthetic demo.invalid accounts can receive local 20-minute link, never account existence. Same-account reissue suppressed while an eligible unconsumed token issued in the last minute remains valid. Disabled sandbox 503. No actual mail. |
| POST `/api/v1/auth/password-recovery/confirm` | Public one-time token holder | token, newPassword | 200 | Public one-time token holder. Consumes valid purpose-bound one-time token, updates password, revokes all sessions and clears both cookies. Invalid/used/revoked/expired or inactive account 400; disabled sandbox 503. No real account reset. Existing MFA remains enabled; recovery does not bypass the second factor. |
| GET `/api/v1/appointments/{id}/calendar.ics` | Owning patient or owning eligible doctor | — | 200 | Owning patient or owning eligible doctor. Active PENDING/CONFIRMED/CHECKED_IN/IN_PROGRESS and slot ends after UTC now, active matching cohort/eligible provider. Private local ICS text/calendar attachment: no names, reason, location or clinical content; 32-hex HMAC-derived opaque UID with local invalid domain and UTC times, tentative pending otherwise confirmed. Manual import only, no external calendar sync. |
| GET `/api/v1/availability/leave` | Demo active own doctor | — | 200 | Own synthetic leave metadata only, bounded to 100. |
| POST `/api/v1/availability/leave` | Demo active own doctor | startDate, endDate | 201 | Inclusive IST start/end days, today through 90 days, length up to 30 days. Overlapping active leave or active appointment conflict rejected; no appointment changed. Blocks covered availability/booking/rescheduling. |
| PATCH `/api/v1/availability/leave/{id}/cancel` | Demo active own doctor |  | 200 | Only own ACTIVE synthetic leave; idempotence not implied (missing/cancelled 404). Eligible unreserved slots available again. Empty JSON object or no body. |
| GET `/api/v1/auth/mfa/status` | Authenticated account | — | 200 | Only own availability/enabled/pending flag and count of unused backup codes, never URI, secret, hashes or code values. |
| POST `/api/v1/auth/mfa/enroll` | Authenticated active own synthetic account with MFA enabled in isolated configuration | password | 200 | Authenticated active own synthetic account with MFA enabled in isolated configuration. Current password required, PENDING 10-minute one-time enrollment; AES-GCM encrypted secret, no stored raw secret, replace pending enrollment but reject already enabled (409). URI stays private; local authenticator/QR only. Per-account MFA action throttle. Locks active account and rechecks current session generation; enrollment audited. |
| POST `/api/v1/auth/mfa/enable` | Authenticated active own synthetic account with MFA enabled in isolated configuration | code | 200 | Authenticated active own synthetic account with MFA enabled in isolated configuration. Pending unexpired enrollment only; verifies current TOTP and records accepted monotonic time step, generates eight private backup codes once, persists only keyed digests, clears all sessions/cookies and requires new login. Wrong or replayed code 401; no valid pending enrollment 409. Current session generation rechecked. |
| POST `/api/v1/auth/mfa/cancel` | Authenticated active own synthetic account with MFA enabled in isolated configuration |  | 200 | Authenticated active own synthetic account with MFA enabled in isolated configuration. Deletes own pending enrollment only. If absent or enabled returns 404. Empty JSON object or no body. Locks active account and rechecks current session generation; cancellation audited. |
| POST `/api/v1/auth/mfa/disable` | Authenticated active own synthetic account with MFA enabled in isolated configuration | password, code | 200 | Authenticated active own synthetic account with MFA enabled in isolated configuration. Enabled MFA requires current password and fresh valid authenticator or unused backup code; remove credential and backups, revoke all sessions, clear cookies. Already disabled 409. No real external account service. Current session generation rechecked. |
| GET `/api/v1/system/capabilities` | Public | — | 200 | Runtime feature availability; development or educational_demo, no clinical, production or scheduling mode enabled. Restricted profiles have separate offline contracts. |
| GET `/api/v1/health-tracking/goals` | Synthetic patient owner | — | 200 | Own synthetic demo patient only; unavailable in restricted production. Latest own patient-entered value during each goal interval; targetMet null until sample or track_only; up to 100 goals. No medical advice. |
| POST `/api/v1/health-tracking/goals` | Synthetic patient owner | metric, target, unit, direction, startDate, endDate | 201 | Own synthetic demo patient only; unavailable in restricted production. Matching metric/unit and server numeric bounds (not clinical thresholds); self-entered target only, dates within supported one-year bounds, max 366 days. Active overlapping same-metric goals refused and 20-active-goal cap. |
| PATCH `/api/v1/health-tracking/goals/{id}` | Synthetic patient owner | action; edit includes complete goal | 200 | Own synthetic demo patient only; unavailable in restricted production. Archive active goal or edit its complete target data; archived is read-only; owner and same-metric overlap guard. Matching metric/unit and server numeric bounds (not clinical thresholds); self-entered target only, dates within supported one-year bounds, max 366 days. Active overlapping same-metric goals refused and 20-active-goal cap. |
| GET `/api/v1/health-tracking/report` | Synthetic patient owner | from, to, metric (optional) | 200 | Own synthetic demo patient only; unavailable in restricted production. Inclusive IST dates, maximum 366 days and no future end date; patient-entered values only, 1000-row cap (413 if exceeded), timestamps UTC, no clinical report or advice. |
| GET `/api/v1/health-tracking/export.csv` | Synthetic patient owner | from, to, metric (optional) | 200 | Own synthetic demo patient only; unavailable in restricted production. Inclusive IST dates, maximum 366 days and no future end date; patient-entered values only, 1000-row cap (413 if exceeded), timestamps UTC, no clinical report or advice. Private no-store attachment; no names or identifiers included, only synthetic measurements. |
| GET `/api/v1/health-tracking/export.pdf` | Synthetic patient owner | from, to, metric (optional) | 200 | Own synthetic demo patient only; unavailable in restricted production. Inclusive IST dates, maximum 366 days and no future end date; patient-entered values only, 1000-row cap (413 if exceeded), timestamps UTC, no clinical report or advice. Private no-store attachment; no names or identifiers included, only synthetic measurements. |
| GET `/api/v1/reminders/adherence` | Synthetic patient owner | from, to | 200 | Own synthetic demo patient only; unavailable in restricted production. Up to 31 IST days ending today or earlier, max 100 reminder definitions (413 if exceeded); logs override snooze, past unlogged days MISSED, today DUE/UPCOMING/SNOOZED. Current configuration and logs, not clinical adherence verification. |
| POST `/api/v1/reminders/{id}/snooze` | Synthetic patient owner | date, timespanMinutes | 200 | Own synthetic demo patient only; unavailable in restricted production. Enabled own scheduled due occurrence today only; no existing log; snooze 5/10/15/30/60 minutes and cannot span IST midnight. In-app metadata; no SMS, external delivery or missed-dose instruction. |
| PATCH `/api/v1/reminders/{id}/refill` | Synthetic patient owner | refillDueDate | 200 | Own synthetic demo patient only; unavailable in restricted production. Own self-entered optional refill date within past 366 or next 730 days. Null clears date; no order or prescription. |
| GET `/api/v1/search` | Public | q; category, page, limit optional | 200 | Literal escaped substring search with category filter, bounded pagination, title/category/id sorting, hasMore (not total). Verified non-demo directory or explicitly labeled demo results when enabled; synthetic catalog and published help only; no private records. |
| GET `/api/v1/search/private` | Synthetic patient owner | q; category, page, limit optional | 200 | Own synthetic demo patient only; unavailable in restricted production. Literal escaped substring search with category filter, bounded pagination, title/category/id sorting, hasMore (not total). Own appointment provider/status, record title, reminder name and support subject metadata only; no cross-patient results or note bodies. |
| GET `/api/v1/notifications/delivery-preferences` | Synthetic patient owner | — | 200 | Own synthetic demo patient only; unavailable in restricted production. Opt-in local in-app reminder creation defaults false with null quiet hours; both distinct HH:mm IST boundaries or both null, including overnight ranges. No external delivery. |
| PATCH `/api/v1/notifications/delivery-preferences` | Synthetic patient owner | reminderDelivery, quietStart, quietEnd | 200 | Own synthetic demo patient only; unavailable in restricted production. Opt-in local in-app reminder creation defaults false with null quiet hours; both distinct HH:mm IST boundaries or both null, including overnight ranges. No external delivery. |
| POST `/api/v1/notifications/check-reminders` | Synthetic patient owner | Empty object or absent | 200 | Own synthetic demo patient only; unavailable in restricted production. Explicit current-day local in-app check only; enabled opt-in, due unlogged and unsnoozed occurrence outside quiet hours. Transactional idempotent receipt: at most one event per reminder/date; max 100 per check. Persisted local pause/feature gate blocks creation. Generic notification, no external alerts. |
| GET `/api/v1/notifications/inbox` | Synthetic account owner | category, page, limit, unreadOnly optional | 200 | Own synthetic authenticated account only. Existing untyped events general; generated local reminder events reminder. Category and unread filters, bounded newest-first pagination. No external delivery. |
| GET `/api/v1/support-workflow/queue` | Demo support executive | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Shared active-owner metadata only; up to 100; assignment relative to viewer, no body, subject, owner or worker identity. Audited. |
| GET `/api/v1/support-workflow/{id}` | Shared ticket owner or eligible demo support worker | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own shared ticket or worker unassigned/assigned-to-self; unauthorized 404, metadata only; audited. |
| PATCH `/api/v1/support-workflow/{id}` | Demo support executive | action; priority or escalation where required | 200 | Synthetic demo only; unavailable in either restricted production profile. Consent and active owner checked within row lock; claim only unassigned unresolved other-owned ticket. Subsequent actions own assignment only; resolved ticket permits release only. Audit and updated metadata, no external communications. |
| GET `/api/v1/admin/operations/support` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Redacted shared active-ticket metadata with assigned worker ID and active demo support workers (up to 100 each). No owner identity or ticket content. Audited. |
| PATCH `/api/v1/admin/operations/support/{id}/assignment` | Demo super_admin | workerId | 200 | Synthetic demo only; unavailable in either restricted production profile. Active synthetic support worker or null; cannot assign ticket to its owner or resolved ticket (null releases); shared scope only; audited. |
| GET `/api/v1/admin/operations/summary` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Authorized synthetic database counts and latest 50 import receipts with mapped row counts and entity-type counts (up to 50 groups each); no source IDs, checksums, users, raw records or clinical claims. Audited. |
| GET `/api/v1/article-library` | Demo account owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own explicit bookmarks/read-history of published synthetic platform-help articles; max 100; no clinical advice. |
| PATCH `/api/v1/article-library/{id}` | Demo account owner | action | 200 | Synthetic demo only; unavailable in either restricted production profile. Bookmark/mark_read requires published synthetic article; max 500 stored entries per account. Unbookmark/clear_history are idempotent owner-only cleanup even if unpublished; delete empty entries. |
| GET `/api/v1/admin/article-schedules` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Latest 100 reviewed synthetic platform-help publication schedule records; audited, no approval hash or identity exposed. |
| POST `/api/v1/admin/article-schedules/publish-due` | Demo super_admin | confirmedPlatformOnly:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit nonclinical confirmation; process up to 50 due schedules. Active demo reviewer and matching exact draft/hash required; invalid schedule cancelled, repeated checks no-op. Persisted gate/pause/busy run returns explicit blocked message and zero counts; failed run 503. Scheduled review metadata binds actual approval time. No external service. |
| POST `/api/v1/admin/article-schedules/{articleId}` | Demo super_admin | scheduledAt, expectedContentHash, confirmedPlatformOnly:true | 201 | Synthetic demo only; unavailable in either restricted production profile. Draft only; explicit reviewed platform-only confirmation and future UTC Z timestamp within 30 days. Existing scheduled revision must cancel before reschedule. Expected content hash must match private admin listing (409 stale); approval hash and approver recorded internally, not public until due check. |
| PATCH `/api/v1/admin/article-schedules/{articleId}/cancel` | Demo super_admin | Empty object or absent | 200 | Synthetic demo only; unavailable in either restricted production profile. Cancel active reviewed scheduled publication; 409 if no active schedule; not deleting draft. |
| PATCH `/api/v1/review-tools/{id}/edit` | Demo patient owner | revision, rating, comment | 200 | Synthetic demo only; unavailable in either restricted production profile. Own eligible synthetic feedback for completed appointment and active demo participants. Match exact revision, increment up to 1000; PENDING/PUBLISHED/REJECTED only, reset PENDING. Old replies unavailable publicly. |
| POST `/api/v1/review-tools/{id}/report` | Demo account owner | revision, reason | 201 | Synthetic demo only; unavailable in either restricted production profile. Published eligible current revision only, not own review; 20 reports per reporter/24h maximum, one per review/revision/reporting account. Private fixed reason; no genuine medical review claim. |
| GET `/api/v1/review-tools/provider` | Demo owning doctor | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own eligible published review with current revision and own reply metadata; up to 100, no patient identity; replyVersion 0 if absent. |
| POST `/api/v1/review-tools/{id}/reply` | Demo owning doctor | revision, expectedReplyVersion, replyText, confirmedPlatformOnly:true | 201 | Synthetic demo only; unavailable in either restricted production profile. Own published eligible review, exact current review revision and expected reply version (0 if new); up to 1000. Explicit platform-only confirmation, reply private PENDING until independent moderation. |
| GET `/api/v1/review-tools/admin/reports` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Private synthetic review reports (up to 100), open first, revision/current revision metadata, no reporter identity. Audited. |
| PATCH `/api/v1/review-tools/admin/reports/{id}` | Demo super_admin | action | 200 | Synthetic demo only; unavailable in either restricted production profile. Resolve open report: dismiss, or hide current published revision only (otherwise obsolete, including ineligible review). Stale report cannot hide edited review; audited. |
| GET `/api/v1/review-tools/admin/replies` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Review current-revision replies for eligible published synthetic feedback, pending first, max 100; no author identity. Audited. |
| PATCH `/api/v1/review-tools/admin/replies/{reviewId}` | Demo super_admin | revision, replyVersion, status, confirmedPlatformOnly:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact eligible current review/reply version, PENDING only. Explicit platform-only confirmation, publish or reject; public reply only when both current review and reply published. Audited. |
| GET `/api/v1/provider-calendar` | Demo owning doctor | from, to | 200 | Synthetic demo only; unavailable in either restricted production profile. Inclusive IST date range of 1–31 days, start-date inclusion of own slots with UTC timestamps; >2000 slots returns 409. Own active leave dates only; active demo patient appointment status/type but no name, reason or identifiers. Audited. |
| PATCH `/api/v1/provider-calendar/slots/{id}` | Demo owning doctor | enabled | 200 | Synthetic demo only; unavailable in either restricted production profile. Own slot only. Active booking prevents disable; enable requires future start and no overlapping active demo leave. No booking mutation. Audited. |
| POST `/api/v1/demo-checkin/appointments/{id}/token` | Demo patient owner | confirmedDemo:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Own CONFIRMED enabled-slot synthetic appointment. Same IST date and from 30 minutes before start until slot ends. Expiry earliest of 10 minutes, slot end or IST midnight. Reissue invalidates prior; token only returned once, HMAC digest stored. Private no-store response. No arrival or clinical care implied. |
| PATCH `/api/v1/demo-checkin/appointments/{id}/revoke` | Demo patient owner | Empty object | 200 | Synthetic demo only; unavailable in either restricted production profile. Own appointment scope; revoke unconsumed token idempotently, no token in response. Strict empty object. |
| POST `/api/v1/demo-checkin/consume` | Demo owning doctor or member receptionist | token, confirmedDemo:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit synthetic confirmation, own provider or same synthetic hospital receptionist membership. Transactionally validates active confirmed appointment, current slot, digest, window, expiry, not revoked/not consumed. Single use, state becomes CHECKED_IN; invalid/foreign token 404 or state conflict 409. No arrival or care implied. No-store. |
| GET `/api/v1/operational-tools/pharmacy` | Demo pharmacist (own org) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Actual member synthetic pharmacy metadata: organizations max100, nonprescription demo catalog and batch balance max200 each. No real inventory, order or dispensing. |
| POST `/api/v1/operational-tools/pharmacy/batches` | Demo pharmacist (own org) | organizationId, medicineId, batchLabel, quantity, expiryDate | 201 | Synthetic demo only; unavailable in either restricted production profile. Member synthetic pharmacy and matching nonprescription demo catalog item; unique batch label, quantity 0–10000, optional expiry date within today through two years IST. Initial positive stock records training ADD movement; no actual stock. |
| PATCH `/api/v1/operational-tools/pharmacy/batches/{id}/stock` | Demo pharmacist (own org) | action, quantity, reason | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped batch row lock, add/remove 1–1000, bounded resulting balance 0–10000 and training reason. Append movement and audit; no fulfillment, dispensing or clinical product. |
| GET `/api/v1/operational-tools/pharmacy/batches/{id}/movements` | Demo pharmacist (own org) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped synthetic batch history newest first max100; quantity/balance/reason/time, no actor identifier. |
| GET `/api/v1/operational-tools/laboratory` | Demo lab technician (own org) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Member synthetic laboratory, active demo patient request in REVIEWED status with synthetic catalog test. Up to 100, stage/reference nullable until registered; no patient name, sample, test result or actual diagnostic service. |
| POST `/api/v1/operational-tools/laboratory/{requestId}/start` | Demo lab technician (own org) | confirmedTraining:true | 201 | Synthetic demo only; unavailable in either restricted production profile. Eligible reviewed own synthetic request only, one reference and REGISTERED stage; explicit training confirmation and append event, duplicate 409. No actual specimen. |
| PATCH `/api/v1/operational-tools/laboratory/{requestId}/stage` | Demo lab technician (own org) | stage, confirmedTraining:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Own reviewed request/registered chain; REGISTERED→RECEIVED→PROCESSING→COMPLETED or CANCELLED before terminal; no re-open/skips. Explicit training confirmation; append ordered stage event. Not test result. |
| GET `/api/v1/operational-tools/laboratory/{requestId}/history` | Demo lab technician (own org) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own eligible reviewed request, up to 100 ordered stage events only (no actor identifiers or clinical data). |
| GET `/api/v1/operational-tools/hospital` | Demo hospital admin (own org) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped synthetic member organizations (100), active demo doctor/receptionist candidates (200), shifts/equipment/beds (100 each); redacted synthetic bed reserved/maintenance and request/release aggregate, no patient identities or actual capacity claim. |
| POST `/api/v1/operational-tools/hospital/shifts` | Demo hospital admin (own org) | organizationId, staffId, shiftDate, startTime, endTime | 201 | Synthetic demo only; unavailable in either restricted production profile. Member synthetic hospital with active same-org demo doctor/receptionist; date today to +90 days IST, same-day positive interval <=12h, global staff overlapping active shift refused transactionally. Not employment schedule. |
| PATCH `/api/v1/operational-tools/hospital/shifts/{id}/cancel` | Demo hospital admin (own org) | Empty object or absent | 200 | Synthetic demo only; unavailable in either restricted production profile. Own organization current or future active synthetic shift only; no historical alteration, no actual workforce action. |
| POST `/api/v1/operational-tools/hospital/equipment` | Demo hospital admin (own org) | organizationId, label, category | 201 | Synthetic demo only; unavailable in either restricted production profile. Unique per member synthetic hospital equipment label and fixed training category; status AVAILABLE initially, not device-readiness claim. |
| PATCH `/api/v1/operational-tools/hospital/equipment/{id}/status` | Demo hospital admin (own org) | status | 200 | Synthetic demo only; unavailable in either restricted production profile. Member synthetic facility only; AVAILABLE/MAINTENANCE/RETIRED, no same status or change once RETIRED. Audited, not device readiness. |
| GET `/robots.txt` | Public, mode gated | — | 200 | Non-API robots policy. Educational demo with valid configured origin: disallowed private/health/API routes and public sitemap URL. Other modes including restricted production: Disallow all. Origin derived from configured CLIENT_URL, not request Host. |
| GET `/sitemap.xml` | Public, mode gated | — | 200 | Non-API sitemap lists exactly 8 public educational paths using configured origin, only when educational demo enabled. No private routes, identities or verified provider claims. Other modes 404 text/plain with X-Robots-Tag noindex/nofollow/noarchive. |
| GET `/api/v1/demo-realtime/status` | Authenticated account | — | 200 | Own account capability check. Returns enabled true only for eligible synthetic account and explicitly enabled isolated loopback demo in development/test with expected schema; disabled false otherwise. No socket credentials, clinical realtime, or production operation. Socket.IO event contract separate from HTTP. |
| GET `/api/v1/ui-preferences` | Demo account owner | — | 200 | Synthetic nonproduction own preference, default en; en/hi/mr only. Local interface preference, not clinical translation; no user-authored content changed. |
| GET `/api/v1/profile-tools` | Demo patient owner | — | 200 | Own fictional contact metadata only: all three fields (label, relationship, demo.invalid email) set or all null; preferredContact in_app or email_placeholder. Default empty, in_app; no email, actual contact or emergency dispatch. Synthetic nonproduction only. |
| PATCH `/api/v1/ui-preferences` | Demo account owner | language | 200 | Synthetic nonproduction own preference, default en; en/hi/mr only. Local interface preference, not clinical translation; no user-authored content changed. |
| PATCH `/api/v1/profile-tools` | Demo patient owner | contactLabel, relationship, contactEmail, preferredContact | 200 | Own fictional contact metadata only: all three fields (label, relationship, demo.invalid email) set or all null; preferredContact in_app or email_placeholder. Default empty, in_app; no email, actual contact or emergency dispatch. Synthetic nonproduction only. |
| GET `/api/v1/profile-tools/summary.pdf` | Demo patient owner | — | 200 | Private redacted account-summary PDF no-store. Language/contact-configured state and owner DB counts of appointment records, patient-entered reading records, reminders, saved providers, support inquiries. No names, addresses, diagnoses, notes, tokens or actual numeric measurements. Synthetic educational document, not medical record or official ID. |
| GET `/api/v1/admin/reports` | Demo super_admin | from, to | 200 | Synthetic demo only; unavailable in either restricted production profile. Strict from/to inclusive IST creation-date cohort, max31 days, bounds 1000-01-01 to 9998-12-30. Current statuses, not historical snapshot or actual clinical/revenue data. 25 synthetic aggregate domains, including shared support, fixed status buckets including zeros, no identifiers, names, free text or medical values. Doctor account creation date used for doctor cohort; active synthetic related records where required. Audited. Current consent-scoped shared active-owner support tickets in selected creation cohort; worker excludes own ticket and other-worker assignments, admin all shared tickets. Counts by priority/status/assignment/escalation, actual resolution transition timestamp only; unknown legacy timestamp counted separately and duration null when none. No identifiers, content or medical triage. |
| GET `/api/v1/admin/reports/download` | Demo super_admin | from, to, format | 200 | Synthetic demo only; unavailable in either restricted production profile. Strict from/to inclusive IST creation-date cohort, max31 days, bounds 1000-01-01 to 9998-12-30. Current statuses, not historical snapshot or actual clinical/revenue data. 25 synthetic aggregate domains, including shared support, fixed status buckets including zeros, no identifiers, names, free text or medical values. Doctor account creation date used for doctor cohort; active synthetic related records where required. Audited. Private CSV, PDF or XLSX according to exact format; same bounded aggregate counts, no row identities or free text; filename medisync-synthetic-aggregate.<format>. Audited. |
| GET `/api/v1/support-workflow/analytics` | Demo support executive | from, to | 200 | Synthetic demo only; unavailable in either restricted production profile. Strict from/to inclusive IST creation-date cohort, max31 days, bounds 1000-01-01 to 9998-12-30. Current statuses, not historical snapshot or actual clinical/revenue data. Current consent-scoped shared active-owner support tickets in selected creation cohort; worker excludes own ticket and other-worker assignments, admin all shared tickets. Counts by priority/status/assignment/escalation, actual resolution transition timestamp only; unknown legacy timestamp counted separately and duration null when none. No identifiers, content or medical triage. Audited. |
| GET `/api/v1/demo-readiness` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Private stable non-bearer fictional readiness card, null ID/timestamp and all checks false when not created. No personal identity, health information or emergency service. |
| POST `/api/v1/demo-readiness` | Demo patient owner | confirmFictional:true | 201 | Synthetic demo only; unavailable in either restricted production profile. Explicit fictional confirmation. Generate stable non-bearer local training ID (repeat returns same ID), no clinical credential or actual emergency service. |
| PATCH `/api/v1/demo-readiness` | Demo patient owner | knowEmergencyNumber, knowContactPlan, knowDemoLimits | 200 | Synthetic demo only; unavailable in either restricted production profile. All three self-marked training checklist booleans required; existing card required (409 if absent); no triage or clinical assessment. |
| GET `/api/v1/demo-readiness/card.pdf` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own existing training card PDF with local fictional ID, own marked checklist and India 112 information; no identity, health values, actual credential or dispatch. No-store attachment filename medisync-training-readiness-card.pdf. |
| GET `/api/v1/demo-billing` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Latest 100 persisted own randomized educational simulation scenarios; counts and total simulated successful minor units for this bounded list only. No actual money, settlement, merchant or receipt. |
| GET `/api/v1/demo-billing/report.csv` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own latest 100 simulated training records as CSV, explicit actual_money_charged=false; no real payment or tax receipt. No-store filename medisync-training-payment-report.csv. |
| GET `/api/v1/demo-billing/{id}/statement.pdf` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own simulation record statement PDF, synthetic reference/status/amount/date only. No charge, merchant, settlement, invoice, receipt or real payment. Foreign/absent 404; no-store filename medisync-training-payment-statement.pdf. |
| GET `/api/v1/demo-directory-match` | Public (synthetic demo enabled) | specialty, city, date (all optional) | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact selected specialty/city and optional date today through next 90 IST days. Active synthetic demo provider profiles, including unverified demo profiles; no professional credentials verified. Future enabled unreserved listed slots must not overlap any active leave interval, sorted availability then ID; maximum 50, date filters out unavailable. Explanatory reasons are directory filters only, not clinical recommendations or guarantees. |
| GET `/api/v1/demo-queue-estimates` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own active WAITING/CALLED synthetic queue entries up to 100; count earlier active same-provider and same-IST-slot-date waiting/called eligible tickets by created time/ID. CALLED yields zero. 10 illustrative minutes per ahead count, capped 10000; not measured service time or guarantee, no patient identity or changes to queue/appointment. |
| GET `/api/v1/demo-record-tools` | Demo patient owner/author | page, limit, category, q, from/to optional | 200 | Synthetic demo only; unavailable in either restricted production profile. Own self-authored patient_note only. Optional category, literal escaped title/content substring q (1–100), paired from/to inclusive IST created-date max366 days, bounded DB date range 1000-01-01–9998-12-30. Newest first, page<=100, limit<=50, hasMore (no total). Legacy patient_note fallback revision 1 and category personal_note. No clinician records or clinical advice; audited. |
| POST `/api/v1/demo-record-tools` | Demo patient owner/author | title, content, category, confirmedDemo:true | 201 | Synthetic demo only; unavailable in either restricted production profile. Explicit fictional confirmation, owner title/content and category creates canonical patient_note and immutable initial revision 1 atomically. Append-only history, no generated clinical facts. |
| PATCH `/api/v1/demo-record-tools/{id}` | Demo patient owner/author | title, content, category, confirmedDemo:true, expectedRevision | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact expectedRevision 1–100, revision 100 cap yields 409; stale/no-change/integrity guard. First legacy amendment retains exact original revision (if existing title/content exceed bounds reject); atomically update canonical latest patient_note and append immutable revision. Existing active provider consent readers see latest only; never history. Audited. |
| GET `/api/v1/demo-record-tools/{id}/history` | Demo patient owner/author | page, limit optional | 200 | Synthetic demo only; unavailable in either restricted production profile. Own self-authored patient note only, bounded descending revision page <=100/limit<=50, legacy fallback one revision on first page. No clinician/other user access. Audited. |
| GET `/api/v1/demo-draft-history/{kind}/{appointmentId}/{draftId}` | Owning synthetic doctor author or own patient if shared | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Kind consultation/prescription. Active synthetic appointment owner/provider, owning author sees all immutable revisions descending up to 100; patient sees only latest version after SHARED, no private draft history. Legacy fallback revision 1. Audited, no clinical effect. |
| PATCH `/api/v1/demo-draft-history/{kind}/{appointmentId}/{draftId}` | Owning synthetic doctor author | expectedRevision, label, text; demoItem required for prescription only | 200 | Synthetic demo only; unavailable in either restricted production profile. Author only, eligible IN_PROGRESS or COMPLETED appointment and unshared DRAFT only; current expectedRevision 1–99 required before append latest 100 max, stale 409. Preserve exact original before first amend. Request shape matches path kind: consultation text 1–2000 and no demoItem; prescription text and demoItem require Demo prefix, text 5–1000 and item 5–160, label always Demo prefix. Nonclinical educational text only. Patient can never amend; shared draft immutable. |
| GET `/api/v1/demo-draft-history/{kind}/{appointmentId}/{draftId}/statement.pdf` | Owning synthetic doctor author or own patient if shared | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Private no-store educational metadata PDF: kind, current revision, DRAFT/SHARED status and UTC timestamp only, no identity, title/text, medication directions, signature, diagnosis or official clinical credential. Patient only after SHARED; filename medisync-educational-draft-metadata.pdf. |
| GET `/api/v1/insurance-policies` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own latest 100 synthetic policy tracking rows incl archived, generated local reference, insurer label and computed date validity UPCOMING/ACTIVE/EXPIRED (not coverage). |
| POST `/api/v1/insurance-policies` | Demo patient owner | insurerId, validFrom, validTo, renewalReminderDate | 201 | Synthetic demo only; unavailable in either restricted production profile. Select synthetic insurer; generated local tracking reference only. Dates within past365 through future730 IST days, validFrom<=validTo and interval <=365 elapsed days; renewal reminder within period. Local dates only, no renewal delivery or actual coverage. |
| PATCH `/api/v1/insurance-policies/{id}` | Demo patient owner | validFrom, validTo, renewalReminderDate | 200 | Synthetic demo only; unavailable in either restricted production profile. Own TRACKING policy only, no active REQUESTED/NEEDS_INFORMATION claim scenario; no insurer/ref change. Dates within past365 through future730 IST days, validFrom<=validTo and interval <=365 elapsed days; renewal reminder within period. Local dates only, no renewal delivery or actual coverage. |
| DELETE `/api/v1/insurance-policies/{id}` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Archive only (no hard delete), own scope and no active claim scenario; retains history, idempotent archive. No real policy cancellation. |
| GET `/api/v1/insurance-claims` | Demo patient owner or same-insurer organization member insurance manager | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own synthetic claim scenarios or active owner same-insurer scoped reviewer; latest100, no patient ID or notes, no coverage/settlement. |
| POST `/api/v1/insurance-claims` | Demo patient owner | policyId, scenario, confirmTraining:true | 201 | Synthetic demo only; unavailable in either restricted production profile. Own active-date TRACKING fictional policy, fixed scenario and explicit training confirmation. At most one REQUESTED/NEEDS_INFORMATION scenario per policy via transaction and generated unique active_policy. Generated reference, no documents or coverage determination. |
| PATCH `/api/v1/insurance-claims/{id}/status` | Demo patient owner or same-insurer organization member insurance manager | status | 200 | Synthetic demo only; unavailable in either restricted production profile. Owner only REQUESTED/NEEDS_INFORMATION→CANCELLED; assigned same-insurer org member reviewer REQUESTED→REVIEWED/NEEDS_INFORMATION or NEEDS_INFORMATION→REVIEWED. No re-open terminal, no real approvals, settlement or coverage. |
| GET `/api/v1/demo-lab-assignment` | Demo lab technician (scoped organization) | organizationId | 200 | Synthetic demo only; unavailable in either restricted production profile. Own synthetic lab membership and active technician role; active same-org technician directory and reviewed sample assignment metadata (100 each). Effective UNASSIGNED if none/inactive/nonmember; no patient identity or actual specimen. |
| PATCH `/api/v1/demo-lab-assignment/samples/{id}` | Demo lab technician (scoped organization) | action; technicianId for transfer | 200 | Synthetic demo only; unavailable in either restricted production profile. Reviewed synthetic registered sample only, not terminal COMPLETED/CANCELLED. Claim only effectively unassigned (incl stale), release/transfer current active assignee only, transfer different eligible same-lab technician. Transactional assignment event and audit; stale reclaim records prior ID, no clinical custody claim. |
| GET `/api/v1/demo-lab-assignment/samples/{id}/history` | Demo lab technician (scoped organization) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped reviewed sample assignment history, newest 100 returned oldest-first; REGISTER/CLAIM/TRANSFER/RELEASE, previous/next technician IDs and timestamp; no actor identity, patient details or actual specimen. |
| GET `/api/v1/demo-pharmacy-supply` | Demo pharmacist (scoped organization) | organizationId | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped organization, local fictional supplier labels and purchase exercise records max100 each. No actual purchases, spend, suppliers contacted or dispensing. |
| POST `/api/v1/demo-pharmacy-supply/suppliers` | Demo pharmacist (scoped organization) | organizationId, label | 201 | Synthetic demo only; unavailable in either restricted production profile. Unique fixed synthetic label per organization, numeric organizationId. No contact details, actual supplier or external communication. |
| POST `/api/v1/demo-pharmacy-supply/purchases` | Demo pharmacist (scoped organization) | organizationId, supplierId, batchId, quantity | 201 | Synthetic demo only; unavailable in either restricted production profile. Same organization synthetic supplier and nonprescription catalog batch; explicit expiry date today through +730 IST days; requested quantity 1–10000 and prospective stock <=10000. One active REQUESTED per batch; no stock change until receipt, no actual procurement. |
| PATCH `/api/v1/demo-pharmacy-supply/purchases/{id}` | Demo pharmacist (scoped organization) | action | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped REQUESTED only; receive revalidates batch membership/nonprescription expiry and stock <=10000 under lock, atomically one ADD movement plus balance/RECEIVED/provenance; cancel changes status without stock, repeats after final forbidden. No money or actual fulfillment. |
| GET `/api/v1/demo-pharmacy-supply/analytics` | Demo pharmacist (scoped organization) | organizationId | 200 | Synthetic demo only; unavailable in either restricted production profile. Scoped synthetic aggregate counts: expiry before today, expiring soon today through +30 IST days, unknown expiry, suppliers, purchase states/received units, movements. No real stock, sales or revenue claim. |
| GET `/api/v1/demo-hospital-admin/organizations` | Demo hospital admin (scoped organization) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own eligible synthetic hospital membership list, max100. |
| GET `/api/v1/demo-hospital-admin/{hospitalId}` | Demo hospital admin (scoped organization) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own synthetic hospital snapshot (branches, departments, IST hours metadata, workflow settings, eligible staff and assignments, equipment/maintenance, training rooms/sessions, aggregate synthetic staff/shift/bed/maintenance/session counts). Bounded lists and no patient identity; not real facility capacity or employment. |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/branches` | Demo hospital admin (scoped organization) | label, city | 201 | Synthetic demo only; unavailable in either restricted production profile. Unique scoped synthetic branch label, fixed city vocabulary. |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/departments` | Demo hospital admin (scoped organization) | branchId, label, type | 201 | Synthetic demo only; unavailable in either restricted production profile. Active same-hospital branch, unique department label and fixed training type. |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/rooms` | Demo hospital admin (scoped organization) | branchId, label | 201 | Synthetic demo only; unavailable in either restricted production profile. Active same-hospital branch, unique synthetic training-room label. |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/maintenance` | Demo hospital admin (scoped organization) | equipmentId, plannedDate | 201 | Synthetic demo only; unavailable in either restricted production profile. Own nonretired synthetic equipment, planned date today through +90 IST days, one active plan per equipment. Training metadata, not medical device readiness. |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/room-sessions` | Demo hospital admin (scoped organization) | roomId, date, startsAt, endsAt | 201 | Synthetic demo only; unavailable in either restricted production profile. Active same-hospital room and branch, date today through +90 IST days, increasing same-day local time interval, no overlapping PLANNED period. Not actual OT or clinical scheduling. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/hours` | Demo hospital admin (scoped organization) | day, closed, opensAt, closesAt | 200 | Synthetic demo only; unavailable in either restricted production profile. One day index 0–6, closed requires both times null; open requires distinct increasing HH:mm local IST times. Upsert informational hours metadata only, not an actual access gate. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/settings` | Demo hospital admin (scoped organization) | appointmentsOpen, trainingIntakeOpen, staffSchedulingOpen | 200 | Synthetic demo only; unavailable in either restricted production profile. All three active synthetic gates explicitly set. Defaults open. Closed appointments gate prevents new synthetic booking and reschedule and hides public/directory demo slots; training intake gate blocks new intake, staff scheduling gate blocks new shift. Existing records retained and ordinary cancel/close actions unaffected. No actual hospital operations. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/staff-assignments/{staffId}` | Demo hospital admin (scoped organization) | branchId, departmentId | 200 | Synthetic demo only; unavailable in either restricted production profile. Active same-hospital doctor/receptionist/hospital_admin member, active branch and department belonging to branch. Upsert ACTIVE assignment; no role elevation or actual employment scheduling. |
| DELETE `/api/v1/demo-hospital-admin/{hospitalId}/staff-assignments/{staffId}` | Demo hospital admin (scoped organization) | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Release existing ACTIVE synthetic assignment only, keep history state, no employment action. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/maintenance/{id}` | Demo hospital admin (scoped organization) | status | 200 | Synthetic demo only; unavailable in either restricted production profile. Own scoped synthetic PLANNED record only, terminal COMPLETED/CANCELLED, no reopen, no clinical equipment or OT claim. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/room-sessions/{id}` | Demo hospital admin (scoped organization) | status | 200 | Synthetic demo only; unavailable in either restricted production profile. Own scoped synthetic PLANNED record only, terminal COMPLETED/CANCELLED, no reopen, no clinical equipment or OT claim. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/branches/{id}/archive` | Demo hospital admin (scoped organization) | confirmArchive:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit confirmation, archive active scoped synthetic record only, refuses if active departments, rooms, staff assignments or explicit ward/equipment/shift allocations remain. No hard deletion. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/departments/{id}/archive` | Demo hospital admin (scoped organization) | confirmArchive:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit confirmation, archive active scoped synthetic record only, refuses if active staff assignments remain. No hard deletion. |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/rooms/{id}/archive` | Demo hospital admin (scoped organization) | confirmArchive:true | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit confirmation, archive active scoped synthetic record only, refuses if planned training-room sessions remain. No hard deletion. |

| GET `/api/v1/demo-security` | Demo account owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own newest 100 alerts and current effective failed count/lock expiry; policy 5 failures per 5 minutes, 5-minute new-signin lock. No IP or device identity. |
| PATCH `/api/v1/demo-security/alerts/{id}/read` | Demo account owner |  | 200 | Synthetic demo only; unavailable in either restricted production profile. Own alert, idempotent read timestamp. |
| POST `/api/v1/demo-security/unlock` | Demo account owner | password, confirm | 200 | Synthetic demo only; unavailable in either restricted production profile. Current active session generation and password reauthentication; 3 attempts/minute; clears temporary new-signin lock, no MFA/session bypass. |
| GET `/api/v1/demo-vaccination` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own at most 100 fictional markers, summary counts and earliest planned date; no actual vaccine or medical advice. |
| POST `/api/v1/demo-vaccination` | Demo patient owner | label, plannedDate, confirmFictional | 201 | Synthetic demo only; unavailable in either restricted production profile. Fixed fictional marker vocabulary; date today through +365 IST days; lifetime 100-plan cap; no actual schedule recommendation. |
| PATCH `/api/v1/demo-vaccination/{id}` | Demo patient owner | plannedDate, confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Own PLANNED only; date today through +365 IST days. |
| PATCH `/api/v1/demo-vaccination/{id}/status` | Demo patient owner | status, confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Own PLANNED only; record when due, or cancel; terminal marker, no vaccination proof. |
| GET `/api/v1/demo-pharmacy-shopping` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Catalog 200, own wishlist 50, cart 20 and newest 30 receipts. INR illustrative fixed paise, explicit UNKNOWN availability, never real stock, charge, reservation or dispensing. |
| PUT `/api/v1/demo-pharmacy-shopping/wishlist` | Demo patient owner | pharmacyId, medicineId | 200 | Synthetic demo only; unavailable in either restricted production profile. Upsert eligible fictional nonprescription item, bounded 50. |
| PUT `/api/v1/demo-pharmacy-shopping/cart` | Demo patient owner | pharmacyId, medicineId, quantity | 200 | Synthetic demo only; unavailable in either restricted production profile. Set exact quantity 1–10 for eligible fictional item, bounded 20. |
| DELETE `/api/v1/demo-pharmacy-shopping/wishlist/{pharmacyId}/{medicineId}` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Remove own saved item only. |
| DELETE `/api/v1/demo-pharmacy-shopping/cart/{pharmacyId}/{medicineId}` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Remove own saved item only. |
| POST `/api/v1/demo-pharmacy-shopping/checkout` | Demo patient owner | checkoutKey, confirmedTraining | 201/200 replay | Synthetic demo only; unavailable in either restricted production profile. Atomically creates local REQUESTED rows and receipt from 1–20 reviewed cart items; known unavailable/insufficient stock rejects all, unknown allowed with confirmation. Replay same owner key returns prior receipt and retains any new cart. No stock reservation, payment or fulfillment. |
| GET `/api/v1/demo-lab-packages` | Demo patient or scoped demo lab technician | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Patient eligible enabled packages and own requests; technician scoped catalog/packages/requests, no patient identity. Organizations/package/booking max100 each, catalog max200. Fixed illustrative INR 5000 paise/test; administrative preparation only. |
| POST `/api/v1/demo-lab-packages/packages` | Demo lab technician (scoped organization) | labId, label, testIds, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Fixed label, 2–6 unique same scoped fictional catalog IDs; no clinical services. |
| PATCH `/api/v1/demo-lab-packages/packages/{id}` | Demo lab technician (scoped organization) | enabled | 200 | Synthetic demo only; unavailable in either restricted production profile. Set enabled; disabled prevents new requests only; existing review still requires eligible catalog. |
| POST `/api/v1/demo-lab-packages/bookings` | Demo patient owner | packageId, requestedDate, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Enabled eligible package, date today through +90 IST; one active same-package/date per owner. |
| PATCH `/api/v1/demo-lab-packages/bookings/{id}/status` | Demo patient owner or scoped technician | status | 200 | Synthetic demo only; unavailable in either restricted production profile. REQUESTED only; owner cancels, scoped reviewer reviews/declines; review requires currently eligible catalog. No actual testing. |
| GET `/api/v1/demo-lab-packages/bookings/{id}/calendar.ics` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Generic all-day tentative local calendar attachment, current/future REQUESTED or REVIEWED only; no clinical or identity details. |

| GET `/api/v1/demo-reminder-completion` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own newest 100 medications and latest eligible shared fictional draft metadata max100; no clinical instructions. |
| PATCH `/api/v1/demo-reminder-completion/reminders/{id}/expiry` | Demo patient owner | expiryDate | 200 | Synthetic demo only; unavailable in either restricted production profile. Owner-entered date or null, informational expiry state only, no actual drug safety or advice. |
| POST `/api/v1/demo-reminder-completion/import` | Demo patient owner | draftId, expectedRevision, reminderTime, startDate, confirmedTraining | 201/200 replay | Synthetic demo only; unavailable in either restricted production profile. Exact latest own shared fictional draft revision with explicit confirmation, start today through +90 IST days, time user selected. New reminder disabled; no dose or frequency inferred; optional explicit exact allowlisted training instruction copy and immutable copy metadata, mismatched mode replay refused. Same revision replay returns existing state, no duplicate. |
| GET `/api/v1/demo-family-schedule` | Demo owner or active scoped delegate | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Owner and current grant-scoped delegates, max50 members, newest 100 grants/bookings/markers per member; only owner sees grant history. Linked delegate bookings disappear from owner view after exact grant expiration/revocation. No guardian authority, patient content or medical records. |
| POST `/api/v1/demo-family-schedule/members/{id}/delegates` | Demo patient owner | delegateEmail, expiresAt, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Owner grants existing active synthetic patient @demo.invalid only; future expiry <=30 days; one current grant per delegate, history <=100; no real guardian authority. |
| PATCH `/api/v1/demo-family-schedule/members/{id}/delegates/{grantId}/revoke` | Demo patient owner |  | 200 | Synthetic demo only; unavailable in either restricted production profile. Owner revokes exact grant; expired/revoked grant denies delegate scope, ordinary own booking remains. |
| POST `/api/v1/demo-family-schedule/members/{id}/bookings` | Demo owner or active scoped delegate | slotId, consultationType, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Current grant required; actual ordinary actor-owned demo appointment and linkage, normal slot conflict/leave/service gates, status PENDING; no real dependent booking. |
| POST `/api/v1/demo-family-schedule/members/{id}/markers` | Demo owner or active scoped delegate | kind, plannedDate, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Date today through +365 IST, fictional vaccination/medicine marker only, no schedule advice. |
| PATCH `/api/v1/demo-family-schedule/members/{id}/markers/{markerId}/status` | Demo owner or active scoped delegate | status | 200 | Synthetic demo only; unavailable in either restricted production profile. Current scoped member; PLANNED only, record only when due, or cancel. No actual care/proof. |
| GET `/api/v1/demo-descriptive-health/options` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. 18 metric choices with units, source, display label and private flag, current cycle opt-in. No clinical interpretation. |
| PATCH `/api/v1/demo-descriptive-health/preferences` | Demo patient owner | cycleEnabled, confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit private cycle marker opt-in, disabling hides private dashboard entries and disables cycle reminders; owner export remains available. |
| POST `/api/v1/demo-descriptive-health/measurements` | Demo patient owner | metric, value, measuredAt, confirmFictional, confirmPrivate | 201 | Synthetic demo only; unavailable in either restricted production profile. Six extra fictional metrics with explicit server unit/bounds, 366-day past timestamps only, cap10000; cycle requires opt-in and confirmPrivate:true. No clinical threshold. |
| POST `/api/v1/demo-descriptive-health/blood-pressure` | Demo patient owner | systolic, diastolic, measuredAt, confirmFictional | 201 | Synthetic demo only; unavailable in either restricted production profile. Atomically records both fictional components at identical timestamp, past 366 days, input bounds only. |
| GET `/api/v1/demo-descriptive-health/series` | Demo patient owner | metric, range, from, to | 200 | Synthetic demo only; unavailable in either restricted production profile. IST trailing day/week/month/year or paired custom dates max366 days, no future and start within 730 days, equal-duration previous window. Samples weighted; vaccination total count; adherence eligible elapsed logged arithmetic; absent observations null, not zero; cycle requires opt-in. |
| GET `/api/v1/demo-descriptive-health/goals` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own at most 25 goals, hidden cycle excluded. Latest recorded day or vaccination total/weighted adherence; reached null if no values. User-defined only. |
| POST `/api/v1/demo-descriptive-health/goals` | Demo patient owner | metric, target, direction, startDate, endDate, confirmFictional | 201 | Synthetic demo only; unavailable in either restricted production profile. User-defined target and direction; bounded dates within +/-365 IST days, span <=365, lifetime 25. No medical target recommendation. |
| PATCH `/api/v1/demo-descriptive-health/goals/{id}` | Demo patient owner | metric, target, direction, startDate, endDate, confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Own active goal only; immutable metric, same date/value bounds, private opt-in gate. |
| DELETE `/api/v1/demo-descriptive-health/goals/{id}` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Archive own active goal, private opt-in still required. |
| GET `/api/v1/demo-descriptive-health/reminders` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own measurement reminders with local today status DUE/UPCOMING/NOTIFIED/MARKED/DISABLED; hidden cycle excluded. |
| POST `/api/v1/demo-descriptive-health/reminders` | Demo patient owner | metric, reminderTime, startDate, endDate, enabled, confirmFictional | 201 | Synthetic demo only; unavailable in either restricted production profile. Own user-selected metric, local HH:mm and bounded dates +/-365 days span <=365, cap25. No medical schedule recommendation. |
| PATCH `/api/v1/demo-descriptive-health/reminders/{id}` | Demo patient owner | metric, reminderTime, startDate, endDate, enabled, confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Own reminder, immutable metric, explicit enabled, private opt-in and bounded date checks. |
| POST `/api/v1/demo-descriptive-health/reminders/check` | Demo patient owner | confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Manual local due check, pinned IST clock, at most25, one receipt/day/reminder, generic inapp notification without metric or clinical content, no external alert. |
| POST `/api/v1/demo-descriptive-health/reminders/{id}/mark` | Demo patient owner | confirmFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Idempotent owner mark due/notified/marked occurrence, pinned IST clock per transaction, private opt-in; no actual measurement assertion. |

| GET `/api/v1/demo-newsletter` | Demo account owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own local consent default unsubscribed, timestamps nullable. No newsletter delivery. |
| PATCH `/api/v1/demo-newsletter` | Demo account owner | subscribed, confirmedFictional | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit consent/unsubscribe local preference, repeat-safe timestamps, no email sent. |
| GET `/api/v1/demo-service-feedback/public` | Public | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Newest 100 published currently eligible fictional workflow feedback; fixed labels, no patient identity or service IDs, only independently moderated current eligible reply. Disabled demo returns empty; not real testimonials. |
| GET `/api/v1/demo-service-feedback` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own newest 100 feedback items and up to 100 eligible unused services per type (reviewed pharmacy, completed reviewed lab sample, released hospital intake), no real service or clinical claim. |
| POST `/api/v1/demo-service-feedback` | Demo patient owner | kind, serviceId, rating, comment, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. One feedback per owned eligible synthetic workflow, fixed comment enum, numeric rating; status PENDING revision1. |
| PATCH `/api/v1/demo-service-feedback/reviews/{id}` | Demo patient owner | rating, comment, expectedRevision, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Current eligible own nonwithdrawn revision <100, edit increments revision and restores PENDING; previous reply/report cannot apply to new revision. |
| POST `/api/v1/demo-service-feedback/reviews/{id}/withdraw` | Demo patient owner | expectedRevision | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact own revision, terminal WITHDRAWN; removes public result. |
| POST `/api/v1/demo-service-feedback/reviews/{id}/report` | Active demo account other than author | expectedRevision, reason | 201 | Synthetic demo only; unavailable in either restricted production profile. Current eligible published revision only, fixed reason, one report per reporter/revision and 20 per rolling day. |
| GET `/api/v1/demo-service-feedback/provider` | Scoped demo pharmacist/lab technician/hospital admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own organization-role eligible published feedback max100 and current reply metadata; no patient/service identity. |
| POST `/api/v1/demo-service-feedback/reviews/{id}/reply` | Scoped demo pharmacist/lab technician/hospital admin | expectedRevision, comment, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Current published eligible exact revision, one fixed-vocabulary reply per revision, PENDING until independent moderation. |
| GET `/api/v1/demo-service-feedback/admin` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Newest 100 redacted feedback and reports each, current reply status; no patient identity or service ID. |
| PATCH `/api/v1/demo-service-feedback/admin/reviews/{id}` | Demo super_admin | expectedRevision, status | 200 | Synthetic demo only; unavailable in either restricted production profile. Current pending eligible exact revision only, publish/reject. |
| PATCH `/api/v1/demo-service-feedback/admin/reviews/{id}/reply` | Demo super_admin | expectedRevision, status | 200 | Synthetic demo only; unavailable in either restricted production profile. Current eligible published review and pending exact revision reply by still-active same-org role, publish/reject. |
| PATCH `/api/v1/demo-service-feedback/admin/reports/{id}` | Demo super_admin | action | 200 | Synthetic demo only; unavailable in either restricted production profile. Open report dismiss/hide. Hide only exact current published revision otherwise OBSOLETE; no raw personal content. |
| GET `/api/v1/admin/operations-control` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Current default controls rev0 if absent; effective manual/scheduled flags (automatic requires local dev config), newest100 run receipts, import receipt/mapping aggregates plus latest50, private matching local verified backup rehearsal evidence only; otherwise NOT_RECORDED. No filesystem paths, credentials, archive access or production backup. |
| PATCH `/api/v1/admin/operations-control/controls` | Demo super_admin | expectedRevision, maintenancePaused, reminderChecksEnabled, articlePublicationEnabled | 200 | Synthetic demo only; unavailable in either restricted production profile. Optimistic exact previous revision, increment; pause/gate local reminder/article jobs only, not app/production maintenance or flags. |
| POST `/api/v1/admin/operations-control/jobs/{job}/run` | Demo super_admin | confirmedLocalDemo | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit bounded local job run; disabled/busy returns HTTP200 receipt BLOCKED with zero counts; actual completion SUCCEEDED/counts, FAILED null counts because partial commits possible. 500 newest finished receipts retained. No external actions or SLA. |

| GET `/api/v1/demo-provider-tools/profile` | Demo doctor owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own canonical or proposed profile, default NOT_SUBMITTED revision0, proposed fields private until approval, membership-scoped affiliations and specialty catalog max100. |
| PATCH `/api/v1/demo-provider-tools/profile` | Demo doctor owner | expectedRevision, specialtyId, city, bio, consultationFeePaise, consultationTypes, languages, accessibility, qualifications, affiliationId, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact optimistic own revision <=1000, fixed training metadata and explicit eligible own affiliation; writes PENDING proposal only. Illustrative fee distinct from actual canonical charge; cannot self-verify or change credentials. |
| GET `/api/v1/demo-provider-tools/review` | Demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Newest 100 active fictional provider proposals, exact revision and current membership affiliation display; no real professional verification. |
| PATCH `/api/v1/demo-provider-tools/review/{doctorId}` | Demo super_admin | expectedRevision, status, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact pending revision approved/rejected independently; approval rechecks affiliation and copies proposed specialty/city/bio into synthetic directory only, never actual fee or verified status. |
| GET `/api/v1/demo-provider-tools/calendar` | Demo doctor owner | view, date | 200 | Synthetic demo only; unavailable in either restricted production profile. IST day/week/month (anchored +/-366 days), max1000 own slots, daily zero-filled aggregates and leave dates, lifecycle/queue/follow-up/referral counts and moderated eligible fictional rating. No patient details; completed fee attribution null. |
| GET `/api/v1/demo-provider-tools/plans` | Demo patient owner or source doctor | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own source completed appointments and plans, max100 each; patient eligible list empty. No clinical referrals or patient identity. |
| POST `/api/v1/demo-provider-tools/plans` | Demo doctor owner | sourceAppointmentId, kind, targetDoctorId, slotId, consultationType, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Own completed fictional source; same provider FOLLOW_UP or different REFERRAL; future free enabled target slot and leave/closure conflict gates, one active proposed kind per source; proposal does not reserve or book. |
| POST `/api/v1/demo-provider-tools/plans/{id}/book` | Demo patient owner | confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Explicit owner-confirmed current proposed plan, source provider active and source completed; recheck target slot/free/leave/closure/overlap; atomic ordinary owner appointment, no clinical care. |
| PATCH `/api/v1/demo-provider-tools/plans/{id}/cancel` | Demo patient owner or source doctor |  | 200 | Synthetic demo only; unavailable in either restricted production profile. Own PROPOSED only; terminal cancel, booked appointment cancellation stays ordinary workflow. |
| GET `/api/v1/demo-training-invoices` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own bounded 100 fictional invoices, actual status history/linked local random simulator, fixed INR minor-unit line; no legal/tax invoice or actual charge. |
| POST `/api/v1/demo-training-invoices` | Demo patient owner | confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Explicit user confirmation creates one pending fictional invoice exercise, cap100. |
| POST `/api/v1/demo-training-invoices/{id}/attempt` | Demo patient owner | confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. PENDING only; exactly one actual random local payment simulation and immutable linked receipt, succeeds or declines, no actual charge. |
| POST `/api/v1/demo-training-invoices/{id}/refund` | Demo patient owner | confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. SUCCEEDED only; records separate REFUNDED state while original simulation remains successful and immutable. No actual refund or transfer. |
| GET `/api/v1/demo-training-invoices/{id}/document.pdf` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own fixed fictional invoice document attachment, no legal/tax invoice or amount due. |
| GET `/api/v1/demo-training-invoices/report.csv` | Demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own fictional invoice report CSV, no financial settlement. |
| GET `/api/v1/demo-hospital-branch-reports/{hospitalId}` | Demo scoped hospital admin | from, to, branchId | 200 | Synthetic demo only; unavailable in either restricted production profile. Current explicit allocations and IST range max31 days, optional own branch, max30 branches or 413, 200 each resource and truncation flag. Counts scoped operational training metadata; appointments are unassigned, no inferred branch, identities or real occupancy/revenue. |
| GET `/api/v1/demo-hospital-branch-reports/{hospitalId}/download` | Demo scoped hospital admin | from, to, branchId, format | 200 | Synthetic demo only; unavailable in either restricted production profile. Same filters/counts as report, redacted CSV/PDF/XLSX attachment. |
| PATCH `/api/v1/demo-hospital-branch-reports/{hospitalId}/allocations/{kind}/{id}` | Demo scoped hospital admin | branchId, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit same-hospital synthetic ward/equipment/shift allocation to active own branch, null unlink; archive blocked while allocation exists. |

| GET `/api/v1/demo-advanced-search/options` | Public | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Actual stored fictional city anchor labels, fixed eight public result categories, specialty list max100. No user coordinates. |
| GET `/api/v1/demo-advanced-search/public` | Public | q, category, page, limit, sort, city, originCity, maxDistanceKm, specialty, maxFeePaise, minRating, language, consultationType, availableOnly | 200 | Synthetic demo only; unavailable in either restricted production profile. Eight public synthetic categories, q optional sanitized FULLTEXT boolean tokens + escaped matching; fixed bounded row relevance (not private/corpus score), page/limit 1–20 defaults1/10. Doctor-only advanced fee/rating/language/type/specialty/availability facets; city/origin filters doctor/org; distance sort/cap require stored selected city anchor, missing geometry null and never guessed. Distances are fictional city-center exercises, not user/device/clinic location. Actual free future availability and eligible published synthetic rating; no private search or clinical recommendation. |
| GET `/api/v1/demo-advanced-search/recents` | Active demo account owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Newest at most20 owner explicitly selected public IDs, revalidate current public visibility; archived/ineligible results omitted. No raw search text. |
| POST `/api/v1/demo-advanced-search/recents` | Active demo account owner | category, itemId, confirmedPublic | 201 | Synthetic demo only; unavailable in either restricted production profile. Explicit confirmed public selection; verify currently public fictional item, upsert timestamp and prune to20. No private/raw search text. |
| DELETE `/api/v1/demo-advanced-search/recents` | Active demo account owner |  | 200 | Synthetic demo only; unavailable in either restricted production profile. Clear own public selection metadata only. |
| GET `/api/v1/demo-public-overview` | Public | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Actual eligible fictional platform counts and bounded public lists: top8 specialties, up to6 available doctors,12 hospitals,6 published platform-help articles,5 moderated current feedback ratings (comment always null). No identity of patients or clinical content, never genuine provider/statistics/testimonials. |
| GET `/api/v1/demo-realtime/notification-preference` | Active demo account owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own independent notification metadata opt-in, default false, available only explicitly enabled isolated demo runtime; REST inbox authoritative. |
| PATCH `/api/v1/demo-realtime/notification-preference` | Active demo account owner | enabled | 200 | Synthetic demo only; unavailable in either restricted production profile. Strict own boolean preference, enabling unavailable runtime 403; disabling permitted. WS current authenticated notification watch provides unread count and latest notification ID only; opt-out/revoke disconnect on revalidation. |

| GET `/api/v1/demo-role-dashboard` | Active demo account | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Actual role-specific own, scoped organization (max100 memberships), consented support queue or redacted synthetic-admin aggregate counts; no cross-role/private records. Own actor activity newest15 without resource ID, owner unread count and patient next own appointment only; null if absent. No clinical conclusions/real revenue. |
| GET `/api/v1/admin/demo-oversight/accounts` | Active demo super_admin | q, page, limit, role, state | 200 | Synthetic demo only; unavailable in either restricted production profile. Redacted synthetic account IDs, role/active/revision/member counts, exact ID or case-insensitive role substring, page1–100 limit1–50 default25. No personal contact/medical content. |
| PATCH `/api/v1/admin/demo-oversight/accounts/{id}/status` | Active demo super_admin | active, expectedRevision, reason, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact optimistic revision, immutable super_admin accounts, only previously admin-suspended account reactivation. Suspension refuses existing linked/active workflows, revokes sessions/consents/tokens and clears opt-ins/recents; reactivation never restores them. No actual role escalation. |
| GET `/api/v1/admin/demo-oversight/accounts/{id}/history` | Active demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own synthetic administrative target history newest max1000; redacted actor ID, fixed action/reason and timestamp, no private content. |
| GET `/api/v1/admin/demo-oversight/organizations` | Active demo super_admin | q, page, limit, type | 200 | Synthetic demo only; unavailable in either restricted production profile. Synthetic organization ID/type, unchanged canonical verified flag, independent local review state, revision and member count; filter exact ID or type substring, bounded paging. No actual licensing. |
| GET `/api/v1/admin/demo-oversight/organizations/{id}/members` | Active demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Existing synthetic org scoped roster redacted ID/role/active, cap200 else 413. No contact or license. |
| PATCH `/api/v1/admin/demo-oversight/organizations/{id}/members/{userId}` | Active demo super_admin | member, expectedRevision, reason, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact optimistic shared organization revision; existing active compatible role only, cap200, removal refuses linked history/current active work/last active same-role member. Changing membership cannot change global role; removal revokes sessions to prevent stale scope. |
| PATCH `/api/v1/admin/demo-oversight/organizations/{id}/review` | Active demo super_admin | reviewStatus, expectedRevision, reason, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact optimistic shared organization revision; training reviewed/needs changes only; unchanged actual verified flag and global roles. |
| GET `/api/v1/admin/demo-oversight/organizations/{id}/history` | Active demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Newest max1000 append-only synthetic organization review and membership history with fixed action/reason, admin actor and optional member ID, no personal content. |

| GET `/api/v1/admin/demo-queue/status` | Active demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Actual database ping even if queue disabled; Redis ping and actual counts required for reachability, worker heartbeat null unless recent <=90 seconds. Disabled/unavailable Redis counts, heartbeat and deadLetters null. Retained failed count is local failed jobs, not separate external dead-letter archive; completed and failed cap1000 with lazy 24-hour age pruning. Only fixed local reminder_delivery/article_publication jobs; no HTTP enqueue, raw job data, private identity, credentials, external notification/payment or clinical workflow. |

| GET `/api/v1/demo-patient-preferences` | Active demo patient owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own display timezone defaults IST, standard text, reduced motion/contrast off, no fictional address; preferred language synchronized with interface and patient profile en/hi/mr/gu. Ten fixed city/state training PIN-prefix options, not authoritative PIN database. |
| PATCH `/api/v1/demo-patient-preferences` | Active demo patient owner | timezone, textScale, reducedMotion, highContrast, address, preferredLanguage | 200 | Synthetic demo only; unavailable in either restricted production profile. Strict full own display preference and optional all-or-null address. Validate fixed city/state and six-digit matching training PIN prefix. Atomic language sync. Display timezone does not change scheduling IST or actual location. |
| GET `/api/v1/demo-event-delivery` | Active demo account owner | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Own newest100 event metadata/status/attempts, opt-in default false and eight fixed event types. No raw key, message content, actual medical data or other user information. |
| PATCH `/api/v1/demo-event-delivery/preference` | Active demo account owner | enabled | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit independent local opt-in. Disable cancels own PENDING/RETRY rows; no restoration or retroactive delivery. Future actual domain transitions only, no arbitrary event enqueue. |
| POST `/api/v1/demo-event-delivery/check` | Active demo account owner | confirmedLocalDemo | 200 | Synthetic demo only; unavailable in either restricted production profile. Explicit manual local owner check of at most20 due eligible events; recheck active/opt-in/quiet hours and persisted maintenance pause in each transaction. Generic in-app body, atomic notification+receipt; at most3 attempts total with exponential backoff, FAILED terminal, no external transport or automatic worker. |
| GET `/api/v1/admin/demo-event-status` | Active demo super_admin | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Redacted actual synthetic event status aggregates; automatic indicates configured local queue only; running worker and owner automatic opt-in required. No owner IDs, raw event content or external delivery. |
| GET `/api/v1/demo-hospital-journey` | Demo patient owner or active scoped hospital_admin/receptionist | hospitalId, state, page, limit | 200 | Synthetic demo only; unavailable in either restricted production profile. Own or current scoped active hospital membership list, optional synthetic hospital filter, state all/active/terminal, page1..100 limit1..50 default25. Redacted metadata; no patient identity or clinical reason. |
| POST `/api/v1/demo-hospital-journey` | Active demo patient owner | hospitalId, confirmedTraining | 201 | Synthetic demo only; unavailable in either restricted production profile. Explicit fictional walk-in journey request to eligible synthetic hospital with open training intake and active compatible staff. One active journey per patient globally. No real care, bed or clinical admission. |
| PATCH `/api/v1/demo-hospital-journey/{id}` | Demo patient owner or active scoped hospital_admin/receptionist | action, expectedRevision, confirmedTraining | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact current revision and role-specific lifecycle: REQUESTED→staff ACCEPTED/DECLINED or owner CANCELLED; ACCEPTED→staff CHECKED_IN or owner CANCELLED; CHECKED_IN→staff OPD_COMPLETED/ADMISSION_PROPOSED or owner CANCELLED; ADMISSION_PROPOSED→owner ADMISSION_CONFIRMED/CANCELLED; ADMISSION_CONFIRMED→staff ADMITTED or owner CANCELLED; ADMITTED→staff DISCHARGED only. Terminal immutable, active gates rechecked; same transaction eligible opted-in outbox event; no actual admission, bed or medical care. |
| GET `/api/v1/demo-hospital-journey/{id}/history` | Demo patient owner or active scoped hospital_admin/receptionist | — | 200 | Synthetic demo only; unavailable in either restricted production profile. Exact own/current scoped journey history by revision, actor role only and timestamp; no actor/patient identity or medical values. |

## Verification inventory (tests defined in source)

These tests exercise workflows and boundaries, not necessarily every branch of every route. Source test names are listed without implying they ran in the current commit. See the exact GitHub Actions run and logs for execution evidence.

### Backend integration suite (106 declared; 37 base, 5 P1, 3 P2, 5 P3, 4 P4, 4 P5, 3 P6, 3 P7, 4 P8, 4 P9, 4 P10, 4 P11, 3 P12, 5 P13, 4 P15 and 2 P16, 3 P17, 4 P18, 2 P19, 3 P20)

- **I01:** auth: no self-escalation, origin gate, protected session
- **I02:** concurrent booking and cancellation isolate patient records
- **I03:** same patient cannot hold overlapping slots with separate providers
- **I04:** unverified non-demo provider cannot list sensitive appointments
- **I05:** patient record access and consent revocation
- **I06:** measurement units validated, account ownership enforced
- **I07:** demo pharmacy request is catalog restricted and reviewer scoped
- **I08:** lab request respects catalog, date, ownership and scoped reviewer
- **I09:** insurance inquiry rejects non-demo references; onboarding never grants privileges
- **I10:** non-demo accounts cannot create synthetic service requests
- **I11:** same-provider reschedule preserves old slot on failure, records success
- **I12:** family and passport ownership, public bearer privacy and revocation
- **I13:** concurrent synthetic hospital reservations preserve unique active bed
- **I14:** self export is account-scoped and excludes credentials, deactivation revokes sessions and passports
- **I15:** inactive patient gate blocks a request racing deactivation
- **I16:** scoped demo appointment conversation and draft sharing enforce participants and stage
- **I17:** demo laboratory draft metadata scoped to assigned reviewer and owning patient
- **I18:** opted-in synthetic support ticket conversations and access revocation
- **I19:** record attachments are bounded synthetic text, integrity verified and owner only
- **I20:** demo platform-help CMS draft moderation and public visibility
- **I21:** demo reviews require completed owned appointment, moderation and real aggregate
- **I22:** emergency training accepts fixed scenarios only and scoped educational review
- **I23:** isolated test still enforces bounded request throttling
- **I24:** refresh rotates, logout invalidates current session
- **I25:** account security: owner-only sessions, stable refresh identity, password change and logout-all
- **I26:** favorites: account scoping, matching visible provider, idempotent add and remove
- **I27:** health trends: own patient-entered samples, IST calendar window, numeric aggregation
- **I28:** machine readable OpenAPI published without authentication or secret values
- **I29:** demo administrative waitlist is unique, owner/provider scoped and never creates appointment
- **I30:** demo appointment queue scoped transitions, duplicate guard and appointment state independence
- **I31:** notification display preferences and bulk mark are owner private
- **I32:** redacted demo audit aggregates only for demo super admin
- **I33:** Gemini preview is disabled in isolated tests and rejects free text or unauthorized role
- **I34:** random simulated payment is owner-only, explicit, persisted and never affects real services
- **I35:** demo-only account action transport, hashed purpose/expiry/single-use tokens and session revocation
- **I36:** private calendar export and provider leave exclusion, conflict, cancel and owner scope
- **I37:** optional demo MFA enrollment, replay, single-use backups, fail-closed config, recovery and disable

- **I38:** synthetic own goals, overlap guards, bounded custom report, private CSV/PDF.
- **I39:** IST adherence, snooze, skip precedence, private refill.
- **I40:** public and private typed search, literal escaping, owner isolation, pagination, uppercase API path no-store regression.
- **I41:** local reminder opt-in, quiet hours, concurrency idempotence, category inbox and read ownership.

- **I42:** own bounded export includes goal, refill/snooze, delivery preferences and receipt metadata; cross-owner denial.

- **I43:** consent-scoped support metadata, concurrent claim, actual assigned-worker content scope, admin assignment/revocation.
- **I44:** draft schedule, review invalidation, idempotent due publish, own explicit library.
- **I45:** feedback revision reset, provider moderated replies and revision-bound reports, public/outdated/withdrawn scope.

- **I46:** own bounded IST calendar, no identities, slot scope and leave conflicts.
- **I47:** one-time synthetic check-in, reissue/revoke/expiry, concurrent consume and cancellation.
- **I48:** nonprescription synthetic batch/stock adjustment, concurrent balance and membership guard.
- **I49:** reviewed synthetic lab request, ordered sample-chain state and membership denial.
- **I50:** synthetic hospital shift conflict, equipment lifecycle and redacted bed provenance.

- **I51:** explicit synthetic account locale preference validated and owner-isolated.
- **I52:** fictional contact preference strict all-or-null fields and actual private redacted account summary PDF.
- **I53:** Socket.IO exact Origin/cookie, authorized real REST message metadata, typing and monotonic receipts, logout disconnect.
- **I54:** support consent/assignment scoped metadata disconnects former worker.

- **I55:** own stable fictional readiness ID/checklist and private PDF.
- **I56:** own synthetic training ledger and actual local PDF/CSV, no settlement or cross-owner access.
- **I57:** deterministic explicit directory filters and own earlier same-provider/day queue estimates.
- **I58:** bounded synthetic aggregate cohorts, actual support-resolution transitions and consent/assignment privacy, CSV/PDF/XLSX.

- **I59:** fictional note categories, escaped search, IST filters/pagination, owner-scope immutable concurrent amendments.
- **I60:** owner-authored educational draft revision access, exact share revision/concurrent stale-share prevention and redacted metadata PDF.
- **I61:** fictional policy date bounds, owner and scoped claim states, archive and IDOR guards.

- **I62:** scoped sample assignment, legacy claim, transfer, stale reclaim, immutable administrative history.
- **I63:** scoped supplier/purchase exercise, atomic once-only stock receipt, movement provenance and expiry analytics.
- **I64:** scoped branch/department placement, real synthetic service gates, maintenance and overlapping room schedule.
- **I65:** wishlist/cart exact-once local checkout, availability, owner isolation and existing request lifecycle.
- **I66:** scoped lab packages, illustrative price, calendar and date request lifecycle.
- **I67:** synthetic bounded lock, generic errors, private alerts, current-session unlock, expiry and recovery resets lock.
- **I68:** fictional vaccine marker owner isolation, date edit/due record/cancel persistence.
- **I69:** elapsed adherence, private expiry, immutable exact shared draft import.
- **I70:** scoped family grants, actor-owned booking linkage, markers, revocation and deletion guard.
- **I71:** all fictional metric options, paired BP, private opt-in, historical comparison.
- **I72:** user-set goals, progress, local repeat-safe reminder receipt.
- **I73:** explicit own fictional newsletter consent, repeat-safe revoke and isolation, no mail endpoint.
- **I74:** structured safe help content, exact hash and local refs only.
- **I75:** all three eligible synthetic workflow feedback types, revision isolation and scoped moderation.
- **I76:** actual local flags, maintenance gates, tracked jobs, import counts and truthful absent backup evidence.
- **I77:** independent profile revision/approved advanced filters and ordinary booking gate.
- **I78:** scoped provider calendar actual historical counts and owner-confirmed follow-up/referral.
- **I79:** durable fictional invoice, one attempt/refund immutable and redacted growth/financial exports.
- **I80:** scoped explicit branch allocation, report and unassigned appointment metadata.
- **I81:** explicit owner realtime notification opt-in, metadata-only real REST read, opt-out and logout.
- **I82:** actual indexed public FULLTEXT and deterministic scoped type/distance/filtering.
- **I83:** explicit selected public recent owner isolation, archived-source redaction, actual redacted public overview.
- **I84–I85:** every synthetic role actual scoped metrics and own activity, owner count changes isolated.
- **I86–I88:** redacted synthetic account oversight, active-work/stale-revision/session revocation; organization compatible membership, review not licensure, history/last member guards; suspension refuses new consent and reactivation does not restore.
- **I89–I90:** exact owner/scoped staff walk-in workflow, explicit admission confirmation, terminal OPD/discharge, cancel, stale revision race, gate and member revocation.
- **I91:** owner-only Gujarati, accessibility/display timezone and bounded fictional address.
- **I92:** actual domain event, own opt-in, bounded idempotent local delivery/retry/failure, quiet and pause.
- **I93:** actual fixed-topic help, exact current reviewed source and owner history/deletion.
- **I94:** actual exact reviewed booking, expiry/selection race, own receipt/attachment/calendar.
- **I95–I97:** new actual event transitions; strict pure SDP/local ICE validation; actual MySQL participant scope, dual consent, ephemeral ordered signaling and revocation. Pure validation is one of the core suite declarations, not a database test.

### Backend unit suite (16 declared; initial 11 below, plus 5 restricted-configuration/grant cases)

- **U01:** appointment transitions prevent reopening closed statuses
- **U02:** timestamp normalizes to UTC
- **U03:** resource ids reject negative and decimal
- **U04:** measurement units are explicit
- **U05:** service request review cannot imply fulfillment or reopen a completed request
- **U06:** demo hospital reserved bed only released by reviewer and request never admits patient
- **U07:** Gemini adapter sends only fixed public platform topic to official HTTPS API
- **U08:** Gemini adapter rejects unapproved provider text, blocked or unexpected output and HTTP failure
- **U09:** Gemini adapter rejects unsafe model paths or absent key before any call
- **U10:** MFA encrypted secret is authenticated and bound to account, never interchangeable
- **U11:** TOTP replay window and account-specific hashed backup codes

- **U12–U16:** restricted production configuration, private file secrets, exact API allowlist, least-privilege grants, scheduling profile isolation.

- **I98–I101:** actual owner bento and owner list pagination/filter total isolation; approved immutable fee exercise and dedicated browser fixture through actual approval API.
- **I102–I103:** exact owner fictional demographic presets and linked metadata, strict validation/clear/isolation; dedicated 240-note load fixture with actual deep-page check.

- **I104–I106:** actual durable opt-in versus baseline fallback; due discovery/current freshness and stale retry cancellation; actual domain transitions, private one-path delivery.

### Browser suite (94 declared; base 19 plus 7 P1, 3 P2, 6 P3, 4 P4, 6 P5, 3 P6, 3 P7, 4 P8, 4 P9, 4 P10, 5 P11, 4 P12, 8 P13, 4 P15 and 3 P16, 1 P17, 4 P18, 1 P19, 1 P20)

- **B01:** public home and directory adapt to mobile without overflow
- **B02:** seeded synthetic patient logs in, reads profile and saves personal note
- **B03:** synthetic patient creates administrative pharmacy, lab, insurance and onboarding requests
- **B04:** synthetic family, temporary passport, private export and hospital intake
- **B05:** synthetic appointment reschedules with the same provider and can be cancelled
- **B06:** synthetic personal text attachment and explicitly shared support conversation
- **B07:** synthetic appointment participant messages and explicitly shared doctor drafts
- **B08:** synthetic lab request reviewed by scoped technician and shared report
- **B09:** demo administrator drafts, edits, publishes and archives original platform help
- **B10:** synthetic completed appointment feedback is moderated, public, then withdrawn
- **B11:** emergency information is real 112 link only, training exercise is synthetic scoped review
- **B12:** own sessions revoke, sign-out everywhere and password change on an isolated synthetic account
- **B13:** saved synthetic providers, actual trend aggregation and keyboard navigation
- **B14:** measure automated accessibility of public landing and synthetic dashboard
- **B15:** demo coordination requests, notification preferences and redacted audit
- **B16:** integration status and local payment practice remain nonclinical and role scoped
- **B17:** sandbox account actions are disabled by default and action fragment is removed
- **B18:** appointment export is local and redacted; synthetic doctor leave records and cancels
- **B19:** dedicated synthetic account enrolls local MFA, uses one-time backups, and disables it

- **B20–B21:** synthetic owner measurement goals, real exports, reminder adherence/snooze/skip/refill.
- **B22–B24:** nine viewport matrix, ten-role keyboard/axe, public-only offline PWA cache and private exclusions.

- **B25–B26:** global keyboard search and private isolation, local notification settings and categorized inbox.
- **B27:** synthetic shared support workflow, redacted admin assignment and consent revoke.
- **B28–B29:** reviewed article schedule/library, feedback edit/report/current-revision independently moderated provider reply.

- **B30:** synthetic calendar and timed check-in controls.
- **B31–B33:** fictional pharmacy stock movements, lab specimen-chain stages, hospital shift/equipment/bed metadata.
- **B34–B35:** actual two-version safe PWA updates and educational SEO public-only metadata. A separate restricted-production SEO scenario verifies no indexable sitemap (source P3 pwa-seo.spec.ts).

- **B36:** synthetic owner preferences, redacted PDF, deliberate local QR export.
- **B37:** two eligible demo support participants with REST update, typing/read signals and revoke disconnect.

- **B38–B39:** Hindi/Marathi preference persists per account and stays isolated; localized public navigation fits mobile and keyboard selection.

Separate offline legacy-projection rehearsal: 6 tests for strict fictional mapping and no DB/source access; canonical fixture produces 14 rows. In the distinct isolated importer suite, a second declared scenario checks actual 14-row canonical import and repeat no-op. No exact runtime pass claim here. See [legacy-demo-rehearsal](legacy-demo-rehearsal.md).

- **B40–B41:** stable owner readiness and private checklist PDF, isolated synthetic payment ledger and export.
- **B42–B43:** synthetic admin aggregates and actual CSV/PDF/XLSX downloads, support-worker scope/no admin exports.
- **B44–B45:** directory filter explanations and actual earlier-entry own queue estimate without other patient identities.

- **B46:** owner note categories/filters and immutable history across optimistic amendment.
- **B47:** educational doctor amendments, scoped revisions and patient shared-final-only PDF.
- **B48:** fictional policy dates, claim exercise/reviewer scope and archive without real insurance.

- **B49:** synthetic hospital branch/workforce/service gates, maintenance and room workflow.
- **B50–B51:** fictional supplier receipt exactly one stock movement/analytics; sample assignment release blocks stage until claimed again.
- **B52–B55:** bounded security lock/unlock and own alert; fictional vaccination marker planning; synthetic shopping cart/receipt; scoped lab package date request.
- **B56–B59:** paired descriptive metrics and comparative chart modes; private cycle marker, goal and due reminder; synthetic reminder expiry/import; scoped family schedule.
- **B60–B63:** safe structured help, own newsletter consent, independent service feedback moderation and local admin flags/receipts.
- **B64–B68:** independently reviewed provider filters and calendar/confirmed plan; fictional invoice, training branch reports and actual redacted daily/admin report observations.
- **B69–B72:** advanced public search, explicit private recents; default-off private realtime inbox watches actual unread updates/refetch and opt-out; all 23 landing sections, actual synthetic counts, city selection, accessible pulse and brand assets; actual patient/appointment/doctor/admin desktop/mobile captures.
- **B73–B80:** five actual role dashboards; synthetic admin suspension/review history; exact allowlisted instruction copy; compiled landing defers dashboard feature chunks.
- **B81–B84:** Gujarati selected interface; owner accessibility/address/timezone preference; synthetic admission/OPD role scope; owner opted-in manual event check with repeat-safe delivery.
- **B85–B87:** fixed private help/history source revocation and deletion; self exact booking snapshot, single confirmation, receipt and calendar; delegated booking revocation and redacted family.
- **B88:** native two-context peer canvas video, consent/leave/rejoin, cancellation and hung signaling heartbeat teardown; no device access.
- **B89–B92:** actual comprehensive patient bento; owner list explorer server total/filter; exact independently reviewed provider fee exercise; all ten roles scoped dashboard/profile/security/notification and mobile containment.
- **B93:** exact explicit fictional demographic preset confirmation, persistence, clear and other account/linked settings isolation.
- **B94:** actual owner independent due preference and saved-provider subscription workflow, scope and opt-out.

### Direct HTTP-call references in integration test source

This companion matrix is a conservative static trace of literal calls and common ID interpolations in the integration test source. Dynamic helper/loop calls, browser coverage, invalid URL calls, and indirect assertions may be omitted. A dash means no direct uniquely matched source call, not proof of missing coverage. A reference does not imply a pass or full branch coverage.

| Method & route | Direct source test IDs |
|---|---|
| GET `/health` | — |
| GET `/health/ready` | — |
| POST `/api/v1/auth/register` | I01, I10, I25, I26, I27, I34 |
| POST `/api/v1/auth/login` | I01, I04, I07, I08, I09, I13, I14, I15, I17, I18, I20, I21, I22, I25, I29, I30, I31, I32, I33, I34, I35, I36, I37 |
| GET `/api/v1/auth/me` | I01, I09, I14, I24, I25, I27, I35, I37 |
| POST `/api/v1/auth/refresh` | I14, I24, I25, I37 |
| POST `/api/v1/auth/logout` | I24 |
| GET `/api/v1/specialties` | I23 |
| GET `/api/v1/doctors` | — |
| GET `/api/v1/doctors/{id}/slots` | I36 |
| GET `/api/v1/appointments` | I01, I02, I04 |
| POST `/api/v1/appointments` | I02, I03, I30, I36 |
| PATCH `/api/v1/appointments/{id}/cancel` | I02, I30, I36 |
| PATCH `/api/v1/appointments/{id}/reschedule` | I11, I30 |
| PATCH `/api/v1/appointments/{id}/status` | I02, I16, I21, I30 |
| GET `/api/v1/availability` | — |
| POST `/api/v1/availability` | I36 |
| GET `/api/v1/patients/profile` | — |
| PATCH `/api/v1/patients/profile` | — |
| GET `/api/v1/reminders` | — |
| POST `/api/v1/reminders` | — |
| PATCH `/api/v1/reminders/{id}` | — |
| POST `/api/v1/reminders/{id}/log` | — |
| GET `/api/v1/medical-records` | I05, I14 |
| POST `/api/v1/medical-records` | I05, I14 |
| GET `/api/v1/consents` | — |
| POST `/api/v1/consents` | I05, I14 |
| PATCH `/api/v1/consents/{id}/revoke` | I05 |
| GET `/api/v1/notifications` | I31 |
| PATCH `/api/v1/notifications/{id}/read` | — |
| GET `/api/v1/support` | — |
| POST `/api/v1/support` | I18 |
| GET `/api/v1/pharmacies` | I07, I15 |
| GET `/api/v1/laboratories` | I08 |
| GET `/api/v1/hospitals` | I13 |
| GET `/api/v1/insurers` | — |
| GET `/api/v1/medicines` | I07, I15 |
| GET `/api/v1/lab-tests` | I08 |
| GET `/api/v1/orders` | I07 |
| POST `/api/v1/orders` | I07, I15 |
| PATCH `/api/v1/orders/{id}/status` | I07 |
| GET `/api/v1/lab-bookings` | I08 |
| POST `/api/v1/lab-bookings` | I08 |
| PATCH `/api/v1/lab-bookings/{id}/status` | I08 |
| GET `/api/v1/insurance` | — |
| POST `/api/v1/insurance` | I09, I10 |
| PATCH `/api/v1/insurance/{id}/status` | I09 |
| GET `/api/v1/organizations/applications` | I09 |
| POST `/api/v1/organizations/applications` | I09 |
| PATCH `/api/v1/organizations/applications/{id}/status` | I09 |
| GET `/api/v1/workspace` | I09 |
| GET `/api/v1/family` | I12 |
| POST `/api/v1/family` | I12 |
| PATCH `/api/v1/family/{id}` | I12 |
| DELETE `/api/v1/family/{id}` | I12 |
| GET `/api/v1/hospital-beds` | I13 |
| GET `/api/v1/hospital-intake` | — |
| POST `/api/v1/hospital-intake` | I13 |
| PATCH `/api/v1/hospital-intake/{id}/status` | I13 |
| GET `/api/v1/users/me/export` | I14, I34, I35, I37, I42, I43, I44, I45 |
| POST `/api/v1/users/me/deactivate` | I14 |
| GET `/api/v1/appointment-messages/{appointmentId}` | I16 |
| POST `/api/v1/appointment-messages/{appointmentId}` | I16 |
| GET `/api/v1/consultation-notes/{appointmentId}` | I16 |
| POST `/api/v1/consultation-notes/{appointmentId}` | I16 |
| PATCH `/api/v1/consultation-notes/{appointmentId}/{id}/share` | expectedRevision (optional only at revision 1) |
| GET `/api/v1/prescription-drafts/{appointmentId}` | I16 |
| POST `/api/v1/prescription-drafts/{appointmentId}` | I16 |
| PATCH `/api/v1/prescription-drafts/{appointmentId}/{id}/share` | expectedRevision (optional only at revision 1) |
| GET `/api/v1/lab-bookings/{id}/report` | I17 |
| POST `/api/v1/lab-bookings/{id}/report` | I17 |
| PATCH `/api/v1/lab-bookings/{id}/report/{reportId}/share` | — |
| GET `/api/v1/support/demo-queue` | I18 |
| PATCH `/api/v1/support/{id}/status` | I18 |
| PATCH `/api/v1/support/{id}/revoke-share` | I18 |
| GET `/api/v1/support/{id}/messages` | I18 |
| POST `/api/v1/support/{id}/messages` | I18 |
| GET `/api/v1/medical-records/{id}/attachments` | I19 |
| POST `/api/v1/medical-records/{id}/attachments` | I19 |
| GET `/api/v1/medical-records/{recordId}/attachments/{id}/download` | — |
| GET `/api/v1/articles` | I20 |
| GET `/api/v1/articles/{id}` | I20 |
| GET `/api/v1/admin/articles` | — |
| POST `/api/v1/admin/articles` | I20 |
| PATCH `/api/v1/admin/articles/{id}` | I20 |
| PATCH `/api/v1/admin/articles/{id}/status` | I20 |
| GET `/api/v1/reviews` | I21 |
| POST `/api/v1/reviews` | I21 |
| GET `/api/v1/reviews/summary` | I21 |
| GET `/api/v1/reviews/mine` | — |
| PATCH `/api/v1/reviews/{id}/withdraw` | I21 |
| GET `/api/v1/admin/reviews` | — |
| PATCH `/api/v1/admin/reviews/{id}/status` | I21 |
| GET `/api/v1/emergency/info` | I22 |
| GET `/api/v1/emergency/training-centers` | I22 |
| GET `/api/v1/emergency/exercises` | I22 |
| POST `/api/v1/emergency/exercises` | I22 |
| PATCH `/api/v1/emergency/exercises/{id}/status` | I22 |
| GET `/api/v1/health-tracking` | I06 |
| POST `/api/v1/health-tracking` | I06, I27 |
| GET `/api/v1/health-passport` | I12 |
| POST `/api/v1/health-passport` | I12, I14 |
| GET `/api/v1/health-passport/share` | I12, I14 |
| PATCH `/api/v1/health-passport/{id}/revoke` | I12 |
| GET `/api/v1/auth/sessions` | I25 |
| GET `/api/v1/auth/login-history` | I25 |
| PATCH `/api/v1/auth/sessions/{id}/revoke` | I25 |
| POST `/api/v1/auth/logout-all` | I25 |
| POST `/api/v1/auth/password/change` | I25 |
| GET `/api/v1/favorites` | I26 |
| POST `/api/v1/favorites` | I26 |
| DELETE `/api/v1/favorites/{entityType}/{entityId}` | I26 |
| GET `/api/v1/health-tracking/trends` | I27 |
| GET `/api-docs` | I28 |
| GET `/openapi.json` | — |
| GET `/api/v1/appointment-waitlist` | I29 |
| POST `/api/v1/appointment-waitlist` | I29 |
| PATCH `/api/v1/appointment-waitlist/{id}/status` | I29 |
| GET `/api/v1/appointment-queue` | I30 |
| POST `/api/v1/appointment-queue` | I30 |
| PATCH `/api/v1/appointment-queue/{id}/status` | I30 |
| GET `/api/v1/notifications/preferences` | I31 |
| PATCH `/api/v1/notifications/preferences` | I31 |
| PATCH `/api/v1/notifications/read-all` | I31 |
| GET `/api/v1/admin/audit/summary` | I32 |
| GET `/api/v1/integrations/status` | I33 |
| POST `/api/v1/integrations/ai/help-preview` | I33 |
| GET `/api/v1/integrations/payments/demo` | I34 |
| POST `/api/v1/integrations/payments/demo` | I34 |
| GET `/api/v1/auth/action-status` | I35 |
| POST `/api/v1/auth/email-verification/request` | I35 |
| POST `/api/v1/auth/email-verification/confirm` | I35 |
| POST `/api/v1/auth/password-recovery/request` | I35, I37 |
| POST `/api/v1/auth/password-recovery/confirm` | I35, I37 |
| GET `/api/v1/appointments/{id}/calendar.ics` | — |
| GET `/api/v1/availability/leave` | — |
| POST `/api/v1/availability/leave` | I36 |
| PATCH `/api/v1/availability/leave/{id}/cancel` | I36 |
| GET `/api/v1/auth/mfa/status` | I37 |
| POST `/api/v1/auth/mfa/enroll` | I37 |
| POST `/api/v1/auth/mfa/enable` | I37 |
| POST `/api/v1/auth/mfa/cancel` | I37 |
| POST `/api/v1/auth/mfa/disable` | I37 |
| GET `/api/v1/system/capabilities` | — |
| GET `/api/v1/health-tracking/goals` | I38 |
| POST `/api/v1/health-tracking/goals` | I38 |
| PATCH `/api/v1/health-tracking/goals/{id}` | I38 |
| GET `/api/v1/health-tracking/report` | I38 |
| GET `/api/v1/health-tracking/export.csv` | I38 |
| GET `/api/v1/health-tracking/export.pdf` | I38 |
| GET `/api/v1/reminders/adherence` | I39 |
| POST `/api/v1/reminders/{id}/snooze` | I39 |
| PATCH `/api/v1/reminders/{id}/refill` | I39 |
| GET `/api/v1/search` | I40 |
| GET `/api/v1/search/private` | I40 |
| GET `/api/v1/notifications/delivery-preferences` | I41 |
| PATCH `/api/v1/notifications/delivery-preferences` | I41 |
| POST `/api/v1/notifications/check-reminders` | I41 |
| GET `/api/v1/notifications/inbox` | I41 |
| GET `/api/v1/support-workflow/queue` | I43 |
| GET `/api/v1/support-workflow/{id}` | I43 |
| PATCH `/api/v1/support-workflow/{id}` | I43 |
| GET `/api/v1/admin/operations/support` | I43 |
| PATCH `/api/v1/admin/operations/support/{id}/assignment` | I43 |
| GET `/api/v1/admin/operations/summary` | I43 |
| GET `/api/v1/article-library` | I44 |
| PATCH `/api/v1/article-library/{id}` | I44 |
| GET `/api/v1/admin/article-schedules` | I44 |
| POST `/api/v1/admin/article-schedules/publish-due` | I44 |
| POST `/api/v1/admin/article-schedules/{articleId}` | I44 |
| PATCH `/api/v1/admin/article-schedules/{articleId}/cancel` | I44 |
| PATCH `/api/v1/review-tools/{id}/edit` | I45 |
| POST `/api/v1/review-tools/{id}/report` | I45 |
| GET `/api/v1/review-tools/provider` | I45 |
| POST `/api/v1/review-tools/{id}/reply` | I45 |
| GET `/api/v1/review-tools/admin/reports` | I45 |
| PATCH `/api/v1/review-tools/admin/reports/{id}` | I45 |
| GET `/api/v1/review-tools/admin/replies` | I45 |
| PATCH `/api/v1/review-tools/admin/replies/{reviewId}` | I45 |
| GET `/api/v1/provider-calendar` | I46 |
| PATCH `/api/v1/provider-calendar/slots/{id}` | I46 |
| POST `/api/v1/demo-checkin/appointments/{id}/token` | I47 |
| PATCH `/api/v1/demo-checkin/appointments/{id}/revoke` | I47 |
| POST `/api/v1/demo-checkin/consume` | I47 |
| GET `/api/v1/operational-tools/pharmacy` | I48 |
| POST `/api/v1/operational-tools/pharmacy/batches` | I48 |
| PATCH `/api/v1/operational-tools/pharmacy/batches/{id}/stock` | I48 |
| GET `/api/v1/operational-tools/pharmacy/batches/{id}/movements` | I48 |
| GET `/api/v1/operational-tools/laboratory` | I49 |
| POST `/api/v1/operational-tools/laboratory/{requestId}/start` | I49 |
| PATCH `/api/v1/operational-tools/laboratory/{requestId}/stage` | I49 |
| GET `/api/v1/operational-tools/laboratory/{requestId}/history` | I49 |
| GET `/api/v1/operational-tools/hospital` | I50 |
| POST `/api/v1/operational-tools/hospital/shifts` | I50 |
| PATCH `/api/v1/operational-tools/hospital/shifts/{id}/cancel` | I50 |
| POST `/api/v1/operational-tools/hospital/equipment` | I50 |
| PATCH `/api/v1/operational-tools/hospital/equipment/{id}/status` | I50 |
| GET `/robots.txt` | — (browser SEO scenario) |
| GET `/sitemap.xml` | — (browser SEO scenario) |
| GET `/api/v1/demo-realtime/status` | I53, I54 |
| GET `/api/v1/ui-preferences` | I51 |
| GET `/api/v1/profile-tools` | I52 |
| PATCH `/api/v1/ui-preferences` | I51 |
| PATCH `/api/v1/profile-tools` | I52 |
| GET `/api/v1/profile-tools/summary.pdf` | I52 |
| GET `/api/v1/admin/reports` | I58 |
| GET `/api/v1/admin/reports/download` | I58 |
| GET `/api/v1/support-workflow/analytics` | I58 |
| GET `/api/v1/demo-readiness` | I55 |
| POST `/api/v1/demo-readiness` | I55 |
| PATCH `/api/v1/demo-readiness` | I55 |
| GET `/api/v1/demo-readiness/card.pdf` | I55 |
| GET `/api/v1/demo-billing` | I56 |
| GET `/api/v1/demo-billing/report.csv` | I56 |
| GET `/api/v1/demo-billing/{id}/statement.pdf` | I56 |
| GET `/api/v1/demo-directory-match` | I57 |
| GET `/api/v1/demo-queue-estimates` | I57 |
| GET `/api/v1/demo-record-tools` | I59 |
| POST `/api/v1/demo-record-tools` | I59 |
| PATCH `/api/v1/demo-record-tools/{id}` | I59 |
| GET `/api/v1/demo-record-tools/{id}/history` | I59 |
| GET `/api/v1/demo-draft-history/{kind}/{appointmentId}/{draftId}` | I60 |
| PATCH `/api/v1/demo-draft-history/{kind}/{appointmentId}/{draftId}` | I60 |
| GET `/api/v1/demo-draft-history/{kind}/{appointmentId}/{draftId}/statement.pdf` | I60 |
| GET `/api/v1/insurance-policies` | I61 |
| POST `/api/v1/insurance-policies` | I61 |
| PATCH `/api/v1/insurance-policies/{id}` | I61 |
| DELETE `/api/v1/insurance-policies/{id}` | I61 |
| GET `/api/v1/insurance-claims` | I61 |
| POST `/api/v1/insurance-claims` | I61 |
| PATCH `/api/v1/insurance-claims/{id}/status` | I61 |
| GET `/api/v1/demo-lab-assignment` | I62 |
| PATCH `/api/v1/demo-lab-assignment/samples/{id}` | I62 |
| GET `/api/v1/demo-lab-assignment/samples/{id}/history` | I62 |
| GET `/api/v1/demo-pharmacy-supply` | I63 |
| POST `/api/v1/demo-pharmacy-supply/suppliers` | I63 |
| POST `/api/v1/demo-pharmacy-supply/purchases` | I63 |
| PATCH `/api/v1/demo-pharmacy-supply/purchases/{id}` | I63 |
| GET `/api/v1/demo-pharmacy-supply/analytics` | I63 |
| GET `/api/v1/demo-hospital-admin/organizations` | I64 |
| GET `/api/v1/demo-hospital-admin/{hospitalId}` | I64 |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/branches` | I64 |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/departments` | I64 |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/rooms` | I64 |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/maintenance` | I64 |
| POST `/api/v1/demo-hospital-admin/{hospitalId}/room-sessions` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/hours` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/settings` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/staff-assignments/{staffId}` | I64 |
| DELETE `/api/v1/demo-hospital-admin/{hospitalId}/staff-assignments/{staffId}` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/maintenance/{id}` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/room-sessions/{id}` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/branches/{id}/archive` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/departments/{id}/archive` | I64 |
| PATCH `/api/v1/demo-hospital-admin/{hospitalId}/rooms/{id}/archive` | I64 |

| GET `/api/v1/demo-security` | I67 |
| PATCH `/api/v1/demo-security/alerts/{id}/read` | I67 |
| POST `/api/v1/demo-security/unlock` | I67 |
| GET `/api/v1/demo-vaccination` | I68 |
| POST `/api/v1/demo-vaccination` | I68 |
| PATCH `/api/v1/demo-vaccination/{id}` | I68 |
| PATCH `/api/v1/demo-vaccination/{id}/status` | I68 |
| GET `/api/v1/demo-pharmacy-shopping` | I65 |
| PUT `/api/v1/demo-pharmacy-shopping/wishlist` | I65 |
| PUT `/api/v1/demo-pharmacy-shopping/cart` | I65 |
| DELETE `/api/v1/demo-pharmacy-shopping/wishlist/{pharmacyId}/{medicineId}` | I65 |
| DELETE `/api/v1/demo-pharmacy-shopping/cart/{pharmacyId}/{medicineId}` | I65 |
| POST `/api/v1/demo-pharmacy-shopping/checkout` | I65 |
| GET `/api/v1/demo-lab-packages` | I66 |
| POST `/api/v1/demo-lab-packages/packages` | I66 |
| PATCH `/api/v1/demo-lab-packages/packages/{id}` | I66 |
| POST `/api/v1/demo-lab-packages/bookings` | I66 |
| PATCH `/api/v1/demo-lab-packages/bookings/{id}/status` | I66 |
| GET `/api/v1/demo-lab-packages/bookings/{id}/calendar.ics` | I66 |

| GET `/api/v1/demo-reminder-completion` | I69 |
| PATCH `/api/v1/demo-reminder-completion/reminders/{id}/expiry` | I69 |
| POST `/api/v1/demo-reminder-completion/import` | I69 |
| GET `/api/v1/demo-family-schedule` | I70 |
| POST `/api/v1/demo-family-schedule/members/{id}/delegates` | I70 |
| PATCH `/api/v1/demo-family-schedule/members/{id}/delegates/{grantId}/revoke` | I70 |
| POST `/api/v1/demo-family-schedule/members/{id}/bookings` | I70 |
| POST `/api/v1/demo-family-schedule/members/{id}/markers` | I70 |
| PATCH `/api/v1/demo-family-schedule/members/{id}/markers/{markerId}/status` | I70 |
| GET `/api/v1/demo-descriptive-health/options` | I71 |
| PATCH `/api/v1/demo-descriptive-health/preferences` | I71 |
| POST `/api/v1/demo-descriptive-health/measurements` | I71 |
| POST `/api/v1/demo-descriptive-health/blood-pressure` | I71 |
| GET `/api/v1/demo-descriptive-health/series` | I71 |
| GET `/api/v1/demo-descriptive-health/goals` | I72 |
| POST `/api/v1/demo-descriptive-health/goals` | I72 |
| PATCH `/api/v1/demo-descriptive-health/goals/{id}` | I72 |
| DELETE `/api/v1/demo-descriptive-health/goals/{id}` | I72 |
| GET `/api/v1/demo-descriptive-health/reminders` | I72 |
| POST `/api/v1/demo-descriptive-health/reminders` | I72 |
| PATCH `/api/v1/demo-descriptive-health/reminders/{id}` | I72 |
| POST `/api/v1/demo-descriptive-health/reminders/check` | I72 |
| POST `/api/v1/demo-descriptive-health/reminders/{id}/mark` | I72 |

| GET `/api/v1/demo-newsletter` | I73 |
| PATCH `/api/v1/demo-newsletter` | I73 |
| GET `/api/v1/demo-service-feedback/public` | I75 |
| GET `/api/v1/demo-service-feedback` | I75 |
| POST `/api/v1/demo-service-feedback` | I75 |
| PATCH `/api/v1/demo-service-feedback/reviews/{id}` | I75 |
| POST `/api/v1/demo-service-feedback/reviews/{id}/withdraw` | I75 |
| POST `/api/v1/demo-service-feedback/reviews/{id}/report` | I75 |
| GET `/api/v1/demo-service-feedback/provider` | I75 |
| POST `/api/v1/demo-service-feedback/reviews/{id}/reply` | I75 |
| GET `/api/v1/demo-service-feedback/admin` | I75 |
| PATCH `/api/v1/demo-service-feedback/admin/reviews/{id}` | I75 |
| PATCH `/api/v1/demo-service-feedback/admin/reviews/{id}/reply` | I75 |
| PATCH `/api/v1/demo-service-feedback/admin/reports/{id}` | I75 |
| GET `/api/v1/admin/operations-control` | I76 |
| PATCH `/api/v1/admin/operations-control/controls` | I76 |
| POST `/api/v1/admin/operations-control/jobs/{job}/run` | I76 |

| GET `/api/v1/demo-provider-tools/profile` | I77 |
| PATCH `/api/v1/demo-provider-tools/profile` | I77 |
| GET `/api/v1/demo-provider-tools/review` | I77 |
| PATCH `/api/v1/demo-provider-tools/review/{doctorId}` | I77 |
| GET `/api/v1/demo-provider-tools/calendar` | I78 |
| GET `/api/v1/demo-provider-tools/plans` | I78 |
| POST `/api/v1/demo-provider-tools/plans` | I78 |
| POST `/api/v1/demo-provider-tools/plans/{id}/book` | I78 |
| PATCH `/api/v1/demo-provider-tools/plans/{id}/cancel` | I78 |
| GET `/api/v1/demo-training-invoices` | I79 |
| POST `/api/v1/demo-training-invoices` | I79 |
| POST `/api/v1/demo-training-invoices/{id}/attempt` | I79 |
| POST `/api/v1/demo-training-invoices/{id}/refund` | I79 |
| GET `/api/v1/demo-training-invoices/{id}/document.pdf` | I79 |
| GET `/api/v1/demo-training-invoices/report.csv` | I79 |
| GET `/api/v1/demo-hospital-branch-reports/{hospitalId}` | I80 |
| GET `/api/v1/demo-hospital-branch-reports/{hospitalId}/download` | I80 |
| PATCH `/api/v1/demo-hospital-branch-reports/{hospitalId}/allocations/{kind}/{id}` | I80 |

| GET `/api/v1/demo-advanced-search/options` | I82 |
| GET `/api/v1/demo-advanced-search/public` | I82 |
| GET `/api/v1/demo-advanced-search/recents` | I83 |
| POST `/api/v1/demo-advanced-search/recents` | I83 |
| DELETE `/api/v1/demo-advanced-search/recents` | I83 |
| GET `/api/v1/demo-public-overview` | I83 |
| GET `/api/v1/demo-realtime/notification-preference` | I81 |
| PATCH `/api/v1/demo-realtime/notification-preference` | I81 |

| GET `/api/v1/demo-role-dashboard` | I84, I85 |
| GET `/api/v1/admin/demo-oversight/accounts` | I86 |
| PATCH `/api/v1/admin/demo-oversight/accounts/{id}/status` | I86, I88 |
| GET `/api/v1/admin/demo-oversight/accounts/{id}/history` | I86 |
| GET `/api/v1/admin/demo-oversight/organizations` | I87 |
| GET `/api/v1/admin/demo-oversight/organizations/{id}/members` | I87 |
| PATCH `/api/v1/admin/demo-oversight/organizations/{id}/members/{userId}` | I87 |
| PATCH `/api/v1/admin/demo-oversight/organizations/{id}/review` | I87 |
| GET `/api/v1/admin/demo-oversight/organizations/{id}/history` | I87 |

| GET `/api/v1/admin/demo-queue/status` | Q01 (separate isolated Redis/MySQL test) |

### Separate P14 source scenarios

- **Q01:** actual isolated Redis+MySQL fixed two-job UTC minute deduplication, reminder and publication effects, cross-process advisory lock, retained failed job after three actual failed receipts, authenticated admin redacted status. This is separate from the core 106 demo API scenarios.
- **D14–D15:** two expanded fixture offline cases, exact deterministic counts/provenance, malicious/partial changes and private atomic no-overwrite; total offline dataset source cases15.
- **D-Import03:** actual isolated TLS MySQL expanded 1,189-row mapped fixture import, receipt/source/relationships, exact repeat, changed-content/base-only refusal and drift check; separate from core browser/HTTP scenarios.

| GET `/api/v1/demo-patient-preferences` | I91 |
| PATCH `/api/v1/demo-patient-preferences` | I91 |
| GET `/api/v1/demo-event-delivery` | I92 |
| PATCH `/api/v1/demo-event-delivery/preference` | I92 |
| POST `/api/v1/demo-event-delivery/check` | I92 |
| GET `/api/v1/admin/demo-event-status` | I92 |
| GET `/api/v1/demo-hospital-journey` | I89, I90 |
| POST `/api/v1/demo-hospital-journey` | I89, I90 |
| PATCH `/api/v1/demo-hospital-journey/{id}` | I89, I90 |
| GET `/api/v1/demo-hospital-journey/{id}/history` | I89, I90 |

| GET `/api/v1/demo-navigation-help` | I93 |
| POST `/api/v1/demo-navigation-help` | I93 |
| DELETE `/api/v1/demo-navigation-help` | I93 |
| DELETE `/api/v1/demo-navigation-help/{id}` | I93 |
| POST `/api/v1/demo-booking-review/preview` | I94 |
| POST `/api/v1/demo-booking-review/{reviewId}/confirm` | I94 |
| GET `/api/v1/demo-booking-review/appointments/{id}` | I94 |
| GET `/api/v1/demo-booking-review/appointments/{id}/attachment.txt` | I94 |

| GET `/api/v1/demo-webrtc/status` | I97 |
| POST `/api/v1/demo-webrtc/{id}/join` | I97 |
| POST `/api/v1/demo-webrtc/{id}/poll` | I97 |
| POST `/api/v1/demo-webrtc/{id}/signal` | I96, I97 |
| POST `/api/v1/demo-webrtc/{id}/leave` | I97 |

| GET `/api/v1/demo-patient-overview` | I98 |
| GET `/api/v1/demo-owner-lists` | I99 |
| GET `/api/v1/demo-provider-fee-exercises` | I100 |
| POST `/api/v1/demo-provider-fee-exercises/{id}` | I100, I101 |

| GET `/api/v1/demo-patient-demographics` | I102 |
| PATCH `/api/v1/demo-patient-demographics` | I102 |

| GET /api/v1/demo-event-delivery/due-preferences | I105 |
| PATCH /api/v1/demo-event-delivery/due-preferences | I105 |
| PATCH /api/v1/demo-event-delivery/provider-subscriptions/{doctorId} | I105 |

### Remaining verification

Real external credentials, live clinical workflows, full production security/privacy compliance, insurance/payment/dispatch and actual provider verification remain intentionally outside the demo contract. API documentation/spec syntax checks are not security certification.
