# Testing, artifacts and verification

Only use a newly isolated synthetic schema `medisync_rebuild_test`, configured trusted TLS CA, local environment and synthetic fixtures. No live account, email, payment, AI or clinical data in CI. CI execution for a candidate is not verified main until exact tree promotion; see [stable acceptance matrix](master-acceptance-matrix.md), [implementation history](implementation-status.md) and [source scenario inventory](api-route-matrix.md) for counts that evolve with code.

From `rebuild/` after `npm ci`; source commands are:

```sh
npm run typecheck
npm run lint:eslint -- --max-warnings=0
npm test
npm run scan:secrets
node scripts/generate-postman.mjs --check
npm run build
```

Use the dedicated isolated test environment and apply migrations before `npm run test:integration`; it writes fixture records. Follow [development deployment](development-deployment.md) for local configuration. The GitHub workflow provides disposable TLS MySQL, migration/seed repeat checks, unit/integration/Chromium, offline validation/mapper/expanded fixture, actual isolated import and backup restore, restricted account/scheduling and sample profile tests, dependency/security scan and container build gates. [Queue rehearsal](demo-queue.md) uses fresh private Redis+actual isolated MySQL tests; no existing Redis flush or external worker. [Load rehearsal](demo-load-rehearsal.md) is a bounded measured local scenario, not production throughput.

## Real screenshot artifacts

Use the exact successful run's **Artifacts** section (repo access may be required): [verified P12 rebuild CI 52185315849](https://github.com/Parths01/MediSync/actions/runs/52185315849), the 23-section landing & local brand verification. Workflow artifact includes `ci-previews/landing.png`, `dashboard.png`, `p12-brand-mockups/` (desktop/mobile landing and desktop patient/doctor/admin + appointment captures), accessibility/responsive-role and PWA JSON, measured Lighthouse reports. These are generated browser captures, not fictional renderings. The brand source SVG/PNG/WebP assets are in session-independent repository [brand guide](../rebuild/frontend/public/assets/brand/BRAND-GUIDE.md). Mobile role captures added in later source are not claimed verified until their exact CI/promotion.

## Reliability limits

Actual isolated tests cover appointment conflict, stale reschedule preservation, own/organization/consent scopes, cookie/session revocation, role boundaries, strict fictional fixture checks, backup replay and responsive controls. External signature/webhook, actual medical files/clinical AI, live provider delivery, production reliability and professional review remain unavailable. Do not invent passing test numbers or reuse cached results for a changed tree. Source tests and measured local artifacts are not independent clinical, privacy, accessibility or security certification.

See [.github/workflows/rebuild-ci.yml](../.github/workflows/rebuild-ci.yml) for exact current command lists and artifact paths. Legacy CI tests original project separately.
