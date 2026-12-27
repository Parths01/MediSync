# MediSync rebuild — implementation checkpoint

Date: 2026-12-27. Branch: rival/medisync-rebuild. Base: main 317810b. This is a work-in-progress checkpoint, **not the complete master project**. Legacy repo, existing data and main branch preserved. New files are in rebuild/ and docs/.

## Implemented in this checkpoint

- Isolated npm workspaces React/Vite + Express/TypeScript; lockfile; MySQL 8 migration and guarded synthetic seed; normalized 17-table core with constraints including unique active slot.
- Patient registration and login (public no role escalation), secure JWT + database-backed refresh rotation, revocation/logout, explicit Origin and JSON guard, validation/rate limiting, authorization.
- Public doctor directory and future slots, specialties and hospital directory, patient profile; transaction and ownership-checked booking/cancel, provider status and nonoverlap availability.
- Patient self-entered measurements with strict unit and bounded input validation, reminders and taken/skipped logs.
- Patient notes (not clinical diagnoses), provider access requires active patient grant + provider verification; transactional authorization, audited consent/read/revoke; notifications and patient support tickets.
- Responsive frontend connects API routes; loading/empty/error, no manufactured production data.
- Architecture, data model, migration/recovery plan, design brief, security/production limitations, coverage checklist.

## Verification

- Backend TypeScript typecheck/build passed; four unit tests passed (status transitions, time conversion, ID and measurement unit validation).
- Frontend TypeScript and production builds passed (1,682 modules; JS 314.98 KB, gzip 97.72 KB; CSS 21.60 KB). Browser smoke source exists; Chromium launch failed because the browser binary is missing, Vite local connectivity was sandbox blocked, and cloud browser timed out. No actual interactive browser pass claimed.
- Official MySQL 8.4.13.1 downloaded and initialized with a brand-new local directory; server startup failed with **Unix socket Operation not permitted** in this cloud sandbox. No live DB touched. The MySQL integration tests exist but have not passed locally; branch-specific CI with isolated MySQL 8.4 service is configured to run migrations twice, demo seeding twice, compare counts, run integration tests, Playwright browser smoke and builds. GitHub API branch creation returned 403 and CLI was unauthenticated; CI has not executed. Do not claim DB workflow validated until CI returns verified results.
- Canva AI credit quota exceeded, no purchase; original SVG and local design brief fallback. No actual Canva export.

## Important restrictions

- Production startup refuses until security/clinical/privacy/operational review; real clinical records, payments, live AI, actual ambulance dispatch, provider verification and electronic prescription workflows are not represented.
- New schema does not migrate live PostgreSQL patient data. Migration mapping and authorization/backup review documented; recheck full data retention, field encryption, encrypted backups, TLS and least-privilege for production.
- Clinical/sensitive, AI/medical analyzer, pharmacy and laboratory workflows remain pending. See feature-checklist.md for all major scope sections. More work required: all ten full dashboards, OAuth/OTP/MFA/email verification/password reset, role/organization onboarding, complete medical records/prescriptions and private validated uploads, family/passport, queue and reschedule, integrations, licensed public data pipeline, payments/insurance, WebRTC/messaging, notification delivery, emergency/government services, admin/analytics/content/reviews, accessibility/performance tests, deployment hardening.

Next: confirm CI result, fix failures, expand core health workflows and provider onboarding with explicit verification, then remaining major modules in phase order. Keep updating this file per master prompt.

## Phase 2 checkpoint — additional first-party demo operations

- Migration 002 adds 8 tables for medicine/test catalogs, linked organization catalogs, pharmacy and lab requests, insurance inquiries and organization onboarding reviews (25 core + service tables total, plus migration metadata). Synthetic catalog seeds and demo membership links are idempotent; seed has a MySQL advisory lock, count-verification includes all added tables.
- Added actual connected public catalog pages, workspaces with scope-safe role-specific counts, patient creation/cancellation and pharmacist/lab technician/insurance manager scoped review; demo super administrator reviews organization applications without creating verified providers, assigning membership or escalating privileges. Non-demo service requests and prescription-restricted orders fail closed. Insurance reference must be fictional DEMO-; onboarding name must begin Demo; no real identification documents or payment.
- Authorization integration regressions cover cross-patient access, organization membership isolation, non-demo creation denial, restricted medicine filtering, lab date checks, incorrect onboarding role, no self-elevation and status transitions. Browser smoke source covers synthetic service requests. Frontend typecheck and production build completed locally; backend typecheck and unit suite rerun. GitHub CLI authentication was explicitly authorized; branch publication and CI status are separate verification steps, no main merge or live deployment.
- Pharmacy fulfillment/prescription review, real laboratory booking/report publication, hospital admissions/OPD/beds, clinical records/prescriptions and secure uploads, family/passport, support administration, real payments/claims, virtual consultation, external notifications/AI/ABDM and legal/security production review remain outstanding. These are not marked complete.
