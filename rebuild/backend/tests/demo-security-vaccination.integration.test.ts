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
  throw Error("Isolated fictional test only");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  ordinary = request.agent(app),
  origin = config.CLIENT_URL,
  base = "/api/v1",
  tag = randomUUID().slice(0, 8),
  pw = "Synthetic-alert-fixture!",
  email = `security-test-${tag}-1@demo.invalid`;
let uid: number;
const today = (n = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + n * 86400000)
    .toISOString()
    .slice(0, 10);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [n, a, role, demo] of [
    [1, owner, "patient", true],
    [2, other, "patient", true],
    [3, doctor, "doctor", true],
    [4, ordinary, "patient", false],
  ] as const) {
    const e = `security-test-${tag}-${n}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [e, hash, "Demo security fixture " + n, role, demo],
    );
    if (n === 1) uid = r.insertId;
    assert.equal(
      (
        await a
          .post(base + "/auth/login")
          .set("Origin", origin)
          .set("User-Agent", "Chrome/120")
          .send({ email: e, password: pw })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
test("bounded synthetic lock, generic unauth errors, private alerts, current-session reauth unlock and expiration", async () => {
  const path = base + "/demo-security";
  assert.equal((await ordinary.get(path)).status, 403);
  for (let i = 0; i < 5; i++) {
    const wrong = await request(app)
      .post(base + "/auth/login")
      .set("Origin", origin)
      .send({ email, password: "wrong-fictional-password" });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.message, "Invalid email or password");
  }
  const unknown = await request(app)
    .post(base + "/auth/login")
    .set("Origin", origin)
    .send({ email: "absent-" + tag + "@demo.invalid", password: pw });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.message, "Invalid email or password");
  const locked = await request(app)
    .post(base + "/auth/login")
    .set("Origin", origin)
    .send({ email, password: pw });
  assert.equal(locked.status, 401);
  assert.equal(locked.body.message, "Invalid email or password");
  const state = await owner.get(path);
  assert.equal(state.body.data.failedCount, 5);
  assert.ok(state.body.data.lockedUntil);
  const alerts = state.body.data.alerts.filter(
    (x: { kind: string }) => x.kind === "REPEATED_FAILED_SIGNIN",
  );
  assert.equal(alerts.length, 1);
  const id = alerts[0].id;
  assert.equal(
    (
      await other
        .patch(path + "/alerts/" + id + "/read")
        .set("Origin", origin)
        .send({})
    ).status,
    404,
  );
  assert.equal(
    (
      await owner
        .patch(path + "/alerts/" + id + "/read")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.ok(
    (await owner.get(path)).body.data.alerts.find(
      (x: { id: number }) => x.id === id,
    ).readAt,
  );
  assert.equal(
    (
      await owner
        .post(path + "/unlock")
        .set("Origin", origin)
        .send({ password: "wrong", confirm: true })
    ).status,
    401,
  );
  assert.equal(
    (
      await owner
        .post(path + "/unlock")
        .set("Origin", origin)
        .send({ password: pw, confirm: true })
    ).status,
    200,
  );
  assert.equal((await owner.get(path)).body.data.lockedUntil, null);
  assert.equal(
    (
      await request(app)
        .post(base + "/auth/login")
        .set("Origin", origin)
        .set("User-Agent", "Firefox/120")
        .send({ email, password: pw })
    ).status,
    200,
  );
  assert.ok(
    (await owner.get(path)).body.data.alerts.some(
      (x: { kind: string; deviceLabel: string }) =>
        x.kind === "NEW_BROWSER_CATEGORY" && x.deviceLabel === "Firefox",
    ),
  );
  await execute(
    pool,
    "UPDATE demo_security_login_state SET locked_until=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND),window_started_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 6 MINUTE),failed_count=5 WHERE user_id=?",
    [uid],
  );
  assert.equal(
    (
      await request(app)
        .post(base + "/auth/login")
        .set("Origin", origin)
        .set("User-Agent", "Firefox/120")
        .send({ email, password: pw })
    ).status,
    200,
  );
  const [r] = await rows<{ count: number; lock: string | null }>(
    pool,
    "SELECT failed_count AS count,locked_until AS `lock` FROM demo_security_login_state WHERE user_id=?",
    [uid],
  );
  assert.equal(r?.count, 0);
  assert.equal(r?.lock, null);
});
test("fictional vaccination marker planning, owner isolation and due-only record, state persistence", async () => {
  const path = base + "/demo-vaccination";
  assert.equal((await ordinary.get(path)).status, 403);
  assert.equal((await doctor.get(path)).status, 403);
  assert.equal(
    (
      await owner.post(path).set("Origin", origin).send({
        label: "real-vaccine",
        plannedDate: today(),
        confirmFictional: true,
      })
    ).status,
    400,
  );
  const created = await owner.post(path).set("Origin", origin).send({
    label: "demo_primary",
    plannedDate: today(),
    confirmFictional: true,
  });
  assert.equal(created.status, 201);
  const first = created.body.data.id;
  assert.equal(
    (
      await other
        .patch(path + "/" + first + "/status")
        .set("Origin", origin)
        .send({ status: "RECORDED", confirmFictional: true })
    ).status,
    404,
  );
  assert.equal(
    (
      await owner
        .patch(path + "/" + first + "/status")
        .set("Origin", origin)
        .send({ status: "RECORDED", confirmFictional: true })
    ).status,
    200,
  );
  const future = await owner
    .post(path)
    .set("Origin", origin)
    .send({
      label: "demo_followup",
      plannedDate: today(5),
      confirmFictional: true,
    });
  assert.equal(future.status, 201);
  const second = future.body.data.id;
  assert.equal(
    (
      await owner
        .patch(path + "/" + second + "/status")
        .set("Origin", origin)
        .send({ status: "RECORDED", confirmFictional: true })
    ).status,
    409,
  );
  assert.equal(
    (
      await owner
        .patch(path + "/" + second)
        .set("Origin", origin)
        .send({ plannedDate: today(8), confirmFictional: true })
    ).status,
    200,
  );
  assert.equal(
    (
      await owner
        .patch(path + "/" + second + "/status")
        .set("Origin", origin)
        .send({ status: "CANCELLED", confirmFictional: true })
    ).status,
    200,
  );
  const actual = await owner.get(path);
  assert.equal(actual.body.data.summary.recorded, 1);
  assert.equal(actual.body.data.summary.cancelled, 1);
  assert.equal(
    actual.body.data.items.find((x: { id: number }) => x.id === first)
      .recordedDate,
    today(),
  );
  assert.equal((await other.get(path)).body.data.items.length, 0);
  // The actual persisted owner list must not expose planned or recorded dates.
  const list = base + "/demo-owner-lists?kind=vaccinations";
  const result = await owner.get(list + "&status=RECORDED&limit=1");
  assert.equal(result.status, 200);
  assert.equal(result.body.data.meta.total, 1);
  assert.equal(result.body.data.items[0].title, "Fictional vaccination plan");
  assert.deepEqual(Object.keys(result.body.data.items[0]).sort(), [
    "id",
    "observedAt",
    "status",
    "title",
  ]);
  assert.equal((await other.get(list)).body.data.meta.total, 0);
  assert.equal((await doctor.get(list)).status, 403);
  assert.equal((await ordinary.get(list)).status, 403);
});
