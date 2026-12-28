import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { attachDemoRealtime } from "../src/messaging/demo-realtime.js";

if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA ||
  !config.ENABLE_DEMO_REALTIME
)
  throw Error("Explicit isolated synthetic realtime test database required");
const app = createApp(),
  server = createServer(app);
const realtime = attachDemoRealtime(server);
if (!realtime) throw Error("Realtime not attached");
const tag = randomUUID().slice(0, 8),
  pw = "synthetic-realtime-test-only!",
  origin = config.CLIENT_URL;
const patient = request.agent(app),
  doctor = request.agent(app),
  other = request.agent(app),
  worker = request.agent(app),
  administrator = request.agent(app);
const allSockets: Socket[] = [],
  captures = new Map<Socket, { name: string; payload: any }[]>();
let base: string,
  patientId: number,
  doctorUserId: number,
  doctorId: number,
  workerId: number,
  otherId: number;
const cookieMap = new Map<typeof patient, string>();
const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
async function waitUntil(f: () => boolean, message: string) {
  for (let i = 0; i < 80; i++) {
    if (f()) return;
    await delay(100);
  }
  throw Error(message);
}
async function makeSocket(
  actor: typeof patient | null,
  allowedOrigin = origin,
  expectConnect = true,
) {
  const headers: Record<string, string> = { Origin: allowedOrigin };
  if (actor) headers.Cookie = cookieMap.get(actor)!;
  const s = io(base, {
    path: "/api/v1/demo-realtime/socket.io",
    transports: ["websocket"],
    extraHeaders: headers,
    forceNew: true,
    reconnection: false,
    autoConnect: false,
    timeout: 3000,
  });
  allSockets.push(s);
  captures.set(s, []);
  s.onAny((name, payload) => captures.get(s)!.push({ name, payload }));
  const result = new Promise<boolean>((resolve) => {
    s.once("connect", () => resolve(true));
    s.once("connect_error", () => resolve(false));
  });
  s.connect();
  const connected = await Promise.race([result, delay(5000).then(() => false)]);
  assert.equal(connected, expectConnect);
  return s;
}
async function emit(
  s: Socket,
  event: string,
  payload: Record<string, unknown>,
) {
  for (let i = 0; i < 12; i++) {
    const ack = await s.timeout(3000).emitWithAck(event, payload);
    if (ack?.code !== "RATE_LIMITED") return ack;
    await delay(100);
  }
  throw Error("Bounded realtime event retry exhausted");
}
const seen = (s: Socket, name: string, check: (p: any) => boolean) =>
  captures.get(s)!.some((v) => v.name === name && check(v.payload));
before(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const hash = await bcrypt.hash(pw, 10);
  for (const [n, actor, role] of [
    [1, patient, "patient"],
    [2, doctor, "doctor"],
    [3, other, "patient"],
    [4, worker, "support_executive"],
    [5, administrator, "super_admin"],
  ] as const) {
    const email = `realtime-${tag}-${n}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo realtime ${n}`, role],
    );
    if (n === 1) patientId = r.insertId;
    if (n === 2) doctorUserId = r.insertId;
    if (n === 3) otherId = r.insertId;
    if (n === 4) workerId = r.insertId;
    const login = await actor
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email, password: pw });
    assert.equal(login.status, 200);
    const headers = login.headers["set-cookie"] as unknown as string[];
    const access = headers
      .find((v) => v.startsWith("ms_access="))
      ?.split(";")[0];
    assert.ok(access);
    cookieMap.set(actor, access);
  }
  const [spec] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(spec);
  doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [doctorUserId, spec.id],
    )
  ).insertId;
});
after(async () => {
  for (const s of allSockets) s.disconnect();
  await realtime.close();
  await pool.end();
});
test("strict origin/cookie, scoped real REST message metadata, typing and monotonic receipts, logout disconnect", async () => {
  const badOrigin = await makeSocket(patient, "http://127.0.0.1:31999", false);
  badOrigin.disconnect();
  const noCookie = await makeSocket(null, origin, false);
  noCookie.disconnect();
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY)+INTERVAL 30 MINUTE)",
      [doctorId],
    )
  ).insertId;
  const aid = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo private reason','CONFIRMED')",
      [patientId, slot],
    )
  ).insertId;
  const p = await makeSocket(patient),
    d = await makeSocket(doctor),
    o = await makeSocket(other);
  assert.deepEqual(
    await emit(o, "watch", { kind: "appointment", threadId: aid }),
    { ok: false, code: "DENIED" },
  );
  assert.deepEqual(
    await emit(p, "watch", { kind: "appointment", threadId: aid }),
    { ok: true },
  );
  assert.deepEqual(
    await emit(d, "watch", { kind: "appointment", threadId: aid }),
    { ok: true },
  );
  await waitUntil(
    () =>
      seen(
        p,
        "thread:presence",
        (x) => x.threadId === aid && x.otherOnline === true,
      ),
    "Current authorized counterpart presence missing",
  );
  assert.ok(!seen(o, "thread:presence", (x) => x.threadId === aid));
  const presence = captures
    .get(p)!
    .find(
      (v) => v.name === "thread:presence" && v.payload.otherOnline === true,
    )!.payload;
  assert.deepEqual(Object.keys(presence).sort(), [
    "kind",
    "otherOnline",
    "threadId",
  ]);
  const text = "Demo confidential realtime regression " + tag;
  const first = await patient
    .post("/api/v1/appointment-messages/" + aid)
    .set("Origin", origin)
    .send({ message: text });
  assert.equal(first.status, 201);
  const mid = Number(first.body.data.id);
  await waitUntil(
    () => seen(d, "thread:update", (x) => x.latestMessageId === mid),
    "Authorized counterpart did not receive new REST message metadata",
  );
  assert.ok(!seen(o, "thread:update", (x) => x.threadId === aid));
  assert.ok(!JSON.stringify(captures.get(d)).includes(text));
  const payload = captures
    .get(d)!
    .find(
      (v) => v.name === "thread:update" && v.payload.latestMessageId === mid,
    )!.payload;
  assert.deepEqual(Object.keys(payload).sort(), [
    "kind",
    "latestMessageId",
    "otherReadThrough",
    "threadId",
  ]);
  assert.deepEqual(await emit(p, "typing", { typing: true }), { ok: true });
  await waitUntil(
    () =>
      seen(d, "thread:typing", (x) => x.threadId === aid && x.typing === true),
    "Authorized counterpart did not receive typing signal",
  );
  assert.ok(!seen(o, "thread:typing", () => true));
  const second = await patient
    .post("/api/v1/appointment-messages/" + aid)
    .set("Origin", origin)
    .send({ message: "Demo follow-up" });
  assert.equal(second.status, 201);
  const mid2 = Number(second.body.data.id);
  assert.deepEqual(await emit(d, "read", { messageId: mid2 }), { ok: true });
  assert.deepEqual(await emit(d, "read", { messageId: mid }), { ok: true });
  await waitUntil(
    () => seen(p, "thread:update", (x) => x.otherReadThrough === mid2),
    "Monotonic receipt not received",
  );
  const [receipt] = await rows<{ messageId: number }>(
    pool,
    "SELECT message_id AS messageId FROM demo_appointment_message_receipts WHERE appointment_id=? AND user_id=?",
    [aid, doctorUserId],
  );
  assert.equal(Number(receipt?.messageId), mid2);
  assert.deepEqual(
    await emit(d, "read", { messageId: Number.MAX_SAFE_INTEGER }),
    { ok: false, code: "DENIED" },
  );
  assert.deepEqual(
    await emit(d, "typing", {
      typing: true,
      body: "raw message must not be allowed",
    }),
    { ok: false, code: "INVALID" },
  );
  assert.equal(
    (await doctor.post("/api/v1/auth/logout").set("Origin", origin).send({}))
      .status,
    200,
  );
  await waitUntil(() => !d.connected, "Revoked session remained connected");
  await waitUntil(
    () =>
      captures
        .get(p)!
        .filter((x) => x.name === "thread:presence")
        .at(-1)?.payload.otherOnline === false,
    "Removed counterpart still appears online",
  );
  p.disconnect();
  o.disconnect();
});
test("support consent/assignment scoped metadata disconnects former worker", async () => {
  const shared = await patient
    .post("/api/v1/support")
    .set("Origin", origin)
    .send({
      subject: "Demo shared realtime",
      message: "Demo private body",
      shareWithSupport: true,
    });
  const privateTicket = await patient
    .post("/api/v1/support")
    .set("Origin", origin)
    .send({
      subject: "Demo private realtime",
      message: "Demo private body",
      shareWithSupport: false,
    });
  assert.equal(shared.status, 201);
  assert.equal(privateTicket.status, 201);
  const tid = Number(shared.body.data.id),
    privateId = Number(privateTicket.body.data.id);
  const p = await makeSocket(patient),
    w = await makeSocket(worker);
  assert.deepEqual(
    await emit(w, "watch", { kind: "support", threadId: privateId }),
    { ok: false, code: "DENIED" },
  );
  assert.deepEqual(await emit(w, "watch", { kind: "support", threadId: tid }), {
    ok: true,
  });
  assert.deepEqual(await emit(p, "watch", { kind: "support", threadId: tid }), {
    ok: true,
  });
  const assignment = await administrator
    .patch("/api/v1/admin/operations/support/" + tid + "/assignment")
    .set("Origin", origin)
    .send({ workerId });
  assert.equal(assignment.status, 200);
  const resp = await worker
    .post("/api/v1/support/" + tid + "/messages")
    .set("Origin", origin)
    .send({ message: "Demo confidential support response" });
  assert.equal(resp.status, 201);
  const mid = Number(resp.body.data.id);
  await waitUntil(
    () =>
      seen(
        p,
        "thread:update",
        (x) => x.threadId === tid && x.latestMessageId === mid,
      ),
    "Support counterpart update missing",
  );
  assert.ok(
    !JSON.stringify(captures.get(p)).includes("confidential support response"),
  );
  assert.deepEqual(await emit(p, "read", { messageId: mid }), { ok: true });
  await waitUntil(
    () => seen(w, "thread:update", (x) => x.otherReadThrough === mid),
    "Support read receipt missing",
  );
  assert.equal(
    (
      await patient
        .patch("/api/v1/support/" + tid + "/revoke-share")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  await waitUntil(
    () => !w.connected,
    "Revoked support consent did not disconnect worker",
  );
  assert.ok(p.connected);
  p.disconnect();
});

test("explicit own notification opt-in, metadata only, actual REST read, independent opt-out and logout", async () => {
  const endpoint = "/api/v1/demo-realtime/notification-preference";
  const initial = await patient.get(endpoint);
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.body.data, { enabled: false, available: true });
  const p = await makeSocket(patient),
    o = await makeSocket(other);
  assert.deepEqual(await emit(p, "notifications:watch", {}), {
    ok: false,
    code: "DENIED",
  });
  assert.deepEqual(await emit(p, "notifications:watch", { userId: otherId }), {
    ok: false,
    code: "INVALID",
  });
  assert.ok(!seen(p, "notifications:update", () => true));
  const enabled = await patient
    .patch(endpoint)
    .set("Origin", origin)
    .send({ enabled: true });
  assert.equal(enabled.status, 200);
  assert.deepEqual(enabled.body.data, { enabled: true, available: true });
  // Actual inbox state may contain notifications from the preceding thread test.
  assert.equal(
    (
      await patient
        .patch("/api/v1/notifications/read-all")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.deepEqual(await emit(p, "notifications:watch", {}), { ok: true });
  await waitUntil(
    () => seen(p, "notifications:update", (x) => x.unreadCount === 0),
    "Own initial inbox metadata missing",
  );
  assert.deepEqual(await emit(o, "notifications:watch", {}), {
    ok: false,
    code: "DENIED",
  });
  const privateTitle = "Demo private notification " + tag;
  const mid = (
    await execute(
      pool,
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
      [patientId, privateTitle, "Demo private notification body"],
    )
  ).insertId;
  await waitUntil(
    () =>
      seen(
        p,
        "notifications:update",
        (x) => x.latestNotificationId === mid && x.unreadCount === 1,
      ),
    "Own new notification metadata missing",
  );
  const payload = captures
    .get(p)!
    .find(
      (x) =>
        x.name === "notifications:update" &&
        x.payload.latestNotificationId === mid,
    )!.payload;
  assert.deepEqual(Object.keys(payload).sort(), [
    "latestNotificationId",
    "unreadCount",
  ]);
  assert.ok(!JSON.stringify(captures.get(p)).includes(privateTitle));
  const count = captures.get(p)!.length;
  const foreign = (
    await execute(
      pool,
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
      [otherId, "Demo foreign notification", "Demo foreign body"],
    )
  ).insertId;
  await delay(1400);
  assert.equal(captures.get(p)!.length, count);
  assert.ok(
    !seen(p, "notifications:update", (x) => x.latestNotificationId === foreign),
  );
  assert.ok(!seen(o, "notifications:update", () => true));
  assert.equal(
    (
      await patient
        .patch("/api/v1/notifications/" + mid + "/read")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  await waitUntil(
    () =>
      seen(
        p,
        "notifications:update",
        (x) => x.latestNotificationId === mid && x.unreadCount === 0,
      ),
    "Own REST read change not observed",
  );
  assert.equal(
    (
      await patient
        .patch(endpoint)
        .set("Origin", origin)
        .send({ enabled: false })
    ).status,
    200,
  );
  await waitUntil(
    () => !p.connected,
    "Opt-out did not disconnect watched owner",
  );
  assert.equal(
    (await other.patch(endpoint).set("Origin", origin).send({ enabled: true }))
      .status,
    200,
  );
  assert.deepEqual(await emit(o, "notifications:watch", {}), { ok: true });
  await waitUntil(
    () =>
      seen(
        o,
        "notifications:update",
        (x) => x.latestNotificationId === foreign,
      ),
    "Other owner opt-in missing",
  );
  assert.deepEqual(await emit(o, "notifications:unwatch", {}), { ok: true });
  assert.deepEqual(await emit(o, "notifications:watch", {}), { ok: true });
  assert.equal(
    (await other.post("/api/v1/auth/logout").set("Origin", origin).send({}))
      .status,
    200,
  );
  await waitUntil(
    () => !o.connected,
    "Revoked notification session remained connected",
  );
});
