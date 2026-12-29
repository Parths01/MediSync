import { test, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic portrait test database required");
const app = createApp();
const base = "/api/v1/demo-patient-demographics/identity/portrait";
const owner = request.agent(app),
  other = request.agent(app),
  real = request.agent(app);
async function login(agent: typeof owner, demo = true) {
  const email = `portrait-${randomUUID()}@demo.invalid`,
    password = "synthetic-portrait-fixture!";
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',?,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(password, 10), "Demo Portrait", demo],
    )
  ).insertId;
  assert.equal(
    (
      await agent
        .post("/api/v1/auth/login")
        .set("Origin", config.CLIENT_URL)
        .send({ email, password })
    ).status,
    200,
  );
  return id;
}
after(() => pool.end());
const recipe = { theme: "forest", style: "diamond", accent: "leaf" };
const patch = (agent: typeof owner, p: object) =>
  agent.patch(base).set("Origin", config.CLIENT_URL).send(p);
test("synthetic portrait generated, persisted privately, non-template input denied, and clear works", async () => {
  const id = await login(owner);
  await login(other);
  await login(real, false);
  assert.equal((await request(app).get(base)).status, 401);
  assert.equal((await real.get(base)).status, 403);
  assert.deepEqual((await owner.get(base)).body.data, {
    recipe: null,
    imageDataUri: null,
  });
  for (const p of [
    { recipe: { ...recipe, style: "<script/>" } },
    { recipe: { ...recipe, filename: "real.jpg" } },
    { recipe: { ...recipe, theme: "https://example.invalid/real.jpg" } },
    { recipe, confirmedTraining: false },
    { recipe, patientId: id },
  ]) {
    assert.equal(
      (await patch(owner, { recipe, confirmedTraining: true, ...p })).status,
      400,
    );
  }
  const r = await patch(owner, { recipe, confirmedTraining: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.headers["cache-control"], /no-store/);
  assert.deepEqual(r.body.data.recipe, recipe);
  const svg = Buffer.from(
    r.body.data.imageDataUri.split(",")[1],
    "base64",
  ).toString("utf8");
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /M44 12 65 34/);
  assert.match(svg, /#D1FAE5/);
  assert.deepEqual((await owner.get(base)).body.data, r.body.data);
  assert.deepEqual((await other.get(base)).body.data, {
    recipe: null,
    imageDataUri: null,
  });
  assert.equal((await other.get(base).query({ patientId: id })).status, 400);
  const stored = await rows(
    pool,
    "SELECT portrait_theme AS theme,portrait_style AS style,portrait_accent AS accent FROM demo_patient_identity WHERE patient_id=?",
    [id],
  );
  assert.deepEqual(stored, [recipe]);
  assert.equal(
    (await patch(owner, { recipe: null, confirmedTraining: true })).status,
    200,
  );
  assert.deepEqual((await owner.get(base)).body.data, {
    recipe: null,
    imageDataUri: null,
  });
});
