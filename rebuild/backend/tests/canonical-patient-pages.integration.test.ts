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
async function actor(role: string) {
  const a = request.agent(app),
    email = randomUUID() + "@demo.invalid",
    password = "Fictional-service-page-test!";
  const { insertId: uid } = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, await bcrypt.hash(password, 10), "Demo service page fixture", role],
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

const get = (a: Agent, path: string, q: Record<string, string | number> = {}) =>
  a.get("/api/v1/" + path + "/page").query(q);
after(async () => pool.end());
test("canonical workload pages return scoped, bounded synthetic metadata", async () => {
  const owner = await actor("patient"),
    other = await actor("patient"),
    provider = await actor("doctor"),
    foreign = await actor("doctor");
  const insert = async (sql: string, args: unknown[]) =>
    (await execute(pool, sql, args)).insertId;
  const specialty = await insert("INSERT INTO specialties(name) VALUES(?)", [
    "Demo API page " + randomUUID(),
  ]);
  const doctor = await insert(
    "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
    [provider.uid, specialty],
  );
  const slot = await insert(
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?, '2038-01-01 10:00:00','2038-01-01 10:30:00')",
    [doctor],
  );
  const appointment = await insert(
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'online','Private fictional reason','CONFIRMED')",
    [owner.uid, slot],
  );
  const record = (uid: number, title: string) =>
    insert(
      "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,?,?,'patient_note','Private fictional note')",
      [uid, uid, title],
    );
  const first = await record(owner.uid, "Demo %_! note A");
  const second = await record(owner.uid, "Demo %_! note B");
  await record(owner.uid, "Demo unmatching");
  await record(other.uid, "Demo %_! outside");
  await insert(
    "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,reminder_time,start_date) VALUES(?,'Demo reminder private','placeholder','09:00','2038-01-01')",
    [owner.uid],
  );
  await insert(
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'steps',1234,'steps','2038-01-01 10:00:00','patient_entered')",
    [owner.uid],
  );
  await insert(
    "INSERT INTO consent_records(patient_id,grantee_id,scope,expires_at) VALUES(?,?,'medical_records','2038-01-02')",
    [owner.uid, provider.uid],
  );
  await insert(
    "INSERT INTO consent_records(patient_id,grantee_id,scope,expires_at,revoked_at) VALUES(?,?,'prescriptions','2038-01-02',UTC_TIMESTAMP())",
    [owner.uid, provider.uid],
  );
  const page = await get(owner.a, "medical-records", {
    q: "%_!",
    sort: "title",
    limit: 1,
    status: "patient_note",
  });
  assert.equal(page.status, 200);
  assert.deepEqual(page.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(page.body.data.items[0].id, first);
  assert.equal(page.body.data.simulationOnly, true);
  assert.deepEqual(Object.keys(page.body.data.items[0]).sort(), [
    "id",
    "observedAt",
    "status",
    "title",
  ]);
  assert.equal(page.headers["cache-control"], "no-store");
  assert.equal(
    (
      await get(owner.a, "medical-records", {
        q: "%_!",
        sort: "title",
        limit: 1,
        page: 2,
      })
    ).body.data.items[0].id,
    second,
  );
  assert.equal(
    (await get(owner.a, "medical-records", { patientId: other.uid })).status,
    400,
  );
  assert.equal(
    (await get(owner.a, "medical-records", { limit: 51 })).status,
    400,
  );
  assert.equal(
    (await get(owner.a, "medical-records", { status: "UNKNOWN" })).status,
    400,
  );
  assert.equal((await get(provider.a, "medical-records")).status, 403);
  const appt = await get(provider.a, "appointments", { status: "CONFIRMED" });
  assert.equal(appt.status, 200);
  assert.equal(appt.body.data.items[0].id, appointment);
  assert.equal(appt.body.data.items[0].title, "online");
  assert.equal((await get(owner.a, "appointments")).body.data.meta.total, 1);
  assert.equal((await get(foreign.a, "appointments")).body.data.meta.total, 0);
  assert.equal((await get(other.a, "appointments")).body.data.meta.total, 0);
  assert.equal(
    (await get(owner.a, "reminders", { status: "ENABLED" })).body.data.meta
      .total,
    1,
  );
  assert.equal(
    (await get(owner.a, "health-tracking", { q: "steps" })).body.data.meta
      .total,
    1,
  );
  const consent = await get(owner.a, "consents", { status: "REVOKED" });
  assert.equal(consent.status, 200);
  assert.equal(consent.body.data.meta.total, 1);
  assert.equal(consent.body.data.items[0].title, "prescriptions");
  for (const domain of [
    "medical-records",
    "reminders",
    "health-tracking",
    "consents",
  ]) {
    const empty = await get(other.a, domain);
    assert.equal(empty.status, 200);
    assert.equal(
      empty.body.data.meta.total,
      domain === "medical-records" ? 1 : 0,
    );
    assert.equal((await get(request.agent(app), domain)).status, 401);
  }
});
