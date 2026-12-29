import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool, rows, transaction } from "../src/db/database.js";
import {
  enqueueDemoEvent,
  runOwnerEventCheck,
} from "../src/messaging/demo-event-delivery.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixture only");
const app = createApp(),
  origin = config.CLIENT_URL,
  owner = request.agent(app),
  other = request.agent(app),
  admin = request.agent(app);
async function user(agent: typeof owner, role: string) {
  const pw = "synthetic-only-preferences-regression!",
    email = "pref-" + randomUUID() + "@demo.invalid",
    hash = await bcrypt.hash(pw, 10);
  const r = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?, ?,TRUE,UTC_TIMESTAMP())",
    [email, hash, "Demo preferences test", role],
  );
  assert.equal(
    (
      await agent
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return r.insertId;
}
let uid: number, otherId: number;
after(async () => pool.end());
const prefs = "/api/v1/demo-patient-preferences",
  events = "/api/v1/demo-event-delivery";
test("owner-only actual Gujarati, accessibility, timezone and bounded fictional address validation", async () => {
  uid = await user(owner, "patient");
  otherId = await user(other, "patient");
  await user(admin, "super_admin");
  const initial = (await owner.get(prefs)).body.data;
  assert.equal(initial.timezone, "Asia/Kolkata");
  assert.equal(initial.preferredLanguage, "en");
  const body = {
    timezone: "UTC",
    textScale: "large",
    reducedMotion: true,
    highContrast: true,
    address: { city: "Ahmedabad", state: "Gujarat", pin: "380000" },
    preferredLanguage: "gu",
  };
  for (const bad of [
    { ...body, address: { ...body.address, pin: "411000" } },
    { ...body, address: { ...body.address, pin: "४११०००" } },
    { ...body, address: { ...body.address, pin: "૩૮૦૦૦A" } },
    { ...body, address: { ...body.address, pin: "３８００００" } },
    { ...body, address: { ...body.address, pin: "૦૮૦૦૦૦" } },
    { ...body, address: { ...body.address, state: "Maharashtra" } },
    { ...body, address: { ...body.address, street: "private" } },
    { ...body, timezone: "Other" },
  ])
    assert.equal(
      (await owner.patch(prefs).set("Origin", origin).send(bad)).status,
      400,
    );
  for (const pin of ["३८००००", "૩૮૦૦૦૦", "3८૦०૦0"]) {
    const native = await owner
      .patch(prefs)
      .set("Origin", origin)
      .send({
        ...body,
        address: { ...body.address, pin },
      });
    assert.equal(native.status, 200);
    assert.equal(native.body.data.address.pin, "380000");
  }
  const saved = await owner.patch(prefs).set("Origin", origin).send(body);
  assert.equal(saved.status, 200);
  assert.deepEqual((await owner.get(prefs)).body.data, {
    ...body,
    cityOptions: initial.cityOptions,
  });
  assert.equal(
    (await owner.get("/api/v1/ui-preferences")).body.data.language,
    "gu",
  );
  assert.equal((await other.get(prefs)).body.data.preferredLanguage, "en");
  assert.equal((await admin.get(prefs)).status, 403);
  const canonical = "/api/v1/settings/patient-preferences";
  const locale = "/api/v1/settings/language";
  assert.deepEqual(
    (await owner.get(canonical)).body.data,
    (await owner.get(prefs)).body.data,
  );
  assert.equal((await admin.get(canonical)).status, 403);
  assert.equal((await request(app).get(locale)).status, 401);
  assert.equal(
    (await owner.patch(locale).set("Origin", origin).send({ language: "mr" }))
      .status,
    200,
  );
  assert.equal(
    (await owner.get("/api/v1/ui-preferences")).body.data.language,
    "mr",
  );
  assert.equal((await other.get(locale)).body.data.language, "en");
  assert.equal(
    (await owner.patch(locale).set("Origin", origin).send({ language: "xx" }))
      .status,
    400,
  );
  assert.equal(
    (await owner.patch(canonical).set("Origin", origin).send(body)).status,
    200,
  );
  assert.equal((await owner.get(locale)).body.data.language, "gu");
  const contact = "/api/v1/settings/contact";
  assert.deepEqual(
    (await owner.get(contact)).body.data,
    (await owner.get("/api/v1/profile-tools")).body.data,
  );
  assert.equal((await admin.get(contact)).status, 403);

  const exported = await owner.get("/api/v1/users/me/export");
  assert.equal(exported.status, 200);
  assert.ok(exported.body.data.ownAccessibilityAddressPreferences);
  assert.equal(
    (
      await owner
        .patch(prefs)
        .set("Origin", origin)
        .send({ ...body, address: null })
    ).status,
    200,
  );
});
test("actual invoice event outbox, own consent, bounded idempotent local retry/failure and pause/quiet behavior", async () => {
  assert.equal((await owner.get(events)).body.data.enabled, false);
  const before = await owner
    .post("/api/v1/demo-training-invoices")
    .set("Origin", origin)
    .send({ confirmedTraining: true });
  assert.equal(before.status, 201);
  assert.equal((await owner.get(events)).body.data.items.length, 0);
  assert.equal(
    (
      await owner
        .patch(events + "/preference")
        .set("Origin", origin)
        .send({ enabled: true })
    ).status,
    200,
  );
  const inv = await owner
    .post("/api/v1/demo-training-invoices")
    .set("Origin", origin)
    .send({ confirmedTraining: true });
  assert.equal(inv.status, 201);
  assert.equal(
    (await owner.get(events)).body.data.items[0].event,
    "INVOICE_CREATED",
  );
  assert.equal((await other.get(events)).body.data.items.length, 0);
  assert.equal(
    (await other.get("/api/v1/admin/demo-event-status")).status,
    403,
  );
  const [now] = await rows<{ now: string }>(
    pool,
    "SELECT CONCAT(DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%dT%H:%i:%s'),'Z') AS now",
  );
  const clock = Date.parse(now.now) + 1000;
  const result = await Promise.all([
    runOwnerEventCheck(uid, clock),
    runOwnerEventCheck(uid, clock),
  ]);
  assert.equal(
    result.reduce((n, r) => n + r.delivered, 0),
    1,
  );
  assert.equal(
    (await owner.get(events)).body.data.items[0].status,
    "DELIVERED",
  );
  // Actual domain transition generates the next event.
  assert.equal(
    (
      await owner
        .post("/api/v1/demo-training-invoices/" + inv.body.data.id + "/attempt")
        .set("Origin", origin)
        .send({ confirmedTraining: true })
    ).status,
    200,
  );
  const t = Date.now() + 3000;
  const racedFailures = await Promise.all([
    runOwnerEventCheck(uid, t, true),
    runOwnerEventCheck(uid, t, true),
  ]);
  assert.equal(
    racedFailures.reduce((sum, r) => sum + r.retry, 0),
    1,
  );
  assert.equal((await runOwnerEventCheck(uid, t + 3000, true)).retry, 1);
  assert.equal((await runOwnerEventCheck(uid, t + 9000, true)).failed, 1);
  assert.equal((await runOwnerEventCheck(uid, t + 20000)).delivered, 0);
  const items = (await owner.get(events)).body.data.items;
  assert.equal(items[0].status, "FAILED");
  assert.equal(items[0].attempts, 3);
  await transaction((tx) =>
    enqueueDemoEvent(tx, uid, "CLAIM_STATUS", "test-only-retry"),
  );
  const localTime = new Date(t + 19800000).toISOString().slice(11, 16);
  const end = new Date(t + 19800000 + 60000).toISOString().slice(11, 16);
  await execute(
    pool,
    "INSERT INTO demo_notification_delivery_preferences(user_id,reminder_delivery,quiet_start,quiet_end) VALUES(?,FALSE,?,?)",
    [uid, localTime + ":00", end + ":00"],
  );
  assert.equal((await runOwnerEventCheck(uid, t)).checked, 0);
  assert.equal(
    (
      await owner
        .patch(events + "/preference")
        .set("Origin", origin)
        .send({ enabled: false })
    ).status,
    200,
  );
  assert.equal(
    (await owner.get(events)).body.data.items[0].status,
    "CANCELLED",
  );
  assert.equal(
    (await admin.get("/api/v1/admin/demo-event-status")).status,
    200,
  );
  assert.equal((await other.get(events)).body.data.items.length, 0);
  assert.ok(uid !== otherId);
});

test("additional real synthetic transition catalogue remains private and never dispatches", async () => {
  const set = await owner
    .patch(events + "/preference")
    .set("Origin", origin)
    .send({ enabled: true, automatic: false });
  assert.equal(set.status, 200);
  const unavailable = await owner
    .patch(events + "/preference")
    .set("Origin", origin)
    .send({ enabled: true, automatic: true });
  assert.equal(unavailable.status, 409);
  const payment = await owner
    .post("/api/v1/integrations/payments/demo")
    .set("Origin", origin)
    .send({ confirmDemo: true });
  assert.equal(payment.status, 201);
  const [organization] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM organizations WHERE type='ambulance' AND is_demo=TRUE ORDER BY id LIMIT 1",
  );
  assert.ok(organization);
  const exercise = await owner
    .post("/api/v1/emergency/exercises")
    .set("Origin", origin)
    .send({
      organizationId: organization.id,
      scenario: "practice_checklist",
      trainingOnly: true,
    });
  assert.equal(exercise.status, 201);
  const closed = await owner
    .patch("/api/v1/emergency/exercises/" + exercise.body.data.id + "/status")
    .set("Origin", origin)
    .send({ status: "CANCELLED" });
  assert.equal(closed.status, 200);
  const [doctor] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM doctors WHERE is_demo=TRUE ORDER BY id LIMIT 1",
  );
  assert.ok(doctor);
  const date = new Date(Date.now() + 19800000 + 86400000)
    .toISOString()
    .slice(0, 10);
  const wait = await owner
    .post("/api/v1/appointment-waitlist")
    .set("Origin", origin)
    .send({ doctorId: doctor.id, requestedDate: date });
  assert.equal(wait.status, 201);
  assert.equal(
    (
      await owner
        .patch("/api/v1/appointment-waitlist/" + wait.body.data.id + "/status")
        .set("Origin", origin)
        .send({ status: "CANCELLED" })
    ).status,
    200,
  );
  const [u] = await rows<{ email: string }>(
    pool,
    "SELECT email FROM users WHERE id=?",
    [uid],
  );
  assert.ok(u);
  const next = "synthetic-only-preferences-new-password!";
  const pw = await owner
    .post("/api/v1/auth/password/change")
    .set("Origin", origin)
    .send({
      currentPassword: "synthetic-only-preferences-regression!",
      newPassword: next,
    });
  assert.equal(pw.status, 200);
  assert.equal(
    (
      await owner
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: u.email, password: next })
    ).status,
    200,
  );
  const all = (await owner.get(events)).body.data.items;
  for (const type of [
    "PAYMENT_EXERCISE",
    "EMERGENCY_EXERCISE",
    "WAITLIST_STATUS",
    "PASSWORD_CHANGED",
  ])
    assert.ok(
      all.some(
        (x: { event: string; status: string }) =>
          x.event === type && x.status === "PENDING",
      ),
      type,
    );
  assert.equal((await other.get(events)).body.data.items.length, 0);
  await owner
    .patch(events + "/preference")
    .set("Origin", origin)
    .send({ enabled: false });
});
