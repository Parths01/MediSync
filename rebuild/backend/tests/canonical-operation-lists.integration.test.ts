import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool, rows } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixtures only");
const app = createApp(),
  origin = config.CLIENT_URL;
type Agent = ReturnType<typeof request.agent>;
const tag = randomUUID().slice(0, 8);
async function actor(role: string, name = "Demo canonical fixture") {
  const a = request.agent(app),
    email = "canonical-" + randomUUID() + "@demo.invalid",
    password = "Fictional-canonical-test-only!";
  const insert = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, await bcrypt.hash(password, 10), name, role],
  );
  assert.equal(
    (
      await a
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password })
    ).status,
    200,
  );
  return { a, uid: insert.insertId };
}
async function hospital(label: string) {
  return (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      ["Demo canonical " + label],
    )
  ).insertId;
}
async function member(hid: number, uid: number) {
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [hid, uid],
  );
}
const page = (
  a: Agent,
  path: string,
  q: Record<string, string | number> = {},
) => a.get("/api/v1/" + path).query(q);
after(async () => pool.end());
test("canonical department list has SQL totals, literal filter and explicit organization/branch scope", async () => {
  const mine = await actor("hospital_admin"),
    foreign = await actor("hospital_admin"),
    patient = await actor("patient");
  const hid = await hospital(tag + "-a"),
    oid = await hospital(tag + "-b");
  await member(hid, mine.uid);
  await member(oid, foreign.uid);
  const branch = async (h: number) =>
    (
      await execute(
        pool,
        "INSERT INTO demo_hospital_branches(hospital_id,label,city) VALUES(?,'Demo Branch Test','Pune')",
        [h],
      )
    ).insertId;
  const bid = await branch(hid),
    obid = await branch(oid);
  await execute(
    pool,
    "INSERT INTO demo_hospital_departments(branch_id,label,type,status) VALUES(?,'Demo Department %_! A','administration','ACTIVE'),(?,'Demo Department %_! B','facility','ACTIVE'),(?,'Demo Department archive','lab_training','ARCHIVED'),(?,'Demo Department %_! foreign','administration','ACTIVE')",
    [bid, bid, bid, obid],
  );
  const first = await page(mine.a, "departments", {
    hospitalId: hid,
    branchId: bid,
    q: "%_!",
    status: "ACTIVE",
    sort: "title",
    page: 1,
    limit: 1,
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual(first.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(first.body.data.items[0].title, "Demo Department %_! A");
  const second = await page(mine.a, "departments", {
    hospitalId: hid,
    q: "%_!",
    status: "ACTIVE",
    sort: "title",
    page: 2,
    limit: 1,
  });
  assert.equal(second.body.data.items[0].title, "Demo Department %_! B");
  assert.equal(second.body.data.meta.hasMore, false);
  assert.equal(
    (await page(mine.a, "departments", { hospitalId: hid, type: "facility" }))
      .body.data.meta.total,
    1,
  );
  assert.equal(
    (await page(mine.a, "departments", { hospitalId: oid })).status,
    404,
  );
  assert.equal(
    (await page(mine.a, "departments", { hospitalId: hid, branchId: obid }))
      .status,
    404,
  );
  assert.equal(
    (await page(patient.a, "departments", { hospitalId: hid })).status,
    403,
  );
  assert.equal(
    (await page(mine.a, "departments", { hospitalId: hid, limit: 51 })).status,
    400,
  );
});
test("canonical queues list returns only patient, same doctor or organization scope and deterministic paging", async () => {
  const first = await actor("patient"),
    second = await actor("patient"),
    doctor = await actor("doctor", "Demo Doctor %_! " + tag),
    staff = await actor("receptionist"),
    outsider = await actor("receptionist");
  const hid = await hospital(tag + "-q"),
    oid = await hospital(tag + "-x");
  await member(hid, staff.uid);
  await member(oid, outsider.uid);
  const [specialty] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(specialty);
  const did = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,organization_id,specialty_id,city,is_demo) VALUES(?,?,?,'Pune',TRUE)",
      [doctor.uid, hid, specialty.id],
    )
  ).insertId;
  for (const [i, uid, status] of [
    [1, first.uid, "WAITING"],
    [2, first.uid, "CALLED"],
    [3, second.uid, "WAITING"],
  ] as const) {
    const sid = (
      await execute(
        pool,
        "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? HOUR),DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? HOUR))",
        [did, 80 + i * 2, 81 + i * 2],
      )
    ).insertId;
    const apid = (
      await execute(
        pool,
        "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Synthetic queue rehearsal','CONFIRMED')",
        [uid, sid],
      )
    ).insertId;
    await execute(
      pool,
      "INSERT INTO demo_appointment_queue(appointment_id,status) VALUES(?,?)",
      [apid, status],
    );
  }
  const p1 = await page(first.a, "queues", {
    q: "%_!",
    sort: "oldest",
    page: 1,
    limit: 1,
  });
  assert.equal(p1.status, 200);
  assert.deepEqual(p1.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(
    (await page(first.a, "queues", { status: "CALLED" })).body.data.meta.total,
    1,
  );
  assert.equal((await page(second.a, "queues")).body.data.meta.total, 1);
  assert.equal((await page(doctor.a, "queues")).body.data.meta.total, 3);
  assert.equal((await page(staff.a, "queues")).body.data.meta.total, 3);
  assert.equal((await page(outsider.a, "queues")).body.data.meta.total, 0);
  assert.equal(
    (await page(first.a, "queues", { patientId: second.uid })).status,
    400,
  );
  assert.ok(!JSON.stringify(p1.body).includes("Synthetic queue rehearsal"));
});
test("canonical finance views use only existing own fictional invoice, payment and refund records", async () => {
  const first = await actor("patient"),
    second = await actor("patient"),
    staff = await actor("doctor");
  const ref = () =>
    "DEMO-INVOICE-" + randomBytes(12).toString("hex").toUpperCase();
  const payment = async (uid: number) =>
    (
      await execute(
        pool,
        "INSERT INTO demo_payment_simulations(patient_id,reference,status) VALUES(?,?,'SIMULATED_SUCCESS')",
        [uid, "DEMO-" + randomBytes(12).toString("hex").toUpperCase()],
      )
    ).insertId;
  const pid = await payment(first.uid);
  await payment(second.uid);
  const rid = (
    await execute(
      pool,
      "INSERT INTO demo_training_invoices(patient_id,reference,status,payment_simulation_id) VALUES(?,?,'REFUNDED',?)",
      [first.uid, ref(), pid],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_training_invoice_events(invoice_id,status) VALUES(?,'PENDING'),(?,'SUCCEEDED'),(?,'REFUNDED')",
    [rid, rid, rid],
  );
  await execute(
    pool,
    "INSERT INTO demo_training_invoices(patient_id,reference) VALUES(?,?),(?,?)",
    [first.uid, ref(), second.uid, ref()],
  );
  const invoices = await page(first.a, "invoices", {
    limit: 1,
    sort: "recent",
  });
  assert.equal(invoices.status, 200);
  assert.equal(invoices.body.data.meta.total, 2);
  const refund = await page(first.a, "refunds");
  assert.equal(refund.body.data.meta.total, 1);
  assert.equal(refund.body.data.items[0].illustrativeAmountPaise, 10000);
  assert.equal(refund.body.data.simulationOnly, true);
  assert.equal((await page(second.a, "refunds")).body.data.meta.total, 0);
  assert.equal(
    (await page(first.a, "payments", { status: "SIMULATED_SUCCESS" })).body.data
      .meta.total,
    1,
  );
  assert.equal((await page(second.a, "invoices")).body.data.meta.total, 1);
  assert.equal((await page(staff.a, "invoices")).status, 403);
  assert.equal(
    (await page(first.a, "invoices", { status: "PAID" })).status,
    400,
  );
  assert.match(invoices.headers["cache-control"], /no-store/);
});
test("canonical imports expose bounded aggregate receipts to synthetic administrator only", async () => {
  const admin = await actor("super_admin"),
    patient = await actor("patient");
  const name = "canonical-fixture-" + tag;
  await execute(
    pool,
    "INSERT INTO demo_dataset_imports(dataset_id,checksum,row_count) VALUES(?,?,0)",
    [name, randomBytes(32).toString("hex")],
  );
  const receipt = await page(admin.a, "data-imports", {
    q: name,
    status: "IMPORTED",
    limit: 1,
  });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.body.data.meta.total, 1);
  assert.deepEqual(Object.keys(receipt.body.data.items[0]).sort(), [
    "extraRows",
    "id",
    "mappedCount",
    "observedAt",
    "rowCount",
    "status",
    "title",
  ]);
  assert.equal((await page(patient.a, "data-imports")).status, 403);
});
