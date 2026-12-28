import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool, rows } from "../src/db/database.js";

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
  ordinary = request.agent(app);
const path = "/api/v1/demo-coupon-exercises",
  invoices = "/api/v1/demo-training-invoices";
const password = "fictional-coupon-test-only!",
  tag = randomUUID().slice(0, 8);
let uid: number;
const post = (a: typeof owner, p: string, b: unknown) =>
  a.post(p).set("Origin", config.CLIENT_URL).send(b);
const yes = { confirmedTraining: true };
before(async () => {
  const hash = await bcrypt.hash(password, 10);
  for (const [i, agent, role, isDemo] of [
    [1, owner, "patient", true],
    [2, other, "patient", true],
    [3, admin, "super_admin", true],
    [4, ordinary, "patient", false],
  ] as const) {
    const email = `coupon-${tag}-${i}@demo.invalid`;
    const user = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, hash, "Confidential fictional coupon name", role, isDemo],
    );
    if (i === 1) uid = user.insertId;
    assert.equal(
      (await post(agent, "/api/v1/auth/login", { email, password })).status,
      200,
    );
  }
});
after(async () => {
  await pool.end();
});
test("fictional catalog, single-use concurrent claims and immutable discount illustration", async () => {
  assert.equal((await request(app).get(path + "/catalog")).status, 401);
  assert.equal((await admin.get(path + "/catalog")).status, 403);
  assert.equal((await ordinary.get(path + "/catalog")).status, 403);
  const catalog = await owner.get(path + "/catalog");
  assert.equal(catalog.status, 200);
  assert.equal(catalog.body.data.items.length, 3);
  assert.equal(catalog.body.data.changesInvoice, false);
  assert.equal(
    (await post(owner, path + "/claim", { code: "DEMO-LEARN10" })).status,
    400,
  );
  assert.equal(
    (await post(owner, path + "/claim", { ...yes, code: "LIVE-DISCOUNT" }))
      .status,
    400,
  );
  const claims = await Promise.all([
    post(owner, path + "/claim", { ...yes, code: "DEMO-LEARN10" }),
    post(owner, path + "/claim", { ...yes, code: "DEMO-LEARN10" }),
  ]);
  assert.deepEqual(claims.map((r) => r.status).sort(), [201, 409]);
  const id = claims.find((r) => r.status === 201)!.body.data.id;
  assert.equal((await other.get(path + "/" + id)).status, 404);
  const otherInvoice = await post(other, invoices, yes);
  const ownInvoice = await post(owner, invoices, yes);
  assert.equal(otherInvoice.status, 201);
  assert.equal(ownInvoice.status, 201);
  assert.equal(
    (
      await post(owner, path + "/" + id + "/redeem", {
        ...yes,
        invoiceId: otherInvoice.body.data.id,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await post(other, path + "/" + id + "/redeem", {
        ...yes,
        invoiceId: otherInvoice.body.data.id,
      })
    ).status,
    404,
  );
  const invoiceId = ownInvoice.body.data.id;
  const redeems = await Promise.all([
    post(owner, path + "/" + id + "/redeem", { ...yes, invoiceId }),
    post(owner, path + "/" + id + "/redeem", { ...yes, invoiceId }),
  ]);
  assert.deepEqual(redeems.map((r) => r.status).sort(), [200, 409]);
  const receipt = redeems.find((r) => r.status === 200)!.body.data;
  assert.equal(receipt.status, "REDEEMED");
  assert.deepEqual(
    [receipt.basePaise, receipt.discountPaise, receipt.remainingPaise],
    [10000, 1000, 9000],
  );
  assert.ok(!("patientId" in receipt));
  assert.ok(!("invoiceId" in receipt));
  assert.ok(!JSON.stringify(receipt).includes("Confidential"));
  const [invoice] = await rows<{
    status: string;
    total_paise: number;
    payment_simulation_id: number | null;
  }>(
    pool,
    "SELECT status,total_paise,payment_simulation_id FROM demo_training_invoices WHERE id=? AND patient_id=?",
    [invoiceId, uid],
  );
  assert.deepEqual(
    [invoice.status, invoice.total_paise, invoice.payment_simulation_id],
    ["PENDING", 10000, null],
  );
  const second = await post(owner, path + "/claim", {
    ...yes,
    code: "DEMO-LEARN20",
  });
  assert.equal(second.status, 201);
  assert.equal(
    (
      await post(owner, path + "/" + second.body.data.id + "/redeem", {
        ...yes,
        invoiceId,
      })
    ).status,
    409,
  );
  const page = await owner.get(
    path + "?status=REDEEMED&code=DEMO-LEARN10&sort=oldest&page=1&limit=1",
  );
  assert.equal(page.status, 200);
  assert.equal(page.body.data.total, 1);
  assert.equal(page.body.data.items[0].id, id);
  assert.equal((await owner.get(path + "?limit=51")).status, 400);
  assert.equal((await owner.get(path + "?patientId=" + uid)).status, 400);
  assert.equal((await other.get(path)).body.data.total, 0);
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [uid]);
  assert.equal((await owner.get(path + "/catalog")).status, 401);
});
