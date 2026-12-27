# Optional isolated synthetic realtime event contract (Socket.IO)

P4/P5/P12 add **metadata-only** realtime signaling over Socket.IO, not telemedicine, voice/video, production clinical communications, or a public external notification service. Actual message bodies remain persisted and exchanged via existing authorized REST appointment/support routes. All examples here are schema descriptions, not working credentials or real records. The socket upgrade path is deliberately not counted as a REST operation or an OpenAPI resource; its HTTP capability status is in the [demo OpenAPI](../rebuild/openapi.json).

## Runtime/profile conditions

- Default `ENABLE_DEMO_REALTIME=false`; only explicit isolated localhost development or isolated test, `ENABLE_DEMO_DATA=true`, disabled production profile, `BIND_HOST=127.0.0.1`, exact configured loopback HTTP `CLIENT_URL`, loopback DB and corresponding `medisync_rebuild` or `medisync_rebuild_test` schema. Startup guards reject incompatible configuration. No exposure through either restricted production profile, and not enabled on deployed or shared/remote networks.
- `GET /api/v1/demo-realtime/status` is authenticated; returns usual JSON envelope with `data:{enabled:boolean}`, true only for eligible synthetic account plus enabled runtime. False does not mean any external service exists.
- Engine.IO v4 WebSocket-only transport at `/api/v1/demo-realtime/socket.io/` (Socket.IO client path without trailing slash; generated handshake adds slash). Exact browser Origin equals configured CLIENT_URL. Required valid current HttpOnly `ms_access` session cookie; no bearer credential in URL, auth object or arbitrary query. Only transport=websocket, EIO=4 and optional t handshake query allowed. No polling upgrade, anonymous joining, unrestricted rooms or client-supplied identity. Use the same-origin local UI and a legitimate demo account.
- Server cap 32 simultaneous socket peers (including admission checks), max 3 per account, one watched thread or owner inbox per connection (mutually exclusive), max 1 KiB Engine.IO packet, 18 client events per 10 seconds per peer, no parallel busy event, typing transitions throttled to 500 ms per sender. Server protocol ping interval 10 s, timeout 5 s. Authorization/receipt metadata poll approximately every second (sequential across peers, not an SLA). No production cluster fanout.
- JWT signature, issuer/audience/expiry, stable session ID/generation, nonrevoked valid session and active synthetic account checked at admission and each watch/read/typing/inbox/poll. If enabled synthetic MFA configuration unavailable, fail closed. Recipient authorization checked again in the locked transaction before every forwarded typing signal and metadata update. Account/session/consent loss or reassignment disconnects affected watchers at subsequent revalidation. No raw token, message text or presence identities emitted. P5 adds only a scoped opposite-side presence boolean for the exact actively watched thread; database authorization errors fail closed and disconnect affected peer.

P12 own inbox signal: GET/PATCH `/api/v1/demo-realtime/notification-preference` ({enabled:boolean,available:boolean} usual envelope; PATCH strict {enabled:boolean}), default disabled and independent of reminder delivery. Enabling requires active isolated runtime; disabled preference allowed even if runtime unavailable. Current authenticated eligible synthetic owner only. In-app REST notifications remain authoritative; no notification body/title or user identity over socket. Revocation or opt-out disconnects on next revalidation (~1s).

## Authorized thread scopes

| Kind | Eligibility |
|---|---|
| appointment | Owning active synthetic patient or matching active synthetic doctor for appointment. No foreign thread access. The existing REST message time/status guards still govern sends. |
| support | Active synthetic owner may watch own ticket. Active synthetic support executive may watch opted-in shared synthetic ticket only when unassigned or assigned to them. Owner does not receive worker identity; support scope changes immediately prevent future authorized delivery. No admin blanket private-message scope. |

## Client events and acknowledgments

All events require **exactly one strict object and a Socket.IO acknowledgment callback** (no unknown keys/extra arguments). IDs positive safe JSON integers. Unknown events or malformed positional arguments disconnect rather than expose a diagnostic payload.

| Event | Object | Semantics |
|---|---|---|
| `watch` | `{kind:"appointment"|"support",threadId:integer}` | Validates current session and scope; replace single watched thread, emit initial snapshot. Invalid new scope denied. |
| `read` | `{messageId:integer}` | Current watch required; server checks ID belongs to same actual authorized thread; updates only own monotonic highest read-through receipt. No read regression or foreign message association. |
| `notifications:watch` | `{}` | Explicit current own opt-in required; replace thread watch with isolated inbox watch, initial owner aggregate signal. |
| `notifications:unwatch` | `{}` | Stop owner inbox watch. Does not grant thread access. |
| `typing` | `{typing:boolean}` | Scoped ephemeral boolean only; current thread required. Only authorized opposite-side currently watching peers receive signal. Throttled sender, no identity or persisted typed text. |

Acknowledgment `{ok:true}` or `{ok:false,code:"DENIED"|"INVALID"|"RATE_LIMITED"}`. Denied invalid session disconnects; denied scope may reject event, subsequent poll rechecks. Never treat acknowledgment as message sending, video call, external delivery or admission. The socket does not accept message bodies, post/edit actions, chat file attachments, account changes or arbitrary room joins.

## Server events

| Event | Payload | Meaning |
|---|---|---|
| `notifications:update` | `{unreadCount:integer,latestNotificationId:integer|null}` | Own current aggregate on initial watch or actual change, never body/title/identity. Client uses authorized REST inbox for content. |
| `thread:update` | `{kind:"appointment"|"support",threadId:integer,latestMessageId:integer|null,otherReadThrough:integer|null}` | Redacted snapshot for current authorized watch, changes only (initial watch also emits). Fetch actual messages via authorized REST; null means no matching message/read receipt. For support owner, otherReadThrough is maximum authorized active worker receipt within current scope/assignment; no worker ID or guarantee every recipient read. |
| `thread:presence` | `{kind:"appointment"|"support",threadId:integer,otherOnline:boolean}` | True only if at least one currently connected, opposite-side peer watches exact thread and both current session/scope checks pass in the transaction. Change signal (initial poll also reports); false not a global online roster, no identities. DB failures propagate to fail closed rather than infer false/true. |
| `thread:typing` | `{kind:"appointment"|"support",threadId:integer,typing:boolean}` | Ephemeral authorized opposite-side typing indication. No identity, text, actual presence roster or guarantee counterpart remains connected. |

Receipt tables track own thread/actor/latest message ID, not message content. They are exported only for the account's own receipt metadata. No messages, private content or credential logs generated by socket itself. Ordinary REST refresh remains fallback; typing state is transient. No general presence roster, medical advice, actual notification delivery via socket, audio/video recording, actual care or external system. Inbox signaling only metadata; no new external channel.

## Evidence

Source [demo-realtime.ts](../rebuild/backend/src/demo-realtime.ts), [server wiring](../rebuild/backend/src/server.ts), [configuration](../rebuild/backend/src/configuration.ts), [migration 020](../rebuild/database/migrations/020_demo_realtime_receipts.sql). Actual source cases [demo-realtime.integration.test.ts](../rebuild/backend/tests/demo-realtime.integration.test.ts) cover cookie/origin, real REST metadata, typing/monotonic read receipts and logout/consent/assignment revocation plus owner notification opt-in, aggregate change, actual REST read, opt-out/logout; [realtime.spec.ts](../rebuild/frontend/tests/realtime.spec.ts) exercises two synthetic support browsers; [advanced-realtime-inbox.spec.ts](../rebuild/frontend/tests/advanced-realtime-inbox.spec.ts) verifies private inbox signal/refetch. Exact CI result must be verified separately; this is a source contract, not a runtime pass claim.
