import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  a = request.agent(app),
  b = request.agent(app),
  ordinary = request.agent(app),
  tag = randomUUID().slice(0, 8),
  pw = "synthetic-profile-fixture!",
  origin = config.CLIENT_URL;
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, c, demo] of [
    [1, a, true],
    [2, b, true],
    [3, ordinary, false],
  ] as const) {
    const email = `profile-${tag}-${i}@demo.invalid`;
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',?,UTC_TIMESTAMP())",
      [email, hash, "Synthetic profile fixture", demo],
    );
    assert.equal(
      (
        await c
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
test("own synthetic locale preference is explicit, validated and account isolated", async () => {
  const path = "/api/v1/ui-preferences";
  assert.equal((await a.get(path)).body.data.language, "en");
  assert.equal(
    (await a.patch(path).set("Origin", origin).send({ language: "hi" })).status,
    200,
  );
  assert.equal((await a.get(path)).body.data.language, "hi");
  assert.equal((await b.get(path)).body.data.language, "en");
  assert.equal((await ordinary.get(path)).status, 403);
  assert.equal(
    (
      await a
        .patch(path)
        .set("Origin", origin)
        .send({ language: "unsupported" })
    ).status,
    400,
  );
  assert.equal(
    (await a.patch(path).set("Origin", origin).send({ language: "mr" })).status,
    200,
  );
  assert.equal((await a.get(path)).body.data.language, "mr");
});
test("fictional contact metadata validates all fields and redacted owner summary is actual private PDF", async () => {
  const path = "/api/v1/profile-tools",
    contact = {
      contactLabel: "Demo Contact " + tag,
      relationship: "friend",
      contactEmail: "demo_" + tag + "@demo.invalid",
      preferredContact: "email_placeholder",
    };
  assert.equal((await a.get(path)).body.data.contactLabel, null);
  assert.equal((await ordinary.get(path)).status, 403);
  assert.equal(
    (
      await a
        .patch(path)
        .set("Origin", origin)
        .send({ ...contact, contactEmail: "someone@example.com" })
    ).status,
    400,
  );
  assert.equal(
    (
      await a
        .patch(path)
        .set("Origin", origin)
        .send({ ...contact, relationship: null })
    ).status,
    400,
  );
  assert.equal(
    (await a.patch(path).set("Origin", origin).send(contact)).status,
    200,
  );
  assert.deepEqual((await a.get(path)).body.data, contact);
  assert.equal((await b.get(path)).body.data.contactLabel, null);
  const pdf = await a
    .get(path + "/summary.pdf")
    .buffer(true)
    .parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers["cache-control"], /no-store/);
  assert.match(pdf.headers["content-type"], /application\/pdf/);
  assert.match(pdf.headers["content-disposition"], /attachment/);
  const doc = await PDFDocument.load(pdf.body);
  assert.equal(doc.getPageCount(), 1);
  assert.ok(doc.getTitle()?.includes("synthetic owner"));
  assert.equal((await ordinary.get(path + "/summary.pdf")).status, 403);
  const own = (await a.get("/api/v1/users/me/export")).body.data;
  assert.equal(own.demoUiPreference[0].language, "mr");
  assert.equal(
    own.demoContactPreferences[0].contactEmail,
    contact.contactEmail,
  );
  assert.equal(
    (await b.get("/api/v1/users/me/export")).body.data.demoContactPreferences
      .length,
    0,
  );
  assert.equal(
    (
      await a
        .patch(path)
        .set("Origin", origin)
        .send({
          contactLabel: null,
          contactEmail: null,
          relationship: null,
          preferredContact: "in_app",
        })
    ).status,
    200,
  );
});
