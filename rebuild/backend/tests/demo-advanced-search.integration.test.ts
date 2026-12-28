import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Fictional isolated schema only");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  admin = request.agent(app),
  base = "/api/v1/demo-advanced-search",
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8),
  pw = "synthetic-search-only-fixture!";
let pune: number, mumbai: number, unknown: number, article: number;
const post = (a: typeof owner, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const patch = (a: typeof owner, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, agent] of [
    [1, owner],
    [2, other],
  ] as const) {
    const email = "search-" + tag + i + "@demo.invalid";
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
      [email, hash, "Demo searchable exercise " + i],
    );
    assert.equal(
      (await post(agent, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  }
  for (const [i, city] of [
    [1, "Pune"],
    [2, "Mumbai"],
    [3, "Undefined Training Anchor"],
  ] as const) {
    const result = await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital',?,TRUE)",
      ["Demo anchor test " + tag + " " + i, city],
    );
    if (i === 1) pune = result.insertId;
    if (i === 2) mumbai = result.insertId;
    if (i === 3) unknown = result.insertId;
  }
  assert.equal(
    (
      await post(admin, "/api/v1/auth/login", {
        email: "super_admin@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
  const a = await post(admin, "/api/v1/admin/articles", {
    title: "Demo indexed platform help " + tag,
    summary: "Fictional platform navigation",
    body: "Original educational help about zebrafold" + tag + " workflow",
    category: "platform_help",
  });
  assert.equal(a.status, 201);
  article = a.body.data.id;
  const draft = (await admin.get("/api/v1/admin/articles")).body.data.find(
    (x: { id: number }) => x.id === article,
  );
  assert.equal(
    (
      await patch(admin, "/api/v1/admin/articles/" + article + "/status", {
        status: "PUBLISHED",
        expectedContentHash: draft.contentHash,
      })
    ).status,
    200,
  );
});
after(async () => {
  await pool.end();
});
test("actual FULLTEXT public help index and deterministic bounded type/distance filtering", async () => {
  const opts = await request(app).get(base + "/options");
  assert.equal(opts.status, 200);
  assert.ok(
    opts.body.data.cities.some((x: { city: string }) => x.city === "Pune"),
  );
  assert.equal("latitude" in opts.body.data.cities[0], false);
  const indexes = await rows<{ INDEX_TYPE: string }>(
    pool,
    "SELECT DISTINCT INDEX_TYPE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='demo_help_articles' AND INDEX_NAME='demo_public_help_fulltext'",
  );
  assert.ok(indexes.some((x) => x.INDEX_TYPE === "FULLTEXT"));
  const ft = await request(app)
    .get(base + "/public")
    .query({ q: "zebrafold" + tag, category: "article", sort: "relevance" });
  assert.equal(ft.status, 200);
  const hit = ft.body.data.items.find((x: { id: number }) => x.id === article);
  assert.ok(hit);
  assert.ok(hit.relevance > 0);
  assert.equal(hit.href, "/help/" + article);
  const result = await request(app)
    .get(base + "/public")
    .query({
      q: tag,
      category: "hospital",
      originCity: "Pune",
      sort: "distance",
      limit: 1,
      page: 1,
    });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.items[0].id, pune);
  assert.equal(result.body.data.items[0].distanceKm, 0);
  assert.equal(result.body.data.hasMore, true);
  const page2 = await request(app)
    .get(base + "/public")
    .query({
      q: tag,
      category: "hospital",
      originCity: "Pune",
      sort: "distance",
      limit: 1,
      page: 2,
    });
  assert.equal(page2.body.data.items[0].id, mumbai);
  assert.ok(page2.body.data.items[0].distanceKm > 50);
  const page3 = await request(app)
    .get(base + "/public")
    .query({
      q: tag,
      category: "hospital",
      originCity: "Pune",
      sort: "distance",
      limit: 1,
      page: 3,
    });
  assert.equal(page3.body.data.items[0].id, unknown);
  assert.equal(page3.body.data.items[0].distanceKm, null);
  const filtered = await request(app)
    .get(base + "/public")
    .query({
      q: tag,
      category: "hospital",
      originCity: "Pune",
      maxDistanceKm: 50,
      sort: "distance",
    });
  assert.deepEqual(
    filtered.body.data.items.map((x: { id: number }) => x.id),
    [pune],
  );
  assert.equal(
    (
      await request(app)
        .get(base + "/public")
        .query({ sort: "distance" })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(app)
        .get(base + "/public")
        .query({ originCity: "Unknown" })
    ).status,
    400,
  );
  const no = await request(app)
    .get(base + "/public")
    .query({ category: "hospital", consultationType: "online" });
  assert.equal(no.body.data.items.length, 0);
});
test("explicit public selected recents isolate owner and disappear when source archived; actual overview redacted", async () => {
  assert.equal((await request(app).get(base + "/recents")).status, 401);
  assert.equal(
    (
      await post(owner, base + "/recents", {
        category: "record",
        itemId: 1,
        confirmedPublic: true,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(owner, base + "/recents", {
        category: "article",
        itemId: article,
        confirmedPublic: true,
      })
    ).status,
    201,
  );
  assert.equal(
    (await owner.get(base + "/recents")).body.data.items[0].itemId,
    article,
  );
  assert.equal((await other.get(base + "/recents")).body.data.items.length, 0);
  const ov = await request(app).get("/api/v1/demo-public-overview");
  assert.equal(ov.status, 200);
  const [actual] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM organizations WHERE is_demo=TRUE AND type='hospital'",
  );
  assert.equal(ov.body.data.counts.hospitals, Number(actual?.n));
  assert.ok(
    ov.body.data.articles.some((x: { id: number }) => x.id === article),
  );
  assert.ok(
    ov.body.data.feedback.every(
      (x: Record<string, unknown>) => x.comment === null && !("patientId" in x),
    ),
  );
  assert.equal(
    (
      await patch(admin, "/api/v1/admin/articles/" + article + "/status", {
        status: "ARCHIVED",
      })
    ).status,
    200,
  );
  assert.equal((await owner.get(base + "/recents")).body.data.items.length, 0);
  assert.equal(
    (
      await post(owner, base + "/recents", {
        category: "article",
        itemId: article,
        confirmedPublic: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await owner
        .delete(base + "/recents")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
});
