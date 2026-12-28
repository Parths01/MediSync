import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute, transaction } from "../src/db/database.js";
import {
  notifyDemoEventOrLegacy,
  runOwnerEventCheck,
} from "../src/messaging/demo-event-delivery.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Explicit isolated synthetic event coverage test required");
const app = createApp(),
  base = "/api/v1/demo-event-delivery",
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8);
const owner = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app);
let uid: number, oid: number, did: number;
const patch = (a: typeof owner, path: string, b: object) =>
  a
    .patch(base + path)
    .set("Origin", origin)
    .send(b);
async function user(role: string, marker: string, a: typeof owner) {
  const email = `event-coverage-${tag}-${marker}@demo.invalid`,
    pw = "synthetic-event-coverage!";
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(pw, 10), "Demo event coverage", role],
    )
  ).insertId;
  assert.equal(
    (
      await a
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return id;
}
before(async () => {
  uid = await user("patient", "owner", owner);
  oid = await user("patient", "other", other);
  const duid = await user("doctor", "doctor", doctor),
    [sp] = await rows<{ id: number }>(
      pool,
      "SELECT id FROM specialties ORDER BY id LIMIT 1",
    );
  assert.ok(sp);
  did = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [duid, sp.id],
    )
  ).insertId;
});
after(async () => pool.end());
async function slot(hours: number) {
  const start = new Date(Date.now() + hours * 3600000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  return (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,DATE_ADD(?,INTERVAL 30 MINUTE))",
      [did, start, start],
    )
  ).insertId;
}
async function appt(sid: number) {
  return (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo due exercise only','CONFIRMED')",
      [uid, sid],
    )
  ).insertId;
}
async function noticeCount(id: number) {
  return Number(
    (
      await rows<{ n: number }>(
        pool,
        "SELECT COUNT(*) AS n FROM notification_events WHERE user_id=?",
        [id],
      )
    )[0]?.n,
  );
}
test("durable opt-in routes one exact event, baseline fallback otherwise; no duplicate direct inbox", async () => {
  assert.equal(
    (await patch(owner, "/preference", { enabled: true })).status,
    200,
  );
  const types = [
    "APPOINTMENT_CONFIRMED",
    "APPOINTMENT_RESCHEDULED",
    "APPOINTMENT_CANCELLED",
    "PRESCRIPTION_SHARED",
    "LAB_REPORT_SHARED",
    "PHARMACY_REQUEST_UPDATED",
    "NEW_MESSAGE",
    "SECURITY_ALERT",
    "SUPPORT_TICKET_UPDATED",
  ] as const;
  await transaction(async (tx) => {
    for (const type of types) {
      await notifyDemoEventOrLegacy(
        tx,
        uid,
        type,
        "fixture-" + type,
        "Legacy generic",
        "Demo legacy fallback",
      );
      await notifyDemoEventOrLegacy(
        tx,
        uid,
        type,
        "fixture-" + type,
        "Legacy generic",
        "Demo legacy fallback",
      );
    }
    await notifyDemoEventOrLegacy(
      tx,
      oid,
      "NEW_MESSAGE",
      "fixture-baseline",
      "Legacy generic",
      "Demo baseline",
    );
  });
  assert.equal(await noticeCount(uid), 0);
  assert.equal(await noticeCount(oid), 1);
  const history = await owner.get(base);
  assert.equal(history.body.data.items.length, types.length);
  assert.ok(
    history.body.data.items.every(
      (e: { status: string }) => e.status === "PENDING",
    ),
  );
  const delivered = await runOwnerEventCheck(uid, Date.now() + 1000);
  assert.equal(delivered.delivered, types.length);
  assert.equal(await noticeCount(uid), types.length);
  assert.equal((await runOwnerEventCheck(uid, Date.now() + 2000)).delivered, 0);
  assert.equal(await noticeCount(uid), types.length);
  assert.equal((await other.get(base)).body.data.items.length, 0);
});
test("explicit owner due opt-in, current appointment and saved provider, retry then stale cancellation, no broadcast", async () => {
  const initial = await owner.get(base + "/due-preferences");
  assert.deepEqual(initial.body.data, {
    appointmentReminders: false,
    savedProviders: [],
    hasMore: false,
  });
  assert.equal((await doctor.get(base + "/due-preferences")).status, 403);
  assert.equal(
    (await patch(owner, "/provider-subscriptions/" + did, { enabled: true }))
      .status,
    404,
  );
  await execute(
    pool,
    "INSERT INTO favorite_doctors(patient_id,doctor_id) VALUES(?,?)",
    [uid, did],
  );
  assert.equal(
    (await patch(other, "/provider-subscriptions/" + did, { enabled: true }))
      .status,
    404,
  );
  assert.deepEqual(
    (await owner.get(base + "/due-preferences")).body.data.savedProviders,
    [{ doctorId: did, enabled: false }],
  );
  assert.equal(
    (await patch(owner, "/due-preferences", { appointmentReminders: true }))
      .status,
    200,
  );
  assert.equal(
    (await patch(owner, "/provider-subscriptions/" + did, { enabled: true }))
      .status,
    200,
  );
  const oldSlot = await slot(2),
    oldAppointment = await appt(oldSlot),
    free = await slot(3);
  const start = Date.now() + 1000,
    baseNotices = await noticeCount(uid);
  const failed = await runOwnerEventCheck(uid, start, true);
  assert.equal(failed.retry, 2);
  const [guards] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_event_due_sources g JOIN demo_event_outbox e ON e.id=g.outbox_id WHERE e.user_id=? AND e.status='RETRY'",
    [uid],
  );
  assert.equal(Number(guards?.n), 2);
  await execute(pool, "UPDATE appointments SET status='CANCELLED' WHERE id=?", [
    oldAppointment,
  ]);
  await execute(
    pool,
    "DELETE FROM favorite_doctors WHERE patient_id=? AND doctor_id=?",
    [uid, did],
  );
  const stale = await runOwnerEventCheck(uid, start + 3000);
  assert.equal(stale.delivered, 0);
  assert.equal(await noticeCount(uid), baseNotices);
  const [cancelled] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_event_due_sources g JOIN demo_event_outbox e ON e.id=g.outbox_id WHERE e.user_id=? AND e.status='CANCELLED'",
    [uid],
  );
  assert.equal(Number(cancelled?.n), 2);
  assert.deepEqual(
    (await owner.get(base + "/due-preferences")).body.data.savedProviders,
    [],
  );
  // A new actual source and explicit new saved-provider consent are required.
  await execute(
    pool,
    "UPDATE appointment_slots SET enabled=FALSE WHERE id IN (?,?)",
    [oldSlot, free],
  );
  await execute(
    pool,
    "INSERT INTO favorite_doctors(patient_id,doctor_id) VALUES(?,?)",
    [uid, did],
  );
  assert.equal(
    (await patch(owner, "/provider-subscriptions/" + did, { enabled: true }))
      .status,
    200,
  );
  await appt(await slot(4));
  await slot(5);
  const fresh = await runOwnerEventCheck(uid, Date.now() + 1000);
  assert.equal(fresh.delivered, 2);
  assert.equal(await noticeCount(uid), baseNotices + 2);
  assert.equal((await runOwnerEventCheck(uid, Date.now() + 2000)).delivered, 0);
  // Earliest previously notified slot remains open; a later unseen slot must
  // still produce one distinct receipt on the next owner check.
  await slot(6);
  assert.equal((await runOwnerEventCheck(uid, Date.now() + 2500)).delivered, 1);
  assert.equal((await runOwnerEventCheck(uid, Date.now() + 2800)).delivered, 0);
  assert.equal(await noticeCount(uid), baseNotices + 3);
  assert.equal(await noticeCount(oid), 1);
  assert.equal(
    (await patch(owner, "/due-preferences", { appointmentReminders: false }))
      .status,
    200,
  );
  assert.equal(
    (await patch(owner, "/provider-subscriptions/" + did, { enabled: false }))
      .status,
    200,
  );
  assert.deepEqual(
    (await owner.get(base + "/due-preferences")).body.data.savedProviders,
    [{ doctorId: did, enabled: false }],
  );
});
