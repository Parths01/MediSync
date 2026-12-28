import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id } from "../http/validation.js";
import { rangeIST } from "../patients/patient-extended.js";
export const demoProviderFeeExercises = Router();
demoProviderFeeExercises.use(requireAuth);
const notice =
  "Explicit fictional fee attribution only. Not actual charges, care, invoices, patient balances, or real revenue. Unattributed completed appointments are not estimated.";
function actor(req: AuthRequest) {
  const u = current(req, "doctor");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic provider fee exercise only");
  return u;
}
async function lockUser(tx: Sql, uid: number, role: string, write: boolean) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [uid, role],
      )
    ).length
  )
    fail(
      role === "doctor" ? 403 : 404,
      "Active synthetic participant required",
    );
}
async function ownDoctor(tx: Sql, u: User, write: boolean) {
  const [d] = await rows<{ id: number }>(
    tx,
    "SELECT id FROM doctors WHERE user_id=? AND is_demo=TRUE" +
      (write ? " FOR UPDATE" : " FOR SHARE"),
    [u.id],
  );
  if (!d) fail(404, "Fictional provider profile unavailable");
  return Number(d.id);
}
type CurrentProfile = {
  revision: number;
  feePaise: number;
  affiliationId: number | null;
};
async function currentFee(tx: Sql, doctorId: number, uid: number) {
  const [m] = await rows<CurrentProfile>(
    tx,
    "SELECT m.revision,m.illustrative_fee_paise AS feePaise,m.affiliation_id AS affiliationId FROM demo_provider_training_profiles m JOIN users reviewer ON reviewer.id=m.reviewed_by AND reviewer.role='super_admin' AND reviewer.is_demo=TRUE WHERE m.doctor_id=? AND m.review_status='APPROVED' AND m.reviewed_at IS NOT NULL FOR SHARE",
    [doctorId],
  );
  if (!m) return null;
  if (
    m.affiliationId !== null &&
    !(
      await rows(
        tx,
        "SELECT m.user_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='hospital' WHERE m.organization_id=? AND m.user_id=? FOR SHARE",
        [m.affiliationId, uid],
      )
    ).length
  )
    return null;
  return { revision: Number(m.revision), feePaise: Number(m.feePaise) };
}
type Exercise = {
  appointmentId: number;
  profileRevision: number;
  feePaise: number;
  recordedAt: string;
};
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function normalize(x: Exercise): Exercise {
  return {
    appointmentId: Number(x.appointmentId),
    profileRevision: Number(x.profileRevision),
    feePaise: Number(x.feePaise),
    recordedAt: x.recordedAt,
  };
}
async function prior(tx: Sql, doctorId: number, appointmentId: number) {
  const [r] = await rows<Exercise>(
    tx,
    `SELECT appointment_id AS appointmentId,profile_revision AS profileRevision,fee_paise AS feePaise,${stamp("recorded_at")} AS recordedAt FROM demo_provider_fee_exercises WHERE appointment_id=? AND doctor_id=? FOR SHARE`,
    [appointmentId, doctorId],
  );
  return r ? normalize(r) : null;
}
const rangeBase =
  " FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.role='patient' LEFT JOIN demo_provider_fee_exercises f ON f.appointment_id=a.id AND f.doctor_id=sl.doctor_id WHERE sl.doctor_id=? AND sl.starts_at>=? AND sl.starts_at<? AND a.status='COMPLETED'";
export async function providerFeeSummary(
  tx: Sql,
  doctorId: number,
  start: string,
  end: string,
) {
  const [r] = await rows<{
    trainingFeeTotalPaise: number;
    recordedCount: number;
    unattributedCompletedCount: number;
  }>(
    tx,
    "SELECT COALESCE(SUM(f.fee_paise),0) AS trainingFeeTotalPaise,COUNT(f.appointment_id) AS recordedCount,COUNT(*)-COUNT(f.appointment_id) AS unattributedCompletedCount" +
      rangeBase,
    [doctorId, start, end],
  );
  return {
    trainingFeeTotalPaise: Number(r?.trainingFeeTotalPaise ?? 0),
    recordedCount: Number(r?.recordedCount ?? 0),
    unattributedCompletedCount: Number(r?.unattributedCompletedCount ?? 0),
  };
}
demoProviderFeeExercises.get("/", async (req, res) => {
  const u = actor(req),
    b = z
      .object({
        from: date,
        to: date,
        page: z.coerce.number().int().min(1).max(100).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(25),
      })
      .strict()
      .parse(req.query),
    r = rangeIST(b.from, b.to, 31);
  const result = await transaction(async (tx) => {
    await lockUser(tx, u.id, "doctor", false);
    const did = await ownDoctor(tx, u, false),
      profile = await currentFee(tx, did, u.id);
    const list = await rows<{
      appointmentId: number;
      startsAt: string;
      activePatient: number;
      profileRevision: number | null;
      feePaise: number | null;
      recordedAt: string | null;
    }>(
      tx,
      `SELECT a.id AS appointmentId,${stamp("sl.starts_at")} AS startsAt,p.is_active AND p.role='patient' AS activePatient,f.profile_revision AS profileRevision,f.fee_paise AS feePaise,${stamp("f.recorded_at")} AS recordedAt` +
        rangeBase +
        " ORDER BY sl.starts_at DESC,a.id DESC LIMIT ? OFFSET ?",
      [did, r.start, r.end, b.limit + 1, (b.page - 1) * b.limit],
    );
    return {
      from: b.from,
      to: b.to,
      timezone: "Asia/Kolkata",
      profile,
      items: list.slice(0, b.limit).map((x) => ({
        appointmentId: Number(x.appointmentId),
        startsAt: x.startsAt,
        status: "COMPLETED",
        exercise:
          x.profileRevision === null
            ? null
            : {
                profileRevision: Number(x.profileRevision),
                feePaise: Number(x.feePaise),
                recordedAt: x.recordedAt,
              },
        canRecord:
          x.profileRevision === null &&
          Boolean(x.activePatient) &&
          profile !== null,
      })),
      page: b.page,
      limit: b.limit,
      hasMore: list.length > b.limit,
      summary: await providerFeeSummary(tx, did, r.start, r.end),
      notice,
    };
  });
  send(res, result);
});
demoProviderFeeExercises.post("/:id", async (req, res) => {
  const u = actor(req),
    aid = id.parse(req.params.id),
    b = z
      .object({
        expectedProfileRevision: z.number().int().min(1).max(1000),
        expectedFeePaise: z.number().int().min(0).max(100000),
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  const result = await transaction(async (tx) => {
    const [first] = await rows<{ patientId: number; doctorId: number }>(
      tx,
      "SELECT a.patient_id AS patientId,d.id AS doctorId FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.role='patient' AND p.is_demo=TRUE WHERE a.id=? AND d.user_id=?",
      [aid, u.id],
    );
    if (!first) fail(404, "Own completed synthetic appointment not found");
    for (const uid of [u.id, Number(first.patientId)].sort((a, b) => a - b))
      await lockUser(tx, uid, uid === u.id ? "doctor" : "patient", true);
    const did = await ownDoctor(tx, u, true);
    const [a] = await rows<{ status: string }>(
      tx,
      "SELECT a.status FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id WHERE a.id=? AND a.patient_id=? AND sl.doctor_id=? FOR UPDATE",
      [aid, first.patientId, did],
    );
    if (!a) fail(404, "Own synthetic appointment not found");
    if (a.status !== "COMPLETED")
      fail(409, "Only a completed synthetic appointment is eligible");
    const old = await prior(tx, did, aid);
    if (old) {
      if (
        old.profileRevision !== b.expectedProfileRevision ||
        old.feePaise !== b.expectedFeePaise
      )
        fail(409, "An immutable fee exercise already exists");
      return { item: old, created: false };
    }
    const fee = await currentFee(tx, did, u.id);
    if (
      !fee ||
      fee.revision !== b.expectedProfileRevision ||
      fee.feePaise !== b.expectedFeePaise
    )
      fail(
        409,
        "Current approved fictional fee and revision unavailable or changed",
      );
    await execute(
      tx,
      "INSERT INTO demo_provider_fee_exercises(appointment_id,doctor_id,profile_revision,fee_paise) VALUES(?,?,?,?)",
      [aid, did, fee.revision, fee.feePaise],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'record_training_fee','demo_provider_fee_exercise',?)",
      [u.id, String(aid)],
    );
    const item = await prior(tx, did, aid);
    if (!item) fail(503, "Fictional fee exercise unavailable");
    return { item, created: true };
  });
  send(res, result.item, notice, result.created ? 201 : 200);
});
