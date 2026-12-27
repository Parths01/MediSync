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
