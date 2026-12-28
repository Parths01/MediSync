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
  throw Error("Isolated fictional schedule database required");
const app = createApp(),
  owner = request.agent(app),
  delegate = request.agent(app),
  stranger = request.agent(app),
  doctor = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "synthetic-family-reminder-only!",
  tag = randomUUID().slice(0, 8),
  rem = "/api/v1/demo-reminder-completion",
  family = "/api/v1/demo-family-schedule",
  existingFamily = "/api/v1/family",
  reminders = "/api/v1/reminders",
  calendar = "/api/v1/appointments";
const day = 86400000,
  dayAt = (offset: number) => todayIST(Date.now() + offset * day);
let uid: number, delegateId: number, doctorUser: number, doctorId: number;
let delegateEmail: string, strangerEmail: string;
const post = (a: typeof owner, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const patch = (a: typeof owner, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, a, role] of [
    [1, owner, "patient"],
    [2, delegate, "patient"],
    [3, stranger, "patient"],
    [4, doctor, "doctor"],
  ] as const) {
    const email = `family-reminder-${tag}-${i}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo family reminder ${i}`, role],
    );
    if (i === 1) uid = r.insertId;
    if (i === 2) {
      delegateId = r.insertId;
      delegateEmail = email;
    }
    if (i === 3) strangerEmail = email;
    if (i === 4) doctorUser = r.insertId;
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  }
  const [spec] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(spec);
  doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [doctorUser, spec.id],
    )
  ).insertId;
});
after(async () => pool.end());
test("actual due-only adherence, owner expiry metadata, immutable shared draft reminder import", async () => {
  const testNow = Date.now(),
    d = (offset: number) => todayIST(testNow + offset * day);
  const rid = (
    await execute(
      pool,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,reminder_time,start_date,end_date) VALUES(?,'Demo adherence','Demo only','23:59:00',?,?)",
      [uid, d(-3), d(1)],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO medication_logs(reminder_id,occurrence_date,status) VALUES(?,?,'taken'),(?,?,'skipped'),(?,?,'taken')",
    [rid, d(-3), rid, d(-2), rid, d(1)],
  );
  // Legacy rows can contain an early same-day log. Test the exact due
  // denominator when safely away from the 23:59 IST scheduled time.
  const earlyToday = Date.parse(d(0) + "T23:59:00+05:30") - testNow > 60000;
  if (earlyToday)
    await execute(
      pool,
      "INSERT INTO medication_logs(reminder_id,occurrence_date,status) VALUES(?,?,'taken')",
      [rid, d(0)],
    );
  const report = await owner
    .get(reminders + "/adherence")
    .query({ from: d(-3), to: d(0) });
  assert.equal(report.status, 200);
  assert.equal(report.body.data.summary.eligibleDue, 3);
  assert.equal(report.body.data.summary.eligibleTaken, 1);
  assert.equal(report.body.data.summary.TAKEN, earlyToday ? 2 : 1);
  assert.equal(report.body.data.summary.adherencePercentage, 33.3);
  assert.ok(!report.body.data.occurrences.some((x: any) => x.date === d(1)));
  const future = await owner
    .get(reminders + "/adherence")
    .query({ from: d(1), to: d(1) });
  assert.equal(future.status, 400);
  const empty = await delegate
    .get(reminders + "/adherence")
    .query({ from: d(0), to: d(0) });
  assert.equal(empty.status, 200);
  assert.equal(empty.body.data.summary.eligibleDue, 0);
  assert.equal(empty.body.data.summary.adherencePercentage, null);
  assert.equal(
    (
      await patch(delegate, rem + "/reminders/" + rid + "/expiry", {
        expiryDate: dayAt(0),
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await patch(owner, rem + "/reminders/" + rid + "/expiry", {
        expiryDate: dayAt(-1),
      })
    ).body.data.expiryState,
    "EXPIRED",
  );
  assert.equal(
    (
      await patch(owner, rem + "/reminders/" + rid + "/expiry", {
        expiryDate: dayAt(0),
      })
    ).body.data.expiryState,
    "EXPIRING_SOON",
  );
  assert.equal(
    (
      await patch(owner, rem + "/reminders/" + rid + "/expiry", {
        expiryDate: dayAt(40),
      })
    ).body.data.expiryState,
    "CURRENT",
  );
  assert.equal(
    (
      await patch(owner, rem + "/reminders/" + rid + "/expiry", {
        expiryDate: null,
      })
    ).body.data.expiryState,
    "UNKNOWN",
  );
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 DAY),DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 DAY)+INTERVAL 30 MINUTE)",
      [doctorId],
    )
  ).insertId;
  const appt = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo synthetic','COMPLETED')",
      [uid, slot],
    )
  ).insertId;
  const draft = (
    await execute(
      pool,
      "INSERT INTO prescription_demo_drafts(appointment_id,author_id,label,demo_item,instructions,status,shared_at) VALUES(?,?,'Demo fictional draft','Demo different item','Demo do not copy this text','SHARED',UTC_TIMESTAMP())",
      [appt, doctorUser],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_prescription_revisions(draft_id,revision,label,body,demo_item) VALUES(?,2,'Demo fictional draft','Demo do not copy this text','Demo different item')",
    [draft],
  );
  const privateDraft = (
    await execute(
      pool,
      "INSERT INTO prescription_demo_drafts(appointment_id,author_id,label,demo_item,instructions,status) VALUES(?,?,'Demo private','Demo fictional','Demo only','DRAFT')",
      [appt, doctorUser],
    )
  ).insertId;
  const b = {
    draftId: draft,
    expectedRevision: 2,
    reminderTime: "08:30",
    startDate: dayAt(1),
    confirmedTraining: true,
  };
  assert.equal((await post(delegate, rem + "/import", b)).status, 404);
  assert.equal(
    (await post(owner, rem + "/import", { ...b, draftId: privateDraft }))
      .status,
    404,
  );
  assert.equal(
    (await post(owner, rem + "/import", { ...b, expectedRevision: 1 })).status,
    409,
  );
  assert.equal(
    (await post(owner, rem + "/import", { ...b, confirmedTraining: false }))
      .status,
    400,
  );
  assert.equal(
    (
      await post(owner, rem + "/import", {
        ...b,
        copyFictionalInstructions: true,
      })
    ).status,
    400,
  );
  const retries = await Promise.all([
    post(owner, rem + "/import", b),
    post(owner, rem + "/import", b),
  ]);
  assert.deepEqual(retries.map((r) => r.status).sort(), [200, 201]);
  assert.deepEqual(retries[0].body.data, retries[1].body.data);
  const imp = retries[0].body.data;
  assert.equal(imp.enabled, false);
  const [saved] = await rows<{
    medicineName: string;
    doseText: string;
    instructions: string;
    enabled: number;
    endDate: string | null;
    time: string;
  }>(
    pool,
    "SELECT medicine_name AS medicineName,dose_text AS doseText,instructions,enabled,end_date AS endDate,TIME_FORMAT(reminder_time,'%H:%i') AS time FROM medication_reminders WHERE id=?",
    [imp.reminderId],
  );
  assert.ok(saved);
  assert.equal(saved.medicineName, "Demo imported reminder");
  assert.equal(saved.doseText, "Demo only; no dose recorded");
  assert.ok(!saved.instructions.includes("do not copy"));
  assert.equal(Number(saved.enabled), 0);
  assert.equal(saved.endDate, null);
  assert.equal(saved.time, "08:30");
  assert.equal(
    (
      await rows(
        pool,
        "SELECT reminder_id FROM demo_reminder_imports WHERE source_draft_id=?",
        [draft],
      )
    ).length,
    1,
  );
  const completion = await owner.get(rem);
  assert.ok(
    completion.body.data.sharedDrafts.some(
      (d: any) =>
        d.draftId === draft &&
        d.revision === 2 &&
        d.importedReminderId === imp.reminderId,
    ),
  );
  assert.ok(
    !completion.body.data.sharedDrafts.some(
      (d: any) => d.draftId === privateDraft,
    ),
  );
  assert.equal(
    (await patch(owner, reminders + "/" + imp.reminderId, { enabled: true }))
      .status,
    200,
  );
  const replay = await post(owner, rem + "/import", {
    ...b,
    reminderTime: "09:00",
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.data.enabled, true);
  const [unchanged] = await rows<{ time: string }>(
    pool,
    "SELECT TIME_FORMAT(reminder_time,'%H:%i') AS time FROM medication_reminders WHERE id=?",
    [imp.reminderId],
  );
  assert.equal(unchanged?.time, "08:30");
  const fixedItem = "Demo training item A",
    fixedText =
      "Demo workflow instruction: record one fictional completion event in MediSync. No medication, dose, treatment or timing.";
  const fixedDraft = await post(doctor, "/api/v1/prescription-drafts/" + appt, {
    label: "Demo fictional reminder example",
    demoItem: fixedItem,
    instructions: fixedText,
  });
  assert.equal(fixedDraft.status, 201);
  const fixedId = fixedDraft.body.data.id;
  assert.equal(
    (
      await patch(
        doctor,
        "/api/v1/prescription-drafts/" + appt + "/" + fixedId + "/share",
        {
          expectedRevision: 1,
        },
      )
    ).status,
    200,
  );
  const listing = (await owner.get(rem)).body.data.sharedDrafts.find(
    (d: { draftId: number }) => d.draftId === fixedId,
  );
  assert.deepEqual(listing.safeInstructionCopy, {
    demoItem: fixedItem,
    instructions: fixedText,
  });
  const copyRequest = {
    ...b,
    draftId: fixedId,
    expectedRevision: 1,
    copyFictionalInstructions: true,
  };
  assert.equal(
    (await post(delegate, rem + "/import", copyRequest)).status,
    404,
  );
  const copied = await post(owner, rem + "/import", copyRequest);
  assert.equal(copied.status, 201);
  assert.equal(copied.body.data.enabled, false);
  assert.equal(copied.body.data.copiedFictionalInstructions, true);
  const copiedId = copied.body.data.reminderId;
  const [proof] = await rows<{
    medicineName: string;
    instructions: string;
    doseText: string;
    enabled: number;
    sourceItem: string;
    sourceInstructions: string;
  }>(
    pool,
    "SELECT r.medicine_name AS medicineName,r.instructions,r.dose_text AS doseText,r.enabled,c.source_item AS sourceItem,c.source_instructions AS sourceInstructions FROM medication_reminders r JOIN demo_reminder_instruction_copies c ON c.reminder_id=r.id WHERE r.id=?",
    [copiedId],
  );
  assert.equal(proof?.medicineName, fixedItem);
  assert.equal(proof?.instructions, fixedText);
  assert.equal(proof?.sourceItem, fixedItem);
  assert.equal(proof?.sourceInstructions, fixedText);
  assert.equal(proof?.doseText, "Demo only; no dose recorded");
  assert.equal(Number(proof?.enabled), 0);
  assert.equal((await post(owner, rem + "/import", copyRequest)).status, 200);
  assert.equal(
    (
      await post(owner, rem + "/import", {
        ...copyRequest,
        copyFictionalInstructions: false,
      })
    ).status,
    409,
  );
});
test("actual scoped fictional family grants, own booking linkage, markers, revocation/expiry and deletion guard", async () => {
  const member = await post(owner, existingFamily, {
    name: "Demo family member",
    relationship: "sibling",
    ageBand: "adult",
  });
  assert.equal(member.status, 201);
  const fid = member.body.data.id,
    path = family + "/members/" + fid;
  assert.equal((await delegate.get(family)).body.data.members.length, 0);
  const expiration = new Date(Date.now() + 2 * day).toISOString(),
    grantBody = {
      delegateEmail,
      expiresAt: expiration,
      confirmedTraining: true,
    };
  assert.equal(
    (await post(stranger, path + "/delegates", grantBody)).status,
    404,
  );
  assert.equal(
    (
      await post(owner, path + "/delegates", {
        ...grantBody,
        delegateEmail: "not-a-demo@example.com",
      })
    ).status,
    400,
  );
  const g = await post(owner, path + "/delegates", grantBody);
  assert.equal(g.status, 201);
  const gid = g.body.data.id;
  assert.equal((await post(owner, path + "/delegates", grantBody)).status, 409);
  const dView = (await delegate.get(family)).body.data.members.find(
    (x: any) => x.familyId === fid,
  );
  assert.equal(dView.access, "DELEGATE");
  assert.deepEqual(dView.grants, []);
  const marker = await post(owner, path + "/markers", {
    kind: "vaccination",
    plannedDate: dayAt(0),
    confirmedTraining: true,
  });
  assert.equal(marker.status, 201);
  assert.equal(
    (
      await patch(
        delegate,
        path + "/markers/" + marker.body.data.id + "/status",
        { status: "RECORDED" },
      )
    ).body.data.status,
    "RECORDED",
  );
  const future = await post(delegate, path + "/markers", {
    kind: "medicine",
    plannedDate: dayAt(1),
    confirmedTraining: true,
  });
  assert.equal(future.status, 201);
  assert.equal(
    (
      await patch(
        delegate,
        path + "/markers/" + future.body.data.id + "/status",
        { status: "RECORDED" },
      )
    ).status,
    409,
  );
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 2 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 2 DAY)+INTERVAL 30 MINUTE)",
      [doctorId],
    )
  ).insertId;
  const book = await post(delegate, path + "/bookings", {
    slotId: slot,
    consultationType: "in_person",
    confirmedTraining: true,
  });
  assert.equal(book.status, 201);
  const appointmentId = book.body.data.appointmentId;
  const [actual] = await rows<{ patientId: number; status: string }>(
    pool,
    "SELECT patient_id AS patientId,status FROM appointments WHERE id=?",
    [appointmentId],
  );
  assert.equal(Number(actual?.patientId), delegateId);
  assert.equal(actual?.status, "PENDING");
  const ownFamily = (await owner.get(family)).body.data.members.find(
    (x: any) => x.familyId === fid,
  );
  const linked = ownFamily.bookings.find(
    (x: any) => x.appointmentId === appointmentId,
  );
  assert.equal(linked.createdBySelf, false);
  assert.deepEqual(Object.keys(linked).sort(), [
    "appointmentId",
    "createdBySelf",
    "endsAt",
    "startsAt",
    "status",
  ]);
  assert.ok(
    !(await owner.get(calendar)).body.data.some(
      (x: any) => x.id === appointmentId,
    ),
  );
  assert.ok(
    (await delegate.get(calendar)).body.data.some(
      (x: any) => x.id === appointmentId,
    ),
  );
  assert.equal(
    (await owner.delete(existingFamily + "/" + fid).set("Origin", origin))
      .status,
    409,
  );
  assert.equal(
    (await patch(delegate, path + "/delegates/" + gid + "/revoke", {})).status,
    404,
  );
  assert.equal(
    (await patch(owner, path + "/delegates/" + gid + "/revoke", {})).status,
    200,
  );
  assert.ok(
    !(await delegate.get(family)).body.data.members.some(
      (x: any) => x.familyId === fid,
    ),
  );
  assert.equal(
    (
      await post(delegate, path + "/markers", {
        kind: "medicine",
        plannedDate: dayAt(1),
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  assert.ok(
    !(await owner.get(family)).body.data.members
      .find((x: any) => x.familyId === fid)
      .bookings.some((x: any) => x.appointmentId === appointmentId),
  );
  assert.ok(
    (await delegate.get(calendar)).body.data.some(
      (x: any) => x.id === appointmentId,
    ),
  );
  const g2 = await post(owner, path + "/delegates", grantBody);
  assert.equal(g2.status, 201);
  await execute(
    pool,
    "UPDATE demo_family_grants SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE id=?",
    [g2.body.data.id],
  );
  assert.ok(
    !(await delegate.get(family)).body.data.members.some(
      (x: any) => x.familyId === fid,
    ),
  );
  const g3 = await post(owner, path + "/delegates", {
    ...grantBody,
    delegateEmail: strangerEmail,
  });
  assert.equal(g3.status, 201);
  assert.equal(
    (
      await post(stranger, "/api/v1/users/me/deactivate", {
        password: pw,
        confirm: "DEACTIVATE",
      })
    ).status,
    200,
  );
  const revoked = (await owner.get(family)).body.data.members
    .find((x: any) => x.familyId === fid)
    .grants.find((x: any) => x.id === g3.body.data.id);
  assert.ok(revoked.revokedAt);
  const ownSlot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 3 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 3 DAY)+INTERVAL 30 MINUTE)",
      [doctorId],
    )
  ).insertId;
  const ownBook = await post(owner, path + "/bookings", {
    slotId: ownSlot,
    consultationType: "in_person",
    confirmedTraining: true,
  });
  assert.equal(ownBook.status, 201);
  assert.ok(
    (await owner.get(family)).body.data.members
      .find((x: any) => x.familyId === fid)
      .bookings.some(
        (x: any) =>
          x.appointmentId === ownBook.body.data.appointmentId &&
          x.createdBySelf,
      ),
  );
});
