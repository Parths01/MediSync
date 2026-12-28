# Rebuild architecture

Legacy main remains deployable with original Next.js/FastAPI/PostgreSQL. New application in `rebuild/` is an npm workspace using React/Vite/TypeScript and Express/TypeScript with persistent MySQL 8.4. A same-origin frontend proxy forwards /api to the backend; production requires HTTPS reverse proxy and explicit origin.

```mermaid
flowchart LR
 Browser -->|HTTPS /api/v1| Express
 Browser --> Vite
 Express --> Auth[Cookie JWT + DB sessions]
 Express --> Validation[Zod + RBAC and ownership]
 Validation --> MySQL[(MySQL 8)]
 MySQL --> Audit[Access audit + Notifications]
```

Transactions lock individual provider slots before creating appointments. A stored generated unique column on active appointments prevents double-booking independent of API logic. Session refresh creates new session and revokes old under lock. Clinical notes and provider visibility are not silently fabricated: only self-entered patient notes are implemented, with explicitly expiring/revocable patient consent for doctor reading. Synthetic providers are visible only in a demo-enabled non-production configuration. No online consult is implied without an actual WebRTC integration; paid real booking is disabled until verified payment integration.


## Technology choices and remaining master stack gaps

The rebuilt workspace preserves the legacy app and prioritizes verified behavior, least dependencies and restricted profiles. Actual React/Vite/TypeScript, React Router, Lucide, Socket.IO, native local WebRTC, native public-only service worker, CSS/SVG/canvas rendering, server-side Node/Express/MySQL 8, cookie JWT/bcrypt/Zod, Helmet/rate limiting, local Nodemailer, BullMQ/Redis worker, Supertest/Node test and Playwright are implemented and tested. Native fetch, controlled React state/forms, CSS/SVG charts/animation, custom calendar and locale dictionary, and a reviewed service worker are deliberate lower-dependency alternatives; they are not claims of Axios, Zustand, React Hook Form, Framer Motion, GSAP, Recharts, FullCalendar, i18next, Three.js/React Three Fiber, Tailwind/shadcn or Vite PWA plugin adoption. TanStack Query and Pino package declarations alone do not establish actual use. Frontend Zod, Vitest, Passport/OAuth, Multer/private upload and external AI/health integrations also remain non-adopted or separately blocked. No unnecessary package installation to satisfy a checklist.

The current source is domain-modular with actual lazy dashboard modules, shared authentication/validation/database/error/queue services and isolated production allowlists, but src directories are mostly flat and many route modules combine SQL and domain logic. The full prescribed nested route/controller/service/repository/presentation layering remains unfinished (A006). Incrementally split when it reduces complexity and preserves exact authorization behavior rather than moving files solely to claim completion. MySQL remains authoritative; no real clinical or deployment claim.

### P24 incremental modularization (candidate)
The 14-domain owner metadata feature now has a thin authenticated route/controller, a policy-enforcing service, shared typed query parser and a repository that applies the existing transaction, active-owner lock, parameter binding, literal search escaping and fixed SQL catalog. Route names and response contract remain unchanged; the existing integration/browser authorization tests continue to cover the actual query behavior. This is a concrete slice of the intended controller/service/repository boundaries, not a claim that every legacy module or prescribed frontend library has been rewritten.
