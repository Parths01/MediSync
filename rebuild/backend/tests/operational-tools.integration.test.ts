import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  pharmacy = request.agent(app),
  lab = request.agent(app),
  hospital = request.agent(app),
  outsidePharmacy = request.agent(app),
  outsideLab = request.agent(app),
  outsideHospital = request.agent(app),
  patient = request.agent(app),
  tag = randomUUID().slice(0, 8).toUpperCase(),
  pw = "synthetic-operations-fixture!",
  base = "/api/v1/operational-tools",
  origin = config.CLIENT_URL;
let patientId: number;
const post = (c: typeof pharmacy, p: string, b: unknown) =>
    c
      .post(base + p)
      .set("Origin", origin)
      .send(b),
  patch = (c: typeof pharmacy, p: string, b: unknown) =>
    c
      .patch(base + p)
      .set("Origin", origin)
      .send(b);
before(async () => {
  assert.ok(process.env.DEMO_PASSWORD);
  for (const [c, role] of [
    [pharmacy, "pharmacist"],
    [lab, "lab_technician"],
    [hospital, "hospital_admin"],
  ] as const) {
    const r = await c
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({
        email: role + "@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      });
    assert.equal(r.status, 200);
  }
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, c, role] of [
    [1, outsidePharmacy, "pharmacist"],
    [2, outsideLab, "lab_technician"],
    [3, outsideHospital, "hospital_admin"],
    [4, patient, "patient"],
  ] as const) {
    const email = `operational-${tag.toLowerCase()}-${i}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, "Synthetic operations fixture", role],
    );
    if (i === 4) patientId = r.insertId;
    assert.equal(
      (
        await c
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
test("synthetic nonprescription batch and scoped stock adjustment preserve balance under concurrent removals", async () => {
  const data = (await pharmacy.get(base + "/pharmacy")).body.data;
  assert.ok(data.catalog.length > 0);
  const item = data.catalog[0];
  assert.equal(
    (await outsidePharmacy.get(base + "/pharmacy")).body.data.batches.length,
    0,
  );
  assert.equal((await patient.get(base + "/pharmacy")).status, 403);
  const b = {
    organizationId: item.organizationId,
    medicineId: item.medicineId,
    batchLabel: "DEMO-BATCH-" + tag,
    quantity: 5,
    expiryDate: todayIST(Date.now() + 86400000),
  };
  assert.equal(
    (await post(outsidePharmacy, "/pharmacy/batches", b)).status,
    404,
  );
  const create = await post(pharmacy, "/pharmacy/batches", b);
  assert.equal(create.status, 201);
  const bid = create.body.data.id,
    path = "/pharmacy/batches/" + bid + "/stock";
  assert.equal(
    (
      await patch(outsidePharmacy, path, {
        action: "REMOVE",
        quantity: 1,
        reason: "training_adjustment",
      })
    ).status,
    404,
  );
  const both = await Promise.all([
    patch(pharmacy, path, {
      action: "REMOVE",
      quantity: 4,
      reason: "training_adjustment",
    }),
    patch(pharmacy, path, {
      action: "REMOVE",
      quantity: 4,
      reason: "training_adjustment",
    }),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const batches = (await pharmacy.get(base + "/pharmacy")).body.data.batches;
  assert.equal(batches.find((x: any) => x.id === bid).quantity, 1);
  const movements = (
    await pharmacy.get(base + "/pharmacy/batches/" + bid + "/movements")
  ).body.data;
  assert.equal(movements.length, 2);
  assert.equal(movements[0].balanceAfter, 1);
  assert.equal(movements[0].actorId, undefined);
  assert.equal(
    (
      await outsidePharmacy.get(
        base + "/pharmacy/batches/" + bid + "/movements",
      )
    ).status,
    404,
  );
});
test("synthetic reviewed lab request supports bounded ordered sample-chain stages and membership denial", async () => {
  // Existing public catalog shape can vary, use the real scoped synthetic membership/catalog FK directly for fixture.
  const [source] = await pool.query<any[]>(
    "SELECT c.lab_id,c.test_id FROM lab_catalog c JOIN organization_members m ON m.organization_id=c.lab_id JOIN users u ON u.id=m.user_id WHERE u.email='lab_technician@demo.invalid' LIMIT 1",
  );
  assert.ok(source.length);
  const r = await execute(
    pool,
    "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date,status) VALUES(?,?,?,?,'REVIEWED')",
    [patientId, source[0].lab_id, source[0].test_id, todayIST()],
  );
  const rid = r.insertId,
    p = "/laboratory/" + rid;
  assert.equal(
    (await post(outsideLab, p + "/start", { confirmedTraining: true })).status,
    404,
  );
  const started = await post(lab, p + "/start", { confirmedTraining: true });
  assert.equal(started.status, 201);
  assert.match(started.body.data.sampleReference, /^DEMO-SAMPLE-[A-F0-9]{16}$/);
  assert.equal(
    (await post(lab, p + "/start", { confirmedTraining: true })).status,
    409,
  );
  assert.equal(
    (
      await patch(lab, p + "/stage", {
        stage: "COMPLETED",
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  for (const stage of ["RECEIVED", "PROCESSING", "COMPLETED"])
    assert.equal(
      (await patch(lab, p + "/stage", { stage, confirmedTraining: true }))
        .status,
      200,
    );
  assert.equal(
    (
      await patch(lab, p + "/stage", {
        stage: "CANCELLED",
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  assert.equal((await outsideLab.get(base + p + "/history")).status, 404);
  const h = (await lab.get(base + p + "/history")).body.data;
  assert.deepEqual(
    h.map((x: any) => x.stage),
    ["REGISTERED", "RECEIVED", "PROCESSING", "COMPLETED"],
  );
  assert.equal(h[0].actorId, undefined);
  const row = (await lab.get(base + "/laboratory")).body.data.requests.find(
    (x: any) => x.requestId === rid,
  );
  assert.equal(row.stage, "COMPLETED");
  assert.equal(row.patientId, undefined);
  assert.equal(row.result, undefined);
});
test("synthetic hospital shift conflicts, equipment lifecycle and redacted bed provenance are scoped", async () => {
  const data = (await hospital.get(base + "/hospital")).body.data;
  assert.ok(data.organizations.length && data.staff.length);
  const staff = data.staff[0],
    shiftDate = todayIST(Date.now() + 40 * 86400000),
    b = {
      organizationId: staff.organizationId,
      staffId: staff.userId,
      shiftDate,
      startTime: "10:00",
      endTime: "14:00",
    };
  assert.equal(
    (await outsideHospital.get(base + "/hospital")).body.data.staff.length,
    0,
  );
  assert.equal(
    (await post(outsideHospital, "/hospital/shifts", b)).status,
    404,
  );
  const first = await post(hospital, "/hospital/shifts", b);
  assert.equal(first.status, 201);
  assert.equal(
    (
      await post(hospital, "/hospital/shifts", {
        ...b,
        startTime: "12:00",
        endTime: "15:00",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post(hospital, "/hospital/shifts", {
        ...b,
        startTime: "14:00",
        endTime: "16:00",
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await patch(
        outsideHospital,
        "/hospital/shifts/" + first.body.data.id + "/cancel",
        {},
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await patch(
        hospital,
        "/hospital/shifts/" + first.body.data.id + "/cancel",
        {},
      )
    ).status,
    200,
  );
  assert.equal((await post(hospital, "/hospital/shifts", b)).status, 201);
  const equipment = await post(hospital, "/hospital/equipment", {
    organizationId: staff.organizationId,
    label: "Demo Equipment " + tag,
    category: "training_device",
  });
  assert.equal(equipment.status, 201);
  const p = "/hospital/equipment/" + equipment.body.data.id + "/status";
  assert.equal(
    (await patch(outsideHospital, p, { status: "MAINTENANCE" })).status,
    404,
  );
  assert.equal(
    (await patch(hospital, p, { status: "MAINTENANCE" })).status,
    200,
  );
  assert.equal((await patch(hospital, p, { status: "RETIRED" })).status, 200);
  assert.equal((await patch(hospital, p, { status: "AVAILABLE" })).status, 409);
  const current = (await hospital.get(base + "/hospital")).body.data;
  assert.equal(
    current.equipment.find((x: any) => x.id === equipment.body.data.id).status,
    "RETIRED",
  );
  assert.ok(current.beds.length);
  assert.ok(
    current.beds.every(
      (x: any) =>
        typeof x.reserved === "boolean" &&
        x.patientId === undefined &&
        x.patientName === undefined,
    ),
  );
});
