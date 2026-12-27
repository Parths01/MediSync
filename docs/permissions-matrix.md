# Role and record permission matrix

These are *server-enforced, bounded demo roles*, not medical licenses or real-world authority. All synthetic workspaces require an active demo account in the opt-in isolated demo runtime. Unknown/ineligible/unowned objects fail closed; fixed roles cannot self-promote. See source-derived [full route matrix](api-route-matrix.md) for every endpoint and request boundary.

| Role | Permitted workspace | Scope and explicit exclusions |
|---|---|---|
| Patient | Own profile/preferences, appointments, fictional records/drafts shared with them, reminders, family, passport shares, pharmacy/lab/intake/insurance, fictional payment and support | Own account/rows; explicit expiring fictional family delegate grant for specified schedule only, not medical records or actual guardianship. No another patient's private records. |
| Doctor | Own synthetic profile/availability/leave, coordination proposals, assigned appointments/messages and educational drafts | Own appointment and consent scope; patient confirms booking, author shares exact draft revision. No real prescribing, patient-wide search, actual qualification verification or impersonation. |
| Hospital administrator | Own synthetic organization branch/dept/hours, scoped staff placement, intake/bed counts, equipment/room/shift and branch reports, fictional journey and eligible service feedback | Current organization membership and active role checked; no actual hospital treatment, payroll, medical capacity or other organization rights. |
| Receptionist | Scoped scheduling, waitlist/queue, synthetic intake and journey transitions | Current matching hospital membership; only permitted workflow metadata. Patient confirms fictional admission, no clinical care or unrestricted records. |
| Pharmacist | Scoped fictional pharmacy requests, supplier/batch inventory and receipt exercises, eligible feedback reply | Current pharmacy membership, fixed synthetic nonprescription catalog; no real stock reservation/dispense/payment. |
| Laboratory technician | Scoped fictional requests/packages, sample-stage assignments and authored educational report metadata | Current lab membership and effective assigned technician as applicable, no specimens, clinical diagnosis, real report publication or medical reference ranges. |
| Ambulance operator | Scoped fixed-choice emergency education exercise | Current synthetic organization membership; no dispatch, location tracking, clinical triage or real vehicle operation. Real 112 emergency link independent of app. |
| Insurance manager | Scoped synthetic policy/claim and review exercise | Current insurer membership; no actual coverage, claim adjudication, settlement or personal medical data. |
| Support executive | Synthetic support ticket workflow, assignment/priority/escalation and own redacted performance metrics | Owner explicitly shares, current consent and assignment scope. Revocation removes access; no blanket patient records, identities via metadata queue or unrelated ticket. |
| Super administrator | Redacted synthetic aggregates, onboarding/review/editorial, local controls/receipts and scoped synthetic oversight | Independent exact revision approval; no blanket medical records or real licensure/payment authority. Existing admin accounts immutable, compatible membership only, no global role elevation. |

## Cross-cutting own-account controls

All eligible active demo roles can use their own session controls and bounded export, own inbox, own newsletter and local event preferences, public search selections, support ticket access to their own account, and selected public platform-help navigation as implemented. Public visitors see only permitted public synthetic directory/catalog/help/feedback projections; no personal record/identity or private search data. Exact realtime thread authorization rechecks session, owner/organization/consent/assignment every event/poll; inbox metadata contains only own count/latest ID. No public or staff account gets all messages.

| Sensitive resource | Authorized reader/mutator |
|---|---|
| Own personal notes/revisions | Owner; eligible doctor only via current matching patient consent, latest permitted canonical note, never prior revision history. |
| Own synthetic file/attachment | Explicit owner or scoped support linkage where implemented, metadata-only export; no actual medical upload. |
| Passport share | Only exact current opaque expiring revocable token/scope, synthetic redacted response; no full health record. |
| Clinical-style educational drafts | Assigned doctor author, current exact shared revision only to own patient; no real prescription. |
| Audit/history | Own account redacted activity or explicit synthetic admin aggregate/workflow revision metadata; never unrestricted clinical audit. |
| Public reviews | Current eligible published synthetic workflow only; no patient identity or actual testimonial; reply independent moderation and exact revision. |
| Restricted runtime | Separate [account-only](production-api.md) default and [opt-in nonclinical scheduling](scheduling-api.md) allowlists. All clinical/demo routes denied; operator-provisioned roles and scoped coordination resources only. |

Check route definitions, database predicates and [test evidence](testing.md), never infer authorization from a screen or assume a real organization membership.
