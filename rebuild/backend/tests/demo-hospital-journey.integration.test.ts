import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Explicit isolated synthetic hospital journey test required");
const app = createApp(),
  base = "/api/v1/demo-hospital-journey",
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8);
const patient = request.agent(app),
  otherPatient = request.agent(app),
  hospitalAdmin = request.agent(app),
  receptionist = request.agent(app),
  outsider = request.agent(app);
let patientId: number,
  otherPatientId: number,
  hospitalId: number,
  otherHospital: number,
  realHospital: number,
  staffId: number,
  receptionId: number;
async function account(role: string, agent: typeof patient, alias: string) {
  const email = `journey-${tag}-${alias}@demo.invalid`,
    pw = "synthetic-hospital-journey-only!";
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(pw, 10), "Demo journey regression", role],
    )
  ).insertId;
  assert.equal(
    (
      await agent
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return id;
}
before(async () => {
  patientId = await account("patient", patient, "owner");
  otherPatientId = await account("patient", otherPatient, "other");
  staffId = await account("hospital_admin", hospitalAdmin, "admin");
  receptionId = await account("receptionist", receptionist, "reception");
  const otherStaff = await account("hospital_admin", outsider, "outsider");
  hospitalId = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      ["Demo journey " + tag],
    )
  ).insertId;
  otherHospital = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      ["Demo other journey " + tag],
    )
  ).insertId;
  realHospital = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',FALSE)",
      ["Fixture non-demo journey " + tag],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES (?,?),(?,?),(?,?)",
    [hospitalId, staffId, hospitalId, receptionId, otherHospital, otherStaff],
  );
});
after(async () => pool.end());
const begin = (actor: typeof patient, hid: number) =>
  actor
    .post(base)
    .set("Origin", origin)
    .send({ hospitalId: hid, confirmedTraining: true });
const step = (
  actor: typeof patient,
  jid: number,
  action: string,
  expectedRevision: number,
) =>
  actor
    .patch(base + "/" + jid)
    .set("Origin", origin)
    .send({ action, expectedRevision, confirmedTraining: true });
test("actual owner and scoped staff walk-in lifecycle, explicit consent before admission, revision race and terminal discharge", async () => {
  assert.equal((await begin(patient, realHospital)).status, 404);
  assert.equal((await begin(hospitalAdmin, hospitalId)).status, 403);
  await execute(
    pool,
    "INSERT INTO demo_event_delivery_preferences(user_id,enabled) VALUES(?,TRUE)",
    [patientId],
  );
  const starts = await Promise.all([
    begin(patient, hospitalId),
    begin(patient, hospitalId),
  ]);
  assert.deepEqual(starts.map((x) => x.status).sort(), [201, 409]);
  const first = starts.find((x) => x.status === 201)!;
  const jid = Number(first.body.data.id);
  assert.deepEqual(first.body.data, {
    id: jid,
    status: "REQUESTED",
    revision: 1,
  });
  assert.equal((await begin(patient, otherHospital)).status, 409);
  assert.equal((await step(otherPatient, jid, "CANCEL", 1)).status, 404);
  assert.equal((await step(outsider, jid, "ACCEPT", 1)).status, 404);
  assert.equal(
    (await otherPatient.get(base + "/" + jid + "/history")).status,
    404,
  );
  assert.equal((await outsider.get(base + "/" + jid + "/history")).status, 404);
  assert.equal((await step(patient, jid, "ACCEPT", 1)).status, 409);
  const accepts = await Promise.all([
    step(hospitalAdmin, jid, "ACCEPT", 1),
    step(receptionist, jid, "ACCEPT", 1),
  ]);
  assert.deepEqual(accepts.map((x) => x.status).sort(), [200, 409]);
  assert.equal(
    (await step(receptionist, jid, "CHECK_IN", 2)).body.data.status,
    "CHECKED_IN",
  );
  assert.equal(
    (await step(hospitalAdmin, jid, "PROPOSE_ADMISSION", 3)).body.data.status,
    "ADMISSION_PROPOSED",
  );
  assert.equal((await step(hospitalAdmin, jid, "ADMIT", 4)).status, 409);
  assert.equal(
    (await step(hospitalAdmin, jid, "CONFIRM_ADMISSION", 4)).status,
    409,
  );
  assert.equal(
    (await step(patient, jid, "CONFIRM_ADMISSION", 4)).body.data.status,
    "ADMISSION_CONFIRMED",
  );
  assert.equal(
    (await step(receptionist, jid, "ADMIT", 5)).body.data.status,
    "ADMITTED",
  );
  assert.equal((await step(patient, jid, "CANCEL", 6)).status, 409);
  assert.equal((await step(patient, jid, "DISCHARGE", 6)).status, 409);
  assert.equal(
    (await step(hospitalAdmin, jid, "DISCHARGE", 6)).body.data.status,
    "DISCHARGED",
  );
  assert.equal((await step(hospitalAdmin, jid, "DISCHARGE", 7)).status, 409);
  const ownerHistory = await patient.get(base + "/" + jid + "/history");
  assert.deepEqual(
    ownerHistory.body.data.map((x: { status: string }) => x.status),
    [
      "REQUESTED",
      "ACCEPTED",
      "CHECKED_IN",
      "ADMISSION_PROPOSED",
      "ADMISSION_CONFIRMED",
      "ADMITTED",
      "DISCHARGED",
    ],
  );
  assert.deepEqual(Object.keys(ownerHistory.body.data[0]).sort(), [
    "actorRole",
    "createdAt",
    "revision",
    "status",
  ]);
  assert.equal(ownerHistory.body.data[4].actorRole, "patient");
  const staffList = await receptionist
    .get(base)
    .query({ hospitalId, state: "terminal", limit: 1 });
  assert.equal(staffList.status, 200);
  assert.deepEqual(Object.keys(staffList.body.data.items[0]).sort(), [
    "createdAt",
    "hospitalId",
    "id",
    "revision",
    "status",
    "updatedAt",
  ]);
  assert.equal(staffList.body.data.items[0].id, jid);
  assert.deepEqual((await outsider.get(base)).body.data.items, []);
  assert.deepEqual(
    (await patient.get(base).query({ state: "active" })).body.data.items,
    [],
  );
  const [r] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_hospital_journey_events WHERE journey_id=?",
    [jid],
  );
  assert.equal(Number(r?.n), 7);
  const [outbox] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_event_outbox WHERE user_id=? AND event_type='HOSPITAL_JOURNEY'",
    [patientId],
  );
  assert.equal(Number(outbox?.n), 7);

  // No actual bed reservation/clinical admission created by this workflow.
  const [intake] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM hospital_intake_requests WHERE patient_id=?",
    [patientId],
  );
  assert.equal(Number(intake?.n), 0);
});
test("OPD-only completion, patient cancellation, gate closure and membership revocation", async () => {
  const first = await begin(patient, hospitalId);
  assert.equal(first.status, 201);
  const jid = first.body.data.id;
  assert.equal((await step(hospitalAdmin, jid, "ACCEPT", 1)).status, 200);
  await execute(
    pool,
    "INSERT INTO demo_hospital_service_settings(hospital_id,training_intake_open) VALUES(?,FALSE) ON DUPLICATE KEY UPDATE training_intake_open=FALSE",
    [hospitalId],
  );
  assert.equal((await begin(otherPatient, hospitalId)).status, 409);
  assert.equal((await step(receptionist, jid, "CHECK_IN", 2)).status, 200);
  assert.equal(
    (await step(receptionist, jid, "COMPLETE_OPD", 3)).body.data.status,
    "OPD_COMPLETED",
  );
  await execute(
    pool,
    "UPDATE demo_hospital_service_settings SET training_intake_open=TRUE WHERE hospital_id=?",
    [hospitalId],
  );
  const second = await begin(otherPatient, hospitalId);
  assert.equal(second.status, 201);
  const otherId = second.body.data.id;
  await execute(
    pool,
    "DELETE FROM organization_members WHERE organization_id=? AND user_id=?",
    [hospitalId, receptionId],
  );
  assert.equal((await step(receptionist, otherId, "ACCEPT", 1)).status, 404);
  assert.equal(
    (await receptionist.get(base + "/" + otherId + "/history")).status,
    404,
  );
  assert.equal(
    (await step(otherPatient, otherId, "CANCEL", 1)).body.data.status,
    "CANCELLED",
  );
  const [r] = await rows<{ patientId: number | null }>(
    pool,
    "SELECT active_patient AS patientId FROM demo_hospital_journeys WHERE id=? AND patient_id=?",
    [otherId, otherPatientId],
  );
  assert.equal(r?.patientId, null);
  const third = await begin(otherPatient, hospitalId);
  assert.equal(third.status, 201);
  assert.equal(
    (await step(hospitalAdmin, third.body.data.id, "DECLINE", 1)).body.data
      .status,
    "DECLINED",
  );
});
