import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool, transaction, rows } from "../src/db/database.js";
import { enqueueDemoEvent } from "../src/messaging/demo-event-delivery.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixture only");
const app = createApp(),
  origin = config.CLIENT_URL,
  path = "/api/v1/demo-event-delivery/history",
  adminPath = "/api/v1/admin/demo-event-status/breakdown";
async function actor(role: string) {
  const a = request.agent(app),
    email = "history-" + randomUUID() + "@demo.invalid",
    pw = "synthetic-event-history-test-only!",
    hash = await bcrypt.hash(pw, 10);
  const row = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, hash, "Demo Event History", role],
  );
  assert.equal(
    (
      await a
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return { a, id: Number(row.insertId) };
}
after(async () => pool.end());
test("scoped event history supports actual paging, strict filters, retry metadata and aggregate worker evidence without private identities", async () => {
  const owner = await actor("patient"),
    other = await actor("patient"),
    admin = await actor("super_admin");
  for (const a of [owner, other]) {
    assert.equal(
      (
        await a.a
          .patch("/api/v1/demo-event-delivery/preference")
          .set("Origin", origin)
          .send({ enabled: true })
      ).status,
      200,
    );
  }
  await transaction(async (tx) => {
    for (let i = 0; i < 3; i++)
      assert.equal(
        await enqueueDemoEvent(
          tx,
          owner.id,
          "INVOICE_CREATED",
          "test-history-" + i,
        ),
        true,
      );
    assert.equal(
      await enqueueDemoEvent(tx, owner.id, "SECURITY_ALERT", "scope-history"),
      true,
    );
    assert.equal(
      await enqueueDemoEvent(tx, other.id, "INVOICE_CREATED", "other-history"),
      true,
    );
  });
  await execute(
    pool,
    "UPDATE demo_event_outbox SET status='RETRY',attempts=1,next_attempt_at=UTC_TIMESTAMP() WHERE user_id=? AND event_type='SECURITY_ALERT'",
    [owner.id],
  );
  const first = await owner.a
    .get(path)
    .query({ event: "INVOICE_CREATED", page: 1, limit: 2 });
  assert.equal(first.status, 200);
  assert.equal(first.body.data.meta.total, 3);
  assert.equal(first.body.data.items.length, 2);
  assert.equal(first.body.data.meta.hasMore, true);
  const second = (
    await owner.a
      .get(path)
      .query({ event: "INVOICE_CREATED", page: 2, limit: 2 })
  ).body.data;
  assert.equal(second.items.length, 1);
  assert.equal(second.meta.hasMore, false);
  assert.ok(
    !first.body.data.items.some((x: any) => x.id === second.items[0].id),
  );
  const retry = (await owner.a.get(path).query({ status: "RETRY" })).body.data;
  assert.equal(retry.meta.total, 1);
  assert.equal(retry.items[0].attempts, 1);
  assert.ok(retry.items[0].nextAttemptAt);
  assert.deepEqual(Object.keys(retry.items[0]).sort(), [
    "attempts",
    "createdAt",
    "event",
    "id",
    "nextAttemptAt",
    "status",
    "updatedAt",
  ]);
  assert.equal((await other.a.get(path)).body.data.meta.total, 1);
  for (const bad of [
    { event: "invalid" },
    { status: "OTHER" },
    { limit: 51 },
    { sort: "title" },
    { userId: other.id },
  ])
    assert.equal((await owner.a.get(path).query(bad)).status, 400);
  assert.equal((await request(app).get(path)).status, 401);
  const [day] = await rows<{ day: string }>(
    pool,
    "SELECT DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%d') AS day",
  );
  const range = { from: day.day, to: day.day };
  assert.equal((await owner.a.get(adminPath).query(range)).status, 403);
  const stats = await admin.a.get(adminPath).query(range);
  assert.equal(stats.status, 200);
  const data = stats.body.data;
  assert.equal(data.timezone, "UTC");
  assert.equal(data.liveWorkerHealthVerified, false);
  assert.ok(
    data.groups.some(
      (x: any) =>
        x.event === "INVOICE_CREATED" && x.status === "PENDING" && x.count >= 4,
    ),
  );
  assert.ok(
    data.groups.some(
      (x: any) =>
        x.event === "SECURITY_ALERT" && x.status === "RETRY" && x.dueCount >= 1,
    ),
  );
  assert.ok(
    data.groups.every(
      (x: any) =>
        Object.keys(x).sort().join(",") ===
        "attempts,count,dueCount,event,status",
    ),
  );
  assert.equal(
    (
      await admin.a
        .get(adminPath)
        .query({ from: "2020-01-01", to: "2020-02-02" })
    ).status,
    400,
  );
});
