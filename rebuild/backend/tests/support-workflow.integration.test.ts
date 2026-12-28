import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";

if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  one = request.agent(app),
  two = request.agent(app),
  admin = request.agent(app);
const origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8),
  password = "synthetic-test-password-only!";
const base = "/api/v1/support-workflow",
  legacy = "/api/v1/support",
  ops = "/api/v1/admin/operations";
let oneId: number, twoId: number, otherId: number;
before(async () => {
  const hash = await bcrypt.hash(password, 10);
  for (const [i, actor, role] of [
    [1, owner, "patient"],
    [2, other, "patient"],
    [3, one, "support_executive"],
    [4, two, "support_executive"],
    [5, admin, "super_admin"],
  ] as const) {
    const email = `support-workflow-${tag}-${i}@demo.invalid`;
    const insert = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?, ?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo support workflow ${i}`, role],
    );
    if (i === 2) otherId = insert.insertId;
    if (i === 3) oneId = insert.insertId;
    if (i === 4) twoId = insert.insertId;
    assert.equal(
      (
        await actor
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
      200,
    );
  }
});
after(async () => pool.end());
const fields = [
  "assignment",
  "escalation",
  "priority",
  "status",
  "ticketId",
  "updatedAt",
];
test("consent-scoped metadata, concurrent claims, legacy enforcement, admin assignment and revocation", async () => {
  const newTicket = async (shared: boolean) => {
    const r = await owner
      .post(legacy)
      .set("Origin", origin)
      .send({
        subject: "Demo workflow test confidential subject",
        message: "Demo workflow test confidential body",
        shareWithSupport: shared,
      });
    assert.equal(r.status, 201);
    return Number(r.body.data.id);
  };
  const tid = await newTicket(true),
    privateId = await newTicket(false),
    path = base + "/" + tid,
    legacyPath = legacy + "/" + tid;
  const q = await one.get(base + "/queue");
  assert.equal(q.status, 200);
  assert.ok(!q.body.data.some((x: any) => x.ticketId === privateId));
  const initial = q.body.data.find((x: any) => x.ticketId === tid);
  assert.deepEqual(Object.keys(initial).sort(), fields);
  assert.equal(initial.assignment, "UNASSIGNED");
  assert.equal(initial.priority, "NORMAL");
  assert.equal((await other.get(path)).status, 404);
  assert.equal((await owner.get(path)).status, 200);
  assert.equal((await owner.get(base + "/" + privateId)).status, 404);
  const attempts = await Promise.all([
    one.patch(path).set("Origin", origin).send({ action: "claim" }),
    two.patch(path).set("Origin", origin).send({ action: "claim" }),
  ]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
  const winner = attempts[0].status === 200 ? one : two,
    loser = winner === one ? two : one,
    winnerId = winner === one ? oneId : twoId,
    loserId = winner === one ? twoId : oneId;
  assert.equal((await winner.get(path)).body.data.assignment, "MINE");
  assert.equal((await owner.get(path)).body.data.assignment, "OTHER");
  assert.equal((await loser.get(path)).status, 404);
  assert.equal((await loser.get(legacyPath + "/messages")).status, 404);
  assert.equal(
    (
      await loser
        .patch(legacyPath + "/status")
        .set("Origin", origin)
        .send({ status: "IN_PROGRESS" })
    ).status,
    404,
  );
  assert.equal(
    (
      await loser
        .post(legacyPath + "/messages")
        .set("Origin", origin)
        .send({ message: "Denied" })
    ).status,
    404,
  );
  assert.ok(
    !(await loser.get(legacy + "/demo-queue")).body.data.some(
      (x: any) => x.id === tid,
    ),
  );
  assert.equal(
    (await loser.patch(path).set("Origin", origin).send({ action: "release" }))
      .status,
    404,
  );
  assert.equal(
    (
      await winner
        .patch(path)
        .set("Origin", origin)
        .send({ action: "set_priority", priority: "HIGH" })
    ).body.data.priority,
    "HIGH",
  );
  assert.equal(
    (
      await winner
        .patch(path)
        .set("Origin", origin)
        .send({ action: "escalate", escalation: "account_access" })
    ).body.data.escalation,
    "account_access",
  );
  assert.equal(
    (
      await winner
        .patch(path)
        .set("Origin", origin)
        .send({ action: "escalate", escalation: "clinical_urgent" })
    ).status,
    400,
  );
  assert.equal(
    (
      await winner
        .post(legacyPath + "/messages")
        .set("Origin", origin)
        .send({ message: "Demo authorized response" })
    ).status,
    201,
  );
  assert.equal((await one.get(ops + "/summary")).status, 403);
  const queue = await admin.get(ops + "/support"),
    adminPath = ops + "/support/" + tid + "/assignment";
  assert.equal(queue.status, 200);
  const adminTicket = queue.body.data.tickets.find(
    (x: any) => x.ticketId === tid,
  );
  assert.equal(adminTicket.assignedWorkerId, winnerId);
  assert.ok(queue.body.data.workers.some((x: any) => x.id === loserId));
  assert.ok(!JSON.stringify(queue.body).includes("confidential"));
  assert.ok(
    !queue.body.data.tickets.some((x: any) => x.ticketId === privateId),
  );
  const summary = await admin.get(ops + "/summary");
  assert.equal(summary.status, 200);
  assert.ok(summary.body.data.counts.assignedTickets >= 1);
  assert.ok(summary.body.data.counts.escalatedTickets >= 1);
  assert.ok(!JSON.stringify(summary.body).includes("confidential"));
  assert.equal(
    (
      await admin
        .patch(adminPath)
        .set("Origin", origin)
        .send({ workerId: otherId })
    ).status,
    404,
  );
  assert.equal(
    (
      await admin
        .patch(adminPath)
        .set("Origin", origin)
        .send({ workerId: loserId })
    ).body.data.assignedWorkerId,
    loserId,
  );
  assert.equal((await winner.get(legacyPath + "/messages")).status, 404);
  assert.equal((await loser.get(legacyPath + "/messages")).status, 200);
  assert.equal(
    (
      await loser
        .patch(path)
        .set("Origin", origin)
        .send({ action: "clear_escalation" })
    ).body.data.escalation,
    null,
  );
  assert.equal(
    (await loser.patch(path).set("Origin", origin).send({ action: "release" }))
      .body.data.assignment,
    "UNASSIGNED",
  );
  assert.equal(
    (
      await admin
        .patch(adminPath)
        .set("Origin", origin)
        .send({ workerId: winnerId })
    ).status,
    200,
  );
  assert.equal(
    (
      await owner
        .patch(legacyPath + "/revoke-share")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal((await winner.get(path)).status, 404);
  assert.equal((await winner.get(legacyPath + "/messages")).status, 404);
  assert.equal(
    (
      await admin
        .patch(adminPath)
        .set("Origin", origin)
        .send({ workerId: null })
    ).status,
    404,
  );
  assert.equal(
    (
      await rows(
        pool,
        "SELECT ticket_id FROM demo_support_ticket_operations WHERE ticket_id=?",
        [tid],
      )
    ).length,
    0,
  );
  assert.equal((await owner.get(legacyPath + "/messages")).status, 200);
});
