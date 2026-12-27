# Deployment and configuration overview

There are three distinct modes. **Do not deploy actual patient data or activate live regulated services.** No public deployment is claimed by these docs.

| Mode | Guide | Allowed |
|---|---|---|
| Isolated local demo | [Development deployment](development-deployment.md), [sample quickstart](../rebuild/README.md) | Generated fictional workflow exercises, local API/UI, isolated MySQL TLS. |
| Optional isolated worker | [Demo queue](demo-queue.md) | Redis/BullMQ fixed local reminder/publication only; private authenticated Redis, no public queue endpoint or external delivery. |
| Restricted production foundation | [Production deployment](production-deployment.md), [account API](production-api.md), [opt-in scheduling API](scheduling-api.md) | Separate reviewed account default/optional nonclinical appointment coordination, exact allowlists/profile DB grants, not clinical deployment. |

Use the appropriate Compose files and private env template described by the guides. Generate separate operator/runtime credentials, verify trusted TLS, no insecure hostname overrides or exposed MySQL/Redis, strict Origin/host rules and configured Secure cookies in restricted production. Start demo only on loopback/private topology; use the local worker override only after explicit synthetic setup, never attach existing/live DB/Redis. Verify startup health, migration state and profile capability; inspect logs only redacted. Default integration capabilities disabled. No live SMTP/SMS/WhatsApp/OAuth/payment/AI clinical backend or actual WebRTC video/TURN service implemented. Configured local captured-email actions, fixed-topic optional Gemini, synthetic payment simulation, and scoped metadata WebSocket are not substitutes.

Cloud platforms (Vercel frontend, suitable backend host, private object/managed MySQL/Redis, infrastructure) need separately reviewed architecture for TLS, data residency, privacy/consent, secrets, WebSockets/worker availability, access, retention, backup/restore, operational logging/monitoring, independent security and clinical validation. Do not use a generic cloud free tier as a medical data platform or blindly deploy all historical scripts. Release via normal Git history, exact green CI and protected environment with approved secrets. No actual production credentials or activation have been provided.

[Backup and recovery](backup-and-recovery.md), [authentication](authentication.md), [security](security.md), [privacy](privacy.md), [testing](testing.md).
