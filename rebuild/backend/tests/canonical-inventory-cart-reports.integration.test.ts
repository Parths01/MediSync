import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixtures only");
const app = createApp(),
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8);
type Agent = ReturnType<typeof request.agent>;
async function actor(role: string) {
  const a = request.agent(app),
    email = randomUUID() + "@demo.invalid",
    password = "Fictional-canonical-catalog-test!";
  const { insertId: uid } = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, await bcrypt.hash(password, 10), "Demo catalog list fixture", role],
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
  return { a, uid };
}
async function org(type: "pharmacy" | "laboratory") {
  return (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      ["Demo " + tag + " " + randomUUID().slice(0, 8), type],
    )
  ).insertId;
}
async function member(o: number, u: number) {
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [o, u],
  );
}
async function med(name: string, restricted = false) {
  return (
    await execute(
      pool,
      "INSERT INTO medicines(name,category,prescription_required,is_demo) VALUES(?,'Demo',?,TRUE)",
      [name, restricted],
    )
  ).insertId;
}
const page = (
  a: Agent,
  path: string,
  q: Record<string, string | number> = {},
) => a.get("/api/v1/" + path).query(q);
const future = todayIST(Date.now() + 86400000),
  past = todayIST(Date.now() - 86400000);
after(async () => pool.end());
test("canonical inventory SQL paging, expiry classification, literal search, and pharmacy-only scope", async () => {
  const mine = await actor("pharmacist"),
    outside = await actor("pharmacist"),
    patient = await actor("patient");
  const own = await org("pharmacy"),
    foreign = await org("pharmacy");
  await member(own, mine.uid);
  await member(foreign, outside.uid);
  const m = await med("Demo batch %_! " + tag),
    r = await med("Demo restricted " + tag, true);
  for (const [o, d] of [
    [own, m],
    [foreign, m],
    [own, r],
  ])
    await execute(
      pool,
      "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
      [o, d],
    );
  for (const [o, d, label, qty, expiry] of [
    [own, m, "A", 5, future],
    [own, m, "B", 7, future],
    [own, m, "C", 2, past],
    [own, m, "D", 0, future],
    [own, m, "E", 3, null],
    [own, r, "Restricted", 20, future],
    [foreign, m, "Foreign", 30, future],
  ])
    await execute(
      pool,
      "INSERT INTO demo_pharmacy_batches(pharmacy_id,medicine_id,batch_label,quantity,expiry_date) VALUES(?,?,?,?,?)",
      [o, d, label, qty, expiry],
    );
  const query = {
    organizationId: own,
    q: "%_!",
    status: "IN_STOCK",
    sort: "title",
    limit: 1,
  };
  const first = await page(mine.a, "inventory", query);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual(first.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(first.body.data.items[0].batchLabel, "A");
  assert.equal(first.body.data.simulationOnly, true);
  const second = await page(mine.a, "inventory", { ...query, page: 2 });
  assert.equal(second.body.data.items[0].batchLabel, "B");
  const empty = await page(mine.a, "inventory", { ...query, page: 3 });
  assert.equal(empty.body.data.meta.total, 2);
  assert.deepEqual(empty.body.data.items, []);
  for (const status of ["EXPIRED", "OUT_OF_STOCK", "UNKNOWN_EXPIRY"])
    assert.equal(
      (await page(mine.a, "inventory", { organizationId: own, status })).body
        .data.meta.total,
      1,
    );
  assert.equal(
    (await page(mine.a, "inventory", { organizationId: own })).body.data.meta
      .total,
    5,
  );
  assert.equal(
    (await page(outside.a, "inventory", { organizationId: own })).status,
    404,
  );
  assert.equal(
    (await page(patient.a, "inventory", { organizationId: own })).status,
    403,
  );
  assert.equal(
    (await page(mine.a, "inventory", { organizationId: foreign })).status,
    404,
  );
  assert.equal(
    (await page(mine.a, "inventory", { organizationId: own, limit: 51 }))
      .status,
    400,
  );
  assert.equal(
    (await page(mine.a, "inventory", { organizationId: own, status: "FAKE" }))
      .status,
    400,
  );
});
test("canonical cart pages reflect only owner eligible catalog records and composite item identity", async () => {
  const mine = await actor("patient"),
    foreign = await actor("patient"),
    staff = await actor("pharmacist");
  const a = await org("pharmacy"),
    b = await org("pharmacy");
  const m = await med("Demo cart %_! " + tag),
    r = await med("Demo restricted cart " + tag, true);
  for (const [o, d] of [
    [a, m],
    [b, m],
    [a, r],
  ])
    await execute(
      pool,
      "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
      [o, d],
    );
  for (const [u, o, d, qty] of [
    [mine.uid, a, m, 1],
    [mine.uid, b, m, 2],
    [mine.uid, a, r, 3],
    [foreign.uid, a, m, 9],
  ])
    await execute(
      pool,
      "INSERT INTO demo_pharmacy_cart(patient_id,pharmacy_id,medicine_id,quantity) VALUES(?,?,?,?)",
      [u, o, d, qty],
    );
  const first = await page(mine.a, "cart", {
    q: "%_!",
    limit: 1,
    sort: "title",
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.meta.total, 2);
  const second = await page(mine.a, "cart", {
    q: "%_!",
    limit: 1,
    sort: "title",
    page: 2,
  });
  const items = [first.body.data.items[0], second.body.data.items[0]];
  assert.deepEqual(items.map((x) => x.quantity).sort(), [1, 2]);
  assert.equal(new Set(items.map((x) => x.id)).size, 2);
  assert.ok(items.every((x) => x.status === "IN_CART" && !("patientId" in x)));
  assert.equal((await page(mine.a, "cart")).body.data.meta.total, 2);
  assert.equal((await page(foreign.a, "cart")).body.data.items[0].quantity, 9);
  assert.equal((await page(staff.a, "cart")).status, 403);
  assert.equal(
    (await page(mine.a, "cart", { patientId: foreign.uid })).status,
    400,
  );
  assert.equal(
    (await page(mine.a, "cart", { q: "x' OR 1=1 --" })).body.data.meta.total,
    0,
  );
});
test("canonical lab report pages suppress clinical text, foreign patients and technician drafts", async () => {
  const owner = await actor("patient"),
    other = await actor("patient"),
    own = await actor("lab_technician"),
    peer = await actor("lab_technician"),
    outside = await actor("lab_technician");
  const l = await org("laboratory"),
    f = await org("laboratory");
  for (const [o, u] of [
    [l, own.uid],
    [l, peer.uid],
    [f, outside.uid],
  ])
    await member(o, u);
  const t = (
    await execute(
      pool,
      "INSERT INTO lab_tests(name,category,is_demo) VALUES(?,'Demo',TRUE)",
      ["Demo laboratory %_! " + tag],
    )
  ).insertId;
  for (const o of [l, f])
    await execute(pool, "INSERT INTO lab_catalog(lab_id,test_id) VALUES(?,?)", [
      o,
      t,
    ]);
  async function booking(u: number, o: number) {
    return (
      await execute(
        pool,
        "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date,status,is_demo) VALUES(?,?,?,?,'REVIEWED',TRUE)",
        [u, o, t, todayIST()],
      )
    ).insertId;
  }
  const r = await booking(owner.uid, l),
    s = await booking(other.uid, l),
    foreign = await booking(other.uid, f);
  for (const [requestId, authorId, status] of [
    [r, own.uid, "SHARED"],
    [r, own.uid, "DRAFT"],
    [r, peer.uid, "DRAFT"],
    [s, peer.uid, "SHARED"],
    [foreign, outside.uid, "SHARED"],
  ])
    await execute(
      pool,
      "INSERT INTO lab_demo_reports(request_id,author_id,title,summary,status,shared_at) VALUES(?,?,'UNEXPOSED_REPORT_TITLE','UNEXPOSED_REPORT_SUMMARY',?,IF(?='SHARED',UTC_TIMESTAMP(),NULL))",
      [requestId, authorId, status, status],
    );
  const patient = await page(owner.a, "lab-reports", { q: "%_!" });
  assert.equal(patient.status, 200, JSON.stringify(patient.body));
  assert.equal(patient.body.data.meta.total, 1);
  assert.equal(patient.body.data.items[0].requestId, r);
  assert.equal(patient.body.data.items[0].status, "SHARED");
  assert.ok(patient.body.data.items[0].title.startsWith("Demo laboratory"));
  assert.ok(!JSON.stringify(patient.body).includes("UNEXPOSED"));
  assert.ok(!JSON.stringify(patient.body).includes("patientId"));
  assert.equal(
    (await page(owner.a, "lab-reports", { status: "DRAFT" })).body.data.meta
      .total,
    0,
  );
  const query = { organizationId: l, status: "SHARED", q: "%_!", limit: 1 };
  const first = await page(own.a, "lab-reports", query);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.data.meta.total, 2);
  assert.equal(first.body.data.meta.hasMore, true);
  const second = await page(own.a, "lab-reports", { ...query, page: 2 });
  assert.notEqual(first.body.data.items[0].id, second.body.data.items[0].id);
  assert.equal(
    (await page(own.a, "lab-reports", { organizationId: l, status: "DRAFT" }))
      .body.data.meta.total,
    1,
  );
  assert.equal(
    (await page(own.a, "lab-reports", { organizationId: l })).body.data.meta
      .total,
    3,
  );
  assert.equal(
    (await page(outside.a, "lab-reports", { organizationId: l })).status,
    404,
  );
  assert.equal((await page(own.a, "lab-reports")).status, 400);
  assert.equal(
    (await page(owner.a, "lab-reports", { sort: "bad" })).status,
    400,
  );
});
