# Rebuild roadmap

This is the initial historical sequence. See the [current verified acceptance matrix](master-acceptance-matrix.md) and [remaining completion report](remaining-completion.md) for exact results and unresolved prerequisites.

1. Source audit and separate npm workspaces.
2. MySQL core schema, guarded migration, synthetic accounts; actual integration test.
3. Auth and session security; public directory; doctor availability; patient booking, cancellation, status.
4. Responsive frontend and patient workspace: profile, notes, consent, measurement tracking, reminders, notifications/support.
5. Expand verified clinical workflows: provider applications, organization admin isolation, records history, prescriptions and uploads, family permissions, health passport, queues.
6. Implement licensed pharmacy/lab/hospital/ambulance/insurance pathways with role-specific permissions and explicit no-fake status.
7. Integrate approved sandbox external services for payment, OAuth, email, notifications, AI, WebRTC, ABDM and maps only with proper credentials and consent.
8. Safe data collection source registry, attribution and idempotent imports; do not scrape private or unlicensed data.
9. Accessibility, responsive Playwright, security testing, independent privacy/regulatory review, operational backup/recovery and deployment readiness.

Every module remains tracked in implementation-status.md. The initial release is not the complete master specification.
