import { Router } from "express";
import type { Server as HttpServer, IncomingMessage } from "node:http";
import { Server, type Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth } from "../accounts/auth.js";
import { mfaAvailable } from "../accounts/mfa-core.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";

export const demoRealtimeStatus = Router();
demoRealtimeStatus.use(requireAuth);
const loopback = (host: string) =>
  ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
function ready() {
  const url = new URL(config.CLIENT_URL);
  return (
    config.ENABLE_DEMO_REALTIME &&
    config.ENABLE_DEMO_DATA &&
    config.NODE_ENV !== "production" &&
    config.PRODUCTION_PROFILE === "disabled" &&
    config.BIND_HOST === "127.0.0.1" &&
    loopback(url.hostname) &&
    /^https?:$/.test(url.protocol) &&
    url.origin === config.CLIENT_URL &&
    loopback(config.DB_HOST) &&
    config.DB_NAME ===
      (config.NODE_ENV === "test"
        ? "medisync_rebuild_test"
        : "medisync_rebuild")
  );
}
demoRealtimeStatus.get("/", (req, res) => {
  const u = current(req);
  send(res, { enabled: ready() && u.isDemo });
});
const notificationPreferenceShape = z.object({ enabled: z.boolean() }).strict();
const emptyShape = z.object({}).strict();
async function notificationOptIn(tx: Sql, uid: number) {
  const [p] = await rows<{ enabled: number }>(
    tx,
    "SELECT enabled FROM demo_realtime_notification_preferences WHERE user_id=? FOR SHARE",
    [uid],
  );
  return Boolean(p?.enabled);
}
function notificationOwner(req: Parameters<typeof current>[0]) {
  const u = current(req);
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic demo workspace required");
  return u;
}
export const demoRealtimeNotificationPreference = Router();
demoRealtimeNotificationPreference.use(requireAuth);
demoRealtimeNotificationPreference.get("/", async (req, res) => {
  const u = notificationOwner(req);
  const enabled = await transaction((tx) => notificationOptIn(tx, u.id));
  send(res, { enabled, available: ready() });
});
demoRealtimeNotificationPreference.patch("/", async (req, res) => {
  const u = notificationOwner(req),
    b = notificationPreferenceShape.parse(req.body);
  if (b.enabled && !ready()) fail(403, "Local demo realtime unavailable");
  await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
          [u.id],
        )
      ).length
    )
      fail(403, "Synthetic demo owner unavailable");
    await execute(
      tx,
      "INSERT INTO demo_realtime_notification_preferences(user_id,enabled) VALUES(?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)",
      [u.id, b.enabled],
    );
  });
  send(res, { enabled: b.enabled, available: ready() });
});
async function notificationSnapshot(tx: Sql, actor: Actor) {
  if (!ready() || !(await notificationOptIn(tx, actor.id)))
    throw new DeniedScope();
  const [r] = await rows<{
    unreadCount: number;
    latestNotificationId: number | null;
  }>(
    tx,
    "SELECT COUNT(CASE WHEN read_at IS NULL THEN 1 END) AS unreadCount, MAX(id) AS latestNotificationId FROM notification_events WHERE user_id=?",
    [actor.id],
  );
  return {
    unreadCount: Number(r?.unreadCount ?? 0),
    latestNotificationId: safeId(r?.latestNotificationId ?? null),
  };
}
const PATH = "/api/v1/demo-realtime/socket.io";
const MAX_SOCKETS = 32,
  MAX_PER_ACCOUNT = 3;
const HEARTBEAT_MS = 1000;
const MAX_EVENTS = 18,
  EVENT_WINDOW = 10000;
const int = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const watchShape = z
  .object({ kind: z.enum(["appointment", "support"]), threadId: int })
  .strict();
const typingShape = z.object({ typing: z.boolean() }).strict();
const readShape = z.object({ messageId: int }).strict();
type Watch = z.infer<typeof watchShape>;
type Actor = { id: number; role: string };
type Scope = {
  side: "patient" | "doctor" | "owner" | "support";
  counterpartId: number | null;
  ownerId: number | null;
  shared: boolean;
  assignedWorkerId: number | null;
};
type Metadata = Watch & {
  latestMessageId: number | null;
  otherReadThrough: number | null;
};
type Ack = (v: {
  ok: boolean;
  code?: "DENIED" | "INVALID" | "RATE_LIMITED";
}) => void;
type Peer = {
  socket: Socket;
  cookie: string;
  actorId: number;
  watch: Watch | null;
  notificationWatch: boolean;
  last: string;
  lastPresence: boolean | null;
  busy: boolean;
  events: number;
  windowStart: number;
  lastTyping: number;
};
class InvalidSession extends Error {}
class DeniedScope extends Error {}
const safeId = (x: number | string | null) => (x === null ? null : Number(x));

function accessCookie(req: IncomingMessage) {
  const raw = req.headers.cookie;
  if (typeof raw !== "string" || raw.length > 8192) return null;
  const parts = raw
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.startsWith("ms_access="));
  if (parts.length !== 1) return null;
  const cookie = parts[0]!.slice("ms_access=".length);
  return cookie.length <= 2048 &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cookie)
    ? cookie
    : null;
}
function allowedRequest(req: IncomingMessage) {
  if (req.headers.origin !== config.CLIENT_URL) return false;
  // Only Engine.IO's WS handshake parameters are permitted. No application
  // credential/token in URL or custom auth object.
  try {
    const u = new URL(req.url || "", config.CLIENT_URL);
    return (
      u.pathname === PATH + "/" &&
      u.searchParams.get("transport") === "websocket" &&
      u.searchParams.get("EIO") === "4" &&
      [...u.searchParams.keys()].every((k) =>
        ["transport", "EIO", "t"].includes(k),
      ) &&
      accessCookie(req) !== null
    );
  } catch {
    return false;
  }
}
async function verify(tx: Sql, cookie: string): Promise<Actor> {
  let p: jwt.JwtPayload;
  try {
    p = jwt.verify(cookie, config.JWT_ACCESS_SECRET, {
      algorithms: ["HS256"],
      issuer: "medisync",
      audience: "medisync-api",
    }) as jwt.JwtPayload;
  } catch {
    throw new InvalidSession();
  }
  const uid = Number(p.sub);
  if (
    !Number.isSafeInteger(uid) ||
    uid <= 0 ||
    typeof p.sid !== "string" ||
    p.sid.length !== 36 ||
    !Number.isSafeInteger(p.exp) ||
    !Number.isSafeInteger(p.generation) ||
    Number(p.generation) < 0
  )
    throw new InvalidSession();
  const [u] = await rows<{
    id: number;
    role: string;
    mfaStatus: string | null;
  }>(
    tx,
    "SELECT u.id,u.role,m.status AS mfaStatus FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN demo_mfa_credentials m ON m.user_id=u.id WHERE s.id=? AND s.user_id=? AND s.generation=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND s.created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) AND u.is_active=TRUE AND u.is_demo=TRUE FOR SHARE",
    [p.sid, uid, p.generation],
  );
  if (!u || (u.mfaStatus === "ENABLED" && !mfaAvailable()))
    throw new InvalidSession();
  return { id: Number(u.id), role: u.role };
}
async function scope(tx: Sql, actor: Actor, w: Watch): Promise<Scope> {
  if (w.kind === "appointment") {
    if (!["patient", "doctor"].includes(actor.role)) throw new DeniedScope();
    const [a] = await rows<{ patientId: number; doctorId: number }>(
      tx,
      "SELECT a.patient_id AS patientId,d.user_id AS doctorId FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.is_active=TRUE AND p.is_demo=TRUE AND p.role='patient' JOIN users du ON du.id=d.user_id AND du.is_active=TRUE AND du.is_demo=TRUE AND du.role='doctor' WHERE a.id=? AND " +
        (actor.role === "patient" ? "a.patient_id=?" : "d.user_id=?") +
        " FOR SHARE",
      [w.threadId, actor.id],
    );
    if (!a) throw new DeniedScope();
    return {
      side: actor.role as "patient" | "doctor",
      counterpartId: Number(
        actor.role === "patient" ? a.doctorId : a.patientId,
      ),
      ownerId: null,
      shared: true,
      assignedWorkerId: null,
    };
  }
  const [t] = await rows<{
    ownerId: number;
    shared: number;
    assignedWorkerId: number | null;
  }>(
    tx,
    "SELECT t.user_id AS ownerId,sc.ticket_id IS NOT NULL AS shared,op.assigned_worker_id AS assignedWorkerId FROM support_tickets t JOIN users owner ON owner.id=t.user_id AND owner.is_demo=TRUE AND owner.is_active=TRUE LEFT JOIN support_demo_scope sc ON sc.ticket_id=t.id AND sc.is_demo=TRUE LEFT JOIN demo_support_ticket_operations op ON op.ticket_id=t.id WHERE t.id=? AND (t.user_id=? OR (? AND sc.ticket_id IS NOT NULL AND (op.assigned_worker_id IS NULL OR op.assigned_worker_id=?))) FOR SHARE",
    [w.threadId, actor.id, actor.role === "support_executive", actor.id],
  );
  if (!t) throw new DeniedScope();
  const ownerId = Number(t.ownerId);
  return {
    side: ownerId === actor.id ? "owner" : "support",
    counterpartId: ownerId === actor.id ? null : ownerId,
    ownerId,
    shared: Boolean(t.shared),
    assignedWorkerId: safeId(t.assignedWorkerId),
  };
}
const table = (w: Watch) =>
  w.kind === "appointment"
    ? {
        messages: "appointment_messages",
        receipts: "demo_appointment_message_receipts",
        fk: "appointment_id",
        demo: " AND m.is_demo=TRUE",
      }
    : {
        messages: "support_messages",
        receipts: "demo_support_message_receipts",
        fk: "ticket_id",
        demo: "",
      };
async function snapshot(tx: Sql, w: Watch, s: Scope): Promise<Metadata> {
  const t = table(w);
  const [latest] = await rows<{ value: number | null }>(
    tx,
    `SELECT MAX(m.id) AS value FROM ${t.messages} m WHERE m.${t.fk}=?${t.demo}`,
    [w.threadId],
  );
  let otherReadThrough: number | null = null;
  if (s.counterpartId !== null) {
    const [r] = await rows<{ value: number | null }>(
      tx,
      `SELECT MAX(r.message_id) AS value FROM ${t.receipts} r JOIN users u ON u.id=r.user_id AND u.is_active=TRUE AND u.is_demo=TRUE JOIN ${t.messages} m ON m.id=r.message_id AND m.${t.fk}=r.${t.fk} WHERE r.${t.fk}=? AND r.user_id=?${t.demo}`,
      [w.threadId, s.counterpartId],
    );
    otherReadThrough = safeId(r?.value ?? null);
  } else if (s.side === "owner" && s.shared) {
    const [r] = await rows<{ value: number | null }>(
      tx,
      `SELECT MAX(r.message_id) AS value FROM ${t.receipts} r JOIN users u ON u.id=r.user_id AND u.is_active=TRUE AND u.is_demo=TRUE AND u.role='support_executive' JOIN ${t.messages} m ON m.id=r.message_id AND m.${t.fk}=r.${t.fk} WHERE r.${t.fk}=? AND r.user_id<>? AND (? IS NULL OR r.user_id=?)`,
      [w.threadId, s.ownerId, s.assignedWorkerId, s.assignedWorkerId],
    );
    otherReadThrough = safeId(r?.value ?? null);
  }
  return {
    ...w,
    latestMessageId: safeId(latest?.value ?? null),
    otherReadThrough,
  };
}
const sameWatch = (a: Watch | null, b: Watch | null) =>
  Boolean(a && b && a.threadId === b.threadId && a.kind === b.kind);
function opposite(a: Scope, b: Scope) {
  return (
    (a.side === "patient" && b.side === "doctor") ||
    (a.side === "doctor" && b.side === "patient") ||
    (a.side === "owner" && b.side === "support") ||
    (a.side === "support" && b.side === "owner")
  );
}

export function attachDemoRealtime(
  server: HttpServer,
): { close: () => Promise<void> } | null {
  if (!config.ENABLE_DEMO_REALTIME) return null;
  if (!ready())
    throw Error("Realtime requires explicitly enabled isolated loopback demo");
  const peers = new Map<string, Peer>();
  let shuttingDown = false,
    ticking = false,
    pending = 0;
  const io = new Server(server, {
    path: PATH,
    transports: ["websocket"],
    allowUpgrades: false,
    allowEIO3: false,
    maxHttpBufferSize: 1024,
    perMessageDeflate: false,
    httpCompression: false,
    serveClient: false,
    connectTimeout: 5000,
    pingInterval: 10000,
    pingTimeout: 5000,
    cors: { origin: config.CLIENT_URL, credentials: true, methods: ["GET"] },
    allowRequest: (req, callback) =>
      callback(
        null,
        !shuttingDown &&
          io.engine.clientsCount < MAX_SOCKETS &&
          peers.size + pending < MAX_SOCKETS &&
          allowedRequest(req),
      ),
  });
  io.use(async (socket, next) => {
    if (
      shuttingDown ||
      pending + peers.size >= MAX_SOCKETS ||
      !allowedRequest(socket.request) ||
      Object.keys(socket.handshake.auth ?? {}).length
    ) {
      next(new Error("Denied"));
      return;
    }
    pending++;
    try {
      const cookie = accessCookie(socket.request)!;
      const actor = await transaction((tx) => verify(tx, cookie));
      if (
        [...peers.values()].filter((p) => p.actorId === actor.id).length >=
        MAX_PER_ACCOUNT
      ) {
        next(new Error("Denied"));
        return;
      }
      socket.data.actorId = actor.id;
      next();
    } catch {
      next(new Error("Denied"));
    } finally {
      pending--;
    }
  });
  function disconnect(p: Peer) {
    peers.delete(p.socket.id);
    p.watch = null;
    p.notificationWatch = false;
    p.cookie = "";
    p.socket.disconnect(true);
  }
  async function poll(p: Peer, force = false) {
    if (p.busy || !p.socket.connected) return;
    p.busy = true;
    try {
      await transaction(async (tx) => {
        const actor = await verify(tx, p.cookie);
        if (p.notificationWatch) {
          const meta = await notificationSnapshot(tx, actor),
            signature = JSON.stringify(meta);
          if (
            p.socket.connected &&
            p.notificationWatch &&
            (force || signature !== p.last)
          ) {
            p.socket.emit("notifications:update", meta);
            p.last = signature;
          }
          return;
        }
        const w = p.watch;
        if (!w) return;
        const s = await scope(tx, actor, w);
        const meta = await snapshot(tx, w, s);
        const signature = JSON.stringify(meta);
        // Only current authorized opposite participants of the exact watched
        // thread count as online. Revalidate both scopes before any signal.
        let otherOnline = false;
        for (const peer of peers.values()) {
          if (peer === p || !peer.socket.connected || !sameWatch(w, peer.watch))
            continue;
          try {
            const counterpart = await verify(tx, peer.cookie);
            const counterpartScope = await scope(tx, counterpart, w);
            if (
              opposite(s, counterpartScope) &&
              peer.socket.connected &&
              sameWatch(w, peer.watch)
            ) {
              otherOnline = true;
              break;
            }
          } catch (error) {
            if (!(
              error instanceof InvalidSession || error instanceof DeniedScope
            ))
              throw error;
            /* No stale or unauthorized presence signal. */
          }
        }
        if (
          p.socket.connected &&
          sameWatch(w, p.watch) &&
          (force || p.lastPresence !== otherOnline)
        ) {
          p.socket.emit("thread:presence", { ...w, otherOnline });
          p.lastPresence = otherOnline;
        }
        // Emit while the authorization rows remain locked; no queued unauthenticated
        // room broadcasts or application message text.
        if (
          p.socket.connected &&
          sameWatch(w, p.watch) &&
          (force || signature !== p.last)
        ) {
          p.socket.emit("thread:update", meta);
          p.last = signature;
        }
      });
    } catch {
      disconnect(p);
    } finally {
      p.busy = false;
    }
  }
  const ack = (callback: unknown, result: Parameters<Ack>[0]) => {
    if (typeof callback === "function") {
      try {
        (callback as Ack)(result);
      } catch {
        /* no client diagnostics */
      }
    }
  };
  function dispatch(
    p: Peer,
    callback: unknown,
    operation: () => Promise<void>,
  ) {
    if (typeof callback !== "function") return;
    const now = Date.now();
    if (now - p.windowStart > EVENT_WINDOW) {
      p.windowStart = now;
      p.events = 0;
    }
    if (++p.events > MAX_EVENTS || p.busy) {
      ack(callback, { ok: false, code: "RATE_LIMITED" });
      return;
    }
    p.busy = true;
    void (async () => {
      try {
        await operation();
        ack(callback, { ok: true });
      } catch (e) {
        if (e instanceof InvalidSession) {
          ack(callback, { ok: false, code: "DENIED" });
          disconnect(p);
        } else if (e instanceof DeniedScope) {
          ack(callback, { ok: false, code: "DENIED" });
        } else if (e instanceof z.ZodError) {
          ack(callback, { ok: false, code: "INVALID" });
        } else {
          ack(callback, { ok: false, code: "DENIED" });
          disconnect(p);
        }
      } finally {
        p.busy = false;
      }
    })();
  }
  io.on("connection", (socket) => {
    const cookie = accessCookie(socket.request);
    const actorId = Number(socket.data.actorId);
    if (
      !cookie ||
      peers.size >= MAX_SOCKETS ||
      [...peers.values()].filter((p) => p.actorId === actorId).length >=
        MAX_PER_ACCOUNT
    ) {
      socket.disconnect(true);
      return;
    }
    const p: Peer = {
      socket,
      cookie,
      actorId,
      watch: null,
      notificationWatch: false,
      last: "",
      lastPresence: null,
      busy: false,
      events: 0,
      windowStart: Date.now(),
      lastTyping: 0,
    };
    peers.set(socket.id, p);
    socket.on("disconnect", () => {
      peers.delete(socket.id);
      p.cookie = "";
      p.watch = null;
      p.notificationWatch = false;
    });
    // Unknown events and extra positional args carry no data and receive no
    // application authorization; disconnect to bound nonconforming clients.
    socket.use((packet, next) => {
      if (
        ![
          "watch",
          "typing",
          "read",
          "notifications:watch",
          "notifications:unwatch",
        ].includes(packet[0]) ||
        packet.length !== 3 ||
        typeof packet[2] !== "function"
      ) {
        disconnect(p);
        return;
      }
      next();
    });
    socket.on("watch", (input, callback) =>
      dispatch(p, callback, async () => {
        await transaction(async (tx) => {
          const actor = await verify(tx, p.cookie);
          const requested = watchShape.parse(input);
          p.watch = null;
          p.notificationWatch = false;
          p.last = "";
          p.lastPresence = null;
          const s = await scope(tx, actor, requested),
            meta = await snapshot(tx, requested, s);
          if (!socket.connected) throw new InvalidSession();
          p.watch = requested;
          p.last = JSON.stringify(meta);
          socket.emit("thread:update", meta);
        });
      }),
    );
    socket.on("notifications:watch", (input, callback) =>
      dispatch(p, callback, async () => {
        await transaction(async (tx) => {
          const actor = await verify(tx, p.cookie);
          emptyShape.parse(input);
          p.watch = null;
          p.notificationWatch = false;
          p.last = "";
          p.lastPresence = null;
          const meta = await notificationSnapshot(tx, actor);
          if (!socket.connected) throw new InvalidSession();
          p.notificationWatch = true;
          p.last = JSON.stringify(meta);
          socket.emit("notifications:update", meta);
        });
      }),
    );
    socket.on("notifications:unwatch", (input, callback) =>
      dispatch(p, callback, async () => {
        await transaction(async (tx) => {
          await verify(tx, p.cookie);
          emptyShape.parse(input);
          p.notificationWatch = false;
          p.last = "";
        });
      }),
    );
    socket.on("read", (input, callback) =>
      dispatch(p, callback, async () => {
        await transaction(async (tx) => {
          const actor = await verify(tx, p.cookie),
            b = readShape.parse(input),
            w = p.watch;
          if (!w) throw new DeniedScope();
          await scope(tx, actor, w);
          const t = table(w);
          if (
            !(
              await rows(
                tx,
                `SELECT m.id FROM ${t.messages} m WHERE m.id=? AND m.${t.fk}=?${t.demo} FOR SHARE`,
                [b.messageId, w.threadId],
              )
            ).length
          )
            throw new DeniedScope();
          await execute(
            tx,
            `INSERT INTO ${t.receipts}(${t.fk},user_id,message_id) VALUES(?,?,?) ON DUPLICATE KEY UPDATE message_id=GREATEST(message_id,VALUES(message_id))`,
            [w.threadId, actor.id, b.messageId],
          );
        });
      }),
    );
    socket.on("typing", (input, callback) =>
      dispatch(p, callback, async () => {
        const w = p.watch;
        // First validate the actor and scope even if no counterpart is watching.
        const b = await transaction(async (tx) => {
          const actor = await verify(tx, p.cookie),
            value = typingShape.parse(input);
          if (!w) throw new DeniedScope();
          await scope(tx, actor, w);
          return value;
        });
        if (Date.now() - p.lastTyping < 500) return;
        p.lastTyping = Date.now();
        for (const peer of peers.values()) {
          if (peer === p || !peer.socket.connected || !sameWatch(w, peer.watch))
            continue;
          try {
            await transaction(async (tx) => {
              const sender = await verify(tx, p.cookie),
                senderScope = await scope(tx, sender, w!);
              const target = await verify(tx, peer.cookie),
                targetScope = await scope(tx, target, w!);
              if (
                opposite(senderScope, targetScope) &&
                peer.socket.connected &&
                sameWatch(w, peer.watch) &&
                sameWatch(w, p.watch)
              )
                peer.socket.emit("thread:typing", { ...w, typing: b.typing });
            });
          } catch {
            // Re-check recipient separately; a revoked sender never emits further.
            try {
              await transaction(async (tx) => {
                const actor = await verify(tx, p.cookie);
                await scope(tx, actor, w!);
              });
            } catch {
              throw new InvalidSession();
            }
            disconnect(peer);
          }
        }
      }),
    );
  });
  const timer = setInterval(() => {
    if (shuttingDown || ticking) return;
    ticking = true;
    void (async () => {
      try {
        for (const p of peers.values()) await poll(p);
      } finally {
        ticking = false;
      }
    })();
  }, HEARTBEAT_MS);
  timer.unref();
  return {
    close: async () => {
      shuttingDown = true;
      clearInterval(timer);
      for (const p of peers.values()) disconnect(p);
      await io.close();
    },
  };
}
