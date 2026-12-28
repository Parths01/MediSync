import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic database required");
const app = createApp(),
  one = request.agent(app),
  two = request.agent(app),
  outsideLab = request.agent(app),
  pharmacy = request.agent(app),
  outsidePharmacy = request.agent(app),
  patient = request.agent(app);
const tag = randomUUID().slice(0, 8).toUpperCase(),
  pw = "synthetic-supply-test-only!",
  origin = config.CLIENT_URL,
  op = "/api/v1/operational-tools",
  lab = "/api/v1/demo-lab-assignment",
  supply = "/api/v1/demo-pharmacy-supply";
let oneId: number,
  twoId: number,
  outsideLabId: number,
  pharmId: number,
  patientId: number,
  labOrg: number,
  pharmOrg: number,
  medicineId: number,
  testId: number;
const today = todayIST(),
  soon = todayIST(Date.now() + 86400000),
  yesterday = todayIST(Date.now() - 86400000);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, a, role] of [
    [1, one, "lab_technician"],
    [2, two, "lab_technician"],
    [3, outsideLab, "lab_technician"],
    [4, pharmacy, "pharmacist"],
    [5, outsidePharmacy, "pharmacist"],
    [6, patient, "patient"],
  ] as const) {
    const email = `supply-${tag.toLowerCase()}-${i}@demo.invalid`;
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo supply staff ${i}`, role],
    );
    if (i === 1) oneId = u.insertId;
    if (i === 2) twoId = u.insertId;
    if (i === 3) outsideLabId = u.insertId;
    if (i === 4) pharmId = u.insertId;
    if (i === 6) patientId = u.insertId;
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
  labOrg = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'laboratory','Pune',TRUE)",
      [`Demo lab ${tag}`],
    )
  ).insertId;
  pharmOrg = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'pharmacy','Pune',TRUE)",
      [`Demo pharmacy ${tag}`],
    )
  ).insertId;
  for (const [org, u] of [
    [labOrg, oneId],
    [labOrg, twoId],
    [pharmOrg, pharmId],
  ])
    await execute(
      pool,
      "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
      [org, u],
    );
  testId = (
    await execute(
      pool,
      "INSERT INTO lab_tests(name,category,is_demo) VALUES(?,'Demo',TRUE)",
      [`Demo lab test ${tag}`],
    )
  ).insertId;
  medicineId = (
    await execute(
      pool,
      "INSERT INTO medicines(name,category,prescription_required,is_demo) VALUES(?,'Demo',FALSE,TRUE)",
      [`Demo nonprescription ${tag}`],
    )
  ).insertId;
  await execute(pool, "INSERT INTO lab_catalog(lab_id,test_id) VALUES(?,?)", [
    labOrg,
    testId,
  ]);
  await execute(
    pool,
    "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
    [pharmOrg, medicineId],
  );
});
after(async () => pool.end());
const post = (a: typeof one, path: string, body: unknown) =>
  a.post(path).set("Origin", origin).send(body);
const patch = (a: typeof one, path: string, body: unknown) =>
  a.patch(path).set("Origin", origin).send(body);
async function requestFixture() {
  return (
    await execute(
      pool,
      "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date,status) VALUES(?,?,?,?,'REVIEWED')",
      [patientId, labOrg, testId, today],
    )
  ).insertId;
}
test("actual scoped sample assignment, legacy claim, transfer, stale reclaim and immutable custody metadata", async () => {
  const req = await requestFixture(),
    path = lab + "/samples/" + req,
    start = op + "/laboratory/" + req + "/start",
    stage = op + "/laboratory/" + req + "/stage";
  assert.equal(
    (await post(outsideLab, start, { confirmedTraining: true })).status,
    404,
  );
  assert.equal(
    (
      await post(one, start, {
        confirmedTraining: true,
        technicianId: outsideLabId,
      })
    ).status,
    404,
  );
  assert.equal(
    (await post(one, start, { confirmedTraining: true, technicianId: twoId }))
      .status,
    201,
  );
  const roster = await one.get(lab).query({ organizationId: labOrg });
  assert.equal(roster.status, 200);
  assert.deepEqual(
    roster.body.data.technicians.map((x: any) => x.id),
    [oneId, twoId],
  );
  const row = roster.body.data.assignments.find(
    (x: any) => x.requestId === req,
  );
  assert.equal(row.assignedTechnicianId, twoId);
  assert.equal(row.assignment, "OTHER");
  assert.ok(!JSON.stringify(roster.body).includes("patientId"));
  assert.equal(
    (await outsideLab.get(lab).query({ organizationId: labOrg })).status,
    404,
  );
  assert.equal(
    (await patient.get(lab).query({ organizationId: labOrg })).status,
    403,
  );
  assert.equal(
    (await patch(one, stage, { stage: "RECEIVED", confirmedTraining: true }))
      .status,
    409,
  );
  assert.equal((await patch(one, path, { action: "release" })).status, 409);
  assert.equal(
    (await patch(two, stage, { stage: "RECEIVED", confirmedTraining: true }))
      .status,
    200,
  );
  assert.equal(
    (await patch(two, path, { action: "transfer", technicianId: oneId })).body
      .data.assignedTechnicianId,
    oneId,
  );
  assert.equal(
    (await patch(two, stage, { stage: "PROCESSING", confirmedTraining: true }))
      .status,
    409,
  );
  assert.equal(
    (await patch(one, stage, { stage: "PROCESSING", confirmedTraining: true }))
      .status,
    200,
  );
  assert.equal(
    (await patch(one, path, { action: "release" })).body.data.assignment,
    "UNASSIGNED",
  );
  const claims = await Promise.all([
    patch(one, path, { action: "claim" }),
    patch(two, path, { action: "claim" }),
  ]);
  assert.deepEqual(claims.map((r) => r.status).sort(), [200, 409]);
  const winner = claims[0].status === 200 ? one : two,
    loser = winner === one ? two : one,
    winnerId = winner === one ? oneId : twoId,
    loserId = winner === one ? twoId : oneId;
  // Simulate roster removal; only the remaining active member may reclaim.
  await execute(
    pool,
    "DELETE FROM organization_members WHERE organization_id=? AND user_id=?",
    [labOrg, winnerId],
  );
  assert.equal(
    (
      await patch(winner, stage, {
        stage: "COMPLETED",
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (await patch(loser, path, { action: "claim" })).body.data
      .assignedTechnicianId,
    loserId,
  );
  assert.equal(
    (await patch(loser, stage, { stage: "COMPLETED", confirmedTraining: true }))
      .status,
    200,
  );
  assert.equal((await patch(loser, path, { action: "release" })).status, 409);
  const history = await loser.get(path + "/history");
  assert.equal(history.status, 200);
  assert.deepEqual(
    history.body.data.map((h: any) => h.action),
    ["REGISTER", "TRANSFER", "RELEASE", "CLAIM", "CLAIM"],
  );
  const last = history.body.data.at(-1);
  assert.equal(last.previousTechnicianId, winnerId);
  assert.equal(last.nextTechnicianId, loserId);
  assert.equal((await outsideLab.get(path + "/history")).status, 404);
  // A pre-migration unassigned sample cannot advance until explicit claim.
  const old = await requestFixture();
  await execute(
    pool,
    "INSERT INTO demo_lab_samples(request_id,sample_reference,stage) VALUES(?,?,'REGISTERED')",
    [old, `DEMO-SAMPLE-LEGACY-${tag}`],
  );
  assert.equal(
    (
      await patch(loser, op + "/laboratory/" + old + "/stage", {
        stage: "RECEIVED",
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (await patch(loser, lab + "/samples/" + old, { action: "claim" })).status,
    200,
  );
  assert.equal(
    (
      await patch(loser, op + "/laboratory/" + old + "/stage", {
        stage: "RECEIVED",
        confirmedTraining: true,
      })
    ).status,
    200,
  );
});
test("actual scoped supplier and repeated purchase exercise receives stock once with movement provenance and expiry analytics", async () => {
  const batch = (
    await execute(
      pool,
      "INSERT INTO demo_pharmacy_batches(pharmacy_id,medicine_id,batch_label,quantity,expiry_date) VALUES(?,?,?,5,?)",
      [pharmOrg, medicineId, "DEMO-BATCH-" + tag, soon],
    )
  ).insertId;
  const expired = (
    await execute(
      pool,
      "INSERT INTO demo_pharmacy_batches(pharmacy_id,medicine_id,batch_label,quantity,expiry_date) VALUES(?,?,?,2,?)",
      [pharmOrg, medicineId, "DEMO-BATCH-EX-" + tag, yesterday],
    )
  ).insertId;
  const unknown = (
    await execute(
      pool,
      "INSERT INTO demo_pharmacy_batches(pharmacy_id,medicine_id,batch_label,quantity,expiry_date) VALUES(?,?,?,3,NULL)",
      [pharmOrg, medicineId, "DEMO-BATCH-NULL-" + tag],
    )
  ).insertId;
  assert.equal(
    (
      await post(outsidePharmacy, supply + "/suppliers", {
        organizationId: pharmOrg,
        label: "DEMO-SUPPLIER-A",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await post(pharmacy, supply + "/suppliers", {
        organizationId: pharmOrg,
        label: "UNVERIFIED CONTACT",
      })
    ).status,
    400,
  );
  const supplier = await post(pharmacy, supply + "/suppliers", {
    organizationId: pharmOrg,
    label: "DEMO-SUPPLIER-A",
  });
  assert.equal(supplier.status, 201);
  const sid = supplier.body.data.id;
  assert.equal(
    (
      await post(pharmacy, supply + "/suppliers", {
        organizationId: pharmOrg,
        label: "DEMO-SUPPLIER-A",
      })
    ).status,
    409,
  );
  const input = (batchId: number, quantity: number) => ({
    organizationId: pharmOrg,
    supplierId: sid,
    batchId,
    quantity,
  });
  assert.equal(
    (await post(pharmacy, supply + "/purchases", input(expired, 2))).status,
    409,
  );
  assert.equal(
    (await post(pharmacy, supply + "/purchases", input(unknown, 2))).status,
    409,
  );
  assert.equal(
    (await post(pharmacy, supply + "/purchases", input(batch, 10000))).status,
    409,
  );
  const purchase = await post(pharmacy, supply + "/purchases", input(batch, 7));
  assert.equal(purchase.status, 201);
  const pid = purchase.body.data.id,
    p = supply + "/purchases/" + pid;
  assert.equal(
    (await post(pharmacy, supply + "/purchases", input(batch, 2))).status,
    409,
  );
  assert.equal(
    (await patch(outsidePharmacy, p, { action: "receive" })).status,
    404,
  );
  const concurrent = await Promise.all([
    patch(pharmacy, p, { action: "receive" }),
    patch(pharmacy, p, { action: "receive" }),
  ]);
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [200, 409]);
  const received = concurrent.find((x) => x.status === 200)!.body.data;
  assert.equal(received.status, "RECEIVED");
  assert.ok(received.receivedMovementId > 0);
  const [stock] = await rows<{ quantity: number }>(
    pool,
    "SELECT quantity FROM demo_pharmacy_batches WHERE id=?",
    [batch],
  );
  assert.equal(Number(stock?.quantity), 12);
  const moves = await rows<{
    id: number;
    quantity: number;
    balanceAfter: number;
  }>(
    pool,
    "SELECT id,quantity,balance_after AS balanceAfter FROM demo_pharmacy_stock_movements WHERE batch_id=?",
    [batch],
  );
  assert.equal(moves.length, 1);
  assert.equal(Number(moves[0]?.id), received.receivedMovementId);
  assert.equal(Number(moves[0]?.quantity), 7);
  assert.equal(Number(moves[0]?.balanceAfter), 12);
  const next = await post(pharmacy, supply + "/purchases", input(batch, 1));
  assert.equal(next.status, 201);
  assert.equal(
    (
      await patch(pharmacy, supply + "/purchases/" + next.body.data.id, {
        action: "cancel",
      })
    ).body.data.status,
    "CANCELLED",
  );
  assert.equal(
    (
      await patch(pharmacy, supply + "/purchases/" + next.body.data.id, {
        action: "receive",
      })
    ).status,
    409,
  );
  const snapshot = await pharmacy
    .get(supply + "/analytics")
    .query({ organizationId: pharmOrg });
  assert.equal(snapshot.status, 200);
  const a = snapshot.body.data;
  assert.equal(a.batchCount, 3);
  assert.equal(a.unitCount, 17);
  assert.equal(a.expiredBatchCount, 1);
  assert.equal(a.expiredUnits, 2);
  assert.equal(a.expiringSoonUnits, 12);
  assert.equal(a.unknownExpiryUnits, 3);
  assert.equal(a.supplierCount, 1);
  assert.deepEqual(a.purchases, {
    requested: 0,
    received: 1,
    cancelled: 1,
    receivedUnits: 7,
  });
  assert.deepEqual(a.movements, { addedUnits: 7, removedUnits: 0 });
  assert.equal(
    (
      await outsidePharmacy
        .get(supply + "/analytics")
        .query({ organizationId: pharmOrg })
    ).status,
    404,
  );
  assert.equal(
    (await patient.get(supply).query({ organizationId: pharmOrg })).status,
    403,
  );
  const list = await pharmacy.get(supply).query({ organizationId: pharmOrg });
  assert.equal(list.status, 200);
  assert.equal(list.body.data.suppliers[0].label, "DEMO-SUPPLIER-A");
  assert.equal(list.body.data.purchases.length, 2);
});
