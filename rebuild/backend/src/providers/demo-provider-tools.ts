import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id } from "../http/validation.js";
import { bookOwnAppointment, assertSlotNotOnLeave } from "../scheduling/appointments.js";
import { assertDemoHospitalGate } from "../organizations/demo-hospital-policy.js";
import { todayIST, rangeIST } from "../patients/patient-extended.js";
import { providerFeeSummary } from "./demo-provider-fee-exercises.js";
export const demoProviderTools = Router();
demoProviderTools.use(requireAuth);
const types = z.enum(["in_person", "online"]),
  languages = z.enum(["en", "hi", "mr", "gu"]),
  accessibility = z.enum(["step_free", "speech_text", "hearing_support"]),
  qualifications = z.enum([
    "foundation_training",
    "advanced_training",
    "workflow_training",
  ]);
const distinct = <T extends z.ZodType>(schema: T, min: number, max: number) =>
  z
    .array(schema)
    .min(min)
    .max(max)
    .refine((x) => new Set(x).size === x.length);
const revision = z.number().int().min(0).max(1000);
const profileInput = z
  .object({
    expectedRevision: revision,
    specialtyId: z.number().int().positive(),
    city: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[\p{L}\p{N} .&(),'-]+$/u),
    bio: z
      .string()
      .trim()
      .min(5)
      .max(500)
      .regex(/^Demo\s/i),
    consultationFeePaise: z.number().int().min(0).max(100000),
    consultationTypes: distinct(types, 1, 2),
    languages: distinct(languages, 1, 4),
    accessibility: distinct(accessibility, 0, 3),
    qualifications: distinct(qualifications, 0, 3),
    affiliationId: z.number().int().positive().nullable(),
    confirmedTraining: z.literal(true),
  })
  .strict();
async function actor(tx: Sql, u: User, write = true) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional provider workspace only");
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Fictional account unavailable");
}
async function ownDoctor(tx: Sql, u: User) {
  const [d] = await rows<{
    id: number;
    specialtyId: number;
    city: string;
    bio: string;
    fee: number;
  }>(
    tx,
    "SELECT id,specialty_id AS specialtyId,city,bio,consultation_fee_paise AS fee FROM doctors WHERE user_id=? AND is_demo=TRUE FOR UPDATE",
    [u.id],
  );
  if (!d) fail(404, "Fictional provider profile unavailable");
  return d;
}
const stamp = (a: string, c: string) =>
  `CONCAT(DATE_FORMAT(${a}.${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
type Profile = {
  proposedSpecialtyId: number;
  proposedCity: string;
  proposedBio: string;
  revision: number;
  reviewStatus: string;
  consultationTypes: unknown;
  languages: unknown;
  accessibility: unknown;
  qualifications: unknown;
  affiliationId: number | null;
  consultationFeePaise: number;
};
export function jsonArray(value: unknown): string[] {
  if (typeof value === "string") {
    try {
      return jsonArray(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return Array.isArray(value) && value.every((x) => typeof x === "string")
    ? value
    : [];
}
function presentation(p: Profile) {
  return {
    ...p,
    consultationTypes: jsonArray(p.consultationTypes),
    languages: jsonArray(p.languages),
    accessibility: jsonArray(p.accessibility),
    qualifications: jsonArray(p.qualifications),
    revision: Number(p.revision),
    consultationFeePaise: Number(p.consultationFeePaise),
  };
}
const profFields =
  "m.revision,m.review_status AS reviewStatus,m.consultation_types AS consultationTypes,m.languages,m.accessibility,m.qualifications,m.affiliation_id AS affiliationId,m.illustrative_fee_paise AS consultationFeePaise";
async function viewProfile(tx: Sql, u: User) {
  const d = await ownDoctor(tx, u);
  const [p] = await rows<Profile>(
    tx,
    "SELECT m.proposed_specialty_id AS proposedSpecialtyId,m.proposed_city AS proposedCity,m.proposed_bio AS proposedBio," +
      profFields +
      " FROM demo_provider_training_profiles m WHERE m.doctor_id=?",
    [d.id],
  );
  const affiliations = await rows<{ id: number; name: string }>(
    tx,
    "SELECT o.id,o.name FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='hospital' WHERE m.user_id=? ORDER BY o.name,o.id LIMIT 100",
    [u.id],
  );
  const profile = p
    ? presentation(p)
    : {
        revision: 0,
        reviewStatus: "NOT_SUBMITTED",
        consultationTypes: [],
        languages: [],
        accessibility: [],
        qualifications: [],
        affiliationId: null,
        consultationFeePaise: Number(d.fee),
      };
  return {
    doctorId: d.id,
    specialtyId: p?.proposedSpecialtyId ?? d.specialtyId,
    city: p?.proposedCity ?? d.city,
    bio: p?.proposedBio ?? d.bio,
    consultationFeePaise: profile.consultationFeePaise,
    profile: {
      ...profile,
      affiliationId: affiliations.some((x) => x.id === profile.affiliationId)
        ? profile.affiliationId
        : null,
    },
    specialties: await rows(
      tx,
      "SELECT id,name FROM specialties ORDER BY name,id LIMIT 100",
    ),
    affiliations,
  };
}
async function audit(tx: Sql, u: User, action: string, rid: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?, 'demo_provider_tools',?)",
    [u.id, action, String(rid)],
  );
}
demoProviderTools.get("/profile", async (req, res) => {
  const u = current(req, "doctor");
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      return viewProfile(tx, u);
    }),
  );
});
demoProviderTools.patch("/profile", async (req, res) => {
  const u = current(req, "doctor"),
    b = profileInput.parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const d = await ownDoctor(tx, u);
      const [prior] = await rows<{ revision: number }>(
        tx,
        "SELECT revision FROM demo_provider_training_profiles WHERE doctor_id=? FOR UPDATE",
        [d.id],
      );
      if (
        Number(prior?.revision ?? 0) !== b.expectedRevision ||
        b.expectedRevision >= 1000
      )
        fail(409, "Fictional profile revision changed");
      if (
        !(
          await rows(tx, "SELECT id FROM specialties WHERE id=? FOR SHARE", [
            b.specialtyId,
          ])
        ).length
      )
        fail(400, "Unknown specialty catalog selection");
      if (
        b.affiliationId !== null &&
        !(
          await rows(
            tx,
            "SELECT o.id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='hospital' WHERE m.user_id=? AND o.id=? FOR SHARE",
            [u.id, b.affiliationId],
          )
        ).length
      )
        fail(404, "Fictional hospital affiliation unavailable");
      await execute(
        tx,
        "INSERT INTO demo_provider_training_profiles(doctor_id,revision,proposed_specialty_id,proposed_city,proposed_bio,illustrative_fee_paise,consultation_types,languages,accessibility,qualifications,affiliation_id) VALUES(?,1,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE revision=revision+1,review_status='PENDING',proposed_specialty_id=VALUES(proposed_specialty_id),proposed_city=VALUES(proposed_city),proposed_bio=VALUES(proposed_bio),illustrative_fee_paise=VALUES(illustrative_fee_paise),consultation_types=VALUES(consultation_types),languages=VALUES(languages),accessibility=VALUES(accessibility),qualifications=VALUES(qualifications),affiliation_id=VALUES(affiliation_id),reviewed_by=NULL,reviewed_at=NULL,updated_at=UTC_TIMESTAMP()",
        [
          d.id,
          b.specialtyId,
          b.city,
          b.bio,
          b.consultationFeePaise,
          JSON.stringify(b.consultationTypes),
          JSON.stringify(b.languages),
          JSON.stringify(b.accessibility),
          JSON.stringify(b.qualifications),
          b.affiliationId,
        ],
      );
      await audit(tx, u, "profile_edit", d.id);
      return viewProfile(tx, u);
    }),
    "Fictional presentation metadata saved for independent training review",
  );
});
demoProviderTools.get("/review", async (req, res) => {
  const u = current(req, "super_admin");
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const items = await rows<Profile & Record<string, unknown>>(
        tx,
        "SELECT d.id AS doctorId,du.display_name AS displayName,m.proposed_city AS city,m.proposed_bio AS bio,sp.name AS specialty," +
          profFields +
          ",CASE WHEN EXISTS(SELECT 1 FROM organization_members mm WHERE mm.organization_id=o.id AND mm.user_id=d.user_id) THEN o.name END AS affiliationName FROM demo_provider_training_profiles m JOIN doctors d ON d.id=m.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor' JOIN specialties sp ON sp.id=m.proposed_specialty_id LEFT JOIN organizations o ON o.id=m.affiliation_id AND o.is_demo=TRUE ORDER BY m.updated_at DESC,d.id LIMIT 100",
      );
      return items.map(presentation);
    }),
  );
});
demoProviderTools.patch("/review/:doctorId", async (req, res) => {
  const u = current(req, "super_admin"),
    did = id.parse(req.params.doctorId),
    b = z
      .object({
        expectedRevision: revision,
        status: z.enum(["APPROVED", "REJECTED"]),
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const [r] = await rows<{
        revision: number;
        reviewStatus: string;
        ownerId: number;
        affiliationId: number | null;
        specialtyId: number;
        city: string;
        bio: string;
      }>(
        tx,
        "SELECT m.revision,m.review_status AS reviewStatus,d.user_id AS ownerId,m.affiliation_id AS affiliationId,m.proposed_specialty_id AS specialtyId,m.proposed_city AS city,m.proposed_bio AS bio FROM demo_provider_training_profiles m JOIN doctors d ON d.id=m.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor' WHERE m.doctor_id=? FOR UPDATE",
        [did],
      );
      if (!r) fail(404, "Fictional profile unavailable");
      if (r.revision !== b.expectedRevision || r.reviewStatus !== "PENDING")
        fail(409, "Current pending training revision unavailable");
      if (b.status === "APPROVED") {
        if (
          r.affiliationId !== null &&
          !(
            await rows(
              tx,
              "SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='hospital' WHERE m.user_id=? AND m.organization_id=? FOR SHARE",
              [r.ownerId, r.affiliationId],
            )
          ).length
        )
          fail(409, "Fictional affiliation membership changed");
        await execute(
          tx,
          "UPDATE doctors SET specialty_id=?,city=?,bio=? WHERE id=? AND is_demo=TRUE",
          [r.specialtyId, r.city, r.bio, did],
        );
      }
      await execute(
        tx,
        "UPDATE demo_provider_training_profiles SET review_status=?,reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE doctor_id=?",
        [b.status, u.id, did],
      );
      await audit(tx, u, "profile_training_review", did);
      return { doctorId: did, revision: r.revision, reviewStatus: b.status };
    }),
  );
});
const days = 86400000;
function calendarRange(view: "day" | "week" | "month", d: string) {
  const day = new Date(d + "T00:00:00Z"),
    month = day.getUTCMonth(),
    year = day.getUTCFullYear();
  let from = d,
    to = d;
  if (view === "week") {
    const n = (day.getUTCDay() + 6) % 7;
    from = new Date(day.getTime() - n * days).toISOString().slice(0, 10);
    to = new Date(day.getTime() + (6 - n) * days).toISOString().slice(0, 10);
  }
  if (view === "month") {
    from = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    to = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
  }
  return { from, to, ...rangeIST(from, to, 31, Date.now(), true) };
}
demoProviderTools.get("/calendar", async (req, res) => {
  const u = current(req, "doctor"),
    q = z
      .object({ view: z.enum(["day", "week", "month"]), date })
      .strict()
      .parse(req.query);
  if (Math.abs(Date.parse(q.date) - Date.parse(todayIST())) > 366 * days)
    fail(400, "Choose calendar date within 366 days");
  const r = calendarRange(q.view, q.date);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const d = await ownDoctor(tx, u);
      const slots = await rows<Record<string, unknown>>(
        tx,
        "SELECT sl.id," +
          stamp("sl", "starts_at") +
          " AS startsAt," +
          stamp("sl", "ends_at") +
          " AS endsAt,sl.enabled,a.status AS appointmentStatus,a.consultation_type AS consultationType FROM appointment_slots sl LEFT JOIN appointments a ON a.id=(SELECT a2.id FROM appointments a2 JOIN users p2 ON p2.id=a2.patient_id AND p2.is_demo=TRUE WHERE a2.slot_id=sl.id ORDER BY a2.active_slot IS NULL,a2.id DESC LIMIT 1) WHERE sl.doctor_id=? AND sl.starts_at>=? AND sl.starts_at<? ORDER BY sl.starts_at LIMIT 1000",
        [d.id, r.start, r.end],
      );
      const leaves = await rows<{ startDate: string; endDate: string }>(
        tx,
        "SELECT DATE_FORMAT(start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(end_date,'%Y-%m-%d') AS endDate FROM demo_provider_leaves WHERE doctor_id=? AND status='ACTIVE' AND start_date<=? AND end_date>=?",
        [d.id, r.to, r.from],
      );
      const leaveDates = Array.from({ length: r.days }, (_, i) =>
        todayIST(r.startMs + i * days),
      ).filter((x) => leaves.some((l) => l.startDate <= x && l.endDate >= x));
      const [stats] = await rows<Record<string, number | string | null>>(
        tx,
        "SELECT COUNT(*) AS total,COALESCE(SUM(a.status='COMPLETED'),0) AS completed,COALESCE(SUM(a.status IN ('CANCELLED','NO_SHOW')),0) AS cancelled,COALESCE(SUM(a.status='PENDING'),0) AS pending,COALESCE(SUM(a.status IN ('CONFIRMED','CHECKED_IN','IN_PROGRESS')),0) AS active,COALESCE(SUM(a.active_slot IS NOT NULL AND sl.starts_at>UTC_TIMESTAMP()),0) AS upcoming FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE WHERE sl.doctor_id=? AND sl.starts_at>=? AND sl.starts_at<?",
        [d.id, r.start, r.end],
      );
      const [extra] = await rows<Record<string, number>>(
        tx,
        "SELECT (SELECT COUNT(*) FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE WHERE sl.doctor_id=? AND a.status IN ('CONFIRMED','CHECKED_IN','IN_PROGRESS') AND q.status IN ('WAITING','CALLED') AND sl.starts_at>=? AND sl.starts_at<?) AS queue,(SELECT COUNT(*) FROM demo_provider_coordination_plans cp JOIN appointments a ON a.id=cp.source_appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id WHERE sl.doctor_id=? AND cp.kind='FOLLOW_UP' AND cp.created_at>=? AND cp.created_at<?) AS followUps,(SELECT COUNT(*) FROM demo_provider_coordination_plans cp JOIN appointments a ON a.id=cp.source_appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id WHERE sl.doctor_id=? AND cp.kind='REFERRAL' AND cp.created_at>=? AND cp.created_at<?) AS referrals",
        [d.id, r.start, r.end, d.id, r.start, r.end, d.id, r.start, r.end],
      );
      const trainingFees = await providerFeeSummary(tx, d.id, r.start, r.end);
      const [rating] = await rows<{
        reviewCount: number;
        averageRating: number | null;
      }>(
        tx,
        "SELECT COUNT(*) AS reviewCount,AVG(v.rating) AS averageRating FROM demo_appointment_reviews v JOIN users p ON p.id=v.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN appointments a ON a.id=v.appointment_id AND a.patient_id=v.patient_id AND a.status='COMPLETED' JOIN appointment_slots rs ON rs.id=a.slot_id AND rs.doctor_id=v.doctor_id WHERE v.doctor_id=? AND v.is_demo=TRUE AND v.status='PUBLISHED'",
        [d.id],
      );
      const actual = await rows<{
        day: string;
        appointments: number;
        completed: number;
        cancelled: number;
      }>(
        tx,
        "SELECT DATE_FORMAT(DATE_ADD(sl.starts_at,INTERVAL 330 MINUTE),'%Y-%m-%d') AS day,COUNT(*) AS appointments,COALESCE(SUM(a.status='COMPLETED'),0) AS completed,COALESCE(SUM(a.status IN ('CANCELLED','NO_SHOW')),0) AS cancelled FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE WHERE sl.doctor_id=? AND sl.starts_at>=? AND sl.starts_at<? GROUP BY day ORDER BY day",
        [d.id, r.start, r.end],
      );
      const daily = Array.from({ length: r.days }, (_, i) => {
        const date = todayIST(r.startMs + i * days),
          x = actual.find((x) => x.day === date);
        return {
          date,
          appointments: Number(x?.appointments ?? 0),
          completed: Number(x?.completed ?? 0),
          cancelled: Number(x?.cancelled ?? 0),
        };
      });
      return {
        from: r.from,
        to: r.to,
        view: q.view,
        slots: slots.map((x) => ({ ...x, enabled: Boolean(x.enabled) })),
        leaveDates,
        stats: {
          ...Object.fromEntries(
            Object.entries({ ...stats, ...extra }).map(([k, v]) => [
              k,
              Number(v),
            ]),
          ),
          reviewCount: Number(rating?.reviewCount ?? 0),
          averageRating:
            rating?.averageRating == null ? null : Number(rating.averageRating),
          illustrativeCompletedFeePaise: null,
          trainingFeeTotalPaise: trainingFees.trainingFeeTotalPaise,
          trainingFeeRecordedCount: trainingFees.recordedCount,
          unattributedCompletedCount: trainingFees.unattributedCompletedCount,
        },
        daily,
      };
    }),
  );
});
const planKind = z.enum(["FOLLOW_UP", "REFERRAL"]);
const planProjection =
  "cp.id,cp.kind,cp.source_appointment_id AS sourceAppointmentId,cp.target_doctor_id AS targetDoctorId,t.display_name AS targetDoctorName,cp.slot_id AS slotId," +
  stamp("target", "starts_at") +
  " AS startsAt,cp.consultation_type AS consultationType,cp.status,cp.booked_appointment_id AS bookedAppointmentId";
const planFrom =
  " FROM demo_provider_coordination_plans cp JOIN appointments a ON a.id=cp.source_appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE JOIN doctors td ON td.id=cp.target_doctor_id AND td.is_demo=TRUE JOIN users t ON t.id=td.user_id AND t.is_demo=TRUE JOIN appointment_slots target ON target.id=cp.slot_id AND target.doctor_id=td.id";
type Plan = {
  id: number;
  kind: "FOLLOW_UP" | "REFERRAL";
  patientId: number;
  doctorOwner: number;
  slotId: number;
  consultationType: "in_person" | "online";
  status: string;
  targetDoctorId: number;
  sourceStatus: string;
};
async function getPlan(tx: Sql, rid: number) {
  const [p] = await rows<Plan>(
    tx,
    "SELECT cp.id,cp.kind,a.patient_id AS patientId,d.user_id AS doctorOwner,cp.slot_id AS slotId,cp.consultation_type AS consultationType,cp.status,cp.target_doctor_id AS targetDoctorId,a.status AS sourceStatus" +
      planFrom +
      " WHERE cp.id=? AND p.is_active=TRUE FOR UPDATE",
    [rid],
  );
  if (!p) fail(404, "Fictional coordination plan unavailable");
  return p;
}
async function targetSlot(tx: Sql, did: number, sid: number) {
  const [row] = await rows<{ organizationId: number | null; fee: number }>(
    tx,
    "SELECT sl.id,d.organization_id AS organizationId,d.consultation_fee_paise AS fee FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users u ON u.id=d.user_id AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role='doctor' WHERE sl.id=? AND d.id=? AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP() FOR UPDATE",
    [sid, did],
  );
  if (!row) fail(404, "Fictional target slot unavailable");
  if (row.fee > 0) fail(503, "Paid booking unavailable");
  await assertDemoHospitalGate(tx, row.organizationId, "appointments_open");
  await assertSlotNotOnLeave(tx, sid);
  if (
    (
      await rows(
        tx,
        "SELECT id FROM appointments WHERE active_slot=? FOR SHARE",
        [sid],
      )
    ).length
  )
    fail(409, "Fictional target slot already reserved");
}
demoProviderTools.get("/plans", async (req, res) => {
  const u = current(req, "doctor", "patient");
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const scope = u.role === "patient" ? "a.patient_id=?" : "d.user_id=?";
      const eligible =
        u.role === "doctor"
          ? await rows(
              tx,
              "SELECT a.id AS appointmentId,d.id AS doctorId," +
                stamp("sl", "starts_at") +
                " AS startsAt FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE WHERE d.user_id=? AND a.status='COMPLETED' ORDER BY a.id DESC LIMIT 100",
              [u.id],
            )
          : [];
      const plans = await rows(
        tx,
        "SELECT " +
          planProjection +
          planFrom +
          " WHERE " +
          scope +
          " AND p.is_active=TRUE ORDER BY cp.id DESC LIMIT 100",
        [u.id],
      );
      return { eligible, plans };
    }),
  );
});
demoProviderTools.post("/plans", async (req, res) => {
  const u = current(req, "doctor"),
    b = z
      .object({
        sourceAppointmentId: z.number().int().positive(),
        kind: planKind,
        targetDoctorId: z.number().int().positive(),
        slotId: z.number().int().positive(),
        consultationType: types,
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const d = await ownDoctor(tx, u);
      const [src] = await rows(
        tx,
        "SELECT a.id FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN users p ON p.id=a.patient_id AND p.is_active=TRUE AND p.is_demo=TRUE WHERE a.id=? AND sl.doctor_id=? AND a.status='COMPLETED' FOR UPDATE",
        [b.sourceAppointmentId, d.id],
      );
      if (!src) fail(404, "Own completed fictional appointment unavailable");
      if ((b.kind === "FOLLOW_UP") !== (b.targetDoctorId === d.id))
        fail(
          400,
          "Choose same-provider follow-up or different-provider fictional referral",
        );
      await targetSlot(tx, b.targetDoctorId, b.slotId);
      if (
        (
          await rows(
            tx,
            "SELECT id FROM demo_provider_coordination_plans WHERE source_appointment_id=? AND kind=? AND status='PROPOSED' FOR UPDATE",
            [b.sourceAppointmentId, b.kind],
          )
        ).length
      )
        fail(409, "A proposed coordination plan already exists");
      const inserted = await execute(
        tx,
        "INSERT INTO demo_provider_coordination_plans(kind,source_appointment_id,target_doctor_id,slot_id,consultation_type) VALUES(?,?,?,?,?)",
        [
          b.kind,
          b.sourceAppointmentId,
          b.targetDoctorId,
          b.slotId,
          b.consultationType,
        ],
      );
      await audit(tx, u, "plan_propose", inserted.insertId);
      return { id: inserted.insertId, status: "PROPOSED" };
    }),
    "Fictional administrative proposal only; patient must separately book",
    201,
  );
});
demoProviderTools.post("/plans/:id/book", async (req, res) => {
  const u = current(req, "patient"),
    rid = id.parse(req.params.id);
  z.object({ confirmedTraining: z.literal(true) })
    .strict()
    .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const p = await getPlan(tx, rid);
      if (p.patientId !== u.id)
        fail(404, "Fictional coordination plan unavailable");
      if (p.status !== "PROPOSED" || p.sourceStatus !== "COMPLETED")
        fail(409, "Current fictional proposal unavailable");
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM users WHERE id=? AND role='doctor' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
            [p.doctorOwner],
          )
        ).length
      )
        fail(409, "Source fictional provider no longer active");
      await targetSlot(tx, p.targetDoctorId, p.slotId);
      const appointmentId = await bookOwnAppointment(tx, u, {
        slotId: p.slotId,
        consultationType: p.consultationType,
        reason: "Fictional scheduling exercise only",
      });
      await execute(
        tx,
        "UPDATE demo_provider_coordination_plans SET status='BOOKED',booked_appointment_id=?,updated_at=UTC_TIMESTAMP() WHERE id=?",
        [appointmentId, rid],
      );
      await audit(tx, u, "plan_book", rid);
      return { id: rid, status: "BOOKED", bookedAppointmentId: appointmentId };
    }),
    "Actual local training booking request created; not clinical care",
    201,
  );
});
demoProviderTools.patch("/plans/:id/cancel", async (req, res) => {
  const u = current(req, "patient", "doctor"),
    rid = id.parse(req.params.id);
  z.object({}).strict().parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const p = await getPlan(tx, rid);
      if (u.role === "patient" ? p.patientId !== u.id : p.doctorOwner !== u.id)
        fail(404, "Fictional coordination plan unavailable");
      if (p.status !== "PROPOSED")
        fail(409, "Only a proposed coordination plan can be cancelled");
      await execute(
        tx,
        "UPDATE demo_provider_coordination_plans SET status='CANCELLED',updated_at=UTC_TIMESTAMP() WHERE id=?",
        [rid],
      );
      await audit(tx, u, "plan_cancel", rid);
      return { id: rid, status: "CANCELLED" };
    }),
  );
});
