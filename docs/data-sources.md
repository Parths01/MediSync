# Data sources, provenance and licensing register

The only imported records authorized by this rebuild are **original fictional** local fixtures. No public healthcare directory, real identity, drug database, private record, licensed clinical corpus, external scraping, or third-party clinical content has been ingested by the rebuild. Source evaluation is not import permission. No clinical verification or genuine statistics/testimonials are claimed.

| Current source | Type/permission | Traceability and constraints |
|---|---|---|
| [Ordinary fictional sample](../rebuild/database/examples/fictional-demo-dataset.json) | Original synthetic demo fixture | Strict known schema and relations, fictional IDs, SHA-256 canonical receipt and local mapping, validated isolated TLS import. |
| [Legacy fictional rehearsal](legacy-demo-rehearsal.md) | Original synthetic projection of source schema | Offline deterministic 14-row canonical mapping; actual legacy DB not connected or migrated. |
| [Expanded original fixture](expanded-demo-dataset.md) | LOCAL_FICTIONAL_GENERATOR / ORIGINAL_SYNTHETIC_ONLY | Required reference date, stable external IDs, canonical manifest/source receipt and mapping, 1,189 mapped rows. No external source URL, no clinical content. |
| Original synthetic local seed | Repo generator only | Demo role accounts, catalog and linked workflow exercises; password supplied privately by local operator and hashed, not in source snapshot. |
| Original brand and help assets | Local original authored SVG/PNG/WebP and nonclinical platform-help text | See [design system](design-system.md) and [brand guide](../rebuild/frontend/public/assets/brand/BRAND-GUIDE.md). No real medical imagery or third-party testimonial. |
| 112 ERSS public guidance reference | Official emergency-service public link, not imported dataset | [India ERSS](https://112.gov.in/), link only. App never dispatches emergency assistance. |

## Candidate future source register (not approved or contacted)

The master mentions data.gov.in, Ministry of Health and Family Welfare, National Health Authority and ABDM registries, OpenStreetMap, WHO, MedlinePlus, OpenFDA, RxNorm, government/other public healthcare directories and licensed pharmaceutical data. Every source is **NOT APPROVED/NOT IMPORTED** by this rebuild. Relevance, current API availability, applicable jurisdiction, license version, attribution, reuse rights, personal data and terms must be checked on the official source before any request. Do not treat US terminology/data as verified India clinical information. A public web page is not permission to collect or republish a person's data. Licensed provider verification, clinical review, and privacy/legal approval remain outside demo scope.

Before any future authorized connector: record source name/URL, external ID, lawful purpose, verified permission/license+attribution text and date, collection/verification timestamps, import batch and review status. Enforce source-specific allowed fields, pagination, timeout/rate/retry rules, sanitization, deterministic dedupe, relationship checks, transaction rollback, error report without PII, canonical batch snapshot, audit receipt, expiry and repeat verification. Respect terms/robots and source limitations; no private data or bypass. Existing local offline fixture work does not implement real HTTP collection or scheduled source refresh. Migrating real authorized source records or actual provider verification requires independent approval.

## P23 bounded local HTTP source refresh (candidate)
For a local operator-approved **synthetic** expanded fixture only, serve the exact generated manifest at `http://127.0.0.1:<port>/medisync-expanded-fixture.json` using a trusted loopback fixture server. Run:

```bash
NODE_ENV=development ENABLE_DEMO_DATA=true DEMO_SOURCE_REFRESH_ACK=LOCAL_SYNTHETIC_SOURCE_ONLY \
  node rebuild/scripts/fixture-source-refresh.mjs 8080 2026-12-27 /private/fixture-snapshot.json
```

The command validates the exact original deterministic fixture and reference date, rejects redirects, non-JSON, malformed/oversized bodies, unauthorized modes and source changes; retries only bounded transient HTTP statuses, applies an abort deadline, atomically creates a private no-overwrite snapshot, and returns a redacted checksum/count/source receipt. No database import, production refresh, automatic medical update, public provider data, arbitrary URL, or external credentials. An operator may schedule this command with a distinct private destination and explicit demo acknowledgement; real source licenses and operational refresh still require permission and separate validation.
