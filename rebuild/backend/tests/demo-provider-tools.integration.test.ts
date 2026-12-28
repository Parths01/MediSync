import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated fictional test database only");
const app = createApp(),
  doctor = request.agent(app),
  otherDoctor = request.agent(app),
  patient = request.agent(app),
  otherPatient = request.agent(app),
  admin = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "fictional-provider-tools-only!",
  tag = randomUUID().slice(0, 8),
  base = "/api/v1/demo-provider-tools",
  match = "/api/v1/demo-directory-match";
let did: number,
  otherDid: number,
  duid: number,
  pid: number,
  specialtyId: number,
  specialtyName: string,
  hospitalId: number,
  foreignHospital: number,
  sourceAppointment: number,
  followSlot: number,
  referralSlot: number;
const post = (a: typeof doctor, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const patch = (a: typeof doctor, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
const day = (n: number) => todayIST(Date.now() + n * 86400000);
const sqlTime = (d: string, time: string) =>
  new Date(d + "T" + time + ":00+05:30")
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  const [sp] = await rows<{ id: number; name: string }>(
    pool,
    "SELECT id,name FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(sp);
  specialtyId = sp.id;
  specialtyName = sp.name;
  hospitalId = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      ["Demo provider affiliation " + tag],
    )
  ).insertId;
  foreignHospital = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'hospital','Pune',TRUE)",
      ["Demo unrelated affiliation " + tag],
    )
  ).insertId;
  for (const [n, a, role] of [
    [1, doctor, "doctor"],
    [2, otherDoctor, "doctor"],
    [3, patient, "patient"],
    [4, otherPatient, "patient"],
  ] as const) {
    const email = "provider-" + tag + n + "@demo.invalid";
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, "Demo provider exercise " + n, role],
    );
    if (n === 3) pid = u.insertId;
    if (role === "doctor") {
      const d = await execute(
        pool,
        "INSERT INTO doctors(user_id,organization_id,specialty_id,bio,city,consultation_fee_paise,is_demo,verified) VALUES(?,?,?,'Demo fictional profile','Pune',0,TRUE,FALSE)",
        [u.insertId, n === 1 ? hospitalId : foreignHospital, specialtyId],
      );
      if (n === 1) {
        duid = u.insertId;
        did = d.insertId;
        await execute(
          pool,
          "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
          [hospitalId, duid],
        );
      } else otherDid = d.insertId;
    }
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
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
  const demoPassword = process.env.DEMO_PASSWORD;
  assert.ok(demoPassword);
  const browserUser = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES('profile_doctor@demo.invalid',?,'Demo profile browser provider','doctor',TRUE,UTC_TIMESTAMP())",
    [await bcrypt.hash(demoPassword, 10)],
  );
  const browserDoctor = await execute(
    pool,
    "INSERT INTO doctors(user_id,organization_id,specialty_id,bio,city,consultation_fee_paise,is_demo,verified) VALUES(?,?,?,'Demo fictional browser profile','Pune',0,TRUE,FALSE)",
    [browserUser.insertId, hospitalId, specialtyId],
  );
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [hospitalId, browserUser.insertId],
  );
  for (const n of [70, 71, 72])
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [
        browserDoctor.insertId,
        sqlTime(day(n), "10:00"),
        sqlTime(day(n), "10:30"),
      ],
    );
  const past = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [did, sqlTime(day(-1), "10:00"), sqlTime(day(-1), "10:30")],
    )
  ).insertId;
  sourceAppointment = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Fictional exercise','COMPLETED')",
      [pid, past],
    )
  ).insertId;
  followSlot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [did, sqlTime(day(40), "10:00"), sqlTime(day(40), "10:30")],
    )
  ).insertId;
  referralSlot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [otherDid, sqlTime(day(41), "10:00"), sqlTime(day(41), "10:30")],
    )
  ).insertId;
});
after(async () => {
  await pool.end();
});
test("fictional profile independent revision and exact explicit filters preserve real booking policy", async () => {
  const p = await doctor.get(base + "/profile");
  assert.equal(p.status, 200);
  assert.equal(p.body.data.profile.revision, 0);
  assert.ok(
    p.body.data.affiliations.some((x: { id: number }) => x.id === hospitalId),
  );
  const b = {
    expectedRevision: 0,
    specialtyId,
    city: "Pune",
    bio: "Demo fictional provider navigation only",
    consultationFeePaise: 4200,
    consultationTypes: ["online", "in_person"],
    languages: ["en", "mr"],
    accessibility: ["step_free"],
    qualifications: ["foundation_training"],
    affiliationId: hospitalId,
    confirmedTraining: true,
  };
  assert.equal(
    (
      await patch(doctor, base + "/profile", {
        ...b,
        affiliationId: foreignHospital,
      })
    ).status,
    404,
  );
  assert.equal((await patient.get(base + "/profile")).status, 403);
  const updated = await patch(doctor, base + "/profile", b);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.profile.revision, 1);
  assert.equal(updated.body.data.profile.reviewStatus, "PENDING");
  assert.equal((await patch(doctor, base + "/profile", b)).status, 409);
  const [unreviewed] = await rows<{ bio: string }>(
    pool,
    "SELECT bio FROM doctors WHERE id=?",
    [did],
  );
  assert.equal(unreviewed?.bio, "Demo fictional profile");
  const [actual] = await rows<{
    fee: number;
    organizationId: number;
    verified: number;
  }>(
    pool,
    "SELECT consultation_fee_paise AS fee,organization_id AS organizationId,verified FROM doctors WHERE id=?",
    [did],
  );
  assert.equal(actual?.fee, 0);
  assert.equal(actual?.organizationId, hospitalId);
  assert.equal(Number(actual?.verified), 0);
  assert.equal(
    (
      await patch(otherDoctor, base + "/review/" + did, {
        expectedRevision: 1,
        status: "APPROVED",
        confirmedTraining: true,
      })
    ).status,
    403,
  );
  const review = await patch(admin, base + "/review/" + did, {
    expectedRevision: 1,
    status: "APPROVED",
    confirmedTraining: true,
  });
  assert.equal(review.status, 200);
  const [approved] = await rows<{ bio: string }>(
    pool,
    "SELECT bio FROM doctors WHERE id=?",
    [did],
  );
  assert.equal(approved?.bio, b.bio);
  const r = await post(patient, "/api/v1/reviews", {
    appointmentId: sourceAppointment,
    rating: 4,
    comment: "Fictional workflow only",
  });
  assert.equal(r.status, 201);
  assert.equal(
    (
      await patch(
        admin,
        "/api/v1/admin/reviews/" + r.body.data.id + "/status",
        { status: "PUBLISHED", revision: 1 },
      )
    ).status,
    200,
  );
  const q = {
    specialty: specialtyName,
    city: "Pune",
    date: day(40),
    consultationType: "online",
    maxFeePaise: 4200,
    language: "mr",
    accessibility: "step_free",
    qualification: "foundation_training",
    reviewedProfile: "true",
    minRating: "4",
  };
  const m = await request(app).get(match).query(q);
  assert.equal(m.status, 200);
  const exact = m.body.data.matches.find((x: { id: number }) => x.id === did);
  assert.ok(exact);
  assert.equal(exact.consultationFeePaise, 4200);
  assert.equal(exact.reviewCount, 1);
  assert.equal(exact.averageRating, 4);
  assert.ok(exact.reasons.length >= 8);
  for (const changed of [
    { maxFeePaise: 4199 },
    { language: "gu" },
    { qualification: "advanced_training" },
    { minRating: "5" },
  ])
    assert.equal(
      (
        await request(app)
          .get(match)
          .query({ ...q, ...changed })
      ).body.data.matches.some((x: { id: number }) => x.id === did),
      false,
    );
  const again = await patch(doctor, base + "/profile", {
    ...b,
    expectedRevision: 1,
    bio: "Demo revised fictional profile",
    consultationTypes: ["in_person"],
  });
  assert.equal(again.body.data.profile.reviewStatus, "PENDING");
  assert.equal(
    (await request(app).get(match).query(q)).body.data.matches.some(
      (x: { id: number }) => x.id === did,
    ),
    false,
  );
  assert.equal(
    (
      await patch(admin, base + "/review/" + did, {
        expectedRevision: 1,
        status: "APPROVED",
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch(admin, base + "/review/" + did, {
        expectedRevision: 2,
        status: "APPROVED",
        confirmedTraining: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post(patient, "/api/v1/appointments", {
        slotId: followSlot,
        consultationType: "online",
        reason: "Fictional scenario",
      })
    ).status,
    409,
  );
});
test("scoped provider calendar actual historical stats and patient-confirmed ordinary follow-up/referral bookings", async () => {
  const cal = await doctor
    .get(base + "/calendar")
    .query({ view: "day", date: day(-1) });
  assert.equal(cal.status, 200);
  assert.equal(cal.body.data.stats.completed, 1);
  assert.equal(cal.body.data.slots[0].appointmentStatus, "COMPLETED");
  assert.equal(cal.body.data.stats.illustrativeCompletedFeePaise, null);
  assert.equal(
    (
      await otherDoctor
        .get(base + "/calendar")
        .query({ view: "day", date: day(-1) })
    ).body.data.stats.completed,
    0,
  );
  for (const view of ["week", "month"])
    assert.equal(
      (await doctor.get(base + "/calendar").query({ view, date: day(40) }))
        .status,
      200,
    );
  const f = {
    sourceAppointmentId: sourceAppointment,
    kind: "FOLLOW_UP",
    targetDoctorId: did,
    slotId: followSlot,
    consultationType: "in_person",
    confirmedTraining: true,
  };
  assert.equal((await post(otherDoctor, base + "/plans", f)).status, 404);
  assert.equal(
    (await post(doctor, base + "/plans", { ...f, targetDoctorId: otherDid }))
      .status,
    400,
  );
  const follow = await post(doctor, base + "/plans", f);
  assert.equal(follow.status, 201);
  assert.equal((await post(doctor, base + "/plans", f)).status, 409);
  const fid = follow.body.data.id;
  assert.equal(
    (await otherPatient.get(base + "/plans")).body.data.plans.length,
    0,
  );
  assert.equal(
    (
      await post(otherPatient, base + "/plans/" + fid + "/book", {
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  const booked = await Promise.all([
    post(patient, base + "/plans/" + fid + "/book", {
      confirmedTraining: true,
    }),
    post(patient, base + "/plans/" + fid + "/book", {
      confirmedTraining: true,
    }),
  ]);
  assert.deepEqual(booked.map((x) => x.status).sort(), [201, 409]);
  const booking = booked.find((x) => x.status === 201)!.body.data
    .bookedAppointmentId;
  const [a] = await rows<{ patientId: number; slotId: number; status: string }>(
    pool,
    "SELECT patient_id AS patientId,slot_id AS slotId,status FROM appointments WHERE id=?",
    [booking],
  );
  assert.deepEqual(a, {
    patientId: pid,
    slotId: followSlot,
    status: "PENDING",
  });
  const referral = await post(doctor, base + "/plans", {
    ...f,
    kind: "REFERRAL",
    targetDoctorId: otherDid,
    slotId: referralSlot,
  });
  assert.equal(referral.status, 201);
  assert.equal(
    (await otherDoctor.get(base + "/plans")).body.data.plans.length,
    0,
  );
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [duid]);
  try {
    assert.equal(
      (
        await post(
          patient,
          base + "/plans/" + referral.body.data.id + "/book",
          { confirmedTraining: true },
        )
      ).status,
      409,
    );
  } finally {
    await execute(pool, "UPDATE users SET is_active=TRUE WHERE id=?", [duid]);
  }
  const rb = await post(
    patient,
    base + "/plans/" + referral.body.data.id + "/book",
    { confirmedTraining: true },
  );
  assert.equal(rb.status, 201);
  const [ra] = await rows<{ slotId: number; patientId: number }>(
    pool,
    "SELECT slot_id AS slotId,patient_id AS patientId FROM appointments WHERE id=?",
    [rb.body.data.bookedAppointmentId],
  );
  assert.deepEqual(ra, { slotId: referralSlot, patientId: pid });
  assert.equal(
    (await patch(doctor, base + "/plans/" + fid + "/cancel", {})).status,
    409,
  );
});
