import { Router } from "express";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { transaction, rows, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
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
// Exact video RTP extension identifiers from Chromium WebRTC's api/rtp_parameters.h;
// these are SDP identifiers, not network endpoints. No URI is fetched.
const videoExtensions = new Set([
  "urn:ietf:params:rtp-hdrext:toffset",
  "urn:3gpp:video-orientation",
  "urn:ietf:params:rtp-hdrext:sdes:mid",
  "urn:ietf:params:rtp-hdrext:sdes:rtp-stream-id",
  "urn:ietf:params:rtp-hdrext:sdes:repaired-rtp-stream-id",
  "http://www.webrtc.org/experiments/rtp-hdrext/abs-send-time",
  "http://www.webrtc.org/experiments/rtp-hdrext/abs-capture-time",
  "http://www.webrtc.org/experiments/rtp-hdrext/video-content-type",
  "http://www.webrtc.org/experiments/rtp-hdrext/video-timing",
  "http://www.webrtc.org/experiments/rtp-hdrext/generic-frame-descriptor-00",
  "https://aomediacodec.github.io/av1-rtp-spec/#dependency-descriptor-rtp-header-extension",
  "http://www.webrtc.org/experiments/rtp-hdrext/video-layers-allocation00",
  "http://www.ietf.org/id/draft-holmer-rmcat-transport-wide-cc-extensions-01",
  "http://www.webrtc.org/experiments/rtp-hdrext/transport-wide-cc-02",
  "http://www.webrtc.org/experiments/rtp-hdrext/playout-delay",
  "http://www.webrtc.org/experiments/rtp-hdrext/color-space",
  "http://www.webrtc.org/experiments/rtp-hdrext/video-frame-tracking-id",
  "http://www.webrtc.org/experiments/rtp-hdrext/corruption-detection",
]);
const sdpProblems: readonly (readonly [string, string])[] = [
  ["m=", "SDP_MEDIA_UNSUPPORTED"],
  ["o=", "SDP_ORIGIN_UNSUPPORTED"],
  ["c=", "SDP_CONNECTION_UNSUPPORTED"],
  ["a=extmap:", "SDP_EXTMAP_UNSUPPORTED"],
  ["a=rtcp-fb:", "SDP_RTCP_FB_UNSUPPORTED"],
  ["a=rtcp:", "SDP_RTCP_UNSUPPORTED"],
  ["a=rtcp-xr", "SDP_RTCP_XR_UNSUPPORTED"],
  ["a=x-google-flag", "SDP_CONFERENCE_FLAG_UNSUPPORTED"],
  ["a=remote-net-estimate", "SDP_REMOTE_ESTIMATE_UNSUPPORTED"],
  ["a=rtpmap:", "SDP_CODEC_UNSUPPORTED"],
  ["a=fmtp:", "SDP_FMTP_UNSUPPORTED"],
  ["a=msid-semantic:", "SDP_MSID_SEMANTIC_UNSUPPORTED"],
  ["a=msid:", "SDP_MSID_UNSUPPORTED"],
  ["a=ssrc-group:", "SDP_SSRC_GROUP_UNSUPPORTED"],
  ["a=ssrc:", "SDP_SSRC_UNSUPPORTED"],
  ["a=ice-options:", "SDP_ICE_OPTIONS_UNSUPPORTED"],
  ["a=ice-ufrag:", "SDP_ICE_UFRAG_UNSUPPORTED"],
  ["a=ice-pwd:", "SDP_ICE_PASSWORD_UNSUPPORTED"],
  ["a=fingerprint:", "SDP_FINGERPRINT_UNSUPPORTED"],
  ["a=setup:", "SDP_DTLS_SETUP_UNSUPPORTED"],
  ["a=mid:", "SDP_MID_UNSUPPORTED"],
  ["a=group:", "SDP_BUNDLE_GROUP_UNSUPPORTED"],
];
function sdpLineProblem(line: string) {
  // Return a fixed category only. Never include the submitted line, URI, IP,
  // fingerprint, credentials, session identifiers, or unrecognized attribute name.
  return (
    sdpProblems.find(([prefix]) => line.startsWith(prefix))?.[1] ??
    "SDP_ATTRIBUTE_UNSUPPORTED"
  );
}
export function localVideoSdpProblem(value: string): string | null {
  if (
    Buffer.byteLength(value, "utf8") > 16384 ||
    /[^\x20-\x7e\r\n]/.test(value) ||
    /\r(?!\n)/.test(value)
  )
    return "SDP_SIZE_OR_ENCODING";
  const lines = value.replace(/\r\n/g, "\n").trimEnd().split("\n");
  if (lines.length > 180 || lines.some((x) => x.length > 1024 || !x))
    return "SDP_LINE_BOUNDS";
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
      if (!once("v")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (/^o=- \d{1,25} \d{1,25} IN IP4 127\.0\.0\.1$/.test(line)) {
      if (!once("o")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (line === "s=-") {
      if (!once("s")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (line === "t=0 0") {
      if (!once("t")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (/^m=video 9 UDP\/TLS\/RTP\/SAVPF(?: \d{1,3}){1,64}$/.test(line)) {
      if (!once("m")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (
      /^c=IN (?:IP4 (?:0\.0\.0\.0|127\.0\.0\.1)|IP6 (?:::|::1))$/.test(line)
    ) {
      if (!once("c")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (
      /^a=fingerprint:sha-256 (?:[A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(line)
    ) {
      if (!once("fingerprint")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (/^a=ice-ufrag:[A-Za-z0-9+/]{4,64}$/.test(line)) {
      if (!once("ice-ufrag")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (/^a=ice-pwd:[A-Za-z0-9+/]{22,128}$/.test(line)) {
      if (!once("ice-pwd")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (line === "a=mid:0") {
      if (!once("mid")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (line === "a=rtcp-mux") {
      if (!once("rtcp-mux")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (/^a=setup:(actpass|active|passive)$/.test(line)) {
      if (!once("setup")) return "SDP_DUPLICATE_REQUIRED_FIELD";
      continue;
    }
    if (line.startsWith("a=candidate:")) {
      if (!validLocalCandidate(line.slice(2)))
        return "SDP_CANDIDATE_UNSUPPORTED";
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
    // Exact optional video feedback literals emitted by Chromium's RTP
    // serializer immediately after rtcp-rsize. No parameter variants.
    if (
      line === "a=rtcp-xr:rcvr-rtt=all" ||
      line === "a=x-google-flag:conference" ||
      line === "a=remote-net-estimate"
    )
      continue;
    const extension =
      /^a=extmap:\d{1,3}(?:\/(?:sendonly|recvonly|sendrecv|inactive))? ([^ ]+)$/.exec(
        line,
      );
    if (extension && videoExtensions.has(extension[1]!)) continue;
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
    if (line === "a=rtcp-fb:* ack ccfb") continue;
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
    return sdpLineProblem(line);
  }
  return required.every((x) => singleton.has(x))
    ? null
    : "SDP_REQUIRED_FIELD_MISSING";
}
export function validLocalVideoSdp(value: string) {
  return localVideoSdpProblem(value) === null;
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
  const signalProblem =
    b.signal.kind === "ice"
      ? validLocalCandidate(b.signal.candidate)
        ? null
        : "ICE_CANDIDATE_UNSUPPORTED"
      : (localVideoSdpProblem(b.signal.sdp) ??
        ((b.signal.kind === "offer"
          ? /(?:^|\n)a=setup:actpass\r?(?:\n|$)/
          : /(?:^|\n)a=setup:(?:active|passive)\r?(?:\n|$)/
        ).test(b.signal.sdp)
          ? null
          : "SDP_DTLS_ROLE_UNSUPPORTED"));
  if (signalProblem)
    fail(
      400,
      "Only bounded local video-only signaling permitted (" +
        signalProblem +
        ")",
    );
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
