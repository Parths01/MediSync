import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool } from "../src/db/database.js";

if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixtures only");
const app = createApp(),
  origin = config.CLIENT_URL;
type Agent = ReturnType<typeof request.agent>;
async function actor(role: string) {
  const a = request.agent(app),
    email = randomUUID() + "@demo.invalid",
    password = "Fictional-service-page-test!";
  const { insertId: uid } = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, await bcrypt.hash(password, 10), "Demo service page fixture", role],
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
async function organization(kind: string) {
  return (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      ["Demo %_! " + randomUUID(), kind],
    )
  ).insertId;
}
const get = (a: Agent, path: string, q: Record<string, string | number> = {}) =>
  a.get("/api/v1/" + path).query(q);
after(async () => pool.end());
test("order history is transactional and bounded service list respects owners and organization scope", async () => {
  const owner = await actor("patient"),
    other = await actor("patient"),
    worker = await actor("pharmacist"),
    foreign = await actor("pharmacist");
  const o = await organization("pharmacy");
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [o, worker.uid],
  );
  const m = (
    await execute(
      pool,
      "INSERT INTO medicines(name,category,prescription_required,is_demo) VALUES(?,'Demo',FALSE,TRUE)",
      ["Demo medicine " + randomUUID()],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
    [o, m],
  );
  const create = async (a: Agent) => {
    const r = await a
      .post("/api/v1/orders")
      .set("Origin", origin)
      .send({ pharmacyId: o, medicineId: m, quantity: 1 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return Number(r.body.data.id);
  };
  const first = await create(owner.a),
    second = await create(owner.a),
    outside = await create(other.a);
  const reviewed = await worker.a
    .patch("/api/v1/orders/" + first + "/status")
    .set("Origin", origin)
    .send({ status: "REVIEWED" });
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
  assert.equal(
    (
      await worker.a
        .patch("/api/v1/orders/" + first + "/status")
        .set("Origin", origin)
        .send({ status: "REVIEWED" })
    ).status,
    409,
  );
  const h = await get(owner.a, "orders/" + first + "/history", {
    sort: "oldest",
    limit: 1,
  });
  assert.equal(h.status, 200, JSON.stringify(h.body));
  assert.equal(h.body.data.meta.total, 2);
  assert.equal(h.body.data.items[0].status, "REQUESTED");
  assert.equal(h.body.data.items[0].previousStatus, null);
  const h2 = await get(worker.a, "orders/" + first + "/history", {
    page: 2,
    sort: "oldest",
    limit: 1,
  });
  assert.equal(h2.body.data.items[0].status, "REVIEWED");
  assert.equal(h2.body.data.items[0].previousStatus, "REQUESTED");
  assert.equal(
    (await get(other.a, "orders/" + first + "/history")).status,
    404,
  );
  assert.equal(
    (await get(foreign.a, "orders/" + first + "/history")).status,
    404,
  );
  const list = await get(owner.a, "orders/page", {
    q: "%_!",
    sort: "oldest",
    limit: 1,
  });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual(list.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(list.body.data.items[0].id, first);
  assert.equal(
    (await get(owner.a, "orders/page", { status: "REQUESTED" })).body.data
      .items[0].id,
    second,
  );
  const orgList = await get(worker.a, "orders/page", { organizationId: o });
  assert.equal(orgList.body.data.meta.total, 3);
  assert.ok(
    orgList.body.data.items.some((x: { id: number }) => x.id === outside),
  );
  assert.equal(
    (await get(foreign.a, "orders/page", { organizationId: o })).status,
    404,
  );
  assert.equal(
    (await get(owner.a, "orders/page", { status: "UNKNOWN" })).status,
    400,
  );
  assert.equal((await get(owner.a, "orders/page", { limit: 51 })).status, 400);
  assert.equal(
    (await get(owner.a, "orders/page", { ownerId: other.uid })).status,
    400,
  );
  assert.equal((await get(request.agent(app), "orders/page")).status, 401);
});
test("lab, insurance, and source provenance pages expose only bounded synthetic metadata", async () => {
  const owner = await actor("patient"),
    other = await actor("patient"),
    labWorker = await actor("lab_technician"),
    admin = await actor("super_admin");
  const o = await organization("laboratory");
  const t = (
    await execute(
      pool,
      "INSERT INTO lab_tests(name,category,is_demo) VALUES(?,'Demo',TRUE)",
      ["Demo lab " + randomUUID()],
    )
  ).insertId;
  await execute(pool, "INSERT INTO lab_catalog(lab_id,test_id) VALUES(?,?)", [
    o,
    t,
  ]);
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [o, labWorker.uid],
  );
  await execute(
    pool,
    "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date) VALUES(?,?,?,CURRENT_DATE())",
    [owner.uid, o, t],
  );
  await execute(
    pool,
    "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date) VALUES(?,?,?,CURRENT_DATE())",
    [other.uid, o, t],
  );
  assert.equal(
    (await get(owner.a, "lab-bookings/page")).body.data.meta.total,
    1,
  );
  assert.equal(
    (await get(labWorker.a, "lab-bookings/page", { organizationId: o })).body
      .data.meta.total,
    2,
  );
  await execute(
    pool,
    "INSERT INTO insurance_requests(patient_id,provider_name,policy_reference,description) VALUES(?,'Demo','PRIVATE-DEMO','Synthetic private note')",
    [owner.uid],
  );
  const insurance = await get(owner.a, "insurance/page");
  assert.equal(insurance.status, 200, JSON.stringify(insurance.body));
  assert.equal(insurance.body.data.meta.total, 1);
  assert.equal(insurance.body.data.items[0].organizationId, null);
  assert.ok(!JSON.stringify(insurance.body).includes("PRIVATE-DEMO"));
  assert.equal((await get(other.a, "insurance/page")).body.data.meta.total, 0);
  const source = "demo-p40-" + randomUUID();
  await execute(
    pool,
    "INSERT INTO demo_local_dataset_sources(source_id,source_kind,permission_scope,license_note) VALUES(?,'LOCAL_FICTIONAL_GENERATOR','ORIGINAL_SYNTHETIC_ONLY','original test fixture')",
    [source],
  );
  const s = await get(admin.a, "data-imports/sources", { q: source });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.data.meta.total, 1);
  assert.equal(s.body.data.items[0].permissionScope, "ORIGINAL_SYNTHETIC_ONLY");
  assert.equal(s.body.data.items[0].importCount, 0);
  assert.equal((await get(owner.a, "data-imports/sources")).status, 403);
});
