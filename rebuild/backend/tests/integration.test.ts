import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { pool, execute, rows } from "../src/db/database.js";
import { config } from "../src/config/config.js";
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
  const receipt = await nonDemo.get("/api/v1/notifications");
  assert.equal(receipt.status, 200);
  const registrations = receipt.body.data.filter(
    (item: { title: string }) =>
      item.title === "Account registration completed",
  );
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].readAt, null);
  const foreign = await a.get("/api/v1/notifications");
  assert.ok(
    !foreign.body.data.some(
      (item: { id: number }) => item.id === registrations[0].id,
    ),
  );
  assert.equal(
    (
      await a
        .patch("/api/v1/notifications/" + registrations[0].id + "/read")
        .set("Origin", origin)
    ).status,
    404,
  );
  const retry = await nonDemo
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({
      displayName: "Synthetic normal registration test",
      email: uid + "-normal@example.test",
      password: pw,
    });
  assert.equal(retry.status, 409);
  assert.equal(
    (await nonDemo.get("/api/v1/notifications")).body.data.filter(
      (item: { title: string }) =>
        item.title === "Account registration completed",
    ).length,
    1,
  );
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
test("self-managed patient display name and phone format are owner scoped", async () => {
  const patient = request.agent(app);
  const created = await patient
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({
      displayName: "Profile fixture before",
      email: uid + "-profile-edit@example.test",
      password: pw,
    });
  assert.equal(created.status, 201);
  const root = "/api/v1/patients/profile";
  const initial = await patient.get(root);
  assert.equal(initial.body.data.displayName, "Profile fixture before");
  const other = await a.get(root);
  const payload = {
    displayName: "Profile fixture after",
    phone: "+91 98765 43210",
    city: "Pune",
    preferredLanguage: "en",
  };
  const updated = await patient.patch(root).set("Origin", origin).send(payload);
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.data, payload);
  assert.deepEqual((await patient.get(root)).body.data, payload);
  assert.equal(
    (await patient.get("/api/v1/auth/me")).body.data.displayName,
    payload.displayName,
  );
  assert.deepEqual((await a.get(root)).body.data, other.body.data);
  for (const change of [
    { phone: "-------" },
    { phone: "1234567890123456" },
    { displayName: "A" },
    { displayName: "A\nB" },
    { userId: 1 },
  ]) {
    assert.equal(
      (
        await patient
          .patch(root)
          .set("Origin", origin)
          .send({ ...payload, ...change })
      ).status,
      400,
    );
  }
  assert.equal(
    (await doc.patch(root).set("Origin", origin).send(payload)).status,
    403,
  );
  const { displayName: _, ...oldClient } = payload;
  void _;
  const compatible = await patient
    .patch(root)
    .set("Origin", origin)
    .send({ ...oldClient, phone: null });
  assert.equal(compatible.status, 200);
  assert.equal(compatible.body.data.displayName, payload.displayName);
  assert.equal(compatible.body.data.phone, null);
});
test("same-provider reschedule preserves old slot on failure, records success", async () => {
  const [existing] = await rows<{
    id: number;
    patientId: number;
    slotId: number;
  }>(
    pool,
    "SELECT id,patient_id AS patientId,slot_id AS slotId FROM appointments WHERE active_slot=?",
    [slotId],
  );
  assert.ok(existing);
  const owner = Number(existing.patientId) === p ? a : b,
    other = owner === a ? b : a;
  const next = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 241 HOUR))",
    [doctorId],
  );
  let r = await other
    .patch("/api/v1/appointments/" + existing.id + "/reschedule")
    .set("Origin", origin)
    .send({ slotId: next.insertId });
  assert.equal(r.status, 404);
  r = await owner
    .patch("/api/v1/appointments/" + existing.id + "/reschedule")
    .set("Origin", origin)
    .send({ slotId: 9999999 });
  assert.equal(r.status, 404);
  let [actual] = await rows<{ slotId: number }>(
    pool,
    "SELECT slot_id AS slotId FROM appointments WHERE id=?",
    [existing.id],
  );
  assert.equal(Number(actual?.slotId), Number(existing.slotId));
  r = await owner
    .patch("/api/v1/appointments/" + existing.id + "/reschedule")
    .set("Origin", origin)
    .send({ slotId: next.insertId });
  assert.equal(r.status, 200);
  [actual] = await rows<{ slotId: number }>(
    pool,
    "SELECT slot_id AS slotId FROM appointments WHERE id=?",
    [existing.id],
  );
  assert.equal(Number(actual?.slotId), next.insertId);
  assert.equal(
    (
      await rows(
        pool,
        "SELECT id FROM appointment_reschedules WHERE appointment_id=? AND previous_slot_id=? AND new_slot_id=?",
        [existing.id, existing.slotId, next.insertId],
      )
    ).length,
    1,
  );
});
test("family and passport ownership, public bearer privacy and revocation", async () => {
  const profile = {
    name: "Demo test family member",
    relationship: "sibling",
    ageBand: "adult",
  };
  let r = await a.post("/api/v1/family").set("Origin", origin).send(profile);
  assert.equal(r.status, 201);
  const familyId = r.body.data.id;
  r = await b.get("/api/v1/family");
  assert.ok(!r.body.data.some((x: any) => x.id === familyId));
  r = await b
    .patch("/api/v1/family/" + familyId)
    .set("Origin", origin)
    .send(profile);
  assert.equal(r.status, 404);
  r = await a
    .patch("/api/v1/family/" + familyId)
    .set("Origin", origin)
    .send({ ...profile, name: "Demo updated profile" });
  assert.equal(r.status, 200);
  r = await a
    .post("/api/v1/health-passport")
    .set("Origin", origin)
    .send({ label: "Demo private share", expiresMinutes: 10 });
  assert.equal(r.status, 201);
  const shareId = r.body.data.id,
    token = r.body.data.token;
  assert.equal(token.length, 43);
  r = await a.get("/api/v1/health-passport");
  assert.ok(!JSON.stringify(r.body.data).includes(token));
  assert.ok(!JSON.stringify(r.body.data).includes("tokenHash"));
  r = await b
    .patch("/api/v1/health-passport/" + shareId + "/revoke")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 404);
  r = await request(app).get("/api/v1/health-passport/share");
  assert.equal(r.status, 404);
  r = await request(app)
    .get("/api/v1/health-passport/share")
    .set("Authorization", "Bearer " + token);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body.data).sort(), [
    "expiresAt",
    "label",
    "notice",
  ]);
  assert.equal(r.headers["cache-control"], "no-store");
  r = await a
    .patch("/api/v1/health-passport/" + shareId + "/revoke")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await request(app)
    .get("/api/v1/health-passport/share")
    .set("Authorization", "Bearer " + token);
  assert.equal(r.status, 404);
  r = await b
    .delete("/api/v1/family/" + familyId)
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 404);
  r = await a
    .delete("/api/v1/family/" + familyId)
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
});
test("concurrent synthetic hospital reservations preserve unique active bed", async () => {
  const hospital = (await request(app).get("/api/v1/hospitals")).body.data.find(
    (x: any) => x.name === "Demo City Hospital",
  );
  assert.ok(hospital);
  const bed = (
    await request(app).get("/api/v1/hospital-beds?hospitalId=" + hospital.id)
  ).body.data.find((x: any) => x.status === "AVAILABLE");
  assert.ok(bed);
  const body = {
    hospitalId: hospital.id,
    bedId: bed.id,
    requestedDate: new Date(Date.now() + 2 * 86400000)
      .toISOString()
      .slice(0, 10),
    notes: "Synthetic coordination only",
  };
  let r = await a
    .post("/api/v1/hospital-intake")
    .set("Origin", origin)
    .send(body);
  assert.equal(r.status, 201);
  const aId = r.body.data.id;
  r = await b.post("/api/v1/hospital-intake").set("Origin", origin).send(body);
  assert.equal(r.status, 201);
  const bId = r.body.data.id;
  r = await b
    .patch("/api/v1/hospital-intake/" + aId + "/status")
    .set("Origin", origin)
    .send({ status: "CANCELLED" });
  assert.equal(r.status, 404);
  const admin = request.agent(app);
  r = await admin.post("/api/v1/auth/login").set("Origin", origin).send({
    email: "hospital_admin@demo.invalid",
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.status, 200);
  const results = await Promise.all(
    [aId, bId].map((x) =>
      admin
        .patch("/api/v1/hospital-intake/" + x + "/status")
        .set("Origin", origin)
        .send({ status: "RESERVED" }),
    ),
  );
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const winner = results[0].status === 200 ? aId : bId,
    loser = winner === aId ? bId : aId;
  r = await admin
    .patch("/api/v1/hospital-intake/" + winner + "/status")
    .set("Origin", origin)
    .send({ status: "RELEASED" });
  assert.equal(r.status, 200);
  r = await admin
    .patch("/api/v1/hospital-intake/" + loser + "/status")
    .set("Origin", origin)
    .send({ status: "RESERVED" });
  assert.equal(r.status, 200);
  assert.equal(
    (
      await rows(
        pool,
        "SELECT id FROM hospital_intake_requests WHERE reserved_bed=?",
        [bed.id],
      )
    ).length,
    1,
  );
});
test("self export is account-scoped and excludes credentials, deactivation revokes sessions and passports", async () => {
  let r = await a.get("/api/v1/users/me/export");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.account.id, p);
  assert.ok(
    r.body.data.medicalNotes.some((x: any) => x.title === "Test personal note"),
  );
  assert.ok(!JSON.stringify(r.body.data).includes("token_hash"));
  assert.ok(!JSON.stringify(r.body.data).includes("password_hash"));
  r = await b.get("/api/v1/users/me/export");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.account.id, p2);
  assert.ok(
    !r.body.data.medicalNotes.some(
      (x: any) => x.title === "Test personal note",
    ),
  );
  r = await a
    .post("/api/v1/users/me/deactivate")
    .set("Origin", origin)
    .send({ password: pw, confirm: "DEACTIVATE" });
  assert.equal(r.status, 409);
  const h = await bcrypt.hash(pw, 10),
    email = uid + "-deactivate@demo.invalid";
  await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,?,TRUE)",
    [email, h, "Synthetic temporary deactivation fixture", "patient"],
  );
  const one = request.agent(app),
    two = request.agent(app);
  for (const agent of [one, two])
    assert.equal(
      (
        await agent
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  let note = await one
    .post("/api/v1/medical-records")
    .set("Origin", origin)
    .send({
      title: "Demo deactivation privacy note",
      category: "patient_note",
      content: "Synthetic privacy regression",
    });
  assert.equal(note.status, 201);
  let grant = await one
    .post("/api/v1/consents")
    .set("Origin", origin)
    .send({
      doctorId,
      scope: "medical_records",
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
  assert.equal(grant.status, 201);
  const temporaryId = (await one.get("/api/v1/auth/me")).body.data.id;
  assert.equal(
    (await doc.get("/api/v1/medical-records?patientId=" + temporaryId)).status,
    200,
  );
  const pass = await one
    .post("/api/v1/health-passport")
    .set("Origin", origin)
    .send({ label: "Demo temporary passport", expiresMinutes: 10 });
  assert.equal(pass.status, 201);
  r = await one
    .post("/api/v1/users/me/deactivate")
    .set("Origin", origin)
    .send({ password: "wrong", confirm: "DEACTIVATE" });
  assert.equal(r.status, 401);
  r = await one
    .post("/api/v1/users/me/deactivate")
    .set("Origin", origin)
    .send({ password: pw, confirm: "DEACTIVATE" });
  assert.equal(r.status, 200);
  assert.equal((await two.get("/api/v1/auth/me")).status, 401);
  assert.equal(
    (await doc.get("/api/v1/medical-records?patientId=" + temporaryId)).status,
    403,
  );
  assert.equal(
    (
      await rows(
        pool,
        "SELECT id FROM consent_records WHERE id=? AND revoked_at IS NOT NULL",
        [grant.body.data.id],
      )
    ).length,
    1,
  );
  assert.equal(
    (await two.post("/api/v1/auth/refresh").set("Origin", origin).send({}))
      .status,
    401,
  );
  assert.equal(
    (
      await request(app)
        .get("/api/v1/health-passport/share")
        .set("Authorization", "Bearer " + pass.body.data.token)
    ).status,
    404,
  );
});
test("inactive patient gate blocks a request racing deactivation", async () => {
  const h = await bcrypt.hash(pw, 10),
    email = uid + "-racing@demo.invalid";
  const made = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,?,TRUE)",
    [email, h, "Synthetic race fixture", "patient"],
  );
  const client = request.agent(app);
  assert.equal(
    (
      await client
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  const pharmacy = (
    await request(app).get("/api/v1/pharmacies")
  ).body.data.find((x: any) => x.name === "Demo Learning Pharmacy");
  const item = (
    await request(app).get("/api/v1/medicines?pharmacyId=" + pharmacy.id)
  ).body.data.find((x: any) => !x.prescriptionRequired);
  const tx = await pool.getConnection();
  let pending: Promise<any> | undefined;
  try {
    await tx.beginTransaction();
    await execute(tx, "UPDATE users SET is_active=FALSE WHERE id=?", [
      made.insertId,
    ]);
    pending = client
      .post("/api/v1/orders")
      .set("Origin", origin)
      .send({ pharmacyId: pharmacy.id, medicineId: item.id, quantity: 1 })
      .then((x) => x);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  } finally {
    tx.release();
  }
  const denied = await pending!;
  assert.ok([401, 403].includes(denied.status));
  assert.equal(
    (
      await rows(pool, "SELECT id FROM pharmacy_requests WHERE patient_id=?", [
        made.insertId,
      ])
    ).length,
    0,
  );
});
test("scoped demo appointment conversation and draft sharing enforce participants and stage", async () => {
  const [active] = await rows<{ id: number; patientId: number }>(
    pool,
    "SELECT a.id,a.patient_id AS patientId FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id WHERE sl.doctor_id=? AND a.status='PENDING' ORDER BY a.id DESC LIMIT 1",
    [doctorId],
  );
  assert.ok(active);
  const owner = Number(active.patientId) === p ? a : b,
    other = owner === a ? b : a;
  const aid = active.id;
  let r = await owner
    .post("/api/v1/appointment-messages/" + aid)
    .set("Origin", origin)
    .send({ message: "Demo coordination message" });
  assert.equal(r.status, 201);
  r = await other.get("/api/v1/appointment-messages/" + aid);
  assert.equal(r.status, 404);
  r = await doc.get("/api/v1/appointment-messages/" + aid);
  assert.equal(r.status, 200);
  assert.ok(
    r.body.data.some((x: any) => x.body === "Demo coordination message"),
  );
  r = await doc
    .post("/api/v1/appointment-messages/" + aid)
    .set("Origin", origin)
    .send({ message: "Demo provider reply" });
  assert.equal(r.status, 201);
  const simultaneous = await Promise.all(
    [owner, doc].map((actor, index) =>
      actor
        .post("/api/v1/appointment-messages/" + aid)
        .set("Origin", origin)
        .send({ message: "Demo concurrent message " + index }),
    ),
  );
  assert.deepEqual(
    simultaneous.map((x) => x.status),
    [201, 201],
  );
  r = await doc
    .post("/api/v1/consultation-notes/" + aid)
    .set("Origin", origin)
    .send({
      title: "Demo consultation draft",
      summary: "Fictional educational text",
    });
  assert.equal(r.status, 409);
  for (const status of ["CONFIRMED", "CHECKED_IN", "IN_PROGRESS"]) {
    r = await doc
      .patch("/api/v1/appointments/" + aid + "/status")
      .set("Origin", origin)
      .send({ status });
    assert.equal(r.status, 200);
  }
  r = await doc
    .post("/api/v1/consultation-notes/" + aid)
    .set("Origin", origin)
    .send({
      title: "Demo consultation draft",
      summary: "Fictional educational text",
    });
  assert.equal(r.status, 201);
  const noteId = r.body.data.id;
  r = await owner.get("/api/v1/consultation-notes/" + aid);
  assert.equal(r.body.data.length, 0);
  r = await other.get("/api/v1/consultation-notes/" + aid);
  assert.equal(r.status, 404);
  r = await doc
    .patch("/api/v1/consultation-notes/" + aid + "/" + noteId + "/share")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await owner.get("/api/v1/consultation-notes/" + aid);
  assert.equal(r.body.data[0].status, "SHARED");
  r = await doc
    .post("/api/v1/prescription-drafts/" + aid)
    .set("Origin", origin)
    .send({
      label: "Demo draft metadata",
      demoItem: "Actual medicine name",
      instructions: "Demo educational exercise",
    });
  assert.equal(r.status, 400);
  r = await doc
    .post("/api/v1/prescription-drafts/" + aid)
    .set("Origin", origin)
    .send({
      label: "Demo draft metadata",
      demoItem: "Demo fictional item",
      instructions: "Demo educational exercise",
    });
  assert.equal(r.status, 201);
  const draftId = r.body.data.id;
  r = await owner.get("/api/v1/prescription-drafts/" + aid);
  assert.equal(r.body.data.length, 0);
  r = await doc
    .patch("/api/v1/prescription-drafts/" + aid + "/" + draftId + "/share")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await owner.get("/api/v1/prescription-drafts/" + aid);
  assert.equal(r.body.data[0].status, "SHARED");
  r = await other.get("/api/v1/prescription-drafts/" + aid);
  assert.equal(r.status, 404);
});
test("demo laboratory draft metadata scoped to assigned reviewer and owning patient", async () => {
  const [lab] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM lab_requests WHERE patient_id=? AND status='REVIEWED' ORDER BY id LIMIT 1",
    [p],
  );
  assert.ok(lab);
  const reviewer = request.agent(app);
  assert.equal(
    (
      await reviewer.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "lab_technician@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  let r = await reviewer
    .post("/api/v1/lab-bookings/" + lab.id + "/report")
    .set("Origin", origin)
    .send({
      title: "Demo lab metadata",
      summary: "Synthetic workflow description, no result",
    });
  assert.equal(r.status, 201);
  const reportId = r.body.data.id;
  const [scope] = await rows<{ labId: number }>(
    pool,
    "SELECT lab_id AS labId FROM lab_requests WHERE id=?",
    [lab.id],
  );
  assert.ok(scope);
  const otherEmail = uid + "-otherlab@demo.invalid",
    hash = await bcrypt.hash(pw, 10);
  const otherUser = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,?,TRUE)",
    [
      otherEmail,
      hash,
      "Synthetic second scoped lab reviewer",
      "lab_technician",
    ],
  );
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [scope.labId, otherUser.insertId],
  );
  const other = request.agent(app);
  assert.equal(
    (
      await other
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: otherEmail, password: pw })
    ).status,
    200,
  );
  const privateDraft = await other.get(
    "/api/v1/lab-bookings/" + lab.id + "/report",
  );
  assert.equal(privateDraft.status, 200);
  assert.ok(!privateDraft.body.data.some((x: any) => x.id === reportId));
  assert.equal(
    (
      await other
        .patch(
          "/api/v1/lab-bookings/" + lab.id + "/report/" + reportId + "/share",
        )
        .set("Origin", origin)
        .send({})
    ).status,
    404,
  );

  r = await a.get("/api/v1/lab-bookings/" + lab.id + "/report");
  assert.equal(r.body.data.length, 0);
  r = await b.get("/api/v1/lab-bookings/" + lab.id + "/report");
  assert.equal(r.status, 404);
  r = await reviewer
    .patch("/api/v1/lab-bookings/" + lab.id + "/report/" + reportId + "/share")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await a.get("/api/v1/lab-bookings/" + lab.id + "/report");
  assert.equal(r.body.data[0].status, "SHARED");
});
test("opted-in synthetic support ticket conversations and access revocation", async () => {
  let r = await a.post("/api/v1/support").set("Origin", origin).send({
    subject: "Demo private ticket",
    message: "Synthetic private metadata",
  });
  assert.equal(r.status, 201);
  const privateId = r.body.data.id;
  r = await a.post("/api/v1/support").set("Origin", origin).send({
    subject: "Demo shared ticket",
    message: "Synthetic shared metadata",
    shareWithSupport: true,
  });
  assert.equal(r.status, 201);
  const sharedId = r.body.data.id;
  const agent = request.agent(app);
  assert.equal(
    (
      await agent.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "support_executive@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  r = await agent.get("/api/v1/support/demo-queue");
  assert.ok(r.body.data.some((x: any) => x.id === sharedId));
  assert.ok(!r.body.data.some((x: any) => x.id === privateId));
  r = await agent.get("/api/v1/support/" + privateId + "/messages");
  assert.equal(r.status, 404);
  r = await b.get("/api/v1/support/" + sharedId + "/messages");
  assert.equal(r.status, 404);
  r = await a
    .post("/api/v1/support/" + sharedId + "/messages")
    .set("Origin", origin)
    .send({ message: "Demo owner follow-up" });
  assert.equal(r.status, 201);
  r = await agent
    .patch("/api/v1/support/" + sharedId + "/status")
    .set("Origin", origin)
    .send({ status: "IN_PROGRESS" });
  assert.equal(r.status, 200);
  r = await agent
    .post("/api/v1/support/" + sharedId + "/messages")
    .set("Origin", origin)
    .send({ message: "Demo support response" });
  assert.equal(r.status, 201);
  r = await a.get("/api/v1/support/" + sharedId + "/messages");
  assert.equal(r.body.data.length, 2);
  r = await a
    .patch("/api/v1/support/" + sharedId + "/revoke-share")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await agent.get("/api/v1/support/" + sharedId + "/messages");
  assert.equal(r.status, 404);
  r = await a.get("/api/v1/support/" + sharedId + "/messages");
  assert.equal(r.body.data.length, 2);
});
test("record attachments are bounded synthetic text, integrity verified and owner only", async () => {
  const [note] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM medical_records WHERE patient_id=? AND title=? LIMIT 1",
    [p, "Test personal note"],
  );
  assert.ok(note);
  let r = await a
    .post("/api/v1/medical-records/" + note.id + "/attachments")
    .set("Origin", origin)
    .send({ fileName: "../Demo-example.txt", content: "Synthetic text" });
  assert.equal(r.status, 400);
  r = await a
    .post("/api/v1/medical-records/" + note.id + "/attachments")
    .set("Origin", origin)
    .send({ fileName: "Demo-test.txt", content: "Synthetic test attachment" });
  assert.equal(r.status, 201);
  const attachmentId = r.body.data.id;
  r = await b.get("/api/v1/medical-records/" + note.id + "/attachments");
  assert.equal(r.status, 404);
  r = await a.get("/api/v1/medical-records/" + note.id + "/attachments");
  assert.equal(r.body.data[0].fileName, "Demo-test.txt");
  assert.equal(r.body.data[0].sha256.length, 64);
  assert.ok(!("content" in r.body.data[0]));
  r = await b.get(
    "/api/v1/medical-records/" +
      note.id +
      "/attachments/" +
      attachmentId +
      "/download",
  );
  assert.equal(r.status, 404);
  r = await a.get(
    "/api/v1/medical-records/" +
      note.id +
      "/attachments/" +
      attachmentId +
      "/download",
  );
  assert.equal(r.status, 200);
  assert.equal(r.text, "Synthetic test attachment");
  assert.match(
    r.headers["content-disposition"],
    /attachment; filename="Demo-test.txt"/,
  );
});
test("demo platform-help CMS draft moderation and public visibility", async () => {
  const bdy = {
    title: "Demo account help " + uid,
    summary: "Synthetic platform guidance",
    body: "Use the demo workspace to practice opening account settings. Do not enter real medical information.",
    category: "account",
  };
  let r = await a
    .post("/api/v1/admin/articles")
    .set("Origin", origin)
    .send(bdy);
  assert.equal(r.status, 403);
  const admin = request.agent(app);
  assert.equal(
    (
      await admin.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "super_admin@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  r = await admin
    .post("/api/v1/admin/articles")
    .set("Origin", origin)
    .send(bdy);
  assert.equal(r.status, 201);
  const articleId = r.body.data.id;
  assert.equal(
    (await request(app).get("/api/v1/articles/" + articleId)).status,
    404,
  );
  r = await admin
    .patch("/api/v1/admin/articles/" + articleId)
    .set("Origin", origin)
    .send({ ...bdy, summary: "Updated synthetic platform help" });
  assert.equal(r.status, 200);
  const drafts = await admin.get("/api/v1/admin/articles");
  const expectedContentHash = drafts.body.data.find(
    (row: any) => row.id === articleId,
  ).contentHash;
  r = await admin
    .patch("/api/v1/admin/articles/" + articleId + "/status")
    .set("Origin", origin)
    .send({ status: "PUBLISHED", expectedContentHash });
  assert.equal(r.status, 200);
  r = await request(app).get("/api/v1/articles/" + articleId);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.summary, "Updated synthetic platform help");
  assert.equal(Boolean(r.body.data.isDemo), true);
  r = await request(app).get("/api/v1/articles?category=account");
  assert.ok(r.body.data.some((x: any) => x.id === articleId));
  r = await admin
    .patch("/api/v1/admin/articles/" + articleId + "/status")
    .set("Origin", origin)
    .send({ status: "ARCHIVED" });
  assert.equal(r.status, 200);
  assert.equal(
    (await request(app).get("/api/v1/articles/" + articleId)).status,
    404,
  );
});
test("demo reviews require completed owned appointment, moderation and real aggregate", async () => {
  const [appt] = await rows<{ id: number; patientId: number }>(
    pool,
    "SELECT a.id,a.patient_id AS patientId FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id WHERE sl.doctor_id=? AND a.status='IN_PROGRESS' ORDER BY a.id DESC LIMIT 1",
    [doctorId],
  );
  assert.ok(appt);
  const owner = Number(appt.patientId) === p ? a : b,
    other = owner === a ? b : a;
  const payload = {
    appointmentId: appt.id,
    rating: 5,
    comment: "Demo workflow feedback, not a genuine patient experience.",
  };
  let r = await owner
    .post("/api/v1/reviews")
    .set("Origin", origin)
    .send(payload);
  assert.equal(r.status, 409);
  r = await doc
    .patch("/api/v1/appointments/" + appt.id + "/status")
    .set("Origin", origin)
    .send({ status: "COMPLETED" });
  assert.equal(r.status, 200);
  r = await other.post("/api/v1/reviews").set("Origin", origin).send(payload);
  assert.equal(r.status, 404);
  r = await owner.post("/api/v1/reviews").set("Origin", origin).send(payload);
  assert.equal(r.status, 201);
  const reviewId = r.body.data.id;
  r = await owner.post("/api/v1/reviews").set("Origin", origin).send(payload);
  assert.equal(r.status, 409);
  r = await request(app).get("/api/v1/reviews?doctorId=" + doctorId);
  assert.ok(!r.body.data.some((x: any) => x.id === reviewId));
  const admin = request.agent(app);
  assert.equal(
    (
      await admin.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "super_admin@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await owner
        .patch("/api/v1/admin/reviews/" + reviewId + "/status")
        .set("Origin", origin)
        .send({ status: "PUBLISHED" })
    ).status,
    403,
  );
  r = await admin
    .patch("/api/v1/admin/reviews/" + reviewId + "/status")
    .set("Origin", origin)
    .send({ status: "PUBLISHED" });
  assert.equal(r.status, 200);
  r = await request(app).get("/api/v1/reviews?doctorId=" + doctorId);
  const review = r.body.data.find((x: any) => x.id === reviewId);
  assert.ok(review);
  assert.ok(
    !("patientId" in review) &&
      !("patientName" in review) &&
      !("appointmentId" in review),
  );
  r = await request(app).get("/api/v1/reviews/summary?doctorId=" + doctorId);
  assert.deepEqual(r.body.data, { count: 1, average: 5 });
  r = await owner
    .patch("/api/v1/reviews/" + reviewId + "/withdraw")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  r = await request(app).get("/api/v1/reviews/summary?doctorId=" + doctorId);
  assert.deepEqual(r.body.data, { count: 0, average: null });
});
test("emergency training accepts fixed scenarios only and scoped educational review", async () => {
  const guide = await request(app).get("/api/v1/emergency/info");
  assert.equal(guide.body.data.number, "112");
  assert.match(guide.body.data.warning, /not an emergency dispatch service/i);
  const centers = (await request(app).get("/api/v1/emergency/training-centers"))
    .body.data;
  const center = centers.find((x: any) => x.name === "Demo Transit Agency");
  assert.ok(center);
  const bdy = {
    organizationId: center.id,
    scenario: "practice_navigation",
    trainingOnly: true,
  };
  let r = await a
    .post("/api/v1/emergency/exercises")
    .set("Origin", origin)
    .send({ ...bdy, location: "real address rejected" });
  assert.equal(r.status, 400);
  r = await a
    .post("/api/v1/emergency/exercises")
    .set("Origin", origin)
    .send({ ...bdy, trainingOnly: false });
  assert.equal(r.status, 400);
  r = await a
    .post("/api/v1/emergency/exercises")
    .set("Origin", origin)
    .send(bdy);
  assert.equal(r.status, 201);
  assert.match(r.body.message, /NO alert, response or dispatch/i);
  const exerciseId = r.body.data.id;
  r = await b.get("/api/v1/emergency/exercises");
  assert.ok(!r.body.data.some((x: any) => x.id === exerciseId));
  assert.equal(
    (
      await b
        .patch("/api/v1/emergency/exercises/" + exerciseId + "/status")
        .set("Origin", origin)
        .send({ status: "CANCELLED" })
    ).status,
    404,
  );
  assert.equal(
    (
      await a
        .patch("/api/v1/emergency/exercises/" + exerciseId + "/status")
        .set("Origin", origin)
        .send({ status: "REVIEWED" })
    ).status,
    403,
  );
  const trainer = request.agent(app);
  assert.equal(
    (
      await trainer.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "ambulance_operator@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  r = await trainer.get("/api/v1/emergency/exercises");
  assert.ok(r.body.data.some((x: any) => x.id === exerciseId));
  assert.ok(!("location" in r.body.data[0]));
  r = await trainer
    .patch("/api/v1/emergency/exercises/" + exerciseId + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(r.status, 200);
  assert.match(r.body.message, /NO alert, response or dispatch/i);
});
test("isolated test still enforces bounded request throttling", async () => {
  const limited = createApp({ general: 2, authentication: 2 });
  for (let i = 0; i < 2; i++) {
    assert.equal(
      (await request(limited).get("/api/v1/specialties")).status,
      200,
    );
  }
  const third = await request(limited).get("/api/v1/specialties");
  assert.equal(third.status, 429);
  assert.match(third.body.message, /Too many requests/);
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

test("account security: owner-only sessions, stable refresh identity, password change and logout-all", async () => {
  const x = request.agent(app),
    y = request.agent(app),
    zed = request.agent(app);
  const email = uid + "-security@example.com";
  const first = await x
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({ email, displayName: "Synthetic security test", password: pw });
  assert.equal(first.status, 201);
  const login = (agent: ReturnType<typeof request.agent>, pass: string) =>
    agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("User-Agent", "Mozilla/5.0 Chrome/100.0 privacy-test-extra")
      .send({ email, password: pass });
  const originalDevice = await login(y, pw);
  assert.equal(originalDevice.status, 200);
  const priorCredentials = (
    originalDevice.headers["set-cookie"] as unknown as string[]
  )
    .map((v) => v.split(";")[0])
    .join("; ");

  assert.equal((await login(zed, "wrong password")).status, 401);
  const list = (await x.get("/api/v1/auth/sessions")).body.data;
  assert.equal(list.length, 2);
  const current = list.find((s: any) => s.isCurrent),
    other = list.find((s: any) => !s.isCurrent);
  assert.ok(current && other);
  assert.equal(other.deviceLabel, "Chrome");
  assert.ok(!JSON.stringify(list).includes("privacy-test-extra"));
  assert.ok(!JSON.stringify(list).includes("refresh_hash"));
  assert.equal(
    (
      await x
        .patch("/api/v1/auth/sessions/" + current.id + "/revoke")
        .set("Origin", origin)
        .send({})
    ).status,
    400,
  );
  assert.equal(
    (
      await b
        .patch("/api/v1/auth/sessions/" + other.id + "/revoke")
        .set("Origin", origin)
        .send({})
    ).status,
    404,
  );
  assert.equal(
    (await y.post("/api/v1/auth/refresh").set("Origin", origin).send({}))
      .status,
    200,
  );
  assert.equal(
    (await request(app).get("/api/v1/auth/me").set("Cookie", priorCredentials))
      .status,
    401,
  );
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/refresh")
        .set("Origin", origin)
        .set("Cookie", priorCredentials)
        .send({})
    ).status,
    401,
  );
  assert.equal(
    (await y.get("/api/v1/auth/sessions")).body.data.find(
      (s: any) => s.isCurrent,
    ).id,
    other.id,
  );
  assert.equal(
    (
      await x
        .patch("/api/v1/auth/sessions/" + other.id + "/revoke")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal((await y.get("/api/v1/auth/me")).status, 401);
  assert.equal(
    (await y.post("/api/v1/auth/refresh").set("Origin", origin).send({}))
      .status,
    401,
  );
  assert.equal((await login(y, pw)).status, 200);
  assert.equal(
    (
      await x.post("/api/v1/auth/password/change").set("Origin", origin).send({
        currentPassword: "wrong",
        newPassword: "new-test-password-2027",
      })
    ).status,
    401,
  );
  assert.equal((await y.get("/api/v1/auth/me")).status, 200);
  assert.equal(
    (
      await x
        .post("/api/v1/auth/password/change")
        .set("Origin", origin)
        .send({ currentPassword: pw, newPassword: pw })
    ).status,
    400,
  );
  const replacement = "new-test-password-2027";
  assert.equal(
    (
      await x
        .post("/api/v1/auth/password/change")
        .set("Origin", origin)
        .send({ currentPassword: pw, newPassword: replacement })
    ).status,
    200,
  );
  assert.equal((await x.get("/api/v1/auth/me")).status, 401);
  assert.equal((await y.get("/api/v1/auth/me")).status, 401);
  assert.equal((await login(zed, pw)).status, 401);
  assert.equal((await login(x, replacement)).status, 200);
  assert.equal((await login(y, replacement)).status, 200);
  const history = (await x.get("/api/v1/auth/login-history")).body.data;
  for (const event of [
    "LOGIN_SUCCESS",
    "LOGIN_FAILED",
    "PASSWORD_CHANGED",
    "SESSION_REVOKED",
  ])
    assert.ok(
      history.some((h: any) => h.event === event),
      event,
    );
  assert.ok(!JSON.stringify(history).includes("privacy-test-extra"));
  assert.ok(!JSON.stringify(history).includes("passwordHash"));
  assert.equal(
    (
      await x
        .post("/api/v1/auth/logout-all")
        .set("Origin", origin)
        .send({ password: replacement })
    ).status,
    200,
  );
  assert.equal((await y.get("/api/v1/auth/me")).status, 401);
  assert.equal((await login(x, replacement)).status, 200);
  assert.ok(
    (await x.get("/api/v1/auth/login-history")).body.data.some(
      (h: any) => h.event === "LOGOUT_ALL",
    ),
  );
});

test("favorites: account scoping, matching visible provider, idempotent add and remove", async () => {
  const [hospital] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM organizations WHERE type='hospital' AND is_demo=TRUE LIMIT 1",
  );
  assert.ok(hospital);
  const post = (
    agent: ReturnType<typeof request.agent>,
    entityType: string,
    entityId: number,
  ) =>
    agent
      .post("/api/v1/favorites")
      .set("Origin", origin)
      .send({ entityType, entityId });
  assert.equal((await post(b, "doctor", doctorId)).status, 200);
  assert.equal((await post(b, "doctor", doctorId)).status, 200);
  assert.equal((await post(b, "hospital", hospital.id)).status, 200);
  const list = (await b.get("/api/v1/favorites")).body.data;
  assert.equal(
    list.filter(
      (r: any) => r.entityType === "doctor" && r.entityId === doctorId,
    ).length,
    1,
  );
  assert.ok(
    list.some(
      (r: any) => r.entityType === "hospital" && r.entityId === hospital.id,
    ),
  );
  assert.equal((await doc.get("/api/v1/favorites")).status, 403);
  assert.equal((await post(b, "doctor", 900000000)).status, 404);
  const outsider = request.agent(app);
  assert.equal(
    (
      await outsider
        .post("/api/v1/auth/register")
        .set("Origin", origin)
        .send({
          email: uid + "-favorite@example.com",
          displayName: "Outside favorite test",
          password: pw,
        })
    ).status,
    201,
  );
  assert.equal((await post(outsider, "doctor", doctorId)).status, 404);
  assert.equal((await outsider.get("/api/v1/favorites")).body.data.length, 0);
  assert.equal(
    (
      await outsider
        .delete("/api/v1/favorites/doctor/" + doctorId)
        .set("Origin", origin)
    ).status,
    200,
  );
  assert.equal((await b.get("/api/v1/favorites")).body.data.length, 2);
  assert.equal(
    (
      await b
        .delete("/api/v1/favorites/doctor/" + doctorId)
        .set("Origin", origin)
    ).status,
    200,
  );
  assert.equal((await b.get("/api/v1/favorites")).body.data.length, 1);
});

test("health trends: own patient-entered samples, IST calendar window, numeric aggregation", async () => {
  const x = request.agent(app);
  assert.equal(
    (
      await x
        .post("/api/v1/auth/register")
        .set("Origin", origin)
        .send({
          email: uid + "-trend@example.com",
          displayName: "Synthetic trend test",
          password: pw,
        })
    ).status,
    201,
  );
  const userId = (await x.get("/api/v1/auth/me")).body.data.id;
  const istToday = new Date(Date.now() + 5.5 * 3600000)
    .toISOString()
    .slice(0, 10);
  // Previous local day 00:01 is still previous UTC date; check IST bucket.
  const measuredAt = new Date(
    Date.parse(istToday + "T00:01:00+05:30") - 86400000,
  ).toISOString();
  for (const value of [60, 80])
    assert.equal(
      (
        await x
          .post("/api/v1/health-tracking")
          .set("Origin", origin)
          .send({ metric: "weight", value, unit: "kg", measuredAt })
      ).status,
      201,
    );
  await execute(
    pool,
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'weight',100,'kg',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND),'clinician_verified'),(?,'weight',110,'kg',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 10 DAY),'patient_entered')",
    [userId, userId],
  );
  await execute(
    pool,
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'weight',95,'kg',?,'patient_entered')",
    [p2, measuredAt.slice(0, 19).replace("T", " ")],
  );
  const result = await x.get(
    "/api/v1/health-tracking/trends?metric=weight&periodDays=7",
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.data.source, "patient_entered");
  assert.equal(result.body.data.periodDays, 7);
  assert.equal(result.body.data.points.length, 1);
  assert.equal(
    result.body.data.points[0].date,
    new Date(Date.parse(istToday + "T00:00:00Z") - 86400000)
      .toISOString()
      .slice(0, 10),
  );
  assert.deepEqual(
    { ...result.body.data.points[0], date: undefined },
    { date: undefined, average: 70, min: 60, max: 80, count: 2, unit: "kg" },
  );
  assert.equal(
    (await x.get("/api/v1/health-tracking/trends?metric=weight&periodDays=15"))
      .status,
    400,
  );
  assert.equal(
    (await doc.get("/api/v1/health-tracking/trends?metric=weight")).status,
    403,
  );
});

test("machine readable OpenAPI published without authentication or secret values", async () => {
  const r = await request(app).get("/api-docs");
  assert.equal(r.status, 200);
  assert.match(r.body.openapi, /^3\.1\./);
  assert.ok(
    r.body.paths["/api/v1/auth/sessions"] || r.body.paths["/auth/sessions"],
  );
  assert.ok(!JSON.stringify(r.body).includes(config.JWT_ACCESS_SECRET));
});

test("demo administrative waitlist is unique, owner/provider scoped and never creates appointment", async () => {
  const [provider] = await rows<{ id: number }>(
    pool,
    "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE u.email='doctor@demo.invalid'",
  );
  assert.ok(provider);
  const other = request.agent(app),
    staff = request.agent(app),
    seededDoctor = request.agent(app);
  for (const [agent, email, password] of [
    [other, uid + "-a@demo.invalid", pw],
    [staff, "receptionist@demo.invalid", process.env.DEMO_PASSWORD],
    [seededDoctor, "doctor@demo.invalid", process.env.DEMO_PASSWORD],
  ] as const)
    assert.equal(
      (
        await agent
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
      200,
    );
  const requestedDate = new Date(Date.now() + 3 * 86400000 + 5.5 * 3600000)
    .toISOString()
    .slice(0, 10);
  const body = { doctorId: provider.id, requestedDate };
  const before = (
    await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM appointments WHERE patient_id=?",
      [p2],
    )
  )[0].n;
  const create = () =>
    b.post("/api/v1/appointment-waitlist").set("Origin", origin).send(body);
  const concurrent = await Promise.all([create(), create()]);
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [201, 409]);
  const entry = concurrent.find((x) => x.status === 201)!.body.data.id;
  assert.equal(
    (await other.get("/api/v1/appointment-waitlist")).body.data.some(
      (x: any) => x.id === entry,
    ),
    false,
  );
  assert.equal(
    (await doc.get("/api/v1/appointment-waitlist")).body.data.some(
      (x: any) => x.id === entry,
    ),
    false,
  );
  const patch = (agent: ReturnType<typeof request.agent>, status: string) =>
    agent
      .patch("/api/v1/appointment-waitlist/" + entry + "/status")
      .set("Origin", origin)
      .send({ status });
  assert.equal((await patch(other, "CANCELLED")).status, 404);
  assert.equal((await patch(doc, "REVIEWED")).status, 404);
  const staffHash = await bcrypt.hash(pw, 10);
  const outsiderEmail = uid + "-outside-reception@demo.invalid";
  const outsiderStaff = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,'receptionist',TRUE)",
    [outsiderEmail, staffHash, "Demo outside receptionist"],
  );
  const outsiderHospital = await execute(
    pool,
    "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Demo city',TRUE)",
    ["Demo other hospital " + uid],
  );
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [outsiderHospital.insertId, outsiderStaff.insertId],
  );
  const outsider = request.agent(app);
  assert.equal(
    (
      await outsider
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: outsiderEmail, password: pw })
    ).status,
    200,
  );
  assert.ok(
    !(await outsider.get("/api/v1/appointment-waitlist")).body.data.some(
      (x: any) => x.id === entry,
    ),
  );
  assert.equal((await patch(outsider, "REVIEWED")).status, 404);

  assert.equal((await patch(b, "REVIEWED")).status, 409);
  assert.ok(
    (await staff.get("/api/v1/appointment-waitlist")).body.data.some(
      (x: any) => x.id === entry,
    ),
  );
  assert.equal((await patch(staff, "REVIEWED")).status, 200);
  assert.equal((await patch(seededDoctor, "DECLINED")).status, 409);
  assert.equal((await patch(b, "CANCELLED")).status, 200);
  assert.equal((await patch(staff, "REVIEWED")).status, 409);
  assert.equal(
    (
      await rows<{ n: number }>(
        pool,
        "SELECT COUNT(*) AS n FROM appointments WHERE patient_id=?",
        [p2],
      )
    )[0].n,
    before,
  );
  assert.equal(
    (
      await b
        .post("/api/v1/appointment-waitlist")
        .set("Origin", origin)
        .send({ ...body, requestedDate: "2000-01-01" })
    ).status,
    400,
  );
});

test("demo appointment queue scoped transitions, duplicate guard and appointment state independence", async () => {
  const [provider] = await rows<{ id: number }>(
    pool,
    "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE u.email='doctor@demo.invalid'",
  );
  const staff = request.agent(app),
    seededDoctor = request.agent(app),
    other = request.agent(app);
  for (const [agent, email, password] of [
    [other, uid + "-a@demo.invalid", pw],
    [staff, "receptionist@demo.invalid", process.env.DEMO_PASSWORD],
    [seededDoctor, "doctor@demo.invalid", process.env.DEMO_PASSWORD],
  ] as const)
    assert.equal(
      (
        await agent
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
      200,
    );
  const slot = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 DAY),DATE_ADD(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 DAY),INTERVAL 30 MINUTE))",
    [provider.id],
  );
  const booking = await b
    .post("/api/v1/appointments")
    .set("Origin", origin)
    .send({
      slotId: slot.insertId,
      consultationType: "in_person",
      reason: "Demo administrative practice",
    });
  assert.equal(booking.status, 201);
  const appointmentId = booking.body.data.id;
  const join = (agent: ReturnType<typeof request.agent>) =>
    agent
      .post("/api/v1/appointment-queue")
      .set("Origin", origin)
      .send({ appointmentId });
  assert.equal((await join(b)).status, 409);
  assert.equal(
    (
      await seededDoctor
        .patch("/api/v1/appointments/" + appointmentId + "/status")
        .set("Origin", origin)
        .send({ status: "CONFIRMED" })
    ).status,
    200,
  );
  assert.equal((await join(other)).status, 404);
  const duplicates = await Promise.all([join(b), join(b)]);
  assert.deepEqual(duplicates.map((x) => x.status).sort(), [201, 409]);
  let qid = duplicates.find((x) => x.status === 201)!.body.data.id;
  const patch = (agent: ReturnType<typeof request.agent>, status: string) =>
    agent
      .patch("/api/v1/appointment-queue/" + qid + "/status")
      .set("Origin", origin)
      .send({ status });
  assert.equal((await patch(doc, "CALLED")).status, 404);
  assert.equal((await patch(other, "CANCELLED")).status, 404);
  assert.equal((await patch(b, "CALLED")).status, 409);
  // Cancel administrative ticket, then an actual reschedule, then join a fresh ticket.
  const newSlot = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 16 DAY),DATE_ADD(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 16 DAY),INTERVAL 30 MINUTE))",
    [provider.id],
  );
  const reschedule = () =>
    b
      .patch("/api/v1/appointments/" + appointmentId + "/reschedule")
      .set("Origin", origin)
      .send({ slotId: newSlot.insertId });
  assert.equal((await reschedule()).status, 409);
  assert.equal((await patch(b, "CANCELLED")).status, 200);
  assert.equal((await reschedule()).status, 200);
  // The new slot resets the appointment to PENDING; a provider must confirm again.
  assert.equal((await join(b)).status, 409);
  assert.equal(
    (
      await seededDoctor
        .patch("/api/v1/appointments/" + appointmentId + "/status")
        .set("Origin", origin)
        .send({ status: "CONFIRMED" })
    ).status,
    200,
  );
  const rejoined = await join(b);
  assert.equal(rejoined.status, 201);
  assert.notEqual(rejoined.body.data.id, qid);
  qid = rejoined.body.data.id;
  assert.equal((await patch(staff, "COMPLETED")).status, 409);
  assert.equal((await patch(staff, "CALLED")).status, 200);
  assert.equal((await patch(b, "CANCELLED")).status, 409);
  assert.equal((await patch(staff, "COMPLETED")).status, 200);
  assert.equal((await patch(staff, "CALLED")).status, 409);
  assert.equal((await join(b)).status, 409);
  assert.equal(
    (
      await rows<{ status: string }>(
        pool,
        "SELECT status FROM appointments WHERE id=?",
        [appointmentId],
      )
    )[0].status,
    "CONFIRMED",
  );
  assert.ok(
    (await b.get("/api/v1/appointment-queue")).body.data.some(
      (x: any) => x.id === qid && x.status === "COMPLETED",
    ),
  );
  assert.equal(
    (
      await b
        .patch("/api/v1/appointments/" + appointmentId + "/cancel")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
});

test("notification display preferences and bulk mark are owner private", async () => {
  const other = request.agent(app);
  assert.equal(
    (
      await other
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: uid + "-a@demo.invalid", password: pw })
    ).status,
    200,
  );
  await execute(
    pool,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Demo private B','Synthetic'),(?,'Demo private A','Synthetic')",
    [p2, p],
  );
  assert.equal(
    (
      await b
        .patch("/api/v1/notifications/preferences")
        .set("Origin", origin)
        .send({ unreadOnly: true, pageSize: 11 })
    ).status,
    400,
  );
  assert.equal(
    (
      await b
        .patch("/api/v1/notifications/preferences")
        .set("Origin", origin)
        .send({ unreadOnly: true, pageSize: 25 })
    ).status,
    200,
  );
  assert.deepEqual(
    (await b.get("/api/v1/notifications/preferences")).body.data,
    { unreadOnly: true, pageSize: 25 },
  );
  assert.deepEqual(
    (await other.get("/api/v1/notifications/preferences")).body.data,
    { unreadOnly: false, pageSize: 100 },
  );
  let r = await b.get("/api/v1/notifications");
  assert.ok(
    r.body.data.some((x: any) => x.title === "Demo private B" && !x.readAt),
  );
  assert.ok(!r.body.data.some((x: any) => x.title === "Demo private A"));
  r = await b
    .patch("/api/v1/notifications/read-all")
    .set("Origin", origin)
    .send({});
  assert.equal(r.status, 200);
  assert.ok(r.body.data.markedRead >= 1);
  assert.equal((await b.get("/api/v1/notifications")).body.data.length, 0);
  assert.ok(
    (await other.get("/api/v1/notifications")).body.data.some(
      (x: any) => x.title === "Demo private A" && !x.readAt,
    ),
  );
  assert.equal(
    (
      await b
        .patch("/api/v1/notifications/preferences")
        .set("Origin", origin)
        .send({ unreadOnly: false, pageSize: 50 })
    ).status,
    200,
  );
  assert.ok(
    (await b.get("/api/v1/notifications")).body.data.some(
      (x: any) => x.title === "Demo private B" && x.readAt,
    ),
  );
});

test("redacted demo audit aggregates only for demo super admin", async () => {
  const admin = request.agent(app);
  assert.equal(
    (
      await admin.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "super_admin@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  const [ordinary] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM users WHERE email=?",
    [uid + "-security@example.com"],
  );
  assert.ok(ordinary);
  await execute(
    pool,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'test','private_fixture_excluded','hidden-fixture')",
    [ordinary.id],
  );
  assert.equal((await b.get("/api/v1/admin/audit/summary")).status, 403);
  assert.equal((await doc.get("/api/v1/admin/audit/summary")).status, 403);
  assert.equal(
    (await admin.get("/api/v1/admin/audit/summary?periodDays=13")).status,
    400,
  );
  const r = await admin.get("/api/v1/admin/audit/summary?periodDays=7");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.periodDays, 7);
  assert.ok(
    r.body.data.groups.some((g: any) => g.resourceType === "demo_waitlist"),
  );
  assert.ok(
    r.body.data.groups.some((g: any) => g.resourceType === "demo_queue"),
  );
  assert.ok(
    r.body.data.loginEvents.some((g: any) => g.event === "LOGIN_SUCCESS"),
  );
  assert.ok(r.body.data.daily.length > 0);
  const serialized = JSON.stringify(r.body.data);
  for (const x of [
    "private_fixture_excluded",
    "hidden-fixture",
    "actor_id",
    "actorId",
    "resourceId",
    "email",
    "password",
  ])
    assert.ok(!serialized.includes(x), x);
});

test("Gemini preview is disabled in isolated tests and rejects free text or unauthorized role", async () => {
  const admin = request.agent(app);
  assert.equal(
    (
      await admin.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "super_admin@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  const r = await admin.get("/api/v1/integrations/status");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.gemini.available, false);
  assert.equal(r.body.data.gemini.enabled, false);
  assert.ok(!JSON.stringify(r.body).includes("GEMINI_API_KEY"));
  assert.equal(
    (
      await b
        .post("/api/v1/integrations/ai/help-preview")
        .set("Origin", origin)
        .send({ topic: "privacy", confirmProviderRequest: true })
    ).status,
    403,
  );
  assert.equal(
    (
      await admin
        .post("/api/v1/integrations/ai/help-preview")
        .set("Origin", origin)
        .send({
          topic: "privacy",
          confirmProviderRequest: true,
          text: "not permitted",
        })
    ).status,
    400,
  );
  assert.equal(
    (
      await admin
        .post("/api/v1/integrations/ai/help-preview")
        .set("Origin", origin)
        .send({ topic: "privacy", confirmProviderRequest: false })
    ).status,
    400,
  );
  assert.equal(
    (
      await admin
        .post("/api/v1/integrations/ai/help-preview")
        .set("Origin", origin)
        .send({ topic: "privacy", confirmProviderRequest: true })
    ).status,
    503,
  );
});

test("random simulated payment is owner-only, explicit, persisted and never affects real services", async () => {
  const outside = request.agent(app),
    other = request.agent(app);
  assert.equal(
    (
      await outside
        .post("/api/v1/auth/register")
        .set("Origin", origin)
        .send({
          email: uid + "-payment@example.com",
          displayName: "Synthetic outside payment",
          password: pw,
        })
    ).status,
    201,
  );
  assert.equal(
    (
      await other
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: uid + "-a@demo.invalid", password: pw })
    ).status,
    200,
  );
  assert.equal(
    (await outside.get("/api/v1/integrations/payments/demo")).status,
    403,
  );
  assert.equal(
    (await doc.get("/api/v1/integrations/payments/demo")).status,
    403,
  );
  assert.equal(
    (
      await b
        .post("/api/v1/integrations/payments/demo")
        .set("Origin", origin)
        .send({ confirmDemo: false })
    ).status,
    400,
  );
  assert.equal(
    (
      await b
        .post("/api/v1/integrations/payments/demo")
        .set("Origin", origin)
        .send({ confirmDemo: true, amountPaise: 1234 })
    ).status,
    400,
  );
  const start = (
    await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM appointments WHERE patient_id=?",
      [p2],
    )
  )[0].n;
  const refs = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const r = await b
      .post("/api/v1/integrations/payments/demo")
      .set("Origin", origin)
      .send({ confirmDemo: true });
    assert.equal(r.status, 201);
    assert.match(r.body.message, /no actual payment or charge/);
    const x = r.body.data;
    assert.equal(x.simulationOnly, true);
    assert.equal(x.amountPaise, 10000);
    assert.equal(x.currency, "INR");
    assert.match(x.reference, /^DEMO-[A-F0-9]{24}$/);
    assert.ok(["SIMULATED_SUCCESS", "SIMULATED_DECLINED"].includes(x.status));
    refs.add(x.reference);
  }
  assert.equal(refs.size, 2);
  const list = (await b.get("/api/v1/integrations/payments/demo")).body.data;
  for (const ref of refs) assert.ok(list.some((x: any) => x.reference === ref));
  assert.ok(
    !(await other.get("/api/v1/integrations/payments/demo")).body.data.some(
      (x: any) => refs.has(x.reference),
    ),
  );
  assert.equal(
    (
      await rows<{ n: number }>(
        pool,
        "SELECT COUNT(*) AS n FROM appointments WHERE patient_id=?",
        [p2],
      )
    )[0].n,
    start,
  );
  assert.ok(
    (
      await b.get("/api/v1/users/me/export")
    ).body.data.demoPaymentSimulations.some((x: any) => refs.has(x.reference)),
  );
});

test("demo-only account action transport, hashed purpose/expiry/single-use tokens and session revocation", async () => {
  const outbox: Array<{ to: string; purpose: string; link: string }> = [];
  const fixtureApp = createApp(undefined, async (msg) => {
    outbox.push(msg);
  });
  const x = request.agent(fixtureApp),
    y = request.agent(fixtureApp);
  const mail = uid + "-account-action@demo.invalid",
    ph = await bcrypt.hash(pw, 10);
  const user = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo) VALUES(?,?,?,'patient',TRUE)",
    [mail, ph, "Demo email action"],
  );
  assert.equal(
    (await request(app).get("/api/v1/auth/action-status")).body.data.available,
    false,
  );
  assert.equal(
    (
      await request(app)
        .post("/api/v1/auth/password-recovery/request")
        .set("Origin", origin)
        .send({ email: mail })
    ).status,
    503,
  );
  assert.equal(
    (await request(fixtureApp).get("/api/v1/auth/action-status")).body.data
      .mode,
    "isolated_test_transport",
  );
  const login = (agent: ReturnType<typeof request.agent>, password: string) =>
    agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email: mail, password });
  assert.equal((await login(x, pw)).status, 200);
  assert.equal((await login(y, pw)).status, 200);
  const requestVerify = () =>
    x
      .post("/api/v1/auth/email-verification/request")
      .set("Origin", origin)
      .send({});
  const raw = () =>
    new URLSearchParams(new URL(outbox.at(-1)!.link).hash.slice(1)).get(
      "token",
    )!;
  const first = await requestVerify();
  assert.equal(first.status, 202);
  const old = raw();
  const second = await requestVerify();
  assert.equal(second.status, 202);
  const fresh = raw();
  assert.ok(
    old !== fresh && /^[A-Za-z0-9_-]{43}$/.test(fresh),
    "Synthetic one-time token format/rotation invalid",
  );
  assert.ok(
    !JSON.stringify(first.body).includes(old) &&
      !JSON.stringify(second.body).includes(fresh),
  );
  const stored = await rows<{ token_hash: string; revoked_at: string | null }>(
    pool,
    "SELECT token_hash,revoked_at FROM account_action_tokens WHERE user_id=? ORDER BY id",
    [user.insertId],
  );
  assert.equal(stored.length, 2);
  assert.ok(stored[0].revoked_at);
  assert.ok(
    stored.every(
      (x) =>
        x.token_hash !== old &&
        x.token_hash !== fresh &&
        x.token_hash.length === 64,
    ),
  );
  const verify = (token: string) =>
    request(fixtureApp)
      .post("/api/v1/auth/email-verification/confirm")
      .set("Origin", origin)
      .send({ token });
  assert.equal((await verify(old)).status, 400);
  assert.equal(
    (
      await request(fixtureApp)
        .post("/api/v1/auth/password-recovery/confirm")
        .set("Origin", origin)
        .send({ token: fresh, newPassword: "different-fixture-password" })
    ).status,
    400,
  );
  assert.equal((await verify(fresh)).status, 200);
  assert.equal((await verify(fresh)).status, 400);
  assert.equal((await x.get("/api/v1/auth/me")).body.data.emailVerified, true);
  assert.equal((await requestVerify()).status, 409);
  const recover = (email: string) =>
    request(fixtureApp)
      .post("/api/v1/auth/password-recovery/request")
      .set("Origin", origin)
      .send({ email });
  const absent = await recover("nonexistent-" + uid + "@demo.invalid"),
    present = await recover(mail);
  assert.equal(absent.status, 202);
  assert.equal(present.status, 202);
  assert.deepEqual(absent.body, present.body);
  const expired = raw();
  const beforeCooldown = outbox.length;
  const cooled = await recover(mail);
  assert.equal(cooled.status, 202);
  assert.equal(outbox.length, beforeCooldown);
  await execute(
    pool,
    "UPDATE account_action_tokens SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE user_id=? AND purpose='PASSWORD_RECOVERY'",
    [user.insertId],
  );
  const reset = (token: string) =>
    request(fixtureApp)
      .post("/api/v1/auth/password-recovery/confirm")
      .set("Origin", origin)
      .send({ token, newPassword: "recovered-fixture-password" });
  assert.equal((await reset(expired)).status, 400);
  await recover(mail);
  const usable = raw();
  assert.equal((await verify(usable)).status, 400);
  await execute(
    pool,
    "INSERT INTO demo_security_login_state(user_id,failed_count,window_started_at,locked_until) VALUES(?,5,UTC_TIMESTAMP(),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE)) ON DUPLICATE KEY UPDATE failed_count=5,window_started_at=UTC_TIMESTAMP(),locked_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE)",
    [user.insertId],
  );
  const done = await reset(usable);
  assert.equal(done.status, 200);
  const [securityState] = await rows<{
    count: number;
    lockedUntil: string | null;
  }>(
    pool,
    "SELECT failed_count AS count,locked_until AS lockedUntil FROM demo_security_login_state WHERE user_id=?",
    [user.insertId],
  );
  assert.equal(securityState?.count, 0);
  assert.equal(securityState?.lockedUntil, null);
  assert.ok(
    (
      await rows(
        pool,
        "SELECT id FROM demo_security_alerts WHERE user_id=? AND kind='PASSWORD_RECOVERY'",
        [user.insertId],
      )
    ).length,
  );
  assert.ok(!JSON.stringify(done.body).includes(usable));
  assert.equal((await reset(usable)).status, 400);
  assert.equal((await x.get("/api/v1/auth/me")).status, 401);
  assert.equal((await y.get("/api/v1/auth/me")).status, 401);
  assert.equal((await login(x, pw)).status, 401);
  assert.equal((await login(x, "recovered-fixture-password")).status, 200);
  const exported = (await x.get("/api/v1/users/me/export")).body.data;
  assert.ok(exported.accountActionMetadata.length >= 4);
  assert.ok(!JSON.stringify(exported).includes("token_hash"));
  assert.ok(!JSON.stringify(exported).includes(usable));
});

test("private calendar export and provider leave exclusion, conflict, cancel and owner scope", async () => {
  const [drow] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM doctors WHERE user_id=?",
    [d],
  );
  assert.ok(drow);
  const other = request.agent(app),
    otherDoc = request.agent(app);
  assert.equal(
    (
      await other
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: uid + "-a@demo.invalid", password: pw })
    ).status,
    200,
  );
  assert.equal(
    (
      await otherDoc.post("/api/v1/auth/login").set("Origin", origin).send({
        email: "doctor@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  const date = new Date(Date.now() + 20 * 86400000 + 5.5 * 3600000)
    .toISOString()
    .slice(0, 10);
  const start = new Date(Date.parse(date + "T12:00:00+05:30")).toISOString(),
    end = new Date(Date.parse(start) + 30 * 60000).toISOString();
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [
        drow.id,
        start.slice(0, 19).replace("T", " "),
        end.slice(0, 19).replace("T", " "),
      ],
    )
  ).insertId;
  const make = () =>
    doc
      .post("/api/v1/availability/leave")
      .set("Origin", origin)
      .send({ startDate: date, endDate: date });
  const first = await make();
  assert.equal(first.status, 201);
  const leaveId = first.body.data.id;
  assert.equal((await make()).status, 409);
  assert.ok(
    !(
      await request(app).get("/api/v1/doctors/" + drow.id + "/slots")
    ).body.data.some((x: any) => x.id === slot),
  );
  const book = () =>
    b.post("/api/v1/appointments").set("Origin", origin).send({
      slotId: slot,
      consultationType: "in_person",
      reason: "Synthetic private reason only",
    });
  assert.equal((await book()).status, 409);
  assert.equal(
    (
      await doc
        .post("/api/v1/availability")
        .set("Origin", origin)
        .send({ startsAt: start, endsAt: end })
    ).status,
    409,
  );
  assert.equal(
    (
      await otherDoc
        .patch("/api/v1/availability/leave/" + leaveId + "/cancel")
        .set("Origin", origin)
        .send({})
    ).status,
    404,
  );
  assert.equal(
    (
      await doc
        .patch("/api/v1/availability/leave/" + leaveId + "/cancel")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.ok(
    (
      await request(app).get("/api/v1/doctors/" + drow.id + "/slots")
    ).body.data.some((x: any) => x.id === slot),
  );
  const booking = await book();
  assert.equal(booking.status, 201);
  const aid = booking.body.data.id;
  assert.equal((await make()).status, 409);
  const route = "/api/v1/appointments/" + aid + "/calendar.ics";
  assert.equal((await other.get(route)).status, 404);
  assert.equal((await otherDoc.get(route)).status, 404);
  const cal = await b.get(route);
  assert.equal(cal.status, 200);
  assert.match(cal.headers["content-type"], /text\/calendar/);
  assert.match(cal.headers["content-disposition"], /attachment/);
  assert.match(cal.text, /BEGIN:VCALENDAR\r\n/);
  assert.match(cal.text, /STATUS:TENTATIVE/);
  assert.ok(!cal.text.includes("Synthetic private reason only"));
  assert.ok(!cal.text.includes(mailOrNamePlaceholder()));
  assert.equal((await doc.get(route)).status, 200);
  assert.equal(
    (
      await b
        .patch("/api/v1/appointments/" + aid + "/cancel")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal((await b.get(route)).status, 404);
  // Provider lock serializes a booking racing a leave on the same date.
  const raceDate = new Date(Date.now() + 21 * 86400000 + 5.5 * 3600000)
    .toISOString()
    .slice(0, 10);
  const raceStart = new Date(Date.parse(raceDate + "T12:00:00+05:30")),
    raceEnd = new Date(raceStart.getTime() + 30 * 60000);
  const raceSlot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [
        drow.id,
        raceStart.toISOString().slice(0, 19).replace("T", " "),
        raceEnd.toISOString().slice(0, 19).replace("T", " "),
      ],
    )
  ).insertId;
  const [leaveRace, bookRace] = await Promise.all([
    doc
      .post("/api/v1/availability/leave")
      .set("Origin", origin)
      .send({ startDate: raceDate, endDate: raceDate }),
    b.post("/api/v1/appointments").set("Origin", origin).send({
      slotId: raceSlot,
      consultationType: "in_person",
      reason: "Demo race",
    }),
  ]);
  assert.deepEqual([leaveRace.status, bookRace.status].sort(), [201, 409]);
  if (leaveRace.status === 201)
    assert.equal(
      (
        await doc
          .patch(
            "/api/v1/availability/leave/" + leaveRace.body.data.id + "/cancel",
          )
          .set("Origin", origin)
          .send({})
      ).status,
      200,
    );
  else
    assert.equal(
      (
        await b
          .patch("/api/v1/appointments/" + bookRace.body.data.id + "/cancel")
          .set("Origin", origin)
          .send({})
      ).status,
      200,
    );
});
function mailOrNamePlaceholder() {
  return subject;
}

test("optional demo MFA enrollment, replay, single-use backups, fail-closed config, recovery and disable", async () => {
  assert.equal(
    config.ENABLE_DEMO_TOTP,
    true,
    "Isolated CI requires explicit synthetic MFA configuration",
  );
  const { TOTP, URI } = await import("otpauth");
  const outbox: Array<{ link: string }> = [];
  const isolated = createApp(undefined, async (msg) => {
    outbox.push({ link: msg.link });
  });
  const x = request.agent(isolated),
    y = request.agent(isolated),
    zed = request.agent(isolated);
  const email = uid + "-mfa@demo.invalid",
    h = await bcrypt.hash(pw, 10);
  const user = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
    [email, h, "Demo MFA integration"],
  );
  const login = (
    agent: ReturnType<typeof request.agent>,
    password: string,
    mfaCode?: string,
  ) =>
    agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email, password, ...(mfaCode ? { mfaCode } : {}) });
  assert.equal((await login(x, pw)).status, 200);
  assert.equal((await login(y, pw)).status, 200);
  assert.deepEqual((await x.get("/api/v1/auth/mfa/status")).body.data, {
    available: true,
    enabled: false,
    enrollmentPending: false,
    backupCodesRemaining: 0,
  });
  const enroll = (password: string) =>
    x.post("/api/v1/auth/mfa/enroll").set("Origin", origin).send({ password });
  assert.equal((await enroll("wrong-password")).status, 401);
  const first = await enroll(pw);
  assert.equal(first.status, 200);
  assert.equal(
    (await x.post("/api/v1/auth/mfa/cancel").set("Origin", origin).send({}))
      .status,
    200,
  );
  assert.equal(
    (await x.get("/api/v1/auth/mfa/status")).body.data.enrollmentPending,
    false,
  );
  const second = await enroll(pw);
  assert.equal(second.status, 200);
  const otp = URI.parse(second.body.data.otpauthUri);
  assert.ok(otp instanceof TOTP, "Enrollment URI must be TOTP");
  const seed = otp.secret.base32;
  const [stored] = await rows<{
    encrypted_secret: Buffer;
    iv: Buffer;
    auth_tag: Buffer;
  }>(
    pool,
    "SELECT encrypted_secret,iv,auth_tag FROM demo_mfa_credentials WHERE user_id=?",
    [user.insertId],
  );
  assert.ok(stored.encrypted_secret.toString("utf8") !== seed);
  assert.equal(stored.iv.length, 12);
  assert.equal(stored.auth_tag.length, 16);
  const otpCode = otp.generate();
  const enabled = await x
    .post("/api/v1/auth/mfa/enable")
    .set("Origin", origin)
    .send({ code: otpCode });
  assert.equal(enabled.status, 200);
  const codes = enabled.body.data.backupCodes as string[];
  assert.ok(
    codes.length === 8 && new Set(codes).size === 8,
    "Backup code count invalid",
  );
  assert.equal((await x.get("/api/v1/auth/me")).status, 401);
  assert.equal((await y.get("/api/v1/auth/me")).status, 401);
  const challenge = await login(x, pw);
  assert.equal(challenge.status, 428);
  assert.ok(!challenge.headers["set-cookie"]);
  assert.equal((await login(x, pw, "00000000000000000000")).status, 401);
  assert.equal((await login(x, pw, otpCode)).status, 401);
  assert.equal((await login(x, pw, codes[0])).status, 200);
  assert.equal((await login(y, pw, codes[0])).status, 401);
  assert.equal(
    (await x.get("/api/v1/auth/mfa/status")).body.data.backupCodesRemaining,
    7,
  );
  const exported = (await x.get("/api/v1/users/me/export")).body.data;
  assert.ok(!JSON.stringify(exported).includes(seed));
  assert.ok(codes.every((c) => !JSON.stringify(exported).includes(c)));
  // Explicit local test-only config mutation simulates missing/disabled setup
  // with an already-enabled account; fail closed and never consume backup.
  const prior = config.ENABLE_DEMO_TOTP;
  config.ENABLE_DEMO_TOTP = false;
  try {
    assert.equal((await login(y, pw, codes[1])).status, 503);
    assert.equal((await x.get("/api/v1/auth/me")).status, 503);
    assert.equal(
      (await x.post("/api/v1/auth/refresh").set("Origin", origin).send({}))
        .status,
      503,
    );
  } finally {
    config.ENABLE_DEMO_TOTP = prior;
  }
  const futureCode = otp.generate({ timestamp: Date.now() + 30000 });
  if (futureCode !== otpCode) {
    const accepted = await login(y, pw, futureCode);
    assert.equal(accepted.status, 200);
    assert.equal((await login(zed, pw, futureCode)).status, 401);
  }
  // Synthetic password recovery changes the password but must not disable MFA.
  await request(isolated)
    .post("/api/v1/auth/password-recovery/request")
    .set("Origin", origin)
    .send({ email });
  const recoveryToken = new URLSearchParams(
    new URL(outbox.at(-1)!.link).hash.slice(1),
  ).get("token");
  const replacement = "mfa-recovered-fixture-password";
  assert.equal(
    (
      await request(isolated)
        .post("/api/v1/auth/password-recovery/confirm")
        .set("Origin", origin)
        .send({ token: recoveryToken, newPassword: replacement })
    ).status,
    200,
  );
  assert.equal((await x.get("/api/v1/auth/me")).status, 401);
  assert.equal((await login(x, replacement)).status, 428);
  assert.equal((await login(x, pw, codes[1])).status, 401);
  assert.equal((await login(x, replacement, codes[1])).status, 200);
  const disable = (password: string, code: string) =>
    x
      .post("/api/v1/auth/mfa/disable")
      .set("Origin", origin)
      .send({ password, code });
  assert.equal((await disable("wrong", codes[2]!)).status, 401);
  assert.equal((await disable(replacement, codes[1]!)).status, 401);
  assert.equal((await disable(replacement, codes[2]!)).status, 200);
  assert.equal((await x.get("/api/v1/auth/me")).status, 401);
  assert.equal((await login(x, replacement)).status, 200);
  assert.equal(
    (await x.get("/api/v1/auth/mfa/status")).body.data.enabled,
    false,
  );
  assert.equal(
    (
      await rows(
        pool,
        "SELECT user_id FROM demo_mfa_backup_codes WHERE user_id=?",
        [user.insertId],
      )
    ).length,
    0,
  );
});

test("old patient API retirement notices disclose no record, redirect or write and preserve canonical auth", async () => {
  const r = await request(app).get("/api/v1/patient/appointments?userId=9999");
  assert.equal(r.status, 410);
  assert.equal(r.body.success, false);
  assert.deepEqual(Object.keys(r.body).sort(), ["message", "success"]);
  assert.equal(
    r.headers.link,
    '</api/v1/appointments>; rel="successor-version"',
  );
  assert.equal(r.headers.location, undefined);
  assert.match(r.headers["cache-control"], /no-store/);
  assert.equal((await request(app).get("/api/v1/appointments")).status, 401);
  const retired = await request(app)
    .post("/api/v1/patient/symptom-check")
    .set("Origin", origin)
    .send({});
  assert.equal(retired.status, 410);
  assert.equal(retired.headers.link, undefined);
  assert.equal((await request(app).get("/api/v1/patient/unknown")).status, 404);
});
