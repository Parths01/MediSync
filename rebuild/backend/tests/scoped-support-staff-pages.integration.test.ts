import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute } from "../src/db/database.js";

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
async function actor(role: string, name = "Demo scoped page") {
  const a = request.agent(app),
    email = "scoped-" + randomUUID() + "@demo.invalid",
    password = "Fictional-scoped-list-test-only!";
  const { insertId: uid } = await execute(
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
  return { a, uid };
}
const page = (
  a: Agent,
  path: string,
  q: Record<string, string | number> = {},
) => a.get(path).query(q);
after(async () => pool.end());
test("support queue page uses live consent metadata, bounded totals and worker-specific filters", async () => {
  const worker = await actor("support_executive"),
    other = await actor("support_executive"),
    owner = await actor("patient");
  async function ticket(status: string, shared = true) {
    const { insertId: id } = await execute(
      pool,
      "INSERT INTO support_tickets(user_id,subject,message,status) VALUES(?,'PRIVATE_SUBJECT','PRIVATE_MESSAGE',?)",
      [owner.uid, status],
    );
    if (shared)
      await execute(
        pool,
        "INSERT INTO support_demo_scope(ticket_id,is_demo) VALUES(?,TRUE)",
        [id],
      );
    return id;
  }
  const first = await ticket("OPEN"),
    second = await ticket("OPEN"),
    closed = await ticket("RESOLVED"),
    foreign = await ticket("OPEN"),
    privateId = await ticket("OPEN", false),
    unassigned = await ticket("OPEN");
  for (const [id, uid, priority] of [
    [first, worker.uid, "HIGH"],
    [second, worker.uid, "HIGH"],
    [closed, worker.uid, "NORMAL"],
    [foreign, other.uid, "HIGH"],
  ])
    await execute(
      pool,
      "INSERT INTO demo_support_ticket_operations(ticket_id,assigned_worker_id,priority,escalation) VALUES(?,?,?,'policy_question')",
      [id, uid, priority],
    );
  const url = "/api/v1/support-workflow/queue/page";
  const query = {
    assignment: "MINE",
    status: "OPEN",
    priority: "HIGH",
    escalation: "policy_question",
    sort: "oldest",
    limit: 1,
  };
  const one = await page(worker.a, url, query);
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.deepEqual(one.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(one.body.data.items[0].id, first);
  const two = await page(worker.a, url, { ...query, page: 2 });
  assert.equal(two.body.data.items[0].id, second);
  assert.equal(two.body.data.meta.hasMore, false);
  const empty = await page(worker.a, url, { ...query, page: 3 });
  assert.deepEqual(empty.body.data.items, []);
  assert.equal(empty.body.data.meta.total, 2);
  assert.equal(
    (await page(worker.a, url, { assignment: "MINE", q: "%_!" })).body.data.meta
      .total,
    0,
  );
  assert.equal(
    (await page(worker.a, url, { assignment: "MINE", status: "RESOLVED" })).body
      .data.meta.total,
    1,
  );
  const o = await page(other.a, url, { assignment: "MINE" });
  assert.equal(o.body.data.meta.total, 1);
  assert.equal(o.body.data.items[0].id, foreign);
  const un = await page(worker.a, url, {
    assignment: "UNASSIGNED",
    q: "Ticket #" + unassigned,
  });
  assert.ok(un.body.data.items.some((x: any) => x.id === unassigned));
  const p = await page(worker.a, url, { q: "Ticket #" + privateId });
  assert.ok(!p.body.data.items.some((x: any) => x.id === privateId));
  assert.ok(!JSON.stringify(one.body).includes("PRIVATE_"));
  assert.ok(!JSON.stringify(one.body).includes("ownerId"));
  assert.equal((await page(owner.a, url)).status, 403);
  assert.equal((await page(worker.a, url, { priority: "bad" })).status, 400);
  assert.equal((await page(worker.a, url, { limit: 51 })).status, 400);
  await execute(pool, "DELETE FROM support_demo_scope WHERE ticket_id=?", [
    first,
  ]);
  assert.equal((await page(worker.a, url, query)).body.data.meta.total, 1);
});
test("hospital staff page preserves membership, role and branch scope with literal and stable paging", async () => {
  const admin = await actor("hospital_admin"),
    foreignAdmin = await actor("hospital_admin"),
    doctor = await actor("doctor", "Demo %_! A " + tag),
    receptionist = await actor("receptionist", "Demo %_! B " + tag),
    released = await actor("doctor", "Demo released " + tag),
    foreign = await actor("doctor", "Demo %_! Foreign " + tag);
  async function org() {
    return (
      await execute(
        pool,
        "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
        ["Demo scoped " + randomUUID()],
      )
    ).insertId;
  }
  const own = await org(),
    other = await org();
  for (const [o, u] of [
    [own, admin.uid],
    [own, doctor.uid],
    [own, receptionist.uid],
    [own, released.uid],
    [other, foreignAdmin.uid],
    [other, foreign.uid],
  ])
    await execute(
      pool,
      "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
      [o, u],
    );
  async function branch(o: number) {
    const { insertId: b } = await execute(
      pool,
      "INSERT INTO demo_hospital_branches(hospital_id,label,city) VALUES(?,'Demo Branch','Pune')",
      [o],
    );
    const { insertId: d } = await execute(
      pool,
      "INSERT INTO demo_hospital_departments(branch_id,label,type) VALUES(?,'Demo Department','administration')",
      [b],
    );
    return { b, d };
  }
  const a = await branch(own),
    b = await branch(other);
  for (const [h, u, br, d, status] of [
    [own, doctor.uid, a.b, a.d, "ACTIVE"],
    [own, receptionist.uid, a.b, a.d, "ACTIVE"],
    [own, released.uid, a.b, a.d, "RELEASED"],
    [other, foreign.uid, b.b, b.d, "ACTIVE"],
  ])
    await execute(
      pool,
      "INSERT INTO demo_hospital_staff_assignments(hospital_id,staff_id,branch_id,department_id,status) VALUES(?,?,?,?,?)",
      [h, u, br, d, status],
    );
  const url = "/api/v1/demo-hospital-admin/" + own + "/staff";
  const query = {
    q: "%_!",
    status: "ACTIVE",
    sort: "title",
    branchId: a.b,
    limit: 1,
  };
  const first = await page(admin.a, url, query);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual(first.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(first.body.data.items[0].id, doctor.uid);
  const second = await page(admin.a, url, { ...query, page: 2 });
  assert.equal(second.body.data.items[0].id, receptionist.uid);
  assert.equal(second.body.data.items[0].departmentId, a.d);
  assert.equal(
    (await page(admin.a, url, { ...query, role: "doctor" })).body.data.meta
      .total,
    1,
  );
  assert.equal(
    (await page(admin.a, url, { status: "RELEASED" })).body.data.items[0].id,
    released.uid,
  );
  assert.equal(
    (await page(admin.a, url, { status: "UNASSIGNED" })).body.data.items[0].id,
    admin.uid,
  );
  assert.equal((await page(admin.a, url)).body.data.meta.total, 4);
  assert.equal((await page(admin.a, url, { branchId: b.b })).status, 404);
  assert.equal((await page(foreignAdmin.a, url)).status, 404);
  assert.equal((await page(receptionist.a, url)).status, 403);
  assert.equal((await page(admin.a, url, { role: "patient" })).status, 400);
  assert.equal((await page(admin.a, url, { foo: "bad" })).status, 400);
  assert.ok(!JSON.stringify(first.body).includes("email"));
});
