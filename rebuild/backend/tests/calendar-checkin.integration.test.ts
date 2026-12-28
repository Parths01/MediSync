import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  patient = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  outsider = request.agent(app),
  receptionist = request.agent(app),
  outsideReception = request.agent(app);
const tag = randomUUID().slice(0, 8),
  pw = "synthetic-calendar-test-only!",
  origin = config.CLIENT_URL,
  calendar = "/api/v1/provider-calendar",
  checkin = "/api/v1/demo-checkin",
  base = "/api/v1/appointments";
const offset = 330 * 60000,
  day = 86400000;
const now = Date.now(),
  today = new Date(now + offset).toISOString().slice(0, 10),
  tomorrow = new Date(Date.parse(today) + day).toISOString().slice(0, 10);
const midnight = Date.parse(today) - offset,
  endOfDay = midnight + day;
const utcSql = (n: number) =>
  new Date(n).toISOString().slice(0, 19).replace("T", " ");
let patientId: number,
  doctorId: number,
  outsideDoctorId: number,
  hospitalId: number;
let count = 0;
const nextSlotStart = () =>
  Math.min(Math.max(now + 2 * 60000, midnight), endOfDay - 60000) +
  ++count * 1000;
async function makeSlot(
  provider: number,
  start: number,
  end: number,
  enabled = true,
) {
  return (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at,enabled) VALUES(?,?,?,?)",
      [provider, utcSql(start), utcSql(end), enabled],
    )
  ).insertId;
}
async function confirmed() {
  const start = nextSlotStart(),
    slot = await makeSlot(doctorId, start, start + 3600000);
  const appt = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo private reason','CONFIRMED')",
      [patientId, slot],
    )
  ).insertId;
  return { appt, slot };
}
const tokenURL = (a: number) => checkin + "/appointments/" + a + "/token";
const revokeURL = (a: number) => checkin + "/appointments/" + a + "/revoke";
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  let doctorUser = 0,
    outsideUser = 0,
    receptionUser = 0;
  for (const [n, a, role] of [
    [1, patient, "patient"],
    [2, other, "patient"],
    [3, doctor, "doctor"],
    [4, outsider, "doctor"],
    [5, receptionist, "receptionist"],
    [6, outsideReception, "receptionist"],
  ] as const) {
    const email = `calendar-${tag}-${n}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo calendar exercise ${n}`, role],
    );
    if (n === 1) patientId = r.insertId;
    else if (n === 3) doctorUser = r.insertId;
    else if (n === 4) outsideUser = r.insertId;
    else if (n === 5) receptionUser = r.insertId;
    assert.equal(
      (
        await a
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  }
  hospitalId = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      [`Demo calendar hospital ${tag}`],
    )
  ).insertId;
  const [spec] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(spec);
  doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,organization_id,specialty_id,city,is_demo) VALUES(?,?,?,'Pune',TRUE)",
      [doctorUser, hospitalId, spec.id],
    )
  ).insertId;
  outsideDoctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [outsideUser, spec.id],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [hospitalId, receptionUser],
  );
});
after(async () => pool.end());
test("bounded IST calendar reveals no identity, restricts owner slot changes and leave conflicts", async () => {
  const s = Date.parse(tomorrow) - offset + 10 * 3600000;
  const own = await makeSlot(doctorId, s, s + 1800000),
    external = await makeSlot(outsideDoctorId, s, s + 1800000);
  const booked = await makeSlot(doctorId, s + 3600000, s + 5400000);
  await execute(
    pool,
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo private reason','CONFIRMED')",
    [patientId, booked],
  );
  const { body, status } = await doctor
    .get(calendar)
    .query({ from: today, to: tomorrow });
  assert.equal(status, 200);
  assert.ok(body.data.slots.some((x: any) => x.id === own));
  assert.ok(!body.data.slots.some((x: any) => x.id === external));
  const b = body.data.slots.find((x: any) => x.id === booked);
  assert.equal(b.appointmentStatus, "CONFIRMED");
  assert.equal(b.consultationType, "in_person");
  assert.deepEqual(Object.keys(b).sort(), [
    "appointmentStatus",
    "consultationType",
    "date",
    "enabled",
    "endsAt",
    "id",
    "startsAt",
  ]);
  assert.ok(!JSON.stringify(body).includes("private reason"));
  assert.equal(
    (await patient.get(calendar).query({ from: today, to: tomorrow })).status,
    403,
  );
  assert.equal(
    (
      await doctor
        .get(calendar)
        .query({
          from: today,
          to: new Date(Date.parse(today) + 31 * day).toISOString().slice(0, 10),
        })
    ).status,
    400,
  );
  assert.equal(
    (
      await doctor
        .patch(calendar + "/slots/" + external)
        .set("Origin", origin)
        .send({ enabled: false })
    ).status,
    404,
  );
  assert.equal(
    (
      await doctor
        .patch(calendar + "/slots/" + booked)
        .set("Origin", origin)
        .send({ enabled: false })
    ).status,
    409,
  );
  assert.equal(
    (
      await doctor
        .patch(calendar + "/slots/" + own)
        .set("Origin", origin)
        .send({ enabled: false })
    ).body.data.enabled,
    false,
  );
  // A separate day avoids active-booking conflict in the synthetic leave fixture.
  const leaveDay = new Date(Date.parse(tomorrow) + day)
      .toISOString()
      .slice(0, 10),
    t = Date.parse(leaveDay) - offset + 10 * 3600000;
  const leaveSlot = await makeSlot(doctorId, t, t + 1800000, false);
  await execute(
    pool,
    "INSERT INTO demo_provider_leaves(doctor_id,start_date,end_date) VALUES(?,?,?)",
    [doctorId, leaveDay, leaveDay],
  );
  assert.deepEqual(
    (await doctor.get(calendar).query({ from: leaveDay, to: leaveDay })).body
      .data.leaveDates,
    [leaveDay],
  );
  assert.equal(
    (
      await doctor
        .patch(calendar + "/slots/" + leaveSlot)
        .set("Origin", origin)
        .send({ enabled: true })
    ).status,
    409,
  );
  assert.equal(
    (
      await doctor
        .patch(calendar + "/slots/" + own)
        .set("Origin", origin)
        .send({ enabled: true })
    ).body.data.enabled,
    true,
  );
});
test("one-time scoped synthetic check-in, reissue/revoke/expiry, concurrent consume and cancellation", async (t) => {
  // Avoid nondeterministic clock rollover within the short IST day-end window.
  if (endOfDay - Date.now() < 30000) {
    t.skip("IST midnight boundary; same-day gate is not relaxed");
    return;
  }
  const { appt } = await confirmed();
  const issue = () =>
    patient
      .post(tokenURL(appt))
      .set("Origin", origin)
      .send({ confirmedDemo: true });
  const consume = (actor: typeof doctor, token: string) =>
    actor
      .post(checkin + "/consume")
      .set("Origin", origin)
      .send({ token, confirmedDemo: true });
  assert.equal(
    (
      await other
        .post(tokenURL(appt))
        .set("Origin", origin)
        .send({ confirmedDemo: true })
    ).status,
    404,
  );
  assert.equal(
    (
      await patient
        .post(tokenURL(appt))
        .set("Origin", origin)
        .send({ confirmedDemo: false })
    ).status,
    400,
  );
  const first = await issue();
  assert.equal(first.status, 200);
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(first.body.data.token));
  assert.ok(Date.parse(first.body.data.expiresAt) - Date.now() <= 600000);
  assert.equal(first.headers["cache-control"], "no-store");
  const [stored] = await rows<{ token_hash: string }>(
    pool,
    "SELECT token_hash FROM demo_checkin_tokens WHERE appointment_id=?",
    [appt],
  );
  assert.ok(
    stored?.token_hash.length === 64 &&
      stored.token_hash !== first.body.data.token,
  );
  const second = await issue();
  assert.equal(second.status, 200);
  assert.equal((await consume(doctor, first.body.data.token)).status, 404);
  assert.equal((await consume(outsider, second.body.data.token)).status, 404);
  assert.equal(
    (await consume(outsideReception, second.body.data.token)).status,
    404,
  );
  assert.equal(
    (await other.patch(revokeURL(appt)).set("Origin", origin).send({})).status,
    404,
  );
  assert.equal(
    (await patient.patch(revokeURL(appt)).set("Origin", origin).send({}))
      .status,
    200,
  );
  assert.equal((await consume(doctor, second.body.data.token)).status, 404);
  const third = await issue();
  assert.equal(third.status, 200);
  await execute(
    pool,
    "UPDATE demo_checkin_tokens SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE appointment_id=?",
    [appt],
  );
  assert.equal((await consume(doctor, third.body.data.token)).status, 404);
  const valid = await issue();
  assert.equal(valid.status, 200);
  const attempts = await Promise.all([
    consume(doctor, valid.body.data.token),
    consume(receptionist, valid.body.data.token),
  ]);
  assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 404]);
  const success = attempts.find((x) => x.status === 200);
  assert.deepEqual(success?.body.data, {
    appointmentId: appt,
    status: "CHECKED_IN",
  });
  assert.equal((await consume(doctor, valid.body.data.token)).status, 404);
  assert.equal((await issue()).status, 409);
  const cancel = await confirmed();
  const cancelToken = await patient
    .post(tokenURL(cancel.appt))
    .set("Origin", origin)
    .send({ confirmedDemo: true });
  assert.equal(cancelToken.status, 200);
  assert.equal(
    (
      await patient
        .patch(base + "/" + cancel.appt + "/cancel")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal(
    (await consume(receptionist, cancelToken.body.data.token)).status,
    404,
  );
  assert.ok(
    (
      await rows(
        pool,
        "SELECT appointment_id FROM demo_checkin_tokens WHERE appointment_id=? AND revoked_at IS NOT NULL",
        [cancel.appt],
      )
    ).length,
  );
});
