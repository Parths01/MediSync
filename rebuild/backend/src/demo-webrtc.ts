import { Router } from "express";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "./config.js";
import { current, requireAuth, type AuthRequest } from "./auth.js";
import { transaction, rows, type Sql } from "./database.js";
import { fail, send } from "./errors.js";
import { id } from "./validation.js";
export const demoWebrtc = Router();
demoWebrtc.use(requireAuth);
const IDLE = 30000,
  ABSOLUTE = 300000,
  ROOM_CAP = 32,
  SIGNAL_CAP = 32,
  MAX_PENDING = 64;
const loopback = (h: string) =>
  ["localhost", "127.0.0.1", "::1", "[::1]"].includes(h);
function ready() {
  return (
    config.ENABLE_DEMO_WEBRTC &&
    config.ENABLE_DEMO_DATA &&
    config.NODE_ENV !== "production" &&
    config.PRODUCTION_PROFILE === "disabled" &&
    config.BIND_HOST === "127.0.0.1" &&
    loopback(config.DB_HOST) &&
    config.DB_NAME ===
      (config.NODE_ENV === "test"
        ? "medisync_rebuild_test"
        : "medisync_rebuild") &&
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(config.CLIENT_URL)
  );
}
type Side = "initiator" | "responder";
type Signal =
  | { kind: "offer" | "answer"; sdp: string }
  | { kind: "ice"; candidate: string; sdpMid: "0"; sdpMLineIndex: 0 };
type Peer = {
  uid: number;
  sid: string;
  generation: number;
  accessExpiresAt: number;
  lastSeen: number;
  inbox: Signal[];
  windowStart: number;
  requests: number;
};
type Room = {
  roomId: string;
  expiresAt: number;
  peers: Partial<Record<Side, Peer>>;
  offered: boolean;
  answered: boolean;
  signals: number;
};
const rooms = new Map<number, Room>();
let tail = Promise.resolve(),
  pending = 0;
async function serial<T>(work: () => Promise<T>): Promise<T> {
  if (pending >= MAX_PENDING) fail(429, "Local rehearsal busy");
  pending++;
  const previous = tail;
  let release!: () => void;
  tail = new Promise<void>((r) => {
    release = r;
  });
  await previous;
  try {
    return await work();
  } finally {
    pending--;
    release();
  }
}
function purge(now = Date.now()) {
  for (const [aid, r] of rooms)
    if (
      r.expiresAt <= now ||
      Object.values(r.peers).some(
        (p) => p.lastSeen + IDLE <= now || p.accessExpiresAt <= now,
      )
    )
      rooms.delete(aid);
}
const timer = setInterval(() => {
  if (!pending) purge();
}, 1000);
timer.unref();
const roomBody = z.object({ rehearsalId: z.uuid() }).strict();
const signalBody = z
  .object({
    rehearsalId: z.uuid(),
    signal: z.discriminatedUnion("kind", [
      z
        .object({ kind: z.literal("offer"), sdp: z.string().min(1).max(16384) })
        .strict(),
      z
        .object({
          kind: z.literal("answer"),
          sdp: z.string().min(1).max(16384),
        })
        .strict(),
      z
        .object({
          kind: z.literal("ice"),
          candidate: z.string().min(1).max(512),
          sdpMid: z.literal("0"),
          sdpMLineIndex: z.literal(0),
        })
        .strict(),
    ]),
  })
  .strict();
const other = (side: Side): Side =>
  side === "initiator" ? "responder" : "initiator";
const networkAddress = (s: string) =>
  s === "127.0.0.1" ||
  s === "::1" ||
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.local$/i.test(
    s,
  );
export function validLocalCandidate(value: string) {
  if (value.length > 512 || /[^\x20-\x7e]/.test(value)) return false;
  const p = value.trim().split(/ +/);
  if (
    p.length < 8 ||
    p.length % 2 !== 0 ||
    !/^candidate:[A-Za-z0-9+/]{1,32}$/.test(p[0] ?? "") ||
    p[1] !== "1" ||
    !/^(udp|tcp)$/i.test(p[2] ?? "") ||
    !/^\d{1,10}$/.test(p[3] ?? "") ||
    !networkAddress(p[4] ?? "") ||
    !/^\d{1,5}$/.test(p[5] ?? "") ||
    Number(p[5]) < 1 ||
    Number(p[5]) > 65535 ||
    p[6] !== "typ" ||
    p[7] !== "host"
  )
    return false;
  const seen = new Set<string>();
  for (let i = 8; i < p.length; i += 2) {
    const key = p[i]!,
      v = p[i + 1]!;
    if (
      seen.has(key) ||
      !(
        (["generation", "network-id", "network-cost"].includes(key) &&
          /^\d{1,6}$/.test(v)) ||
        (key === "ufrag" && /^[A-Za-z0-9+/]{1,32}$/.test(v)) ||
        (key === "tcptype" && ["active", "passive", "so"].includes(v))
      )
    )
      return false;
    seen.add(key);
  }
  return true;
}
export function validLocalVideoSdp(value: string) {
  if (
    Buffer.byteLength(value, "utf8") > 16384 ||
    /[^\x20-\x7e\r\n]/.test(value) ||
    /\r(?!\n)/.test(value)
  )
    return false;
  const lines = value.replace(/\r\n/g, "\n").trimEnd().split("\n");
  if (lines.length > 180 || lines.some((x) => x.length > 1024 || !x))
    return false;
  const singleton = new Set<string>();
  const required = [
    "v",
    "o",
    "s",
    "t",
    "m",
    "c",
    "fingerprint",
    "ice-ufrag",
    "ice-pwd",
    "mid",
    "rtcp-mux",
    "setup",
  ];
  const once = (key: string) => {
    if (singleton.has(key)) return false;
    singleton.add(key);
    return true;
  };
  for (const line of lines) {
    if (/^v=0$/.test(line)) {
      if (!once("v")) return false;
      continue;
    }
    if (/^o=- \d{1,25} \d{1,25} IN IP4 127\.0\.0\.1$/.test(line)) {
      if (!once("o")) return false;
      continue;
    }
    if (line === "s=-") {
      if (!once("s")) return false;
      continue;
    }
    if (line === "t=0 0") {
      if (!once("t")) return false;
      continue;
    }
    if (/^m=video 9 UDP\/TLS\/RTP\/SAVPF(?: \d{1,3}){1,64}$/.test(line)) {
      if (!once("m")) return false;
      continue;
    }
    if (
      /^c=IN (?:IP4 (?:0\.0\.0\.0|127\.0\.0\.1)|IP6 (?:::|::1))$/.test(line)
    ) {
      if (!once("c")) return false;
      continue;
    }
    if (
      /^a=fingerprint:sha-256 (?:[A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(line)
    ) {
      if (!once("fingerprint")) return false;
      continue;
    }
    if (/^a=ice-ufrag:[A-Za-z0-9+/]{4,64}$/.test(line)) {
      if (!once("ice-ufrag")) return false;
      continue;
    }
    if (/^a=ice-pwd:[A-Za-z0-9+/]{22,128}$/.test(line)) {
      if (!once("ice-pwd")) return false;
      continue;
    }
    if (line === "a=mid:0") {
      if (!once("mid")) return false;
      continue;
    }
    if (line === "a=rtcp-mux") {
      if (!once("rtcp-mux")) return false;
      continue;
    }
    if (/^a=setup:(actpass|active|passive)$/.test(line)) {
      if (!once("setup")) return false;
      continue;
    }
    if (line.startsWith("a=candidate:")) {
      if (!validLocalCandidate(line.slice(2))) return false;
      continue;
    }
    if (
      /^(a=group:BUNDLE 0|a=extmap-allow-mixed|a=ice-options:trickle(?: renomination)?|a=sendrecv|a=sendonly|a=recvonly|a=rtcp-rsize|a=end-of-candidates|a=msid-semantic: WMS(?: [A-Za-z0-9+/_=-]{1,100})?)$/.test(
        line,
      )
    )
      continue;
    if (
      /^a=rtcp:9 IN (?:IP4 (?:0\.0\.0\.0|127\.0\.0\.1)|IP6 (?:::|::1))$/.test(
        line,
      )
    )
      continue;
    if (
      /^a=extmap:\d{1,3}(?:\/(?:sendonly|recvonly|sendrecv|inactive))? (?:urn:[A-Za-z0-9:._-]+|https?:\/\/(?:www\.)?(?:webrtc\.org|ietf\.org|aomedia\.org)\/[A-Za-z0-9/._#-]+)$/.test(
        line,
      )
    )
      continue;
    if (
      /^a=rtpmap:\d{1,3} (?:VP8|VP9|H264|AV1|H265|rtx|red|ulpfec|flexfec-03)\/90000$/i.test(
        line,
      )
    )
      continue;
    if (
      /^a=rtcp-fb:\d{1,3} (?:goog-remb|transport-cc|ccm fir|nack(?: pli)?)$/.test(
        line,
      )
    )
      continue;
    if (/^a=fmtp:\d{1,3} [A-Za-z0-9=;,+/._ -]{1,512}$/.test(line)) continue;
    if (/^a=ssrc-group:(?:FID|FEC-FR|SIM)(?: \d{1,10}){2,8}$/.test(line))
      continue;
    if (
      /^a=ssrc:\d{1,10} (?:cname:[A-Za-z0-9+/_=-]{1,100}|msid:[A-Za-z0-9+/_=-]{1,100} [A-Za-z0-9+/_=-]{1,100})$/.test(
        line,
      )
    )
      continue;
    if (/^a=msid:[A-Za-z0-9+/_=-]{1,100} [A-Za-z0-9+/_=-]{1,100}$/.test(line))
      continue;
    return false;
  }
  return required.every((x) => singleton.has(x));
}
type Appointment = { patientId: number; doctorId: number };
async function appointment(tx: Sql, aid: number) {
  const [a] = await rows<Appointment>(
    tx,
    "SELECT a.patient_id AS patientId,d.user_id AS doctorId FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.role='patient' AND p.is_demo=TRUE AND p.is_active=TRUE JOIN users du ON du.id=d.user_id AND du.role='doctor' AND du.is_demo=TRUE AND du.is_active=TRUE WHERE a.id=? AND a.consultation_type='online' AND a.status IN ('CONFIRMED','CHECKED_IN','IN_PROGRESS') FOR SHARE",
    [aid],
  );
  return a;
}
async function sessionCurrent(tx: Sql, peer: Peer, side: Side) {
  if (peer.accessExpiresAt <= Date.now()) return false;
  return (
    (
      await rows(
        tx,
        "SELECT s.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.user_id=? AND s.generation=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND s.created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role=? FOR SHARE",
        [
          peer.sid,
          peer.uid,
          peer.generation,
          side === "initiator" ? "patient" : "doctor",
        ],
      )
    ).length === 1
  );
}
function caller(req: AuthRequest) {
  const u = current(req, "patient", "doctor");
  if (!u.isDemo || !ready())
    fail(403, "Local synthetic video rehearsal unavailable");
  let p: jwt.JwtPayload;
  try {
    p = jwt.verify(req.cookies.ms_access || "", config.JWT_ACCESS_SECRET, {
      algorithms: ["HS256"],
      issuer: "medisync",
      audience: "medisync-api",
    }) as jwt.JwtPayload;
  } catch {
    fail(401, "Authentication required");
  }
  if (
    !req.sid ||
    p.sid !== req.sid ||
    Number(p.sub) !== u.id ||
    !Number.isSafeInteger(p.exp) ||
    !Number.isSafeInteger(p.generation) ||
    p.generation !== req.generation
  )
    fail(401, "Authentication required");
  const peer: Peer = {
    uid: u.id,
    sid: req.sid,
    generation: p.generation,
    accessExpiresAt: Number(p.exp) * 1000,
    lastSeen: Date.now(),
    inbox: [],
    windowStart: Date.now(),
    requests: 0,
  };
  return {
    peer,
    side: (u.role === "patient" ? "initiator" : "responder") as Side,
  };
}
function same(a: Peer, b: Peer) {
  return (
    a.uid === b.uid &&
    a.sid === b.sid &&
    a.generation === b.generation &&
    a.accessExpiresAt === b.accessExpiresAt
  );
}
function view(r: Room, side: Side) {
  return {
    rehearsalId: r.roomId,
    state: r.peers.initiator && r.peers.responder ? "READY" : "WAITING",
    side,
    expiresAt: new Date(r.expiresAt).toISOString(),
  };
}
function usePeer(r: Room, side: Side, peer: Peer, rehearsalId: string) {
  const attached = r.peers[side];
  if (r.roomId !== rehearsalId || !attached || !same(attached, peer))
    fail(409, "Rehearsal expired or consent changed; rejoin explicitly");
  const now = Date.now();
  if (now - attached.windowStart >= 10000) {
    attached.windowStart = now;
    attached.requests = 0;
  }
  if (++attached.requests > 40) fail(429, "Local rehearsal request limit");
  attached.lastSeen = now;
  return attached;
}
async function operate<T>(
  req: AuthRequest,
  aid: number,
  fn: (a: { peer: Peer; side: Side }, r: Room | undefined) => T | Promise<T>,
): Promise<T> {
  const a = caller(req);
  return serial(async () => {
    purge();
    let mutated = false;
    try {
      return await transaction(async (tx) => {
        const booking = await appointment(tx, aid);
        if (!booking) {
          rooms.delete(aid);
          fail(404, "Eligible synthetic appointment not found");
        }
        if (
          Number(
            a.side === "initiator" ? booking.patientId : booking.doctorId,
          ) !== a.peer.uid
        )
          fail(404, "Eligible synthetic appointment not found");
        if (!(await sessionCurrent(tx, a.peer, a.side)))
          fail(401, "Authentication required");
        let r = rooms.get(aid);
        if (r) {
          for (const side of ["initiator", "responder"] as const) {
            const p = r.peers[side];
            if (
              p &&
              (p.uid !==
                Number(
                  side === "initiator" ? booking.patientId : booking.doctorId,
                ) ||
                !(await sessionCurrent(tx, p, side)))
            ) {
              rooms.delete(aid);
              r = undefined;
              break;
            }
          }
        }
        const result = await fn(a, r);
        mutated = true;
        return result;
      });
    } catch (e) {
      if (mutated) rooms.delete(aid);
      throw e;
    }
  });
}
demoWebrtc.get("/status", (req, res) => {
  const u = current(req, "patient", "doctor");
  send(res, { enabled: ready() && u.isDemo });
});
demoWebrtc.post("/:id/join", async (req, res) => {
  const aid = id.parse(req.params.id);
  z.object({ confirmedTraining: z.literal(true) })
    .strict()
    .parse(req.body);
  const result = await operate(req, aid, (a, r) => {
    if (!r) {
      if (rooms.size >= ROOM_CAP) fail(429, "Local rehearsal capacity reached");
      r = {
        roomId: randomUUID(),
        expiresAt: Date.now() + ABSOLUTE,
        peers: {},
        offered: false,
        answered: false,
        signals: 0,
      };
      rooms.set(aid, r);
    }
    const existing = r.peers[a.side];
    if (existing && !same(existing, a.peer))
      fail(409, "Another consented session already joined");
    if (existing) usePeer(r, a.side, a.peer, r.roomId);
    else r.peers[a.side] = a.peer;
    return view(r, a.side);
  });
  send(
    res,
    result,
    "Explicit synthetic video rehearsal; no device access or healthcare call",
  );
});
demoWebrtc.post("/:id/poll", async (req, res) => {
  const aid = id.parse(req.params.id),
    b = roomBody.parse(req.body);
  send(
    res,
    await operate(req, aid, (a, r) => {
      if (!r) fail(409, "Rehearsal expired; rejoin explicitly");
      const p = usePeer(r, a.side, a.peer, b.rehearsalId);
      const signals = r.peers[other(a.side)] ? p.inbox.splice(0) : [];
      return { ...view(r, a.side), signals };
    }),
  );
});
demoWebrtc.post("/:id/signal", async (req, res) => {
  const aid = id.parse(req.params.id),
    b = signalBody.parse(req.body);
  if (
    b.signal.kind === "ice"
      ? !validLocalCandidate(b.signal.candidate)
      : !validLocalVideoSdp(b.signal.sdp) ||
        (b.signal.kind === "offer"
          ? !/(?:^|\n)a=setup:actpass\r?(?:\n|$)/.test(b.signal.sdp)
          : !/(?:^|\n)a=setup:(?:active|passive)\r?(?:\n|$)/.test(b.signal.sdp))
  )
    fail(400, "Only bounded local video-only signaling permitted");
  await operate(req, aid, (a, r) => {
    if (!r) fail(409, "Rehearsal expired; rejoin explicitly");
    usePeer(r, a.side, a.peer, b.rehearsalId);
    const target = r.peers[other(a.side)];
    if (!target) fail(409, "Both participants must explicitly consent");
    if (r.signals >= SIGNAL_CAP || target.inbox.length >= SIGNAL_CAP)
      fail(409, "Rehearsal signal capacity reached; leave and rejoin");
    const s = b.signal;
    if (s.kind === "offer") {
      if (a.side !== "initiator" || r.offered) fail(409, "Invalid offer stage");
      r.offered = true;
    } else if (s.kind === "answer") {
      if (a.side !== "responder" || !r.offered || r.answered)
        fail(409, "Invalid answer stage");
      r.answered = true;
    } else if (a.side === "initiator" ? !r.offered : !r.answered)
      fail(409, "Send the corresponding local SDP first");
    target.inbox.push(s);
    r.signals++;
  });
  send(res, { accepted: true });
});
demoWebrtc.post("/:id/leave", async (req, res) => {
  const aid = id.parse(req.params.id),
    b = roomBody.parse(req.body);
  await operate(req, aid, (a, r) => {
    if (!r) fail(409, "Rehearsal expired");
    usePeer(r, a.side, a.peer, b.rehearsalId);
    rooms.delete(aid);
  });
  send(res, { left: true });
});
