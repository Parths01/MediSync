import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Explicit isolated synthetic demographics test required");
const app = createApp(),
  base = "/api/v1/demo-patient-demographics",
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8);
const owner = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  ordinary = request.agent(app);
async function user(role: string, name: string, a: typeof owner, demo = true) {
  const email = `demographic-${tag}-${name}@demo.invalid`,
    pw = "synthetic-demographic-regression!";
  const uid = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(pw, 10), "Demo demographic test", role, demo],
    )
  ).insertId;
  assert.equal(
    (
      await a
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return uid;
}
after(async () => pool.end());
const empty = {
  avatar: null,
  trainingDob: null,
  gender: null,
  bloodGroup: null,
  heightCm: null,
  weightKg: null,
  allergyLabel: null,
  conditionLabel: null,
  historyLabel: null,
};
const preset = {
  avatar: "leaf",
  trainingDob: "2000-06-15",
  gender: "prefer_not_to_say",
  bloodGroup: "AB-",
  heightCm: 170,
  weightKg: 65,
  allergyLabel: "TRAINING_ALLERGY_A",
  conditionLabel: "TRAINING_CONDITION_B",
  historyLabel: "TRAINING_HISTORY_A",
};
const patch = (a: typeof owner, data: object) =>
  a.patch(base).set("Origin", origin).send(data);
test("owner-only fixed fictional profile, strict inputs and independent existing preference summaries", async () => {
  const uid = await user("patient", "owner", owner);
  await user("patient", "other", other);
  await user("doctor", "doctor", doctor);
  await user("patient", "ordinary", ordinary, false);
  assert.equal((await request(app).get(base)).status, 401);
  assert.equal((await doctor.get(base)).status, 403);
  assert.equal((await ordinary.get(base)).status, 403);
  const initial = await owner.get(base);
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.body.data.profile, { ...empty, updatedAt: null });
  assert.deepEqual(initial.body.data.linked, {
    emailVerified: true,
    language: "en",
    timezone: "Asia/Kolkata",
    textScale: "standard",
    reducedMotion: false,
    highContrast: false,
    addressConfigured: false,
    contactConfigured: false,
    preferredContact: "in_app",
    trackingInsuranceCount: 0,
  });
  await execute(
    pool,
    "INSERT INTO demo_ui_preferences(user_id,language) VALUES(?,'gu')",
    [uid],
  );
  await execute(
    pool,
    "INSERT INTO demo_patient_preferences(patient_id,timezone,text_scale,reduced_motion,high_contrast,address_city,address_state,address_pin) VALUES(?,'UTC','large',TRUE,TRUE,'Demo city','Demo state','000000')",
    [uid],
  );
  await execute(
    pool,
    "INSERT INTO demo_patient_contact_preferences(patient_id,contact_label,relationship,contact_email,preferred_contact) VALUES(?,'Demo contact','family','contact@demo.invalid','email_placeholder')",
    [uid],
  );
  const insurer = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'insurer','Pune',TRUE)",
      ["Demo demographic insurer " + tag],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_insurance_policies(patient_id,insurer_id,reference,valid_from,valid_to,renewal_reminder_date,status) VALUES(?,?,?,CURRENT_DATE,DATE_ADD(CURRENT_DATE,INTERVAL 30 DAY),CURRENT_DATE,'TRACKING')",
    [uid, insurer, randomUUID()],
  );
  assert.equal(
    (await patch(owner, { ...preset, confirmedTraining: false })).status,
    400,
  );
  for (const invalid of [
    { trainingDob: "2003-10-08" },
    { heightCm: 171 },
    { weightKg: 131 },
    { allergyLabel: "real allergy" },
    { conditionLabel: "free medical text" },
    { avatar: "https://example.invalid/avatar" },
    { patientId: uid },
    { email: "actual@example.invalid" },
  ])
    assert.equal(
      (await patch(owner, { ...preset, ...invalid, confirmedTraining: true }))
        .status,
      400,
    );
  assert.equal(
    (await patch(doctor, { ...preset, confirmedTraining: true })).status,
    403,
  );
  const saved = await patch(owner, { ...preset, confirmedTraining: true });
  assert.equal(saved.status, 200);
  const { updatedAt, ...values } = saved.body.data.profile;
  assert.ok(updatedAt);
  assert.deepEqual(values, preset);
  assert.deepEqual(saved.body.data.linked, {
    emailVerified: true,
    language: "gu",
    timezone: "UTC",
    textScale: "large",
    reducedMotion: true,
    highContrast: true,
    addressConfigured: true,
    contactConfigured: true,
    preferredContact: "email_placeholder",
    trackingInsuranceCount: 1,
  });
  assert.ok(!JSON.stringify(saved.body).includes("contact@demo.invalid"));
  assert.ok(!JSON.stringify(saved.body).includes("000000"));
  assert.deepEqual((await other.get(base)).body.data.profile, {
    ...empty,
    updatedAt: null,
  });
  assert.equal((await owner.get(base).query({ patientId: uid })).status, 400);
  assert.deepEqual(
    (await owner.get(base)).body.data.profile,
    saved.body.data.profile,
  );
  const cleared = await patch(owner, { ...empty, confirmedTraining: true });
  assert.equal(cleared.status, 200);
  const { updatedAt: clearedAt, ...clearedValues } = cleared.body.data.profile;
  assert.ok(clearedAt);
  assert.deepEqual(clearedValues, empty);
  assert.deepEqual(cleared.body.data.linked, saved.body.data.linked);
  const [db] = await rows<{
    avatar: string | null;
    trainingDob: string | null;
    heightCm: number | null;
  }>(
    pool,
    "SELECT avatar,training_dob AS trainingDob,height_cm AS heightCm FROM demo_patient_demographics WHERE patient_id=?",
    [uid],
  );
  assert.deepEqual(db, { avatar: null, trainingDob: null, heightCm: null });
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [uid]);
  assert.equal((await owner.get(base)).status, 401);
});

test("dedicated synthetic load account has 240 notes and 240 own measurements with deterministic deep pages", async () => {
  const generatedPassword = process.env.DEMO_PASSWORD;
  assert.ok(generatedPassword, "Generated CI synthetic password required");
  const email = "load_patient@demo.invalid",
    agent = request.agent(app);
  const [existing] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM users WHERE email=?",
    [email],
  );
  assert.equal(
    Number(existing?.n),
    0,
    "Dedicated test load fixture must start absent",
  );
  const uid = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
      [
        email,
        await bcrypt.hash(generatedPassword, 10),
        "Demo dedicated load patient",
      ],
    )
  ).insertId;
  const titles = Array.from(
    { length: 240 },
    (_, i) => "Demo load row " + String(i + 1).padStart(3, "0"),
  );
  await execute(
    pool,
    "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES " +
      titles.map(() => "(?,?,?,'patient_note',?)").join(","),
    titles.flatMap((title) => [
      uid,
      uid,
      title,
      "Demo administrative note fixture only. No actual health information.",
    ]),
  );
  const loadValues = Array.from({ length: 240 }, (_, i) => i + 1);
  await execute(
    pool,
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES " +
      loadValues
        .map(
          () =>
            "(?, 'steps', ?, 'steps', DATE_ADD('2026-12-01 00:00:00',INTERVAL ? SECOND),'patient_entered')",
        )
        .join(","),
    loadValues.flatMap((v) => [uid, v, v]),
  );
  await execute(
    pool,
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'steps',999,'steps','2026-12-01 00:00:00','clinician_verified')",
    [uid],
  );
  const indexes = await rows<{ columnName: string }>(
    pool,
    "SELECT COLUMN_NAME AS columnName FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='health_measurements' AND index_name='ix_owner_measurement_source_time' ORDER BY SEQ_IN_INDEX",
  );
  assert.deepEqual(
    indexes.map((x) => x.columnName),
    ["patient_id", "source", "measured_at", "id"],
  );
  assert.equal(
    (
      await agent
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: generatedPassword })
    ).status,
    200,
  );
  const read = (page: number) =>
    agent.get("/api/v1/demo-owner-lists").query({
      kind: "records",
      page,
      limit: 10,
      sort: "title",
      q: "Demo load row",
    });
  for (const page of [1, 19]) {
    const res = await read(page);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.meta, {
      page,
      limit: 10,
      total: 240,
      hasMore: true,
    });
    assert.deepEqual(
      res.body.data.items.map((x: { title: string }) => x.title),
      titles.slice((page - 1) * 10, page * 10),
    );
    assert.ok(
      res.body.data.items.every(
        (x: { content?: string }) => x.content === undefined,
      ),
    );
    assert.match(res.headers["cache-control"], /no-store/);
    const measurement = await agent
      .get("/api/v1/demo-owner-lists")
      .query({ kind: "measurements", page, limit: 10, sort: "oldest" });
    assert.equal(measurement.status, 200);
    assert.deepEqual(measurement.body.data.meta, {
      page,
      limit: 10,
      total: 240,
      hasMore: true,
    });
    assert.equal(
      measurement.body.data.items[0].observedAt,
      new Date(Date.UTC(2026, 11, 1, 0, 0, (page - 1) * 10 + 1))
        .toISOString()
        .replace(".000Z", "Z"),
    );
    assert.ok(
      measurement.body.data.items.every(
        (x: Record<string, unknown>) =>
          Object.keys(x).sort().join(",") === "id,observedAt,status,title" &&
          x.status === "RECORDED",
      ),
    );
    assert.match(measurement.headers["cache-control"], /no-store/);
  }
  assert.equal(
    (await agent.post("/api/v1/auth/logout").set("Origin", origin).send({}))
      .status,
    200,
  );
});
