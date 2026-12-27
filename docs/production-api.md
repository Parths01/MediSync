# Restricted-account production-profile API (offline)

This is a distinct contract for the restricted-account profile only. It is **not a public launch, medical platform, production clinical authorization, or claim of legal/privacy certification**. [The development OpenAPI document](../rebuild/openapi.json) is a separate historical demo contract and must not be used against the restricted profile. See [production deployment notes](production-deployment.md) for operator prerequisites. This offline [OpenAPI 3.1 document](../rebuild/openapi.production.json) can be imported in a trusted local Swagger Editor or Postman without running a server. A relative server URL deliberately avoids asserting a deployed host. The runtime does not serve API documentation in restricted mode.

## Access and behavior

- Only assigned active, verified, non-demo accounts provisioned through an authorized operator can sign in; public signup and recovery are disabled. A user's role is account metadata, not clinical permissions. No synthetic accounts or credentials may exist in the production schema, and startup checks and readiness fail closed on ineligible state.
- The backend requires the configured exact HTTPS origin, verified TLS, dedicated certificate-matched DNS MySQL endpoint and restricted runtime principal, no demo or external integrations, and single-instance mode. The implementation does not enable signup, real emergency dispatch, clinical/provider/appointment workflows, AI, actual payments, SMS or other external facilities. No patient records, demo seed, clinical data, or real health activity should be sent to this profile.
- Every mutation (POST/PATCH) requires exact configured `Origin`; JSON body where applicable. Secure HttpOnly SameSite=Lax `ms_access` and `ms_refresh` cookies are scoped to `/api/v1`. Access lasts 15 minutes; refresh rotates the credential and access generation, sliding seven days but server expiry cannot exceed 30 days from original session creation. Never copy cookies, secrets or passwords into examples/logs; use legitimate cookie-aware HTTPS client. Missing/invalid/expired/revoked session returns 401.
- General API rate limit 180/minute, auth 60/15 minutes, per-account sign-in 12/5 minutes; capabilities and health are mounted before those limiters. These are in-memory single-instance limits. Enabled synthetic MFA state is forbidden, not an account feature, and readiness/session guards fail closed where such state is present.
- JSON success: `{success:true,message,data}`; failures `{success:false,message,issues?}` (validation may include issues). HEAD on allowed GET paths has same eligibility and status, without content. Exact case-sensitive path/method allowlist enforced before restricted routers; other API-like paths return 503 after origin/body checks. Non-API asset/SPA behavior is outside this API contract.

## Allowed operations

| Method & path | Access scope | Behavior | Documented statuses |
|---|---|---|---|
| GET `/health` | Public | Liveness only; does not establish database or operator readiness | 200 |
| HEAD `/health` | Public | Liveness only; does not establish database or operator readiness Same eligibility/status as GET, no response body. | 200 |
| GET `/health/ready` | Public | DB SELECT 1 and absence of demo-user/MFA credential rows; fails closed on ineligible schema | 200,503 |
| HEAD `/health/ready` | Public | DB SELECT 1 and absence of demo-user/MFA credential rows; fails closed on ineligible schema Same eligibility/status as GET, no response body. | 200,503 |
| GET `/api/v1/system/capabilities` | Public | Restricted capability flags; no clinical/signup/demo features | 200 |
| HEAD `/api/v1/system/capabilities` | Public | Restricted capability flags; no clinical/signup/demo features Same eligibility/status as GET, no response body. | 200 |
| POST `/api/v1/auth/login` | Public | Only preprovisioned active, verified non-demo account and valid password. Synthetic MFA is not a production capability. Generic 401 for invalid/ineligible credentials; forbidden synthetic MFA state fails closed. Sets secure cookies after success. General 180/min, auth 60/15 minutes, account-specific 12/5 minutes; limits are per process and require single instance. | 200,400,401,403,415,429,503 |
| POST `/api/v1/auth/refresh` | Refresh cookie holder | Rotates refresh credential and increments stable session generation; originally created sessions expire after at most 30 days. Active, verified non-demo account and current nonrevoked credential required. Forbidden synthetic MFA state fails closed. | 200,400,401,403,415,429,503 |
| POST `/api/v1/auth/logout` | Public with optional existing session cookies | Attempts revocation from signed current access token (or matching refresh credential); no session ID input. Idempotent for missing/invalid credentials; clears cookies. | 200,400,403,415,429,503 |
| POST `/api/v1/auth/logout-all` | Active verified non-demo session owner | Requires password reauthentication and active session; revokes account sessions; clears cookies. | 200,400,401,403,415,429,503 |
| POST `/api/v1/auth/password/change` | Active verified non-demo session owner | Requires current password and a different valid new password. Rehashes password and revokes outstanding recovery tokens and all sessions; clears cookies. | 200,400,401,403,415,429,503 |
| GET `/api/v1/auth/me` | Active verified non-demo session owner | Own account metadata only. Forbidden synthetic MFA state fails closed. | 200,401,429,503 |
| HEAD `/api/v1/auth/me` | Active verified non-demo session owner | Own account metadata only. Forbidden synthetic MFA state fails closed. Same eligibility/status as GET, no response body. | 200,401,429,503 |
| GET `/api/v1/auth/sessions` | Active verified non-demo session owner | Own recent session metadata, maximum 100; stable session ID and current flag do not expose credentials. | 200,401,429,503 |
| HEAD `/api/v1/auth/sessions` | Active verified non-demo session owner | Own recent session metadata, maximum 100; stable session ID and current flag do not expose credentials. Same eligibility/status as GET, no response body. | 200,401,429,503 |
| GET `/api/v1/auth/login-history` | Active verified non-demo session owner | Own latest 100 login/security events; coarse browser label only. | 200,401,429,503 |
| HEAD `/api/v1/auth/login-history` | Active verified non-demo session owner | Own latest 100 login/security events; coarse browser label only. Same eligibility/status as GET, no response body. | 200,401,429,503 |
| PATCH `/api/v1/auth/sessions/{id}/revoke` | Active verified non-demo session owner | Own other active session only; current session uses logout (400), foreign/missing/revoked/expired returns 404, audited. | 200,400,401,403,404,415,429,503 |
| GET `/api/v1/users/me/account-export` | Active verified non-demo session owner | Account, own session metadata and own login history only (bounded 100 per list); no patient records/health data, password hashes, refresh secret, account-action tokens or another account. | 200,401,403,429,503 |
| HEAD `/api/v1/users/me/account-export` | Active verified non-demo session owner | Account, own session metadata and own login history only (bounded 100 per list); no patient records/health data, password hashes, refresh secret, account-action tokens or another account. Same eligibility/status as GET, no response body. | 200,401,403,429,503 |


## Verification evidence and boundaries

Source-derived from `rebuild/backend/src/production-policy.ts`, `app.ts`, `auth.ts`, `production-account.ts`, configuration and error handler. Separate production test source is in `rebuild/backend/tests/production.integration.mjs` and `rebuild/frontend/tests/production.spec.ts`; executable tests and CI logs are authoritative, and this documentation does not claim a runtime pass or deployment. The policy is a restricted foundation, not a completed health platform. Operator provisioning, HTTPS/TLS, backup/restore and independent security and privacy review are prerequisites for any real operation.
