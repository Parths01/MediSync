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
  throw Error("Isolated synthetic identity test database required");
const app = createApp();
const owner = request.agent(app),
  other = request.agent(app),
  ordinary = request.agent(app),
  doctor = request.agent(app);
const base = "/api/v1/demo-patient-demographics/identity";
const origin = config.CLIENT_URL;
const pw = "synthetic-identity-fixture!";
async function login(agent: typeof owner, role = "patient", demo = true) {
  const email = `identity-${randomUUID()}@demo.invalid`;
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(pw, 10), "Demo Identity", role, demo],
    )
  ).insertId;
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
after(() => pool.end());
const empty = {
  alias: null,
  birthDate: null,
  phone: null,
  portrait: null,
  historyEvent: null,
  historyDate: null,
};
const profile = {
  alias: "Demo Patient A123",
  birthDate: "1998-03-12",
  phone: "DEMO-000-1234",
  portrait: "forest",
  historyEvent: "TRAINING_VISIT",
  historyDate: "2024-02-29",
};
const patch = (a: typeof owner, p: object) =>
  a.patch(base).set("Origin", origin).send(p);
test("fictional identity persists, redacts audits, rejects real contact and invalid dates and isolates owners", async () => {
  const id = await login(owner);
  await login(other);
  await login(ordinary, "patient", false);
  await login(doctor, "doctor");
  assert.equal((await request(app).get(base)).status, 401);
  assert.equal((await ordinary.get(base)).status, 403);
  assert.equal((await doctor.get(base)).status, 403);
  assert.deepEqual((await owner.get(base)).body.data, {
    ...empty,
    updatedAt: null,
  });
  for (const invalid of [
    { confirmedTraining: false },
    { alias: "Real Person" },
    { phone: "8600290000" },
    { portrait: "https://example.invalid/photo" },
    { birthDate: "2000-02-30" },
    { historyDate: "1990-01-01" },
    { historyDate: null },
    { historyEvent: "real medical history" },
    { patientId: id },
  ])
    assert.equal(
      (await patch(owner, { ...profile, confirmedTraining: true, ...invalid }))
        .status,
      400,
    );
  assert.equal(
    (await patch(doctor, { ...profile, confirmedTraining: true })).status,
    403,
  );
  const saved = await patch(owner, { ...profile, confirmedTraining: true });
  assert.equal(saved.status, 200);
  assert.match(saved.headers["cache-control"], /no-store/);
  assert.ok(saved.body.data.updatedAt);
  assert.deepEqual((await owner.get(base)).body.data, saved.body.data);
  assert.deepEqual((await other.get(base)).body.data, {
    ...empty,
    updatedAt: null,
  });
  assert.equal((await other.get(base).query({ patientId: id })).status, 400);
  const [stored] = await rows<{ alias: string; phone: string }>(
    pool,
    "SELECT fictional_alias AS alias,fictional_phone AS phone FROM demo_patient_identity WHERE patient_id=?",
    [id],
  );
  assert.deepEqual(stored, { alias: profile.alias, phone: profile.phone });
  const [audit] = await rows<{ resourceId: string }>(
    pool,
    "SELECT resource_id AS resourceId FROM audit_logs WHERE actor_id=? AND resource_type='demo_patient_identity'",
    [id],
  );
  assert.equal(audit.resourceId, String(id));
  const cleared = await patch(owner, { ...empty, confirmedTraining: true });
  assert.equal(cleared.status, 200);
  assert.deepEqual((await owner.get(base)).body.data, {
    ...empty,
    updatedAt: cleared.body.data.updatedAt,
  });
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [id]);
  assert.equal((await owner.get(base)).status, 401);
});
