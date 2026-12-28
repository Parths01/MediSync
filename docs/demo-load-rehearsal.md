# Bounded synthetic API load rehearsal (A160)
This measures actual HTTP requests on the same disposable CI MySQL schema and compiled API used by the integration/browser checks. It is **not a capacity benchmark or production SLA**, clinical platform validation, or an external load test.

## Guarded invocation
Run only after building and starting the dedicated isolated API on loopback, with the CI-generated private `.env` (test mode, exact test schema, demo data enabled). No production or shared database is permitted. Existing CI can invoke:

```sh
# Existing CI step sourced the isolated generated environment.
DEMO_LOAD_ACK=ISOLATED_SYNTHETIC_LOAD_REHEARSAL \
DEMO_LOAD_BASE_URL=http://127.0.0.1:5000 \
DEMO_LOAD_EMAIL=load_patient@demo.invalid \
DEMO_LOAD_PASSWORD="$DEMO_PASSWORD" \
node --env-file=.env scripts/demo-load-rehearsal.mjs
```

The script also requires `GITHUB_ACTIONS=true`, `NODE_ENV=test`, `DB_NAME=medisync_rebuild_test`, loopback DB host, exact loopback client origin, and `ENABLE_DEMO_DATA=true`. Requests target literal loopback IP, never follow redirects, and verify actual demo capabilities and ready health before logging in. One dedicated synthetic patient session, created by the isolated integration suite with 240 fixed fictional note rows and 240 patient-entered measurement fixtures plus one excluded clinician-source fixture, is used, then logged out. No external provider call, new application record, clinical content or real credentials. Preflight and login/logout are not counted as load samples.

## Measured workload
Exactly **300 GETs** (30 per group, concurrency 6, 5-second timeout per request), bounded response sizes, no user-provided paths:
- actual readiness ping
- indexed advanced doctor search `q=Demo`, first and second pages of 10
- capped doctor directory (Pune)
- own notifications inbox, 25/page
- own fixed-topic navigation history, 25/page
- dedicated synthetic 240-note owner list, first and nineteenth pages of 10, actual exact metadata totals/order with no content field
- dedicated synthetic 240-measurement owner list, first and nineteenth pages of 10, exact time order/total and only generic metadata; explicitly excludes the clinician-source fixture

Checks actual HTTP 200 + expected response envelope and bounded shape of each sample; private sample responses must be `no-store`. Failures are counted rather than retried or hidden. The report contains measured nearest-rank p50/p95/max in milliseconds, HTTP status/error counts and actual successes/failures per group and overall, request concurrency and timeout, wall clock including login/logout, cleanup success. No arbitrary performance pass threshold beyond timeout and valid successful responses. Empty valid pages remain legitimate for isolated fixtures; not every dataset has more than one page.

The sole persisted result is `rebuild/ci-previews/demo-load-rehearsal.json` (CI artifact, excluded from Git). Console output is an aggregate summary only. Credentials, cookies, request/response bodies, user data, and raw network errors are never written. The process fails if any sample is unsuccessful or cleanup fails; the report remains available for diagnosis when generated. Rerun the exact same command after the same isolated fixture setup to compare comparable measured conditions (the previous six-group 180-GET and eight-group 240-GET workloads differ and are not directly comparable), not absolute production throughput.

Offline safety/helper tests:
```sh
node --test backend/tests/demo-load-rehearsal.test.mjs
```
