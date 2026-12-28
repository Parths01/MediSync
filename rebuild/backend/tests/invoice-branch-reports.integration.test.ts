import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  admin = request.agent(app),
  hospital = request.agent(app),
  outside = request.agent(app),
  doctor = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "synthetic-invoice-branch-only!",
  tag = randomUUID().slice(0, 8);
const invoices = "/api/v1/demo-training-invoices",
  report = "/api/v1/admin/reports",
  branches = "/api/v1/demo-hospital-branch-reports",
  hospitalAdmin = "/api/v1/demo-hospital-admin";
const cohort = "2021-03-14 05:00:00",
  cohortDate = { from: "2021-03-14", to: "2021-03-14" },
  date = todayIST(Date.now() + 86400000),
  dayRange = { from: date, to: date };
let uid: number,
  hid: number,
  otherHid: number,
  hospitalUser: number,
  outsideUser: number,
  doctorUser: number,
  doctorId: number;
const post = (a: typeof owner, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const patch = (a: typeof owner, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
const binary = (res: any, cb: (e: Error | null, data?: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (x: Buffer) => chunks.push(Buffer.from(x)));
  res.on("error", cb);
  res.on("end", () => cb(null, Buffer.concat(chunks)));
};
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, a, role] of [
    [1, owner, "patient"],
    [2, other, "patient"],
    [3, admin, "super_admin"],
    [4, hospital, "hospital_admin"],
    [5, outside, "hospital_admin"],
    [6, doctor, "doctor"],
  ] as const) {
    const email = `invoice-branch-${tag}-${i}@demo.invalid`;
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at,created_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP(),?)",
      [email, hash, `Demo confidential branch ${i}`, role, cohort],
    );
    if (i === 1) uid = u.insertId;
    if (i === 4) hospitalUser = u.insertId;
    if (i === 5) outsideUser = u.insertId;
    if (i === 6) doctorUser = u.insertId;
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  }
  hid = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo,created_at) VALUES(?,'hospital','Pune',TRUE,?)",
      [`Demo Branch Hospital ${tag}`, cohort],
    )
  ).insertId;
  otherHid = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo,created_at) VALUES(?,'hospital','Pune',TRUE,?)",
      [`Demo Other Hospital ${tag}`, cohort],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?),(?,?),(?,?)",
    [hid, hospitalUser, hid, doctorUser, otherHid, outsideUser],
  );
  const [spec] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(spec);
  doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,organization_id,specialty_id,city,is_demo) VALUES(?,?,?,'Pune',TRUE)",
      [doctorUser, hid, spec.id],
    )
  ).insertId;
});
after(async () => pool.end());
test("actual fictional invoice durable line, single randomized attempt, refund immutability and redacted growth/financial exports", async () => {
  assert.equal(
    (await post(owner, invoices, { confirmedTraining: false })).status,
    400,
  );
  const made = await post(owner, invoices, { confirmedTraining: true });
  assert.equal(made.status, 201);
  const inv = made.body.data,
    id = inv.id;
  assert.equal(inv.status, "PENDING");
  assert.deepEqual(inv.line, {
    label: "DEMO_TRAINING_LINE",
    quantity: 1,
    unitPaise: 10000,
    totalPaise: 10000,
  });
  assert.equal(inv.payment, null);
  assert.equal(
    (
      await post(other, invoices + "/" + id + "/attempt", {
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  const attempts = await Promise.all([
    post(owner, invoices + "/" + id + "/attempt", { confirmedTraining: true }),
    post(owner, invoices + "/" + id + "/attempt", { confirmedTraining: true }),
  ]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
  const result = attempts.find((r) => r.status === 200)!.body.data;
  assert.ok(["SUCCEEDED", "DECLINED"].includes(result.status));
  let refundId = id,
    paymentId = result.payment.id;
  const [one] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_payment_simulations WHERE patient_id=?",
    [uid],
  );
  assert.equal(Number(one?.n), 1);
  if (result.status === "DECLINED") {
    assert.equal(
      (
        await post(owner, invoices + "/" + id + "/refund", {
          confirmedTraining: true,
        })
      ).status,
      409,
    );
    // Deterministic explicitly fictional success fixture exercises refund
    // regardless of the genuine random outcome observed above.
    paymentId = (
      await execute(
        pool,
        "INSERT INTO demo_payment_simulations(patient_id,reference,status) VALUES(?,?,'SIMULATED_SUCCESS')",
        [uid, "DEMO-" + randomBytes(12).toString("hex").toUpperCase()],
      )
    ).insertId;
    refundId = (
      await execute(
        pool,
        "INSERT INTO demo_training_invoices(patient_id,reference,status,payment_simulation_id) VALUES(?,?,'SUCCEEDED',?)",
        [
          uid,
          "DEMO-INVOICE-" + randomBytes(12).toString("hex").toUpperCase(),
          paymentId,
        ],
      )
    ).insertId;
    await execute(
      pool,
      "INSERT INTO demo_training_invoice_events(invoice_id,status) VALUES(?,'PENDING'),(?,'SUCCEEDED')",
      [refundId, refundId],
    );
  }
  const refunds = await Promise.all([
    post(owner, invoices + "/" + refundId + "/refund", {
      confirmedTraining: true,
    }),
    post(owner, invoices + "/" + refundId + "/refund", {
      confirmedTraining: true,
    }),
  ]);
  assert.deepEqual(refunds.map((r) => r.status).sort(), [200, 409]);
  const refunded = refunds.find((r) => r.status === 200)!.body.data;
  assert.equal(refunded.status, "REFUNDED");
  assert.equal(refunded.payment.status, "SIMULATED_SUCCESS");
  assert.deepEqual(
    refunded.history.map((x: any) => x.status),
    ["PENDING", "SUCCEEDED", "REFUNDED"],
  );
  const [unchanged] = await rows<{ status: string }>(
    pool,
    "SELECT status FROM demo_payment_simulations WHERE id=?",
    [paymentId],
  );
  assert.equal(unchanged?.status, "SIMULATED_SUCCESS");
  const pending = await post(owner, invoices, { confirmedTraining: true });
  assert.equal(pending.status, 201);
  assert.equal((await other.get(invoices)).body.data.items.length, 0);
  assert.equal(
    (await other.get(invoices + "/" + refundId + "/document.pdf")).status,
    404,
  );
  const pdf = await owner
    .get(invoices + "/" + refundId + "/document.pdf")
    .buffer(true)
    .parse(binary);
  assert.equal(pdf.status, 200);
  assert.ok((await PDFDocument.load(pdf.body)).getPageCount() === 1);
  const csv = await owner.get(invoices + "/report.csv");
  assert.equal(csv.status, 200);
  assert.ok(csv.text.includes("no_actual_charge"));
  assert.ok(csv.text.includes("REFUNDED"));
  // Isolated historical cohort controls exact growth and financial counts.
  await execute(
    pool,
    "UPDATE demo_training_invoices SET created_at=? WHERE patient_id=?",
    [cohort, uid],
  );
  await execute(
    pool,
    "UPDATE demo_payment_simulations SET created_at=? WHERE patient_id=?",
    [cohort, uid],
  );
  const r = await admin.get(report).query(cohortDate);
  assert.equal(r.status, 200);
  const data = r.body.data;
  assert.equal(data.growth.length, 1);
  assert.equal(data.growth[0].accountsCreated, 6);
  assert.equal(data.growth[0].organizationsCreated, 2);
  const expectedInvoices = result.status === "DECLINED" ? 3 : 2;
  assert.equal(data.growth[0].invoiceExercisesCreated, expectedInvoices);
  const states = data.paymentTraining.invoiceStates;
  assert.equal(
    states.find((s: any) => s.status === "REFUNDED").illustrativePaise,
    10000,
  );
  assert.equal(states.find((s: any) => s.status === "PENDING").count, 1);
  assert.equal(states.find((s: any) => s.status === "SUCCEEDED").count, 0);
  assert.equal(
    data.paymentTraining.paymentScenarios.linkedToInvoiceCount,
    expectedInvoices - 1,
  );
  assert.equal(data.systemHealth.database, "REACHABLE");
  assert.ok(data.systemHealth.migrationCount >= 43);
  const observed = data.systemHealth.queryObservation;
  assert.ok(
    observed.sampleCount > 0 && observed.sampleCount <= observed.windowCapacity,
  );
  assert.ok(observed.slowCount <= observed.sampleCount);
  assert.ok(observed.failedCount <= observed.sampleCount);
  assert.ok(observed.p95Ms >= 0);
  assert.deepEqual(Object.keys(observed).sort(), [
    "failedCount",
    "p95Ms",
    "sampleCount",
    "slowCount",
    "slowThresholdMs",
    "windowCapacity",
  ]);
  assert.ok(!JSON.stringify(data).includes("confidential"));
  assert.equal((await owner.get(report).query(cohortDate)).status, 403);
  const rcsv = await admin
    .get(report + "/download")
    .query({ ...cohortDate, format: "csv" });
  assert.ok(
    rcsv.text.includes('"invoiceState","REFUNDED illustrative paise",10000'),
  );
  assert.ok(rcsv.text.includes("No real revenue"));
  const xlsx = await admin
    .get(report + "/download")
    .query({ ...cohortDate, format: "xlsx" })
    .buffer(true)
    .parse(binary);
  assert.equal(xlsx.status, 200);
  assert.ok(xlsx.body.includes(Buffer.from("invoiceExercisesCreated")));
  const daily = await admin
    .get(report + "/download")
    .query({ from: "2021-03-01", to: "2021-03-31", format: "pdf" })
    .buffer(true)
    .parse(binary);
  assert.equal(daily.status, 200);
  assert.ok((await PDFDocument.load(daily.body)).getPageCount() > 0);
});
test("actual explicitly allocated hospital resource branch reports and unassigned appointment metadata", async () => {
  const branch = async (org: number, label: string) =>
    (
      await execute(
        pool,
        "INSERT INTO demo_hospital_branches(hospital_id,label,city) VALUES(?,?,'Pune')",
        [org, label],
      )
    ).insertId;
  const a = await branch(hid, "Demo Branch A " + tag),
    b = await branch(hid, "Demo Branch B " + tag),
    foreign = await branch(otherHid, "Demo Foreign " + tag);
  const dep = (
    await execute(
      pool,
      "INSERT INTO demo_hospital_departments(branch_id,label,type) VALUES(?,'Demo department','administration')",
      [a],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_hospital_staff_assignments(hospital_id,staff_id,branch_id,department_id) VALUES(?,?,?,?)",
    [hid, doctorUser, a, dep],
  );
  const room = (
    await execute(
      pool,
      "INSERT INTO demo_hospital_training_rooms(branch_id,label) VALUES(?,'Demo room')",
      [a],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_hospital_training_room_sessions(room_id,session_date,starts_at,ends_at,status) VALUES(?,?,'10:00:00','11:00:00','PLANNED')",
    [room, date],
  );
  const ward = (
    await execute(
      pool,
      "INSERT INTO hospital_wards(hospital_id,name) VALUES(?,'Demo ward A')",
      [hid],
    )
  ).insertId;
  const otherWard = (
    await execute(
      pool,
      "INSERT INTO hospital_wards(hospital_id,name) VALUES(?,'Demo ward unassigned')",
      [hid],
    )
  ).insertId;
  const bed = (
    await execute(
      pool,
      "INSERT INTO hospital_beds(ward_id,bed_label,bed_type) VALUES(?,'Demo bed A','general')",
      [ward],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO hospital_beds(ward_id,bed_label,bed_type) VALUES(?,'Demo bed B','general')",
    [otherWard],
  );
  const equipment = (
    await execute(
      pool,
      "INSERT INTO demo_hospital_equipment(hospital_id,label,category) VALUES(?,'Demo equipment','facility')",
      [hid],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_hospital_maintenance(equipment_id,planned_date) VALUES(?,?)",
    [equipment, date],
  );
  const shift = (
    await execute(
      pool,
      "INSERT INTO demo_hospital_shifts(hospital_id,staff_id,shift_date,start_time,end_time) VALUES(?,?,?,'09:00:00','10:00:00')",
      [hid, doctorUser, date],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO hospital_intake_requests(patient_id,hospital_id,bed_id,requested_date,notes,status) VALUES(?,?,?,?,'Demo confidential intake','REQUESTED')",
    [uid, hid, bed, date],
  );
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_SUB(CONCAT(?,' 10:00:00'),INTERVAL 330 MINUTE),DATE_SUB(CONCAT(?,' 10:30:00'),INTERVAL 330 MINUTE))",
      [doctorId, date, date],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo confidential appointment','PENDING')",
    [uid, slot],
  );
  const path = branches + "/" + hid;
  assert.equal((await owner.get(path).query(dayRange)).status, 403);
  assert.equal((await outside.get(path).query(dayRange)).status, 404);
  const initial = (await hospital.get(path).query(dayRange)).body.data;
  assert.equal(initial.unassigned.wards, 2);
  assert.equal(initial.unassigned.appointments.pending, 1);
  const link = (kind: string, id: number, branchId: number | null) =>
    patch(hospital, path + "/allocations/" + kind + "/" + id, {
      branchId,
      confirmedTraining: true,
    });
  assert.equal((await link("ward", ward, foreign)).status, 404);
  assert.equal(
    (
      await patch(outside, path + "/allocations/ward/" + ward, {
        branchId: a,
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  assert.equal((await link("ward", ward, a)).status, 200);
  assert.equal((await link("equipment", equipment, a)).status, 200);
  assert.equal((await link("shift", shift, b)).status, 200);
  const got = await hospital.get(path).query(dayRange);
  assert.equal(got.status, 200);
  const data = got.body.data,
    c = data.branches.find((x: any) => x.branchId === a).counts,
    bc = data.branches.find((x: any) => x.branchId === b).counts;
  assert.equal(c.activeStaff, 1);
  assert.equal(c.activeDepartments, 1);
  assert.equal(c.roomSessions.planned, 1);
  assert.equal(c.wards, 1);
  assert.equal(c.beds, 1);
  assert.equal(c.equipment.available, 1);
  assert.equal(c.maintenance.planned, 1);
  assert.equal(c.intakeRequests.requested, 1);
  assert.equal(bc.shifts.active, 1);
  assert.equal(data.unassigned.wards, 1);
  assert.equal(data.unassigned.appointments.pending, 1);
  assert.equal(c.appointments.pending, 0);
  assert.ok(!JSON.stringify(data).includes("confidential"));
  assert.ok(!JSON.stringify(data).includes("patientId"));
  const csv = await hospital
    .get(path + "/download")
    .query({ ...dayRange, format: "csv" });
  assert.equal(csv.status, 200);
  assert.ok(csv.text.includes("UNASSIGNED"));
  assert.ok(csv.text.includes("Branch " + a));
  const pdf = await hospital
    .get(path + "/download")
    .query({ ...dayRange, format: "pdf" })
    .buffer(true)
    .parse(binary);
  assert.equal(pdf.status, 200);
  assert.ok((await PDFDocument.load(pdf.body)).getPageCount() > 0);
  const xlsx = await hospital
    .get(path + "/download")
    .query({ ...dayRange, format: "xlsx" })
    .buffer(true)
    .parse(binary);
  assert.equal(xlsx.status, 200);
  assert.ok(xlsx.body.includes(Buffer.from("UNASSIGNED")));
  assert.equal(
    (
      await patch(
        hospital,
        hospitalAdmin + "/" + hid + "/branches/" + b + "/archive",
        { confirmArchive: true },
      )
    ).status,
    409,
  );
  assert.equal((await link("shift", shift, null)).status, 200);
  assert.equal(
    (
      await patch(
        hospital,
        hospitalAdmin + "/" + hid + "/branches/" + b + "/archive",
        { confirmArchive: true },
      )
    ).status,
    200,
  );
  assert.equal((await link("shift", shift, b)).status, 404);
  const after = (await hospital.get(path).query(dayRange)).body.data;
  assert.equal(after.unassigned.shifts.active, 1);
});
