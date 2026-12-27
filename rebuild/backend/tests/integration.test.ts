import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { pool, execute, rows } from "../src/database.js";
import { config } from "../src/config.js";
if (
  config.DB_NAME !== "medisync_rebuild_test" ||
  config.NODE_ENV !== "test" ||
  !config.ENABLE_DEMO_DATA
)
  throw new Error(
    "Integration tests require an isolated test database with demo enabled",
  );
const app = createApp();
const uid = randomUUID().slice(0, 8);
const subject = "A test patient";
const pw = "not-a-production-password!";
let p: number, p2: number, d: number, doctorId: number, slotId: number;
const a = request.agent(app),
  b = request.agent(app),
  doc = request.agent(app);
const origin = config.CLIENT_URL;
before(async () => {
  const h = await bcrypt.hash(pw, 10);
  let r = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [uid + "-a@demo.invalid", h, subject, "patient"],
  );
  p = r.insertId;
  r = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [uid + "-b@demo.invalid", h, subject + " 2", "patient"],
  );
  p2 = r.insertId;
  r = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [uid + "-d@demo.invalid", h, "Demo test doctor", "doctor"],
  );
  d = r.insertId;
  await execute(pool, "INSERT IGNORE INTO specialties(name) VALUES(?)", [
    "Integration test specialty",
  ]);
  const [s] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties WHERE name=?",
    ["Integration test specialty"],
  );
  assert.ok(s);
  r = await execute(
    pool,
    "INSERT INTO doctors(user_id,specialty_id,bio,city,is_demo) VALUES(?,?,?,?,TRUE)",
    [d, s.id, "Test only", "Pune"],
  );
  doctorId = r.insertId;
  r = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 2 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 49 HOUR))",
    [doctorId],
  );
  slotId = r.insertId;
});
after(async () => {
  await pool.end();
});
test("auth: no self-escalation, origin gate, protected session", async () => {
  let r = await request(app)
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({
      displayName: "Test",
      email: uid + "@example.invalid",
      password: pw,
      role: "super_admin",
    });
  assert.equal(r.status, 400);
  r = await request(app)
    .post("/api/v1/auth/login")
    .set("Origin", "https://other.invalid")
    .send({ email: uid + "-a@demo.invalid", password: pw });
  assert.equal(r.status, 403);
  for (const [agent, suffix] of [
    [a, "a"],
    [b, "b"],
    [doc, "d"],
  ] as const) {
    r = await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email: uid + "-" + suffix + "@demo.invalid", password: pw });
    assert.equal(r.status, 200);
    assert.ok(r.headers["set-cookie"]);
    const me = await agent.get("/api/v1/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.data.email, uid + "-" + suffix + "@demo.invalid");
  }
  assert.equal((await request(app).get("/api/v1/appointments")).status, 401);
});
test("concurrent booking and cancellation isolate patient records", async () => {
  const body = {
    slotId,
    consultationType: "in_person",
    reason: "Synthetic integration test",
  };
  const result = await Promise.all([
    a.post("/api/v1/appointments").set("Origin", origin).send(body),
    b.post("/api/v1/appointments").set("Origin", origin).send(body),
  ]);
  assert.deepEqual(result.map((x) => x.status).sort(), [201, 409]);
  const winner = result[0].status === 201 ? a : b;
  const loser = winner === a ? b : a;
  const booking = result.find((x) => x.status === 201)!.body.data.id;
  let response = await loser
    .patch("/api/v1/appointments/" + booking + "/cancel")
    .set("Origin", origin)
    .send({});
  assert.equal(response.status, 404);
  response = await doc
    .patch("/api/v1/appointments/" + booking + "/status")
    .set("Origin", origin)
    .send({ status: "CONFIRMED" });
  assert.equal(response.status, 200);
  response = await winner.get("/api/v1/appointments");
  assert.equal(response.body.data[0].status, "CONFIRMED");
  response = await winner
    .patch("/api/v1/appointments/" + booking + "/cancel")
    .set("Origin", origin)
    .send({});
  assert.equal(response.status, 200);
  response = await loser
    .post("/api/v1/appointments")
    .set("Origin", origin)
    .send(body);
  assert.equal(response.status, 201);
});
test("same patient cannot hold overlapping slots with separate providers", async () => {
  const appointmentSql =
    "SELECT patient_id AS patientId FROM appointments WHERE active_slot=?";
  const [active] = await rows<{ patientId: number }>(pool, appointmentSql, [
    slotId,
  ]);
  assert.ok(active);
  const owner = Number(active.patientId) === p ? a : b;
  const h = await bcrypt.hash(pw, 10);
  const account = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,?,TRUE)",
    [uid + "-d2@demo.invalid", h, "Demo test doctor 2", "doctor"],
  );
  const [s] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties WHERE name=?",
    ["Integration test specialty"],
  );
  assert.ok(s);
  const other = await execute(
    pool,
    "INSERT INTO doctors(user_id,specialty_id,bio,city,is_demo) VALUES(?,?,?,?,TRUE)",
    [account.insertId, s.id, "Test only", "Pune"],
  );
  const slot = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) SELECT ?,starts_at,ends_at FROM appointment_slots WHERE id=?",
    [other.insertId, slotId],
  );
  const r = await owner
    .post("/api/v1/appointments")
    .set("Origin", origin)
    .send({
      slotId: slot.insertId,
      consultationType: "in_person",
      reason: "Attempt overlap",
    });
  assert.equal(r.status, 409);
});
test("unverified non-demo provider cannot list sensitive appointments", async () => {
  const h = await bcrypt.hash(pw, 10);
  const account = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,?,FALSE)",
    [uid + "-unverified@example.test", h, "Unverified test fixture", "doctor"],
  );
  const [s] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties WHERE name=?",
    ["Integration test specialty"],
  );
  assert.ok(s);
  const other = await execute(
    pool,
    "INSERT INTO doctors(user_id,specialty_id,bio,city,is_demo,verified) VALUES(?,?,?,?,FALSE,FALSE)",
    [account.insertId, s.id, "Synthetic test fixture", "Pune"],
  );
  const slot = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) SELECT ?,starts_at,ends_at FROM appointment_slots WHERE id=?",
    [other.insertId, slotId],
  );
  await execute(
    pool,
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason) VALUES(?,?, 'in_person', 'Synthetic confidential fixture')",
    [p, slot.insertId],
  );
  const unverified = request.agent(app);
  assert.equal(
    (
      await unverified
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: uid + "-unverified@example.test", password: pw })
    ).status,
    200,
  );
  const r = await unverified.get("/api/v1/appointments");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.length, 0);
});
test("patient record access and consent revocation", async () => {
  let r = await a.post("/api/v1/medical-records").set("Origin", origin).send({
    title: "Test personal note",
    category: "patient_note",
    content: "Synthetic test data",
  });
  assert.equal(r.status, 201);
  r = await b.get("/api/v1/medical-records");
  assert.equal(r.body.data.length, 0);
  r = await doc.get("/api/v1/medical-records?patientId=" + p);
  assert.equal(r.status, 403);
  r = await a
    .post("/api/v1/consents")
    .set("Origin", origin)
    .send({
      doctorId,
      scope: "medical_records",
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
  assert.equal(r.status, 201);
  const consent = r.body.data.id;
  r = await doc.get("/api/v1/medical-records?patientId=" + p);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.length, 1);
  r = await a
    .patch("/api/v1/consents/" + consent + "/revoke")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await doc.get("/api/v1/medical-records?patientId=" + p);
  assert.equal(r.status, 403);
});
test("measurement units validated, account ownership enforced", async () => {
  let r = await a.post("/api/v1/health-tracking").set("Origin", origin).send({
    metric: "weight",
    value: 65,
    unit: "lb",
    measuredAt: new Date().toISOString(),
  });
  assert.equal(r.status, 400);
  for (const value of [null, false, "", 200]) {
    r = await a.post("/api/v1/health-tracking").set("Origin", origin).send({
      metric: "oxygen_saturation",
      value,
      unit: "%",
      measuredAt: new Date().toISOString(),
    });
    assert.equal(r.status, 400);
  }
  r = await a.post("/api/v1/health-tracking").set("Origin", origin).send({
    metric: "weight",
    value: 65,
    unit: "kg",
    measuredAt: new Date().toISOString(),
  });
  assert.equal(r.status, 201);
  r = await a.get("/api/v1/health-tracking");
  assert.equal(r.body.data.length, 1);
  r = await b.get("/api/v1/health-tracking");
  assert.equal(r.body.data.length, 0);
});
test("demo pharmacy request is catalog restricted and reviewer scoped", async () => {
  const list = await request(app).get("/api/v1/pharmacies");
  assert.equal(list.status, 200);
  const pharmacy = list.body.data.find(
    (x: any) => x.isDemo && x.name === "Demo Learning Pharmacy",
  );
  assert.ok(pharmacy);
  const medicines = (
    await request(app).get("/api/v1/medicines?pharmacyId=" + pharmacy.id)
  ).body.data;
  const allowed = medicines.find((x: any) => !x.prescriptionRequired);
  const restricted = medicines.find((x: any) => x.prescriptionRequired);
  assert.ok(allowed && restricted);
  let r = await a
    .post("/api/v1/orders")
    .set("Origin", origin)
    .send({ pharmacyId: pharmacy.id, medicineId: restricted.id, quantity: 1 });
  assert.equal(r.status, 403);
  r = await a
    .post("/api/v1/orders")
    .set("Origin", origin)
    .send({ pharmacyId: pharmacy.id, medicineId: allowed.id, quantity: 1 });
  assert.equal(r.status, 201);
  const reqId = r.body.data.id;
  r = await b
    .patch("/api/v1/orders/" + reqId + "/status")
    .set("Origin", origin)
    .send({ status: "CANCELLED" });
  assert.equal(r.status, 404);
  r = await b.get("/api/v1/orders");
  assert.ok(!r.body.data.some((x: any) => x.id === reqId));
  r = await doc
    .patch("/api/v1/orders/" + reqId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 403);
  const pharmacist = request.agent(app);
  r = await pharmacist.post("/api/v1/auth/login").set("Origin", origin).send({
    email: "pharmacist@demo.invalid",
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.status, 200);
  r = await pharmacist.get("/api/v1/orders");
  assert.ok(r.body.data.some((x: any) => x.id === reqId));
  const h = await bcrypt.hash(pw, 10);
  await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,?,TRUE)",
    [
      uid + "-outscope@demo.invalid",
      h,
      "Out of scope test reviewer",
      "pharmacist",
    ],
  );
  const outsider = request.agent(app);
  assert.equal(
    (
      await outsider
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: uid + "-outscope@demo.invalid", password: pw })
    ).status,
    200,
  );
  r = await outsider
    .patch("/api/v1/orders/" + reqId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 404);
  r = await pharmacist
    .patch("/api/v1/orders/" + reqId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 200);
  r = await a
    .patch("/api/v1/orders/" + reqId + "/status")
    .set("Origin", origin)
    .send({ status: "CANCELLED" });
  assert.equal(r.status, 409);
});
test("lab request respects catalog, date, ownership and scoped reviewer", async () => {
  const lab = (await request(app).get("/api/v1/laboratories")).body.data.find(
    (x: any) => x.name === "Demo Testing Laboratory",
  );
  assert.ok(lab);
  const labTest = (await request(app).get("/api/v1/lab-tests?labId=" + lab.id))
    .body.data[0];
  assert.ok(labTest);
  let r = await a
    .post("/api/v1/lab-bookings")
    .set("Origin", origin)
    .send({ labId: lab.id, testId: labTest.id, requestedDate: "2000-01-01" });
  assert.equal(r.status, 400);
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  r = await a
    .post("/api/v1/lab-bookings")
    .set("Origin", origin)
    .send({ labId: lab.id, testId: labTest.id, requestedDate: date });
  assert.equal(r.status, 201);
  const reqId = r.body.data.id;
  r = await b.get("/api/v1/lab-bookings");
  assert.ok(!r.body.data.some((x: any) => x.id === reqId));
  const reviewer = request.agent(app);
  r = await reviewer.post("/api/v1/auth/login").set("Origin", origin).send({
    email: "lab_technician@demo.invalid",
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.status, 200);
  r = await reviewer
    .patch("/api/v1/lab-bookings/" + reqId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 200);
});
test("insurance inquiry rejects non-demo references; onboarding never grants privileges", async () => {
  let r = await a.post("/api/v1/insurance").set("Origin", origin).send({
    providerName: "Demo Assurance",
    policyReference: "real-policy-number",
    description: "Synthetic example",
  });
  assert.equal(r.status, 400);
  r = await a.post("/api/v1/insurance").set("Origin", origin).send({
    providerName: "Demo Assurance",
    policyReference: "DEMO-TEST",
    description: "Synthetic example",
  });
  assert.equal(r.status, 201);
  const policyId = r.body.data.id;
  r = await a.post("/api/v1/insurance").set("Origin", origin).send({
    providerName: "Unknown synthetic insurer",
    policyReference: "DEMO-NO",
    description: "Synthetic example",
  });
  assert.equal(r.status, 400);
  const duplicateName = "Demo duplicate test insurer " + uid;
  await execute(
    pool,
    "INSERT INTO organizations(name,type,city,verified,is_demo) VALUES(?,'insurer','Pune',FALSE,TRUE)",
    [duplicateName],
  );
  const duplicate = await execute(
    pool,
    "INSERT INTO organizations(name,type,city,verified,is_demo) VALUES(?,'insurer','Pune',FALSE,TRUE)",
    [duplicateName],
  );
  r = await a.post("/api/v1/insurance").set("Origin", origin).send({
    providerName: duplicateName,
    policyReference: "DEMO-AMBIGUOUS",
    description: "Synthetic example",
  });
  assert.equal(r.status, 400);
  const explicit = await a
    .post("/api/v1/insurance")
    .set("Origin", origin)
    .send({
      insurerId: duplicate.insertId,
      providerName: duplicateName,
      policyReference: "DEMO-SCOPED",
      description: "Synthetic example",
    });
  assert.equal(explicit.status, 201);

  const insurer = request.agent(app);
  r = await insurer.post("/api/v1/auth/login").set("Origin", origin).send({
    email: "insurance_manager@demo.invalid",
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.status, 200);
  r = await insurer
    .patch("/api/v1/insurance/" + policyId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 200);
  r = await insurer
    .patch("/api/v1/insurance/" + explicit.body.data.id + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 404);
  r = await a
    .post("/api/v1/organizations/applications")
    .set("Origin", origin)
    .send({
      name: "Demo Test Hospital",
      type: "hospital",
      city: "Pune",
      requestedRole: "pharmacist",
      documentsNote: "Synthetic metadata only",
    });
  assert.equal(r.status, 400);
  r = await a
    .post("/api/v1/organizations/applications")
    .set("Origin", origin)
    .send({
      name: "Demo Test Hospital",
      type: "hospital",
      city: "Pune",
      requestedRole: "doctor",
      documentsNote: "Synthetic metadata only",
    });
  assert.equal(r.status, 201);
  const applicationId = r.body.data.id;
  r = await b.get("/api/v1/organizations/applications");
  assert.ok(!r.body.data.some((x: any) => x.id === applicationId));
  r = await a
    .patch("/api/v1/organizations/applications/" + applicationId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 403);
  const admin = request.agent(app);
  r = await admin.post("/api/v1/auth/login").set("Origin", origin).send({
    email: "super_admin@demo.invalid",
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.status, 200);
  r = await admin
    .patch("/api/v1/organizations/applications/" + applicationId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 200);
  r = await a.get("/api/v1/auth/me");
  assert.equal(r.body.data.role, "patient");
  r = await a.get("/api/v1/workspace");
  assert.equal(r.body.data.role, "patient");
  assert.ok(
    r.body.data.counts.some(
      (x: any) => x.label === "Demo service requests" && x.value >= 3,
    ),
  );
});
test("non-demo accounts cannot create synthetic service requests", async () => {
  const nonDemo = request.agent(app);
  const r = await nonDemo
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({
      displayName: "Synthetic normal registration test",
      email: uid + "-normal@example.test",
      password: pw,
    });
  assert.equal(r.status, 201);
  const result = await nonDemo
    .post("/api/v1/insurance")
    .set("Origin", origin)
    .send({
      providerName: "Demo Assurance",
      policyReference: "DEMO-TEST",
      description: "Test",
    });
  assert.equal(result.status, 403);
});
test("refresh rotates, logout invalidates current session", async () => {
  let r = await a.post("/api/v1/auth/refresh").set("Origin", origin).send({});
  assert.equal(r.status, 200);
  r = await a.get("/api/v1/auth/me");
  assert.equal(r.status, 200);
  r = await a.post("/api/v1/auth/logout").set("Origin", origin).send({});
  assert.equal(r.status, 200);
  assert.equal((await a.get("/api/v1/auth/me")).status, 401);
});
