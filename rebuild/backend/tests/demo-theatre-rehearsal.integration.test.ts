import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { randomInt } from "node:crypto";
import { auth } from "../src/accounts/auth.js";
import { demoTheatreRehearsal } from "../src/organizations/demo-theatre-rehearsal.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
import { errorHandler } from "../src/http/errors.js";

if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw new Error("Isolated synthetic MySQL test only");

const app = express();
app.use(express.json({ limit: "128kb" }));
app.use(cookieParser());
app.use("/api/v1/auth", auth);
const base = "/api/v1/demo-theatre-rehearsal";
app.use(base, demoTheatreRehearsal);
app.use(errorHandler);
const admin = request.agent(app),
  patient = request.agent(app);
const origin = config.CLIENT_URL;
const tomorrow = new Date(Date.now() + 19_800_000 + 86_400_000)
  .toISOString()
  .slice(0, 10);
let hid: number, other: number, real: number, uid: number;
const theatreCode = "T" + randomInt(10000000, 99999999);
before(async () => {
  for (const [a, role] of [
    [admin, "hospital_admin"],
    [patient, "patient"],
  ] as const) {
    assert.equal(
      (
        await a
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({
            email: role + "@demo.invalid",
            password: process.env.DEMO_PASSWORD,
          })
      ).status,
      200,
    );
  }
  const [org] = await rows<{ id: number; uid: number }>(
    pool,
    `SELECT o.id,u.id AS uid FROM organizations o
    JOIN organization_members m ON m.organization_id=o.id JOIN users u ON u.id=m.user_id
    WHERE u.email='hospital_admin@demo.invalid' AND o.type='hospital' AND o.is_demo=TRUE ORDER BY o.id LIMIT 1`,
  );
  assert.ok(org);
  hid = Number(org.id);
  uid = Number(org.uid);
  other = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      ["Demo isolated theatre " + theatreCode],
    )
  ).insertId;
  real = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',FALSE)",
      ["Test non-demo exclusion " + theatreCode],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [real, uid],
  );
});
after(async () => {
  try {
    if (real) {
      await execute(
        pool,
        "DELETE FROM organization_members WHERE organization_id=? AND user_id=?",
        [real, uid],
      );
      await execute(pool, "DELETE FROM organizations WHERE id=?", [real]);
    }
    if (other)
      await execute(pool, "DELETE FROM organizations WHERE id=?", [other]);
  } finally {
    await pool.end();
  }
});
test("isolated theatre rehearsal allows only synthetic member administrators and enforces persistent Time-slot conflicts", async () => {
  const root = base + "/" + hid;
  assert.equal((await request(app).get(root + "/theatres")).status, 401);
  assert.equal((await patient.get(root + "/theatres")).status, 403);
  assert.equal((await admin.get(base + "/" + other + "/theatres")).status, 404);
  assert.equal((await admin.get(base + "/" + real + "/theatres")).status, 404);
  const createBody = { theatreCode, confirmFictional: true };
  assert.equal(
    (
      await admin
        .post(root + "/theatres")
        .set("Origin", origin)
        .send({ ...createBody, patientId: 123 })
    ).status,
    400,
  );
  const created = await admin
    .post(root + "/theatres")
    .set("Origin", origin)
    .send(createBody);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const tid = Number(created.body.data.id);
  assert.equal(
    (
      await admin
        .post(root + "/theatres")
        .set("Origin", origin)
        .send(createBody)
    ).status,
    409,
  );
  const theatre = await admin
    .get(root + "/theatres")
    .query({ afterId: tid - 1 || undefined, limit: 1 });
  assert.equal(theatre.status, 200);
  assert.equal(theatre.body.data.items[0].id, tid);
  assert.equal(
    (await admin.get(root + "/theatres").query({ limit: 51 })).status,
    400,
  );
  const body = {
    theatreId: tid,
    rehearsalDate: tomorrow,
    startsAt: "10:00",
    endsAt: "11:00",
    purpose: "ROOM_LAYOUT",
    confirmFictional: true,
  };
  const reserve = (b: unknown) =>
    admin
      .post(root + "/schedules")
      .set("Origin", origin)
      .send(b);
  assert.equal(
    (await reserve({ ...body, confirmFictional: false })).status,
    400,
  );
  assert.equal((await reserve({ ...body, patientId: 123 })).status, 400);
  assert.equal((await reserve({ ...body, startsAt: "10:07" })).status, 400);
  assert.equal((await reserve({ ...body, endsAt: "15:00" })).status, 400);
  assert.equal((await reserve({ ...body, theatreId: 900000001 })).status, 404);
  const concurrent = await Promise.all([
    reserve(body),
    reserve({ ...body, startsAt: "10:15", endsAt: "10:45" }),
  ]);
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [201, 409]);
  const sid = Number(concurrent.find((x) => x.status === 201)!.body.data.id);
  const [saved] = await rows<{ status: string }>(
    pool,
    "SELECT status FROM demo_surgery_schedules WHERE id=? AND hospital_id=?",
    [sid, hid],
  );
  assert.equal(saved?.status, "RESERVED");
  const claimed = await rows(
    pool,
    "SELECT slot_start FROM demo_theatre_rehearsal_slots WHERE schedule_id=? AND hospital_id=?",
    [sid, hid],
  );
  assert.ok(claimed.length === 4 || claimed.length === 2);
  const adjacent = await reserve({
    ...body,
    startsAt: "11:00",
    endsAt: "11:15",
  });
  assert.equal(adjacent.status, 201);
  const list = await admin
    .get(root + "/schedules")
    .query({
      theatreId: tid,
      rehearsalDate: tomorrow,
      status: "RESERVED",
      limit: 1,
    });
  assert.equal(list.status, 200);
  assert.equal(list.body.data.items[0].id, sid);
  assert.equal(list.body.data.nextAfterId, sid);
  const next = await admin
    .get(root + "/schedules")
    .query({ theatreId: tid, status: "RESERVED", limit: 1, afterId: sid });
  assert.equal(next.body.data.items[0].id, adjacent.body.data.id);
  assert.equal(next.body.data.nextAfterId, null);
  assert.equal(
    (
      await admin
        .patch(base + "/" + other + "/schedules/" + sid + "/cancel")
        .set("Origin", origin)
        .send({ confirmCancellation: true })
    ).status,
    404,
  );
  const cancel = () =>
    admin
      .patch(root + "/schedules/" + sid + "/cancel")
      .set("Origin", origin)
      .send({ confirmCancellation: true });
  const result = await cancel();
  assert.equal(result.status, 200);
  assert.equal(result.body.data.status, "CANCELLED");
  assert.equal((await cancel()).status, 409);
  assert.equal(
    (
      await rows(
        pool,
        "SELECT slot_start FROM demo_theatre_rehearsal_slots WHERE schedule_id=?",
        [sid],
      )
    ).length,
    0,
  );
  assert.equal((await reserve(body)).status, 201);
  const ledger = await rows<{ action: string }>(
    pool,
    "SELECT action FROM audit_logs WHERE actor_id=? AND resource_type='demo_theatre_rehearsal' AND resource_id=? ORDER BY id",
    [uid, String(sid)],
  );
  assert.deepEqual(
    ledger.map((x) => x.action),
    ["DEMO_THEATRE_REHEARSAL_RESERVED", "DEMO_THEATRE_REHEARSAL_CANCELLED"],
  );
});
