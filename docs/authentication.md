# Authentication and session architecture

The rebuild uses Express TypeScript and MySQL, not the legacy FastAPI login stack. Read [security](security.md), [API routes](api-route-matrix.md), and [permissions](permissions-matrix.md) together; client-side routes are not an authorization boundary.

## Session lifecycle

1. Public demo registration creates only the patient role; bcrypt protects passwords, and no caller may choose a privileged role. Login checks active account, bounded rates, and for eligible synthetic accounts a bounded failed-password lock. Failure is generic; optional local TOTP challenges follow successful password verification.
2. Successful login sets HttpOnly access and refresh cookies (`ms_access` and `ms_refresh`). Access JWT is short-lived (15 minutes) and validates issuer, audience and algorithm, user, active status, session ID and current generation on authenticated routes. Refresh secret is hashed at rest; the rotating refresh changes access generation and invalidates old tokens. Refresh validity is bounded; no raw tokens are written to logs.
3. Mutations require intended configured Origin and JSON where applicable. Session cookies are Secure in restricted production and intentionally local-only in isolated demo. Use cookie-aware same-origin clients; never copy cookies into a public API URL, client code or Postman collection.
4. Own session listing/revoke, logout-all and password change reauthenticate where required and invalidate sessions. Doctor/patient consent, session and membership are rechecked at actual protected access; navigation hiding is only convenience. A disabled account cannot regain access even with a prior valid token. Synthetic oversight cannot alter super-admin accounts or global roles.

## Optional local recovery and MFA

The local capture-link workflow uses hashed, short-lived, single-use email verification/recovery actions; no real SMTP mail or SMS delivery. It returns generic recovery request acceptance, clears demo lock after successful recovery, preserves existing enabled MFA and invalidates pending recovery/session material as appropriate. The exact [rebuild README](../rebuild/README.md) describes guarded localhost setup and captured URL fragments. Never expose recovery links, raw tokens or secrets.

Local TOTP is optional isolated loopback demo only. Enrollment confirmed with password and one valid evolving code; secret encryption at rest, monotonic replay check, one-use hashed backup codes and bounded attempts. Reconfigure only using the local private env; an enabled MFA user fails closed if required config disappears. Do not claim production key handling or operational recovery compliance.

## Restricted production boundary

[Account API](production-api.md) and [opt-in scheduling API](scheduling-api.md) are separate explicit allowlists. No public signup, local-demo MFA enrollment, email/OAuth/SMS, clinical record access or external providers are exposed. Reviewed local operator provisioning requires initial password rotation and dedicated DB grants. [Production deployment](production-deployment.md) describes the preflight; no real deployment is implied.

Source: [auth.ts](../rebuild/backend/src/auth.ts), [local account actions](../rebuild/backend/src/account-actions.ts), [MFA router](../rebuild/backend/src/mfa-router.ts), and [production policy](../rebuild/backend/src/production-policy.ts). See exact [verification evidence](testing.md) for cookie rotation, revocation, cross-role, and replay tests.
