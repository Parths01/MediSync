import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Explicit isolated synthetic provider fee test required");
const app = createApp(),
  base = "/api/v1/demo-provider-fee-exercises",
  provider = "/api/v1/demo-provider-tools",
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8);
const doctor = request.agent(app),
  otherDoctor = request.agent(app),
  patient = request.agent(app),
  admin = request.agent(app);
let doctorId: number,
  patientId: number,
  specialtyId: number,
  first: number,
  second: number,
  pending: number,
  inactive: number;
const day = todayIST(Date.now() - 86400000);
const patch = (a: typeof doctor, path: string, data: object) =>
  a.patch(path).set("Origin", origin).send(data);
const post = (a: typeof doctor, path: string, data: object) =>
  a.post(path).set("Origin", origin).send(data);
async function user(role: string, marker: string, a?: typeof doctor) {
  const email = `fee-exercise-${tag}-${marker}@demo.invalid`,
    pw = "synthetic-fee-regression!";
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(pw, 10), "Demo fee regression", role],
    )
  ).insertId;
  if (a)
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  return id;
}
async function appointment(uid: number, offset: number, status: string) {
  const time = new Date(Date.parse(day + "T08:00:00+05:30") + offset * 3600000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,DATE_ADD(?,INTERVAL 30 MINUTE))",
      [doctorId, time, time],
    )
  ).insertId;
  return (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo fee exercise only',?)",
      [uid, slot, status],
    )
  ).insertId;
}
before(async () => {
  const uid = await user("doctor", "doctor", doctor),
    ouid = await user("doctor", "other", otherDoctor);
  patientId = await user("patient", "patient", patient);
  await user("super_admin", "admin", admin);
  const disabled = await user("patient", "inactive");
  const [specialty] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(specialty);
  specialtyId = specialty.id;
  doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo,verified) VALUES(?,?,'Pune',TRUE,FALSE)",
      [uid, specialtyId],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO doctors(user_id,specialty_id,city,is_demo,verified) VALUES(?,?,'Pune',TRUE,FALSE)",
    [ouid, specialtyId],
  );
  first = await appointment(patientId, 0, "COMPLETED");
  second = await appointment(patientId, 1, "COMPLETED");
  pending = await appointment(patientId, 2, "PENDING");
  inactive = await appointment(disabled, 3, "COMPLETED");
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [
    disabled,
  ]);
});
after(async () => pool.end());
const submit = (a: typeof doctor, aid: number, rev: number, fee: number) =>
  post(a, base + "/" + aid, {
    expectedProfileRevision: rev,
    expectedFeePaise: fee,
    confirmedTraining: true,
  });
const profile = (rev: number, fee: number) =>
  patch(doctor, provider + "/profile", {
    expectedRevision: rev,
    specialtyId,
    city: "Pune",
    bio: "Demo fictional provider exercise",
    consultationFeePaise: fee,
    consultationTypes: ["in_person"],
    languages: ["en"],
    accessibility: [],
    qualifications: [],
    affiliationId: null,
    confirmedTraining: true,
  });
const approve = (rev: number) =>
  patch(admin, provider + "/review/" + doctorId, {
    expectedRevision: rev,
    status: "APPROVED",
    confirmedTraining: true,
  });
const listing = () => doctor.get(base).query({ from: day, to: day });
test("approved exact fee exercise snapshot, duplicate race, immutable replay and actual attributable statistics", async () => {
  const empty = await listing();
  assert.equal(empty.status, 200);
  assert.equal(empty.body.data.profile, null);
  assert.deepEqual(empty.body.data.summary, {
    trainingFeeTotalPaise: 0,
    recordedCount: 0,
    unattributedCompletedCount: 3,
  });
  assert.equal((await submit(doctor, first, 1, 15000)).status, 409);
  assert.equal((await submit(otherDoctor, first, 1, 15000)).status, 404);
  assert.equal((await submit(patient, first, 1, 15000)).status, 403);
  assert.equal((await profile(0, 15000)).status, 200);
  assert.equal((await submit(doctor, first, 1, 15000)).status, 409);
  assert.equal((await approve(1)).status, 200);
  assert.equal((await submit(doctor, pending, 1, 15000)).status, 409);
  assert.equal((await submit(doctor, inactive, 1, 15000)).status, 404);
  assert.equal((await submit(doctor, first, 2, 15000)).status, 409);
  assert.equal((await submit(doctor, first, 1, 14999)).status, 409);
  const both = await Promise.all([
    submit(doctor, first, 1, 15000),
    submit(doctor, first, 1, 15000),
  ]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 201]);
  assert.deepEqual(both[0]!.body.data, both[1]!.body.data);
  assert.deepEqual(Object.keys(both[0]!.body.data).sort(), [
    "appointmentId",
    "feePaise",
    "profileRevision",
    "recordedAt",
  ]);
  assert.equal(both[0]!.body.data.feePaise, 15000);
  const original = both[0]!.body.data;
  assert.equal((await profile(1, 20000)).status, 200);
  assert.equal((await submit(doctor, second, 2, 20000)).status, 409);
  assert.deepEqual((await submit(doctor, first, 1, 15000)).body.data, original);
  assert.equal((await approve(2)).status, 200);
  assert.equal((await submit(doctor, first, 2, 20000)).status, 409);
  assert.equal((await submit(doctor, second, 2, 20000)).status, 201);
  const result = await listing();
  assert.deepEqual(result.body.data.profile, { revision: 2, feePaise: 20000 });
  assert.deepEqual(result.body.data.summary, {
    trainingFeeTotalPaise: 35000,
    recordedCount: 2,
    unattributedCompletedCount: 1,
  });
  assert.equal(
    result.body.data.items.find(
      (x: { appointmentId: number }) => x.appointmentId === inactive,
    ).canRecord,
    false,
  );
  assert.equal(
    result.body.data.items.find(
      (x: { appointmentId: number }) => x.appointmentId === first,
    ).exercise.feePaise,
    15000,
  );
  assert.deepEqual(Object.keys(result.body.data.items[0]).sort(), [
    "appointmentId",
    "canRecord",
    "exercise",
    "startsAt",
    "status",
  ]);
  assert.ok(!JSON.stringify(result.body).includes("patientId"));
  assert.equal(
    (await doctor.get(base).query({ from: day, to: day, limit: 1 })).body.data
      .hasMore,
    true,
  );
  assert.deepEqual(
    (await otherDoctor.get(base).query({ from: day, to: day })).body.data.items,
    [],
  );
  const calendar = await doctor
    .get(provider + "/calendar")
    .query({ view: "day", date: day });
  assert.equal(calendar.status, 200);
  assert.equal(calendar.body.data.stats.illustrativeCompletedFeePaise, null);
  assert.equal(calendar.body.data.stats.trainingFeeTotalPaise, 35000);
  assert.equal(calendar.body.data.stats.trainingFeeRecordedCount, 2);
  assert.equal(calendar.body.data.stats.unattributedCompletedCount, 1);
  const [actual] = await rows<{ n: number; total: number }>(
    pool,
    "SELECT COUNT(*) AS n,SUM(fee_paise) AS total FROM demo_provider_fee_exercises WHERE doctor_id=?",
    [doctorId],
  );
  assert.equal(Number(actual?.n), 2);
  assert.equal(Number(actual?.total), 35000);
});

test("prepare isolated dedicated browser fee fixture through actual approval API", async () => {
  const generatedPassword = process.env.DEMO_PASSWORD;
  assert.ok(
    generatedPassword,
    "Generated synthetic demo password required for dedicated browser fixture",
  );
  const email = "fee_browser_doctor@demo.invalid",
    browserDoctor = request.agent(app);
  const [existing] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM users WHERE email=?",
    [email],
  );
  assert.equal(
    Number(existing?.n),
    0,
    "Dedicated browser fixture must start absent in disposable test schema",
  );
  const uid = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'doctor',TRUE,UTC_TIMESTAMP())",
      [
        email,
        await bcrypt.hash(generatedPassword, 10),
        "Demo fee browser doctor",
      ],
    )
  ).insertId;
  const did = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo,verified) VALUES(?,?,'Pune',TRUE,FALSE)",
      [uid, specialtyId],
    )
  ).insertId;
  const pid = await user("patient", "browser-patient");
  assert.equal(
    (
      await post(browserDoctor, "/api/v1/auth/login", {
        email,
        password: generatedPassword,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(browserDoctor, provider + "/profile", {
        expectedRevision: 0,
        specialtyId,
        city: "Pune",
        bio: "Demo isolated fee browser profile",
        consultationFeePaise: 12345,
        consultationTypes: ["in_person"],
        languages: ["en"],
        accessibility: [],
        qualifications: [],
        affiliationId: null,
        confirmedTraining: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(admin, provider + "/review/" + did, {
        expectedRevision: 1,
        status: "APPROVED",
        confirmedTraining: true,
      })
    ).status,
    200,
  );
  const yesterday = todayIST(Date.now() - 86400000),
    time = new Date(yesterday + "T12:00:00+05:30")
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
  const sid = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,DATE_ADD(?,INTERVAL 30 MINUTE))",
      [did, time, time],
    )
  ).insertId;
  const aid = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo dedicated fee browser exercise','COMPLETED')",
      [pid, sid],
    )
  ).insertId;
  const view = await browserDoctor
    .get(base)
    .query({ from: yesterday, to: yesterday });
  assert.equal(view.status, 200);
  assert.deepEqual(view.body.data.profile, { revision: 1, feePaise: 12345 });
  assert.equal(view.body.data.items.length, 1);
  assert.equal(view.body.data.items[0].appointmentId, aid);
  assert.equal(view.body.data.items[0].canRecord, true);
  assert.equal(view.body.data.items[0].exercise, null);
  assert.equal(
    (await post(browserDoctor, "/api/v1/auth/logout", {})).status,
    200,
  );
});
