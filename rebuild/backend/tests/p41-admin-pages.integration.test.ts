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
test("admin pages have restricted synthetic metadata, bounded sorting and totals", async () => {
  const administrator = await actor("super_admin");
  const owner = await actor("patient", "Demo private name " + tag);
  const foreign = await actor("doctor");
  const org = await hospital(tag);
  await member(org, foreign.uid);
  const path = "admin/demo-oversight/accounts/page";
  const result = await page(administrator.a, path, {
    role: "patient",
    q: "patient #" + owner.uid,
    status: "ACTIVE",
    sort: "title",
    limit: 1,
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.ok(result.body.data.meta.total >= 1);
  assert.equal(result.body.data.items[0].id, owner.uid);
  assert.equal(result.body.data.items[0].active, true);
  assert.ok(!JSON.stringify(result.body).includes("Demo private name"));
  assert.ok(!JSON.stringify(result.body).includes("@demo.invalid"));
  assert.equal((await page(owner.a, path)).status, 403);
  assert.equal(
    (await page(administrator.a, path, { role: "patient", status: "REVIEWED" }))
      .status,
    400,
  );
  assert.equal((await page(administrator.a, path, { limit: 51 })).status, 400);
  const orgPage = await page(
    administrator.a,
    "admin/demo-oversight/organizations/page",
    {
      type: "hospital",
      q: "hospital #" + org,
      status: "NOT_REVIEWED",
      sort: "title",
    },
  );
  assert.equal(orgPage.status, 200, JSON.stringify(orgPage.body));
  assert.equal(orgPage.body.data.items[0].id, org);
  assert.equal(orgPage.body.data.items[0].membershipCount, 1);
  assert.equal(orgPage.body.data.items[0].verified, false);
  assert.equal(
    (await page(foreign.a, "admin/demo-oversight/organizations/page")).status,
    403,
  );
});
test("waitlist page scopes real MySQL data to participant and membership", async () => {
  const owner = await actor("patient"),
    outsider = await actor("patient"),
    doctor = await actor("doctor", "Demo waitlist %_! " + tag),
    manager = await actor("hospital_admin"),
    foreign = await actor("hospital_admin");
  const hid = await hospital(tag + "-scope"),
    other = await hospital(tag + "-other");
  await member(hid, manager.uid);
  await member(other, foreign.uid);
  const specialty = (
    await execute(pool, "INSERT INTO specialties(name) VALUES(?)", [
      "Demo waitlist " + tag,
    ])
  ).insertId;
  const did = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,organization_id,specialty_id,city,is_demo) VALUES(?,?,?,'Pune',TRUE)",
      [doctor.uid, hid, specialty],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_appointment_waitlist(patient_id,doctor_id,requested_date,status) VALUES(?,?,CURRENT_DATE(),'WAITING'),(?,?,DATE_ADD(CURRENT_DATE(),INTERVAL 1 DAY),'REVIEWED')",
    [owner.uid, did, owner.uid, did],
  );
  const path = "appointment-waitlist/page",
    filter = { q: "%_!", sort: "oldest", limit: 1 };
  const result = await page(owner.a, path, filter);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(result.body.data.items[0].doctorId, did);
  assert.equal(
    (await page(owner.a, path, { ...filter, page: 2 })).body.data.meta.hasMore,
    false,
  );
  assert.equal(
    (await page(doctor.a, path, { status: "REVIEWED", q: tag })).body.data.meta
      .total,
    1,
  );
  assert.equal(
    (await page(manager.a, path, { q: tag })).body.data.meta.total,
    2,
  );
  assert.equal(
    (await page(foreign.a, path, { q: tag })).body.data.meta.total,
    0,
  );
  assert.equal(
    (await page(outsider.a, path, { q: tag })).body.data.meta.total,
    0,
  );
  assert.equal(
    (await page(owner.a, path, { ownerId: outsider.uid })).status,
    400,
  );
  assert.equal(
    (await page(owner.a, path, { status: "COMPLETED" })).status,
    400,
  );
});
