# Offline Postman request collection

`rebuild/postman.collection.json` is a deterministic Postman v2.1 request collection generated from the checked-in OpenAPI 3.1 documents, not manually guessed calls. It contains distinct folders for:

- synthetic development/demo `rebuild/openapi.json`;
- restricted account HTTPS `rebuild/openapi.production.json`;
- restricted scheduling HTTPS `rebuild/openapi.scheduling.json`.

The frozen current projection has 220 requests: 159 demo, 20 account and 41 scheduling. Every documented method and path has a request template under its own profile and tag. The collection description records SHA-256 of each source contract; generated method/path parity and current-source reproducibility are tested offline. This is a **request template reference**, not a claim of a live host, a deployed credential or an execution report.

## Import and safe configuration

1. Import the local collection JSON into a private Postman workspace controlled by the project owner. Do not publish or share a copy containing environment values, cookies or token values.
2. All base URL and Origin variables are deliberately **blank**, as are the optional synthetic passport bearer variable, path/query values and body placeholders. Configure only the profile relevant to the expressly authorized environment; e.g. for a running local synthetic backend, set `demoBaseUrl` to its actual loopback API URL (such as `http://localhost:5000`), and `demoOrigin` to the exact configured synthetic frontend origin (such as `http://localhost:5173`). For the same-origin demo Docker proxy, both use its actual approved loopback web origin. No external service is defaulted.
3. The restricted account and scheduling variables remain blank. Set those only if a separately approved restricted deployment with trusted HTTPS and correctly configured origin exists. Never disable TLS verification, use guessed production URLs or activate clinical/data/payment features through these templates. Restricted route profiles are distinct. No production endpoints were contacted to produce this collection.
4. Use Postman's **local cookie jar** for the application's HTTP-only session/refresh cookies. Do not save `Cookie`, session JWTs, refresh tokens or passwords in collection/environment defaults. Supply any specifically needed authorized synthetic values privately to an individual request. If using a demonstration passport capability, set its bearer variable privately for that single test and clear it after use. It is not a session credential.
5. Required JSON fields contain null placeholders, not sample credentials or real medical values. Read each request's body schema field notes and replace those with explicitly authorized values of the contract type. Optional fields are described but omitted until needed. Query parameters that are optional are disabled by default. Fill path-variable values as required. Read the exact method and path before clicking Send; do not bulk-run mutating folders. State-changing requests require actual user authorization and should only target an isolated synthetic fixture unless an independently approved restricted account/scheduling flow is explicitly requested.

No examples of real patient information, actual credentials, live provider details, secret values or successful backend responses are embedded. The collection deliberately does not auto-login, execute setup scripts or disclose response cookies.

## Reproducible offline validation

From `rebuild/`:

```sh
node scripts/generate-postman.mjs          # regenerate after reviewed API contract changes
node scripts/generate-postman.mjs --check # byte-for-byte/current-source digest check
node --test backend/tests/postman-collection.test.mjs
```

Generation only reads the three local JSON contracts; it resolves body-component references, lists the documented required/optional fields, scopes profile variables and uses cookie-jar-compatible requests (synthetic opaque passport bearer only when the spec specifies that scheme). It fails on unresolved/unsupported request schema references rather than silently dropping operations. The tests require the exact path/method set per profile with no duplicates, all base/credential variables blank, no credential body values or Authorization/Cookie headers, and deterministic serialization from the source files. Source hashes and counts should be reverified after any API extension.

These checks do **not** execute Postman, make requests against any deployment, or substitute for backend integration, role/ownership enforcement, browser tests and production deployment review. Actual collection import/UI behavior should be checked by its owner on the chosen private local client. No live-host or real-patient data operation was attempted.
