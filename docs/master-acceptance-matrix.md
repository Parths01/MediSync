# MediSync master acceptance matrix

## Scope and denominator

The original 3,577-line master build prompt has 52 sections. This crosswalk assigns stable acceptance IDs to **177 distinct major outcomes**: a usable, testable feature group (e.g. password/session management, not each endpoint or SQL column), or a concrete engineering/delivery artifact. Repeated mentions in the master (database entity list, API group list, phase plan, final deliverables) refer back to the same outcome; they are not scored twice. Section 3's non-negotiable requirements and section 50's acceptance criteria apply across every relevant feature; sections 49, 51 and 52 prescribe sequence, deliverable crosswalk and honest execution, not additional percentage units. Section 1 is the overall product purpose, not a separate credit for implementing the rest.

Classification rule:
- **verified:** bounded outcome present at the exact verified main revision, with relevant source evidence and actual green CI for that workflow or concrete artifact verification. Some baseline UI/build/artifact outcomes use source inspection plus verified build/smoke; direct end-to-end gates are not inferred for unrelated features. "Verified" is scoped to the stated outcome, not all features in its numbered section, real clinical validity or a production deployment.
- **implemented_unverified:** actual first-party implementation exists, but its full stated acceptance evidence or exact candidate CI/promotion is not yet complete. Passing isolated subtests of a failing overall candidate does not upgrade the row to verified main. Existing code without direct acceptance evidence also remains here.
- **missing:** requested first-party outcome is not implemented end-to-end at its stated scope; a related route, scaffold or partial UI is insufficient.
- **external_blocked:** actual functionality requires independently approved external service/credentials, authoritative licensed data, legal/privacy/clinical review or real provider/identity authority. Some local sandbox code exists; real outcome remains blocked. Do not transmit real medical data, activate real payment or claim clinical capability to change this status.

Each row counts once. There are no half credits. This index is **not a cost/time estimate**, since a full approved telemedicine system and an engineering artifact are not equally difficult. It is not a clinical, legal or security certification. It is more informative than marking a section partial because it states which bounded outcomes are actually verified. The previously discussed 51% had no comparable denominator and must not be treated as a baseline for this index.

## Current measured state

P1 verified baseline: `a7aa472a091ea9459ad918c858c847234d185295`, normal merge of exact tested P1 tree `09cfca2248d9288b215f24499bcf18c46461a3a3`. [Exact candidate CI 52168554207](https://github.com/Parths01/MediSync/actions/runs/52168554207) **all six jobs green**: 42/42 actual MySQL, 26/26 Chromium (including all nine viewports and ten-role keyboard/axe, no serious/critical findings; the measured landing/dashboard scans reported zero violations), 16 unit, 13 offline validator, 7 backup, 2 Postman. Fresh isolated TLS database restore verified 54 tables/672 identical rows, public-only PWA cache with no private offline fallback, route splitting and actual measured Lighthouse desktop 100/100/96/100 and mobile 98/100/96/100 (performance, accessibility, best practices, SEO respectively). Source checks and zero reported dependency vulnerabilities. Main merge tree matches tested candidate; post-merge CI pending at this checkpoint, no deployment or certification implied. Prior verified sample main `f1a7b9137a70c3b3db7fcaec03b7fa8fd301d338` had green [rebuild CI 52163337860](https://github.com/Parths01/MediSync/actions/runs/52163337860) and [legacy CI 52163337972](https://github.com/Parths01/MediSync/actions/runs/52163337972).

P2 verified baseline: `c07c8ddc32dc834cb1b831abb2e4f959e51446fe`, normal merge with identical tree to exact P2 candidate `d9e9bfe942f60d95d0db481ec7ac5c1b1f629772`. [Exact P2 rebuild CI 52171403601](https://github.com/Parths01/MediSync/actions/runs/52171403601) green, including 45 actual MySQL/API and 29 Chromium scenarios. This verifies real synthetic consent-scoped support operations, scoped admin aggregate/import receipts, exact-content reviewed publication scheduling, explicit private article library, revision-bound edit/report and independently moderated replies. No actual clinical care, genuine patient testimonials or deployment. These verified **subcriteria** do not satisfy the entire broader rows A125/A126/A128/A131/A134; the remaining subcriteria are identified below. With the frozen 177-unit denominator and no partial credit the index is unchanged, not a claim that P2 made no progress.

P3 verified baseline: `1ebaad52dfb59e7b48e260370471fa865c834bc9`, normal merge of exact P3 tested tree `4db9e77b44484987dbc60cdebfe762955ecd89ad`. [Exact P3 rebuild CI 52173369136](https://github.com/Parths01/MediSync/actions/runs/52173369136) and [legacy CI 52173369092](https://github.com/Parths01/MediSync/actions/runs/52173369092) green; 50/50 actual MySQL/API and 35/35 Chromium. Actual one-time synthetic check-in, own slot calendar, bounded training stock, lab sample state chain, shifts/equipment/bed aggregate, two-version safe public PWA, truthful SEO and isolated root command aliases verified. This is not actual arrival, dispensing, clinical test, staff employment, medical equipment readiness, live occupancy, deployment or certification. Three complete prior partial tooling outcomes upgraded; verified scoped sample chain still lacks technician assignment, and QR waiting estimate remains a separate unmet subcriterion of A049.

P4 verified baseline: `3a88656589ea9f9710a132caba331f3aec2bc8f0`, normal promotion of exact P4 candidate `8e15ee7`. [Exact P4 rebuild CI 52176666685](https://github.com/Parths01/MediSync/actions/runs/52176666685) and [legacy CI 52176666675](https://github.com/Parths01/MediSync/actions/runs/52176666675) green; 54/54 actual MySQL/API and 39/39 Chromium. Actual authenticated isolated metadata sockets, typing and read receipts, selected en/hi/mr interface preferences, private fictional profile/contact metadata and redacted summary PDF, plus 14-row deterministic fictional legacy mapping validated by isolated MySQL import and repeat-safe replay. This is not an actual legacy migration, full Gujarati/localized address capability, real clinical identity, device or presence guarantee. P4 satisfies verified subcriteria but no entire additional grouped outcome;

P5 verified baseline: `dfa494c5fbb06ebc714fc08f9b1c9c61428d3dee`, normal identical-tree promotion of exact P5 candidate `8f68a78687d5d7957d710293ef102d3e1de6aa51`. [Exact P5 rebuild CI 52177652634](https://github.com/Parths01/MediSync/actions/runs/52177652634) all six jobs green and [legacy CI 52177652629](https://github.com/Parths01/MediSync/actions/runs/52177652629) green; 58 actual MySQL/API and 45 Chromium. Private fictional stable readiness card and contact checklist, local queue estimate, opposite-side authorized thread presence, actual support workflow resolution analytics, redacted 25-domain cohort CSV/PDF/XLSX and simulated payment statements, explainable specialty/city/availability filters verified. No live care, actual prediction, real charge or clinical credential. Five complete bounded outcomes upgrade; broader reporting, payment invoice metadata and provider-filter scope remain partial.

P6 verified baseline: `f2c69b1eeb1259cc4ce72f40093fdf426f05ee89`, identical tested tree `b125110078181d4f27b280d03fd9e421ca8ed166`, [exact rebuild CI 52178833289](https://github.com/Parths01/MediSync/actions/runs/52178833289) and [legacy CI 52178833364](https://github.com/Parths01/MediSync/actions/runs/52178833364) green; 61 actual MySQL/API and 48 Chromium. Immutable owner note amendments, categories/date/search, authored educational revision-bound draft amendments and final shared metadata PDF, own fictional policy and claim date/state workflow. Three complete bounded units verified, no actual insurer coverage, settlement or medical records/prescriptions.

P7 verified baseline: `f8ea28187df42006eda1c5128e1162f01da6820f`, normal promotion of exact P7 tree `4ae0a0ae6aa31e1385299d7107f2347b7aea096c`. [Exact P7 rebuild CI 52178844724](https://github.com/Parths01/MediSync/actions/runs/52178844724) and [legacy CI 52178844709](https://github.com/Parths01/MediSync/actions/runs/52178844709) green; 64 actual MySQL/API and 51 Chromium. Scoped fictional inventory/supplier/stock receipt analytics, laboratory technician assignment/transition chain, synthetic branch/dept/staff/shift, maintenance and training-room session overlap guards, bounded existing bed occupancy aggregate. Four complete bounded outcomes upgrade; organization branch-level reporting still partial. No actual suppliers/procurement, patient specimen, staff employment, clinical OT, equipment readiness or actual hospital occupancy.

P8 verified baseline: `b1b492854267e6a5db4b935b91d90cac53e091ba`, normal promotion of exact P8 tree `f0a2f6f607e37701a5657344274e301ddae8cf7a`. [Exact P8 rebuild CI 52180302041](https://github.com/Parths01/MediSync/actions/runs/52180302041) and [legacy CI 52180302061](https://github.com/Parths01/MediSync/actions/runs/52180302061) green; 68 actual MySQL/API and 55 Chromium scenarios. Private bounded failed-password new-signin lock and generic errors, recovery and own-session unlock, fictional vaccination dates/status, actual synthetic cart/wishlist and exact-once request receipt, scoped catalog lab packages and administrative preparation/calendar. Four complete bounded outcomes verified; no real drug fulfillment, clinical immunization, diagnostic tests, medical preparation, actual charge, stock reservation or device identity.

P9 verified baseline: `03898faf5a6f51e47139d7c4be9024af3f31f952`, normal exact-tree promotion of `df1400c7547a35cbf08c6f371d0f9092309cd7db`. [Exact P9 rebuild CI 52181814246](https://github.com/Parths01/MediSync/actions/runs/52181814246) all six jobs green and [legacy CI 52181814275](https://github.com/Parths01/MediSync/actions/runs/52181814275) green; 72 actual MySQL/API and 59 Chromium. Fictional descriptive measurement repertoire/chart modes including paired BP and private cycle option, actual comparative ranges and owner targets/local due receipt, fictional family scoped expiring/revocable booking and schedule markers. Actual elapsed adherence/expiry and exact shared draft provenance create a disabled generic local reminder; no instruction extraction/copying. Three complete bounded outcomes upgrade; A081 remains partial because confirmed prescription instructions are not imported. No clinical advice/guardian authority or medication recommendation.

P10 verified baseline: `7e8403e9`, normal exact-tree promotion of `73f2689`. [Exact P10 rebuild CI 52184053642](https://github.com/Parths01/MediSync/actions/runs/52184053642) and [legacy CI 52184053592](https://github.com/Parths01/MediSync/actions/runs/52184053592) green; 76 actual MySQL/API and 63 Chromium. Explicit private newsletter consent/revocation; safe structured article blocks/local references and exact reviewed content metadata; eligible synthetic pharmacy/lab/hospital feedback and independent moderation; actual local flags, bounded run receipts/import/backup oversight. Four complete bounded outcomes verified. No actual newsletter delivery, clinical review, genuine testimonial or production backup.

P11 verified baseline: `4295627816a55dbd0f8fd894203eea201134cb16`, exact-tree promotion of `81d0e89`. [Exact P11 rebuild CI 52184195937](https://github.com/Parths01/MediSync/actions/runs/52184195937) and [legacy CI 52184195909](https://github.com/Parths01/MediSync/actions/runs/52184195909) green; 80 actual MySQL/API and 68 Chromium. Scoped fictional provider presentation revision/independent approval and full explainable training filters, local invoice lifecycle and actual redacted aggregate daily/financial/system-health reports, explicit hospital branch allocation and reports. Five full bounded outcomes upgrade; actual provider calendar/follow-up/referral/counts/rating verified but A043 remains partial because provider fee/revenue attribution deliberately null (no invented revenue). No actual medical credential/referral, legal invoice/charge, real revenue/clinical care.

Current main reference: `b95779e40eac367e9a3cc59b0d2d5e759bcb29db`, exact-tree promotion of `79ffaa2028b3a16c191f502b1c826643fa289fee`. [Exact P12 rebuild CI 52185315849](https://github.com/Parths01/MediSync/actions/runs/52185315849) all six green and [legacy CI 52185315893](https://github.com/Parths01/MediSync/actions/runs/52185315893) green; 83 actual MySQL/API and 72 Chromium. Real interactive medical illustration and reduced-motion pulse fallback, all 23 landing sections with actual synthetic counts and honest unavailable states, advanced public FULLTEXT/facets/exercise distances, private public-result recents and owner inbox realtime metadata. Four complete bounded outcomes upgraded. Original local asset suite and actual desktop role/desktop-mobile landing captures verified; A008 remains partial until mobile dashboard role captures verified. No actual medical data, clinic distance, genuine testimonial or external notification transport. P13–P15 not counted as promoted.

| Status | Count | Share |
|---|---:|---:|
| verified | 108 | 61.0% |
| implemented_unverified | 0 | 0.0% |
| missing | 23 | 13.0% |
| external_blocked | 46 | 26.0% |
| Total | 177 | 100% |

**Verified acceptance index: 108/177 = 61.0%.** Verified plus implemented-unverified = 108/177 = 61.0%, not a broader acceptance claim. First-party focus excluding current external blockers is 108/131 = 82.4% verified, explicitly not completion of the master. Same-denominator progress: 63/177 initial, P1 73/177, P2 verified subcriteria without complete-row increment, P3 76/177 (+3 complete rows). P3 and P4 verified other subcriteria without partial credit; P4 stayed 76/177. P5 reaches 81/177 (+5 full units), P6 84/177 (+3) and P7 88/177 (+4), P8 92/177 (+4), P9 95/177 (+3), P10 99/177 (+4), P11 104/177 (+5), P12 108/177 (+4).

## Evidence map

- `I01–I37`, `U01–U11`, `B01–B19` refer to the numbered source scenarios in [API and test matrix](api-route-matrix.md); [exact Phase 10 CI 52154118907](https://github.com/Parths01/MediSync/actions/runs/52154118907) passed 11 unit, 37 actual MySQL and 19 Chromium cases.
- Restricted account [CI 52158152695](https://github.com/Parths01/MediSync/actions/runs/52158152695), restricted scheduling [CI 52159701044](https://github.com/Parths01/MediSync/actions/runs/52159701044), operator provisioning/importer [CI 52161459343](https://github.com/Parths01/MediSync/actions/runs/52161459343), approved 267-row fixture [CI 52162919831](https://github.com/Parths01/MediSync/actions/runs/52162919831). These are isolated TLS/MySQL tests, not real deployment/actual clinical care.
- `I38–I42` and `B20+` refer to the P1 extensions and quality suites now green in [CI 52168554207](https://github.com/Parths01/MediSync/actions/runs/52168554207); only rows with complete stated acceptance upgraded. P2 I43–I45 and B27–B29 are verified at exact [CI 52171403601](https://github.com/Parths01/MediSync/actions/runs/52171403601); the associated broad outcomes still have explicitly missing subcriteria. P3 I46–I50 and B30–B35 verified by exact [CI 52173369136](https://github.com/Parths01/MediSync/actions/runs/52173369136), bounded training workflows and tooling only. P4 I51–I54 and B36–B39 verified by exact [CI 52176666685](https://github.com/Parths01/MediSync/actions/runs/52176666685), including legacy fictional mapping/import repetition, not live migration. P5 I55–I58/B40–B45 verified by exact [CI 52177652634](https://github.com/Parths01/MediSync/actions/runs/52177652634), scoped fictional readiness, billing, queue/matches, presence and aggregates. P6 I59–I61/B46–B48 verified by [CI 52178833289](https://github.com/Parths01/MediSync/actions/runs/52178833289); P7 I62–I64/B49–B51 verified by [CI 52178844724](https://github.com/Parths01/MediSync/actions/runs/52178844724), purely bounded synthetic scope. P8 I65–I68/B52–B55 verified by [CI 52180302041](https://github.com/Parths01/MediSync/actions/runs/52180302041); P9 I69–I72/B56–B59 verified by [CI 52181814246](https://github.com/Parths01/MediSync/actions/runs/52181814246); P10 I73–I76/B60–B63 verified by [CI 52184053642](https://github.com/Parths01/MediSync/actions/runs/52184053642), P11 I77–I80/B64–B68 verified by [CI 52184195937](https://github.com/Parths01/MediSync/actions/runs/52184195937); P12 I81–I83/B69–B72 verified by [CI 52185315849](https://github.com/Parths01/MediSync/actions/runs/52185315849).
- See [implementation history](implementation-status.md), [data dictionary](database-dictionary.md), [architecture](architecture.md), [security](security.md), [restricted account contract](production-api.md), [restricted scheduling contract](scheduling-api.md) for source context and limitations.
- Actual source: [backend integration test](../rebuild/backend/tests/integration.test.ts), [browser test](../rebuild/frontend/tests/smoke.spec.ts), [unit tests](../rebuild/backend/tests/unit.test.ts), [P1 API test](../rebuild/backend/tests/patient-extended.integration.test.ts), [quality browser test](../rebuild/frontend/tests/quality.spec.ts), [migrations](../rebuild/database/migrations/), [backend source](../rebuild/backend/src/), [frontend source](../rebuild/frontend/src/). To inspect evidence at main rather than this branch, use the main reference above.

## Acceptance units

The major outcomes below group closely coupled subrequirements that must pass together. Rows describing real medical capabilities deliberately remain distinct from explicitly labeled educational simulations. When adding a missing master requirement, document the denominator revision; do not retroactively adjust status percentages without stating the change.

| ID | Master § | Outcome | Status | Evidence / outstanding acceptance |
|---|---|---|---|---|
| A001 | 1–5 | Existing source/history analysis, architecture and roadmap | verified | existing-project-analysis.md |
| A002 | 1–5 | Original source and deployment preserved by normal merges | verified | main f1a7b913; CI 52163337860 and 52163337972 |
| A003 | 2 | Legacy route compatibility and actual migration mapping | missing | P4 I51–I54/CI 52176666685: strict offline fictional legacy projection, 14 canonical rows imported/replayed in isolated MySQL; actual legacy route compatibility and authorized legacy migration still missing |
| A004 | 2 | Authorized existing database migration and recovery | external_blocked | No authorized live legacy database access |
| A005 | 4–5 | React Vite TypeScript Express MySQL functional runtime | verified | phase10 CI 52154118907, Compose |
| A006 | 4–5 | Requested remaining stack and modular architecture justified/adopted | missing | Missing requested frontend libraries and worker/repository architecture |
| A007 | 6 | Original brand/token and reduced-motion baseline | verified | Local design source and compiled UI; B01/B14 inspect public/dashboard baseline. Complete theme and visual acceptance separately incomplete |
| A008 | 6 | Complete brand export asset suite and desktop/mobile mockups | missing | P12 original local logo/brand guide/illustration/background/social/OG/icons/wireframes and actual desktop/mobile landing plus desktop role/appointment captures in CI verified. Mobile role dashboard captures remain missing in promoted P12; P15 source adds those, not credited before green promotion. |
| A009 | 6 | Interactive medical illustration/ECG and lightweight motion fallback | verified | P12 B69–B72 original accessible interactive medical pulse/illustration with reduced-motion/lightweight fallback, explicitly decorative not real ECG. |
| A010 | 7 | Responsive public nav home and directory entrypoints | verified | B01 |
| A011 | 7 | Full 23 landing sections with appropriate empty states | verified | P12 I83/B69–B72 all 23 landing sections, actual permitted synthetic overview/available slot and rating counts or honest empty states, no genuine clinical testimonial. |
| A012 | 7 | Newsletter persisted consent and unsubscribe | verified | P10 I73/B60–B63: explicit private own local subscription consent timestamp/idempotent revoke, no external newsletter sent. |
| A013 | 7 | Trusted real medical landing content verified stats and reviews | external_blocked | Requires verified provider/content sources |
| A014 | 8–9 | Ten-role RBAC patient-only signup and no self-elevation | verified | I01 no escalation; role enum/seed and scoped integration tests; ten role dashboard acceptance separately incomplete |
| A015 | 8 | Ten dedicated dashboards/sidebar/profile/security/activity experience | missing | Existing scoped workspaces partial |
| A016 | 8 | Organization/record-level isolation | verified | I05 I07 I08 I13 I16 I17 I18 |
| A017 | 9 | Password login/logout/rotating cookies/persistence and timeout | verified | I01 I24, restricted CI |
| A018 | 9 | Reviewed local provisioning and required initial rotation | verified | CI 52161459343 |
| A019 | 9 | Synthetic doctor/org onboarding request and scoped review | verified | I09 |
| A020 | 9 | Actual credential/identity verification and professional onboarding | external_blocked | Approved identity/licensure authority |
| A021 | 9 | Hash-only email verification/recovery local workflow | verified | I35, local capture fixture |
| A022 | 9 | Real verification/recovery email service | external_blocked | SMTP and recipient authority |
| A023 | 9 | Google OAuth | external_blocked | Authorized client credentials |
| A024 | 9 | Mobile OTP verification | external_blocked | SMS provider/phone authority |
| A025 | 9 | Local TOTP enrollment/replay prevention/backup codes/recovery | verified | I37 B19 |
| A026 | 9 | Production-grade MFA recovery/key management | external_blocked | Independent operational security and KMS |
| A027 | 9 | Password change/logout-all/device/session revoke/login history | verified | I25 B12 |
| A028 | 9 | Suspicious login alerts/account locking/recovery policy | verified | P8 I67/B52–B55: bounded erroneous password new-signin lock, generic 401, existing sessions retained; coarse private alerts, own-session reauth unlock, password recovery clears lock and retains MFA. No real device trust or external alert. |
| A029 | 9 | Own export and deactivation | verified | I14 |
| A030 | 9 | Legal account deletion and retention/disposition policy | external_blocked | Independent governance |
| A031 | 10 | Patient dashboard connected profile and existing workflow entrypoints | verified | B02/B03/B04/B13, not full reminder statistics |
| A032 | 10 | Full patient profile and accessibility/timezone preference fields | missing | P4 I51/I52/B36–B39: selected interface preference en/hi/mr, owner-only fictional contacts and redacted summary PDF; full accessibility/timezone/profile fields remain missing |
| A033 | 10 | Vaccination management and overview | verified | P8 I68/B52–B55: own fictional marker planning, date amendment, due-only record/cancel and persisted overview counts, no actual vaccination proof or advice. |
| A034 | 10 | Saved doctors/hospitals | verified | I26 |
| A035 | 10 | Full bento overview all requested clinical/billing summaries | missing | Existing partial dashboard |
| A036 | 11 | Expiring scoped passport QR/revocation/audit | verified | I12 B04 |
| A037 | 11 | Printable downloadable fictional health card and unique local ID | verified | P5 I55/B40–B45: own stable non-bearer TRAINING identifier and downloadable printable redacted fictional readiness card PDF; no official credential. |
| A038 | 11 | Actual passport with governed identification/medical information | external_blocked | Clinical data/consent/identity authority |
| A039 | 12–13 | Doctor own availability and stage changes | verified | I02 I04 B05 |
| A040 | 12 | Doctor self profile/specialty/qualification/affiliation management | verified | P11 I77/B64–B68 own fictional profile revision proposals and membership-scoped specialty/qualification/affiliation metadata, exact independent approval before public canonical changes; actual verification unchanged. |
| A041 | 12 | Verified professional qualification documents | external_blocked | Licensed professional authority/private storage |
| A042 | 12–13 | Own date-range leave and conflict rejection | verified | I36 B18 |
| A043 | 12–13 | Holiday, follow-up, referral, calendar views and full provider statistics | missing | P11 I78/B64–B68 actual own day/week/month, leave, explicit local follow-up/referral and owner booking, daily status trends, scoped queue/ratings. Full provider stats incomplete: fee/revenue attribution deliberately null; no attributable provider revenue computation. |
| A044 | 12 | Actual clinician documentation/certificate/payout | external_blocked | Licensed clinician and financial/signature authority |
| A045 | 13 | Slot booking/cancel/reschedule and double-booking protection | verified | I02 I03 I11; scheduling CI |
| A046 | 13 | Nonclinical provider listing review and private scheduling views | verified | CI 52159701044 |
| A047 | 13 | Private local ICS appointment export | verified | I36 B18 |
| A048 | 13 | Waitlist and queue ticket lifecycle | verified | I29 I30 B15 |
| A049 | 13 | One-use QR check-in and waiting estimates | verified | P3 I47/B30 one-use QR; P5 I57/B40–B45 actual preceding same-provider/IST-day ticket count ×10 illustrative minutes, no service-time or real arrival claim. |
| A050 | 13 | Full booking review/calendar/family/attachment flow | missing | Basic booking only |
| A051 | 13 | Google Calendar synchronization | external_blocked | Authorized OAuth/calendar integration |
| A052 | 13 | Payment reservation/refund and actual consultations | external_blocked | Gateway/verified providers |
| A053 | 14 | Owner records and scoped doctor consent/revocation | verified | I05 I14 |
| A054 | 14 | Synthetic private text attachment/integrity | verified | I19 B06 |
| A055 | 14 | Record categories timeline/search/date filtering/version amendments | verified | P6 I59/B46–B48: fictional own-note categories/search/paired dates/pagination and preserved immutable version amendments; existing consent readers latest only. |
| A056 | 14 | Actual private PDF/images storage/scanner/signed URLs | external_blocked | Authorized private infrastructure |
| A057 | 14 | Governed clinical diagnoses and reports/imaging/history | external_blocked | Clinical authority/privacy review |
| A058 | 15 | Author-only educational prescription/consultation drafts and explicit sharing | verified | I16 B07 |
| A059 | 15 | Synthetic draft history and educational PDF/print metadata | verified | P6 I60/B46–B48: educational author-only immutable draft history, optimistic exact share revision and patient final shared metadata PDF/print; no clinical prescription. |
| A060 | 15 | Clinical prescription finalization/authorized amendment/signature | external_blocked | Licensed authority |
| A061 | 15 | Validated drug interaction/allergy data | external_blocked | Licensed data, qualified clinical validation |
| A062 | 16 | Fixed-topic Gemini help adapter, validation, opt-in and disabled default | verified | I33 U07–09 |
| A063 | 16 | Actual live AI call consent/audit/deletion workflow | external_blocked | Restricted key and safeguards |
| A064 | 16 | Conversational healthcare navigation with sources/history | missing | Fixed-topic help only |
| A065 | 16 | Symptom education/urgency/warning sign model | external_blocked | Qualified clinical validation |
| A066 | 16 | Medical report OCR/confidence/review | external_blocked | Approved private records/clinical validation |
| A067 | 16 | Prescription extraction/verification before reminders | external_blocked | Pharmacist validation |
| A068 | 16 | Explainable provider recommendation filters | verified | P11 I77/B64–B68 explainable exact synthetic specialty/city/availability/type/illustrative fee/language/accessibility/qualification/reviewed profile and eligible moderated fictional rating filters; pending fields private, actual credentials not verified and never clinical recommendation. |
| A069 | 16–17 | Descriptive own patient-entered measurement trends | verified | I06 I27 B13 |
| A070 | 16 | Clinical health summary and diagnosis inference validation | external_blocked | Authorized clinical review |
| A071 | 16 | AI voice/medical translation and consultation summary | external_blocked | Approved provider/clinician review |
| A072 | 17 | Full measurement repertoire and advanced chart modes | verified | P9 I71/B56–B59: 18 actual fictional series/options, paired BP, source/unit, private cycle opt-in, vaccination/adherence actual aggregates; day/week/month/year/custom and line/bar/area chart rendering. No clinical measures claim. |
| A073 | 17 | Custom date report, CSV/PDF and goal CRUD/owner controls | verified | P1 I38/B20: real MySQL owner goals CRUD overlap/archive checks and browser save/edit/report CSV/PDF downloads; green 52168554207 |
| A074 | 17 | Historical comparison, goal/chart variety and measurement reminders | verified | P9 I71/I72 and B56–B59: equal-duration comparison and weighted observed data, user-defined goals progress, date/mode variety, immutable metric local due/mark reminders with pinned IST and idempotent receipts. |
| A075 | 17 | Wearable integration | external_blocked | Authorized wearable API consent |
| A076 | 18 | Own fictional family profile CRUD/relationship | verified | I12 B04 |
| A077 | 18 | Verified guardian/delegation and family record consent | external_blocked | Actual guardian verification |
| A078 | 18 | Family bookings/schedules/shared overview | verified | P9 I70/B56–B59: current explicit fictional owner/delegate grants, booking actor ownership, vaccination/medicine date markers and shared overview; expiry/revoke and IDOR/history deletion guards. Actual guardian authority separately external. |
| A079 | 19 | Persistent medication reminders and taken/skipped logs | verified | P1 I39/B21 direct reminder persistence and skip log browser/API; green 52168554207 |
| A080 | 19 | Snooze/missed timeline/refill dates | verified | P1 I39/B21 IST adherence/missed/snooze/refill API and browser; green 52168554207 |
| A081 | 19 | Adherence percentage, medicine expiry and prescription import | missing | P9 I69/B56–B59 verified elapsed eligible adherence arithmetic and expiry, exact shared draft/revision provenance creates disabled generic reminder, repeat-safe. §19 confirmed prescription instruction import still absent: source intentionally never copies medicine/dose/instructions/duration/frequency; no real medication advice. |
| A082 | 19/29 | Opt-in in-app due delivery category inbox/quiet hours/receipts | verified | P1 I41/B26 opt-in preferences/inbox filtering/quiet hours/receipt repeat-safe and ownership; green 52168554207 |
| A083 | 19/29 | External browser push/email/SMS/WhatsApp delivery | external_blocked | Credentials and recipient consent |
| A084 | 20 | Synthetic pharmacy catalog, requests and scoped review | verified | I07 B03 |
| A085 | 20 | Cart/wishlist/pricing/availability/order lifecycle | verified | P8 I65/B52–B55: scoped own wishlist/cart, fixed illustrative price, explicit current training availability, conflict on known shortage, idempotent local checkout receipt and existing request status lifecycle. No payment, stock reservation or dispensing. |
| A086 | 20 | Inventory batches expiry stock suppliers purchases analytics | verified | P3 I48/B31 batch expiry/movements; P7 I63/B50 scoped fixed-label fictional supplier, purchase receipt once-only bounded stock and expiry/movement/receipt analytics. No real procurement or money. |
| A087 | 20 | Real pharmacy licensing/dispensing/prescription approval | external_blocked | Licensed regulator/provider authority |
| A088 | 21 | Synthetic lab catalog request/draft sharing | verified | I08 I17 B08 |
| A089 | 21 | Sample chain-of-custody assignment/status | verified | P3 I49/B32 scoped sample state chain; P7 I62/B51 exact active same-organization technician assignment, immutable claim/transfer/release history and stage restriction, no specimen. |
| A090 | 21 | Test packages/pricing/preparation/calendar | verified | P8 I66/B52–B55: scoped synthetic catalog packages, fixed illustrative per-item price, administrative prep text and owner date request/review/cancel and private generic calendar. No clinical preparation or actual laboratory testing. |
| A091 | 21 | Actual verified results/ref ranges/report/home collection | external_blocked | Lab authority |
| A092 | 22 | Hospital directory/onboarding/membership and synthetic bed reservation | verified | I13 B04 |
| A093 | 22 | Departments/branches/staff shifts/workforce management | verified | P3 I50/B33 scoped overlapping shift checks; P7 I64/B49 active scoped synthetic branch/department/staff placement/shift lifecycle and service flags, no employment authority. |
| A094 | 22 | Synthetic OPD/walk-in/admission/discharge workflow | missing | Queue and intake only |
| A095 | 22 | Equipment maintenance/OT/occupancy analytics | verified | P3 I50/B33 synthetic equipment and aggregate bed occupancy; P7 I64/B49 planned maintenance/retirement guard and overlapping training-room administrative session lifecycle, not clinical OT or device readiness. |
| A096 | 22 | Actual admissions/ICU/blood bank/treatment/billing | external_blocked | Authorized healthcare facility |
| A097 | 23 | Persisted scoped appointment messages and support threads | verified | I16 I18 B06 B07 |
| A098 | 23 | Authenticated real-time sockets/typing/receipts/presence and revocation | verified | P4 I53/I54 authenticated scoped metadata sockets, typing/receipts/revocation; P5 opposite active participant presence metadata, no identity disclosure, fail closed; exact CI 52177652634. |
| A099 | 23 | Local WebRTC controls/waiting room/reconnect/media consent | missing | No working local call |
| A100 | 23 | Operational telemedicine/authorized TURN/STUN | external_blocked | Media/clinical/privacy review |
| A101 | 24 | Verified India 112 link and educational fixed-choice training | verified | I22 B11 |
| A102 | 24 | Emergency contact and nonclinical readiness/card | verified | P4 I52 private fictional contact metadata; P5 I55 stable readiness card/checklist PDF and local safety information. No GPS or real dispatch. |
| A103 | 24 | GPS sharing and actual emergency/ambulance dispatch | external_blocked | Permissions and verified dispatch operators |
| A104 | 24 | Actual blood donor/bank information network | external_blocked | Trusted sources/consent |
| A105 | 25 | Persisted educational local payment simulation | verified | I34 B16, no actual money |
| A106 | 25 | Merchant sandbox signature/webhook/reconcile/refund test | external_blocked | Authorized merchant sandbox credentials |
| A107 | 25 | Local invoices/payment history/report metadata | verified | P11 I79/B64–B68 own durable unique fictional invoice line, actual random local payment attempt and immutable linked outcome, bounded refund state/history plus PDF fictional invoice and CSV ledger. No legal/tax invoice, actual charge/refund or real payment. |
| A108 | 25 | Real payment/payout/refund/UPI | external_blocked | Provider approval |
| A109 | 26 | Synthetic insurance request/scoped review | verified | I09 B03 |
| A110 | 26 | Own policy tracking/validity/renewal and claim workflow | verified | P6 I61/B46–B48: own fictional policy dates/renewal/archival, one-active claim and scoped reviewer transitions, no coverage/settlement. |
| A111 | 26 | Actual coverage/settlement/document review | external_blocked | Approved insurer |
| A112 | 27 | IST/UTC, INR, India emergency and language preference | verified | I27 I36 B11 |
| A113 | 27 | Full English Hindi Marathi Gujarati UI/address validation | missing | P4 I51/B36–B39: selected en/hi/mr interface localization, persisted own choice; not full multilingual UI, Gujarati or address validation |
| A114 | 27 | Authorized govt directory/state-district-PIN sources | external_blocked | Licensing and authoritative data |
| A115 | 27 | ABHA/ABDM sandbox/FHIR governed exchange | external_blocked | Authorized APIs and review |
| A116 | 28 | Public directory facets and catalog queries | verified | B01 actual doctor directory, I07/I08 catalog validation |
| A117 | 28 | Typed public/private search keyboard shortcut pagination | verified | P1 I40/B25 typed public/own search, keyboard and pagination, isolation and case-variant no-store; green 52168554207 |
| A118 | 28 | Fulltext search/distance/advanced filters/sort/recent suggestions | verified | P12 I82–I83/B69–B72 actual indexed public FULLTEXT, deterministic bounded relevance, explicit fictional city-center geometry, advanced doctor facets/sorts/pagination, owner-selected recent public suggestions; prior keyboard typed search/private owner scope and specialty selector; actual mapped location separately blocked. |
| A119 | 28 | Map provider and real location consent | external_blocked | Approved mapped datasets/permission |
| A120 | 29 | In-app own notification list/read/mark all/display prefs | verified | I31 B15 |
| A121 | 29 | Full event coverage/retries and worker monitoring | missing | Local ticker only |
| A122 | 29 | Realtime notification delivery | verified | P12 I81/B69–B72 owner opt-in local authenticated inbox aggregate unread/latest ID metadata, actual change triggers authorized REST refetch/read, opt-out and logout revalidation. No external delivery or private body over socket. |
| A123 | 30 | Super-admin onboarding and redacted audit summary | verified | I09 I32 B15 |
| A124 | 30 | Comprehensive role/user/org and verification administration | missing | Partial scoped review |
| A125 | 30 | Full authorized stats and CSV/PDF/Excel exports | verified | P5 25-domain authorized synthetic status cohort/export; P11 I79/B64–B68 actual zero-filled daily growth/appointment and fictional invoice/pending/refund scenario aggregates (no double count), observed local DB/migrations/job state and identical CSV/PDF/XLSX. Never actual revenue or uptime. |
| A126 | 30 | Feature flags/maintenance/job/backup/import oversight | verified | P2 scoped import receipt aggregates; P10 I76/B60–B63 actual persisted local synthetic maintenance/feature gates, tracked bounded run receipts, import counts and private matching local backup rehearsal evidence (truthful NOT_RECORDED if absent). Not production maintenance/backup. |
| A127 | 31 | Scoped receptionist waitlist/queue and hospital staff membership | verified | I29 I30 B15 |
| A128 | 31 | Ticket assignment/priority/escalation/resolution analytics | verified | P2 I43/B27 consent-scoped assignment, priority, escalation and revoke/audit; P5 I58 actual scoped resolution timestamp and performance analytics with explicit missing legacy records, no invented durations. |
| A129 | 31 | Org operating hours/service settings/workforce/branch reporting | verified | P7 scoped synthetic hours/service settings/branches/workforce; P11 I80/B64–B68 explicit ward/equipment/shift allocation and branch-level date/count reports with CSV/PDF/XLSX; appointment branch unassigned, no inferred attribution, actual or local provider revenue. |
| A130 | 32 | Nonclinical help article author/edit/publish/archive | verified | I20 B09 |
| A131 | 32 | CMS categories/bookmarks/history/scheduled review/publish/references | verified | P2 I44/B28 category, private bookmark/history, exact reviewed scheduled publishing; P10 I74/B60–B63 normalized structured safe text editor/local reference whitelist and exact review hash/UTC approval metadata. No clinical review or licensed health references. |
| A132 | 32 | Trusted clinical editorial library and reviewer credentials | external_blocked | Independent qualified review |
| A133 | 33 | Eligible synthetic completed-appointment reviews/moderation/withdrawal/aggregates | verified | I21 B10 |
| A134 | 33 | Review editing/report/provider reply and other services | verified | P2 I45/B29 exact revision appointment feedback; P10 I75/B60–B63 eligible synthetic pharmacy/reviewed lab+completed sample/released hospital workflow feedback, owner edit/withdraw, reports and independently moderated scoped reply. No genuine testimonials. |
| A135 | 33 | Genuine eligible real provider/service testimonials | external_blocked | Actual services and consent |
| A136 | 34 | Strict offline versioned synthetic dataset validator | verified | CI 52161459343, 13 tests |
| A137 | 34 | Isolated transactional importer receipt/idempotence/no overwrite | verified | CI 52161459343 |
| A138 | 34 | Approved 267-row fictional sample and API/browser import verification | verified | CI 52162919831; main f1a7b913 |
| A139 | 34 | Idempotent ten-role seed and stable migrations | verified | phase10 & ops repeat seed CI |
| A140 | 34 | Suggested large synthetic domain dataset incl prescriptions/reports/transactions | missing | Sample different counts/categories |
| A141 | 34 | Licensed real public source registration/import | external_blocked | Permitted source review and data authority |
| A142 | 34 | Source refresh/normalization/errors/batch snapshot pipeline | missing | Importer only |
| A143 | 35 | Normalized implemented MySQL schema/constraints/indexes and dictionary | verified | 001–013, 60 tables, ops CI |
| A144 | 35 | Complete logical entity coverage | missing | Missing domains |
| A145 | 35/38 | Encrypted isolated backup/restore and integrity/rollback rehearsal | verified | P1 actual isolated TLS restore: 54 tables/672 rows identical, encrypted AES-GCM archive, integrity/rollback/corruption/no-overwrite tests; green 52168554207 |
| A146 | 36 | Versioned REST/Zod/auth/ownership/errors implemented routes | verified | phase10 I01–I37; documentation source-match; not claim every path tested |
| A147 | 36 | Remaining REST domain groups and comprehensive pagination/sorting | missing | Missing domain operations |
| A148 | 36 | Source-derived OpenAPI demo and restricted profiles | verified | phase10 I28; account/scheduling specs |
| A149 | 36 | Offline Postman collection matching three specs | verified | P1 exact Postman parity across 220 operations in three specs, two tests; green 52168554207 |
| A150 | 37 | Responsive baseline and mobile nav public/patient | verified | B01 B14 |
| A151 | 37/39 | Nine widths, ten-role keyboard/axe test evidence | verified | P1 nine viewport sizes, ten demo roles keyboard and measured axe no serious/critical (landing/dashboard zero); green 52168554207; not WCAG certification |
| A152 | 37 | Install manifest / public-only offline cache and update | verified | P1 verified public-only offline cache and private denial; P3 actual two-version service-worker explicit update/activation, no reload on private page, green 52173369136. No actual push/service or installation certification. |
| A153 | 38 | Session/security guards, scoped SQL, CSRF, rate limits | verified | I01 I23 I24 I37 |
| A154 | 38 | Trusted TLS exact grants and deny-by-default startup | verified | CI 52158152695 52159701044 |
| A155 | 38 | Demo consent/revoke and access audit | verified | I05 I12 I14 |
| A156 | 38 | Field-level encryption production KMS/PHI retention/private upload safety | external_blocked | Independent review/approved infrastructure |
| A157 | 39 | Baseline semantic labels/focus/reduced motion and two-view axe | verified | B14 |
| A158 | 39 | Manual screen reader and independent WCAG 2.2 AA assessment | external_blocked | Qualified independent review |
| A159 | 40 | Route splitting lazy resources and measured Lighthouse targets | verified | P1 code split and actual measured Lighthouse desktop 100/100/96/100 mobile 98/100/96/100 performance/accessibility/best practices/SEO; green 52168554207 |
| A160 | 40 | Production load/cache/long-list optimization | missing | No comprehensive load tests |
| A161 | 41 | Baseline public title/description/icon | verified | Source, verified build |
| A162 | 41 | Public dynamic SEO/canonical/sitemap/robots/noindex private | verified | P3 exact green 52173369136: truthful public canonical sitemap, robots, website/page structured data, private metadata removal, restricted noindex/sitemap refusal; no clinical schema or actual indexed host claim. |
| A163 | 42 | Validated secret-free environment, fail-closed optional flags | verified | config/unit and production tests |
| A164 | 42 | Complete external integration settings and live secrets | external_blocked | Provider credentials |
| A165 | 43 | Automated unit/MySQL/browser tests for implemented workflows | verified | phase10 67 cases, later operations 94 + sample |
| A166 | 43 | Full master reliability/workflow test matrix | missing | Clinical/gateway and unimplemented modules missing |
| A167 | 44 | Workspace dev/build/typecheck/migrate/seed/verify/format | verified | package.json/CI |
| A168 | 44 | Root aliases ESLint backup/restore tooling | verified | P3 root rebuild.mk actual validated data/Postman aliases and documented root dry-run commands (legacy npm package preserved); P1 actual ESLint and encrypted demo backup/restore verified. Root tooling outcome bounded to isolated rebuild, not every original npm command. |
| A169 | 45 | Docker demo build TLS MySQL Nginx and runtime smoke | verified | phase10 and restricted CI |
| A170 | 45 | Worker Docker/Redis/monitoring | missing | No complete worker topology |
| A171 | 45 | Approved live deployment/HTTPS domain/monitoring | external_blocked | No hosting activation |
| A172 | 46 | GitHub integration preserve history and authorized merges | verified | main f1a7b913 |
| A173 | 47 | Existing automated GitHub checks build/test/dependency | verified | main 52163337860 |
| A174 | 47 | ESLint/source scan/backup/quality CI expansion | verified | P1 exact six CI jobs green: ESLint, source secret-pattern scan, backup, browser quality checks, dependency audit zero reported vulnerabilities; green 52168554207 |
| A175 | 47 | Protected deployment with live credentials and independent review | external_blocked | Authorized environments |
| A176 | 48 | Source audit architecture schema API/design/run instructions limitations | verified | docs and CI |
| A177 | 48 | Complete README standalone docs/screenshots/permissions/data source | missing | Partial documentation suite |

## How to close an outcome

For application functionality, §50 requires actual usable frontend, schema and persisted MySQL API, server validation and correct owner/role checks, loading/empty/error/success feedback, refresh persistence, keyboard/mobile operation, relevant automated regression tests and documentation. Record test names/exact run and revision. For security, infrastructure or content artifacts record concrete verification, scope and applicable approval. A code-only implementation may transition missing → implemented_unverified. It becomes verified only on actual satisfying evidence at the stated scope. A blocked real service remains blocked until the relevant external prerequisites and review are fulfilled; demonstration code does not count as a real service.

Near-term priority: finish P2 support analytics and complete editorial/review scope, synthetic scheduling and reliable administrative state transitions, and remaining first-party feature gaps. Do not create deceptive clinical or payment stubs simply to increase the index.
