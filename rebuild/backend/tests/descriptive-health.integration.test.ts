import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test only");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  ordinary = request.agent(app),
  origin = config.CLIENT_URL,
  base = "/api/v1/demo-descriptive-health",
  tag = randomUUID().slice(0, 8),
  pw = "Synthetic-health-fixture!";
let uid: number;
const day = (n = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + n * 86400000)
    .toISOString()
    .slice(0, 10);
const at = (n: number) => new Date(day(n) + "T12:00:00+05:30").toISOString();
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [n, a, role, demo] of [
    [1, owner, "patient", true],
    [2, other, "patient", true],
    [3, doctor, "doctor", true],
    [4, ordinary, "patient", false],
  ] as const) {
    const email = `health-series-${tag}-${n}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, hash, "Demo trend fixture " + n, role, demo],
    );
    if (n === 1) uid = r.insertId;
    assert.equal(
      (
        await a
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
test("all fictional metric options, paired BP, private opt-in and equal-duration real comparison", async () => {
  assert.equal((await doctor.get(base + "/options")).status, 403);
  assert.equal((await ordinary.get(base + "/options")).status, 403);
  const options = await owner.get(base + "/options");
  assert.equal(options.body.data.metrics.length, 18);
  assert.equal(options.body.data.cycleEnabled, false);
  async function add(
    metric: string,
    value: number,
    time: string,
    confirmPrivate = false,
  ) {
    return owner
      .post(base + "/measurements")
      .set("Origin", origin)
      .send({
        metric,
        value,
        measuredAt: time,
        confirmFictional: true,
        ...(confirmPrivate ? { confirmPrivate: true } : {}),
      });
  }
  assert.equal((await add("height", 170, at(-1))).status, 201);
  assert.equal((await add("height", 160, at(-3))).status, 201);
  assert.equal((await add("height", null as never, at(-1))).status, 400);
  assert.equal((await add("cycle_day", 12, at(-1), true)).status, 403);
  const paired = await owner
    .post(base + "/blood-pressure")
    .set("Origin", origin)
    .send({
      systolic: 112,
      diastolic: 74,
      measuredAt: at(-1),
      confirmFictional: true,
    });
  assert.equal(paired.status, 201);
  const rowsPair = await rows<{ metric: string; measuredAt: string }>(
    pool,
    "SELECT metric,DATE_FORMAT(measured_at,'%Y-%m-%d %H:%i:%s') AS measuredAt FROM health_measurements WHERE id IN (?,?)",
    paired.body.data.ids,
  );
  assert.equal(rowsPair.length, 2);
  assert.equal(rowsPair[0]?.measuredAt, rowsPair[1]?.measuredAt);
  const query = {
    metric: "height",
    range: "custom",
    from: day(-1),
    to: day(0),
  };
  const compared = await owner.get(base + "/series").query(query);
  assert.equal(compared.status, 200);
  assert.equal(compared.body.data.currentAverage, 170);
  assert.equal(compared.body.data.previousAverage, 160);
  assert.equal(compared.body.data.change, 10);
  assert.equal(compared.body.data.comparisonFrom, day(-3));
  assert.equal(compared.body.data.comparisonTo, day(-2));
  assert.equal(compared.body.data.points.length, 1);
  assert.equal(
    (await other.get(base + "/series").query(query)).body.data.currentAverage,
    null,
  );
  for (const range of ["day", "week", "month", "year"])
    assert.equal(
      (await owner.get(base + "/series").query({ metric: "height", range }))
        .status,
      200,
    );
  assert.equal(
    (
      await owner
        .patch(base + "/preferences")
        .set("Origin", origin)
        .send({ cycleEnabled: true, confirmFictional: true })
    ).status,
    200,
  );
  assert.equal((await add("cycle_day", 12, at(-1))).status, 400);
  assert.equal((await add("cycle_day", 12, at(-1), true)).status, 201);
  assert.equal(
    (
      await owner
        .get(base + "/series")
        .query({ metric: "cycle_day", range: "week" })
    ).body.data.currentAverage,
    12,
  );
  const privateGoal = await owner
    .post(base + "/goals")
    .set("Origin", origin)
    .send({
      metric: "cycle_day",
      target: 12,
      direction: "at_least",
      startDate: day(-1),
      endDate: day(1),
      confirmFictional: true,
    });
  assert.equal(privateGoal.status, 201);
  const privateReminder = await owner
    .post(base + "/reminders")
    .set("Origin", origin)
    .send({
      metric: "cycle_day",
      reminderTime: "00:00",
      startDate: day(0),
      endDate: day(1),
      enabled: true,
      confirmFictional: true,
    });
  assert.equal(privateReminder.status, 201);
  assert.equal(
    (
      await owner
        .patch(base + "/preferences")
        .set("Origin", origin)
        .send({ cycleEnabled: false, confirmFictional: true })
    ).status,
    200,
  );
  assert.equal(
    (
      await owner
        .get(base + "/series")
        .query({ metric: "cycle_day", range: "week" })
    ).status,
    403,
  );
  assert.equal(
    (
      await other
        .get(base + "/series")
        .query({ metric: "cycle_day", range: "week" })
    ).status,
    403,
  );
  assert.equal(
    (
      await owner
        .delete(base + "/goals/" + privateGoal.body.data.id)
        .set("Origin", origin)
    ).status,
    403,
  );
  assert.equal(
    (
      await owner
        .patch(base + "/reminders/" + privateReminder.body.data.id)
        .set("Origin", origin)
        .send({
          metric: "height",
          reminderTime: "00:00",
          startDate: day(0),
          endDate: day(1),
          enabled: true,
          confirmFictional: true,
        })
    ).status,
    403,
  );
  const exportData = await owner.get("/api/v1/users/me/export");
  assert.equal(exportData.status, 200);
  assert.ok(
    exportData.body.data.ownExtraFictionalMeasurements.some(
      (x: { metric: string }) => x.metric === "cycle_day",
    ),
  );
});
test("user-selected fictional goal, real progress and local measurement reminder receipt idempotence", async () => {
  await owner
    .post(base + "/measurements")
    .set("Origin", origin)
    .send({
      metric: "activity_minutes",
      value: 20,
      measuredAt: at(-1),
      confirmFictional: true,
    });
  const b = {
    metric: "activity_minutes",
    target: 15,
    direction: "at_least",
    startDate: day(-2),
    endDate: day(2),
    confirmFictional: true,
  };
  const created = await owner
    .post(base + "/goals")
    .set("Origin", origin)
    .send(b);
  assert.equal(created.status, 201);
  const id = created.body.data.id;
  const g = (await owner.get(base + "/goals")).body.data.find(
    (x: { id: number }) => x.id === id,
  );
  assert.equal(g.latestValue, 20);
  assert.equal(g.reached, true);
  assert.equal(
    (
      await other
        .patch(base + "/goals/" + id)
        .set("Origin", origin)
        .send(b)
    ).status,
    404,
  );
  assert.equal(
    (
      await owner
        .patch(base + "/goals/" + id)
        .set("Origin", origin)
        .send({ ...b, target: 30 })
    ).status,
    200,
  );
  assert.equal(
    (await owner.get(base + "/goals")).body.data.find(
      (x: { id: number }) => x.id === id,
    ).reached,
    false,
  );
  assert.equal(
    (await owner.delete(base + "/goals/" + id).set("Origin", origin)).status,
    200,
  );
  const reminder = {
    metric: "height",
    reminderTime: "00:00",
    startDate: day(0),
    endDate: day(2),
    enabled: true,
    confirmFictional: true,
  };
  const rr = await owner
    .post(base + "/reminders")
    .set("Origin", origin)
    .send(reminder);
  assert.equal(rr.status, 201);
  const rid = rr.body.data.id;
  assert.equal(
    (await owner.get(base + "/reminders")).body.data.find(
      (x: { id: number }) => x.id === rid,
    ).todayStatus,
    "DUE",
  );
  const confirm = { confirmFictional: true };
  const simultaneous = await Promise.all([
    owner
      .post(base + "/reminders/check")
      .set("Origin", origin)
      .send(confirm),
    owner
      .post(base + "/reminders/check")
      .set("Origin", origin)
      .send(confirm),
  ]);
  assert.ok(simultaneous.every((x) => x.status === 200));
  assert.equal(
    simultaneous.reduce((n, x) => n + x.body.data.delivered, 0),
    1,
  );
  assert.equal(
    (
      await other
        .post(base + "/reminders/" + rid + "/mark")
        .set("Origin", origin)
        .send(confirm)
    ).status,
    404,
  );
  assert.equal(
    (
      await owner
        .post(base + "/reminders/" + rid + "/mark")
        .set("Origin", origin)
        .send(confirm)
    ).status,
    200,
  );
  assert.equal(
    (await owner.get(base + "/reminders")).body.data.find(
      (x: { id: number }) => x.id === rid,
    ).todayStatus,
    "MARKED",
  );
  assert.equal(
    (
      await owner
        .post(base + "/reminders/check")
        .set("Origin", origin)
        .send(confirm)
    ).body.data.delivered,
    0,
  );
  assert.equal(
    (
      await owner
        .patch(base + "/reminders/" + rid)
        .set("Origin", origin)
        .send({ ...reminder, enabled: false })
    ).status,
    200,
  );
  assert.equal(
    (await owner.get(base + "/reminders")).body.data.find(
      (x: { id: number }) => x.id === rid,
    ).todayStatus,
    "DISABLED",
  );
  const [r] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_measurement_reminder_receipts WHERE reminder_id=?",
    [rid],
  );
  assert.equal(Number(r?.n), 1);
  assert.ok(uid);
});
