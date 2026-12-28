import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { articleContentHash } from "../src/content/editorial-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Explicit isolated synthetic navigation test required");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  base = "/api/v1/demo-navigation-help",
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8);
async function account(
  role: string,
  marker: string,
  agent?: typeof owner,
  demo = true,
) {
  const email = `navigation-${tag}-${marker}@demo.invalid`,
    pw = "synthetic-navigation-regression!";
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [
        email,
        await bcrypt.hash(pw, 10),
        "Demo navigation regression",
        role,
        demo,
      ],
    )
  ).insertId;
  if (agent)
    assert.equal(
      (
        await agent
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  return id;
}
after(async () => pool.end());
test("strict fixed-topic owner help, current exact reviewed sources and explicit private history deletion", async () => {
  const admin = await account("super_admin", "admin"),
    uid = await account("patient", "owner", owner);
  const oid = await account("patient", "other", other);
  const real = request.agent(app);
  await account("patient", "nondemo", real, false);
  assert.equal((await real.get(base)).status, 403);
  assert.equal((await request(app).get(base)).status, 401);
  async function article(
    name: string,
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED",
    review: "valid" | "stale" | "missing",
    category = "platform_help",
  ) {
    const a = {
      title: "Demo " + name + " " + tag,
      summary: "Synthetic platform navigation",
      body: "Demo private body regression " + tag,
      category,
    };
    const r = await execute(
      pool,
      "INSERT INTO demo_help_articles(author_id,title,summary,body,category,status,published_at) VALUES(?,?,?,?,?,?,IF(?='PUBLISHED',UTC_TIMESTAMP(),NULL))",
      [admin, a.title, a.summary, a.body, a.category, status, status],
    );
    if (review !== "missing")
      await execute(
        pool,
        "INSERT INTO demo_article_review_metadata(article_id,reviewed_by,reviewed_hash,reviewed_at,review_method) VALUES(?,?,?,UTC_TIMESTAMP(),'MANUAL')",
        [
          r.insertId,
          admin,
          review === "valid" ? articleContentHash(a) : "0".repeat(64),
        ],
      );
    return r.insertId;
  }
  const valid = await article("appointment booking", "PUBLISHED", "valid");
  const draft = await article("appointment draft", "DRAFT", "valid");
  const stale = await article("appointment stale", "PUBLISHED", "stale");
  const unreviewed = await article(
    "appointment unreviewed",
    "PUBLISHED",
    "missing",
  );
  const unrelated = await article(
    "security guide",
    "PUBLISHED",
    "valid",
    "account",
  );
  const create = (a: typeof owner, topic: string) =>
    a.post(base).set("Origin", origin).send({ topic, confirmedTraining: true });
  assert.equal((await create(owner, "symptom diagnosis")).status, 400);
  assert.equal(
    (
      await owner
        .post(base)
        .set("Origin", origin)
        .send({
          topic: "appointments",
          confirmedTraining: true,
          message: "forbidden free text",
        })
    ).status,
    400,
  );
  const result = await create(owner, "appointments");
  assert.equal(result.status, 201);
  const entry = result.body.data;
  assert.equal(entry.topic, "appointments");
  assert.equal(entry.version, 1);
  assert.ok(entry.response.includes("not medical advice"));
  assert.ok(entry.sources.some((s: { id: number }) => s.id === valid));
  assert.ok(
    entry.sources.every(
      (s: { id: number }) =>
        ![draft, stale, unreviewed, unrelated].includes(s.id),
    ),
  );
  assert.deepEqual(
    Object.keys(
      entry.sources.find((x: { id: number }) => x.id === valid),
    ).sort(),
    ["id", "title"],
  );
  assert.ok(!JSON.stringify(entry).includes("private body regression"));
  assert.deepEqual((await other.get(base)).body.data.items, []);
  assert.equal(
    (
      await other
        .delete(base + "/" + entry.id)
        .set("Origin", origin)
        .send({ confirmedTraining: true })
    ).status,
    404,
  );
  await execute(
    pool,
    "UPDATE demo_help_articles SET status='ARCHIVED' WHERE id=?",
    [valid],
  );
  const history = await owner.get(base);
  assert.equal(history.status, 200);
  assert.ok(
    !history.body.data.items[0].sources.some(
      (s: { id: number }) => s.id === valid,
    ),
  );
  await execute(
    pool,
    "UPDATE demo_help_articles SET status='PUBLISHED',title='Demo appointment changed without review' WHERE id=?",
    [valid],
  );
  assert.ok(
    !(await owner.get(base)).body.data.items[0].sources.some(
      (s: { id: number }) => s.id === valid,
    ),
  );
  const second = await create(owner, "privacy");
  assert.equal(second.status, 201);
  const ownPage = await owner.get(base).query({ limit: 1, page: 1 });
  assert.equal(ownPage.body.data.hasMore, true);
  assert.equal(ownPage.body.data.items[0].id, second.body.data.id);
  assert.equal(
    (
      await owner
        .delete(base + "/" + entry.id)
        .set("Origin", origin)
        .send({ confirmedTraining: false })
    ).status,
    400,
  );
  assert.equal(
    (
      await owner
        .delete(base + "/" + entry.id)
        .set("Origin", origin)
        .send({ confirmedTraining: true })
    ).status,
    200,
  );
  const [links] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_navigation_sources WHERE query_id=?",
    [entry.id],
  );
  assert.equal(Number(links?.n), 0);
  assert.equal((await create(other, "security")).status, 201);
  const cleared = await owner
    .delete(base)
    .set("Origin", origin)
    .send({ confirmedTraining: true });
  assert.deepEqual(cleared.body.data, { deletedCount: 1 });
  const [counts] = await rows<{ ownerCount: number; otherCount: number }>(
    pool,
    "SELECT (SELECT COUNT(*) FROM demo_navigation_queries WHERE user_id=?) AS ownerCount,(SELECT COUNT(*) FROM demo_navigation_queries WHERE user_id=?) AS otherCount",
    [uid, oid],
  );
  assert.equal(Number(counts?.ownerCount), 0);
  assert.equal(Number(counts?.otherCount), 1);
  // Explicit bounded history: reject additional queries rather than silently deleting older rows.
  await execute(
    pool,
    "INSERT INTO demo_navigation_queries(user_id,topic) VALUES " +
      Array.from({ length: 100 }, () => "(?, 'account')").join(","),
    Array.from({ length: 100 }, () => uid),
  );
  assert.equal((await create(owner, "account")).status, 409);
  assert.equal(
    (
      await owner
        .delete(base)
        .set("Origin", origin)
        .send({ confirmedTraining: true })
    ).body.data.deletedCount,
    100,
  );
});
