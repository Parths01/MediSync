import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { auth } from "../src/accounts/auth.js";
import { canonicalEmergencyMetadata } from "../src/organizations/canonical-emergency-metadata.js";
import { pool, execute, rows } from "../src/db/database.js";
import { config } from "../src/config/config.js";
import { errorHandler } from "../src/http/errors.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic MySQL integration only");
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/v1/auth", auth);
app.use("/api/v1", canonicalEmergencyMetadata);
app.use(errorHandler);
const a = request.agent(app),
  b = request.agent(app),
  operator = request.agent(app),
  admin = request.agent(app),
  doctor = request.agent(app),
  ordinary = request.agent(app);
const base = "/api/v1",
  tag = randomUUID().slice(0, 8);
async function user(role: string, name: string, agent: typeof a, demo = true) {
  const email = `emergency-metadata-${tag}-${name}@demo.invalid`,
    password = "synthetic-metadata-regression!";
  const uid = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(password, 10), "Demo fixture", role, demo],
    )
  ).insertId;
  assert.equal(
    (
      await agent
        .post(base + "/auth/login")
        .set("Origin", config.CLIENT_URL)
        .send({ email, password })
    ).status,
    200,
  );
  return uid;
}
async function org(type: string, label: string, demo = true) {
  return (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,?,'Pune',?)",
      ["Demo fixture " + tag + label, type, demo],
    )
  ).insertId;
}
const get = (agent: typeof a, path: string, q?: object) =>
  agent.get(base + path).query(q ?? {});
const post = (agent: typeof a, path: string, body: unknown) =>
  agent
    .post(base + path)
    .set("Origin", config.CLIENT_URL)
    .send(body);
const patch = (agent: typeof a, path: string, body: unknown) =>
  agent
    .patch(base + path)
    .set("Origin", config.CLIENT_URL)
    .send(body);
after(() => pool.end());
test("canonical ambulance and online rehearsal lists plus explicitly fictional blood-bank administrative exercises", async () => {
  const uid = await user("patient", "a", a),
    oid = await user("patient", "b", b),
    opid = await user("ambulance_operator", "operator", operator),
    hidAdmin = await user("hospital_admin", "admin", admin),
    duid = await user("doctor", "doctor", doctor);
  await user("patient", "ordinary", ordinary, false);
  const amb = await org("ambulance", "ambulance"),
    foreignAmb = await org("ambulance", "foreign ambulance"),
    realAmb = await org("ambulance", "real ambulance", false);
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?),(?,?)",
    [amb, opid, realAmb, opid],
  );
  async function exercise(p: number, o: number, status: string) {
    return (
      await execute(
        pool,
        "INSERT INTO demo_emergency_exercises(patient_id,organization_id,scenario,status) VALUES(?,?,'practice_checklist',?)",
        [p, o, status],
      )
    ).insertId;
  }
  const first = await exercise(uid, amb, "RECORDED");
  await exercise(uid, foreignAmb, "CANCELLED");
  await exercise(oid, foreignAmb, "REVIEWED");
  await exercise(uid, realAmb, "RECORDED");
  assert.equal((await request(app).get(base + "/ambulances")).status, 401);
  assert.equal((await get(admin, "/ambulances")).status, 403);
  assert.equal((await get(ordinary, "/ambulances")).status, 403);
  const aList = await get(a, "/ambulances", { limit: 1, sort: "oldest" });
  assert.equal(aList.status, 200, JSON.stringify(aList.body));
  assert.equal(aList.body.data.items[0].id, first);
  assert.deepEqual(aList.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(aList.body.data.simulationOnly, true);
  assert.equal(aList.body.data.service, "TRAINING_EXERCISES_ONLY");
  const opList = await get(operator, "/ambulances");
  assert.equal(opList.body.data.meta.total, 1);
  assert.deepEqual(
    opList.body.data.items.map((x: { id: number }) => x.id),
    [first],
  );
  assert.equal(
    (await get(operator, "/ambulances", { organizationId: foreignAmb })).body
      .data.meta.total,
    0,
  );
  assert.equal(
    (await get(a, "/ambulances", { status: "CANCELLED" })).body.data.meta.total,
    1,
  );
  assert.equal((await get(a, "/ambulances", { limit: 51 })).status, 400);
  assert.equal((await get(a, "/ambulances", { patientId: oid })).status, 400);
  const [specialty] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(specialty);
  const doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [duid, specialty.id],
    )
  ).insertId;
  async function appointment(p: number, type: string, n: number) {
    const slot = (
      await execute(
        pool,
        "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? DAY),DATE_ADD(DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? DAY),INTERVAL 30 MINUTE))",
        [doctorId, n, n],
      )
    ).insertId;
    return (
      await execute(
        pool,
        "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,?,'SECRET-DEMO-BODY','COMPLETED')",
        [p, slot, type],
      )
    ).insertId;
  }
  const ownOnline = await appointment(uid, "online", 1);
  const foreignOnline = await appointment(oid, "online", 2);
  await appointment(uid, "in_person", 3);
  const tele = await get(a, "/telemedicine");
  assert.equal(tele.status, 200, JSON.stringify(tele.body));
  assert.deepEqual(
    tele.body.data.items.map((x: { id: number }) => x.id),
    [ownOnline],
  );
  assert.equal(tele.body.data.service, "ONLINE_APPOINTMENT_REHEARSALS_ONLY");
  assert.ok(!JSON.stringify(tele.body).includes("SECRET-DEMO-BODY"));
  assert.equal(
    (await get(a, "/telemedicine", { appointmentId: foreignOnline })).body.data
      .meta.total,
    0,
  );
  assert.equal((await get(doctor, "/telemedicine")).body.data.meta.total, 2);
  assert.equal((await get(operator, "/telemedicine")).status, 403);
  const hospital = await org("hospital", "hospital"),
    foreignHospital = await org("hospital", "other hospital"),
    realHospital = await org("hospital", "real hospital", false);
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?),(?,?)",
    [hospital, hidAdmin, realHospital, hidAdmin],
  );
  const payload = {
    organizationId: hospital,
    scenario: "PAPERWORK_REVIEW",
    confirmFictional: true,
  };
  assert.equal(
    (await get(a, "/blood-banks", { organizationId: hospital })).status,
    403,
  );
  assert.equal(
    (await get(admin, "/blood-banks", { organizationId: realHospital })).status,
    404,
  );
  assert.equal(
    (
      await post(admin, "/blood-banks", {
        ...payload,
        organizationId: foreignHospital,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await post(admin, "/blood-banks", {
        ...payload,
        bloodGroup: "A+",
        units: 3,
      })
    ).status,
    400,
  );
  assert.equal(
    (await post(admin, "/blood-banks", { ...payload, confirmFictional: false }))
      .status,
    400,
  );
  const recorded = await post(admin, "/blood-banks", payload);
  assert.equal(recorded.status, 201, JSON.stringify(recorded.body));
  const rid = recorded.body.data.id;
  const list = await get(admin, "/blood-banks", {
    organizationId: hospital,
    status: "RECORDED",
  });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.data.items[0].id, rid);
  assert.equal(list.body.data.service, "ADMINISTRATIVE_REHEARSAL_ONLY");
  assert.equal(
    (
      await patch(admin, "/blood-banks/" + rid + "/archive", {
        organizationId: foreignHospital,
        confirmArchive: true,
      })
    ).status,
    404,
  );
  const archive = () =>
    patch(admin, "/blood-banks/" + rid + "/archive", {
      organizationId: hospital,
      confirmArchive: true,
    });
  assert.equal((await archive()).status, 200);
  assert.equal((await archive()).status, 409);
  assert.equal(
    (
      await get(admin, "/blood-banks", {
        organizationId: hospital,
        status: "RECORDED",
      })
    ).body.data.meta.total,
    0,
  );
  const archived = await get(admin, "/blood-banks", {
    organizationId: hospital,
    status: "ARCHIVED",
  });
  assert.equal(archived.body.data.items[0].id, rid);
  assert.ok(archived.body.data.items[0].archivedAt);
  const audits = await rows<{ action: string }>(
    pool,
    "SELECT action FROM audit_logs WHERE actor_id=? AND resource_type='demo_blood_bank_rehearsal' AND resource_id=? ORDER BY id",
    [hidAdmin, String(rid)],
  );
  assert.deepEqual(
    audits.map((x) => x.action),
    ["create", "archive"],
  );
});
