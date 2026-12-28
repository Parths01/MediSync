import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { bookOwnAppointment, validateOwnBooking } from "./appointments.js";
import {
  bookFamilyAppointment,
  familyBookingAccess,
} from "./demo-family-schedule.js";
const reason = "Demo fictional administrative scheduling exercise";
const attachment = z.enum(["none", "training_checklist", "schedule_context"]);
const preview = z
  .object({
    slotId: id,
    consultationType: z.enum(["in_person", "online"]),
    scope: z.enum(["self", "family"]),
    familyId: id.optional(),
    attachmentKind: attachment,
  })
  .strict()
  .refine(
    (x) => (x.scope === "family") === (x.familyId !== undefined),
    "Choose an exact scheduling scope",
  );
type Request = z.infer<typeof preview>;
const confirmation = z.object({ confirmedTraining: z.literal(true) }).strict();
export const demoBookingReview = Router();
demoBookingReview.use(requireAuth);
function patient(req: AuthRequest) {
  const u = current(req, "patient");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Fictional patient scheduling only");
  return u;
}
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
type Snapshot = {
  slotId: number;
  doctorId: number;
  providerName: string;
  startsAt: string;
  endsAt: string;
  consultationType: "in_person" | "online";
  scope: "self" | "family";
  familyId: number | null;
  familyName: string | null;
  familyAccess: "OWNER" | "DELEGATE" | null;
  grantId: number | null;
  grantExpiresAt: string | null;
  attachmentKind: z.infer<typeof attachment>;
};
type Review = Snapshot & {
  reviewId: string;
  expiresAt: string;
  appointmentId: number | null;
  bookedAt: string | null;
};
const projection = `review_id AS reviewId,slot_id AS slotId,doctor_id AS doctorId,provider_name AS providerName,${stamp("starts_at")} AS startsAt,${stamp("ends_at")} AS endsAt,consultation_type AS consultationType,scope,family_id AS familyId,family_name AS familyName,family_access AS familyAccess,grant_id AS grantId,${stamp("grant_expires_at")} AS grantExpiresAt,attachment_kind AS attachmentKind,${stamp("expires_at")} AS expiresAt,appointment_id AS appointmentId,${stamp("booked_at")} AS bookedAt`;
function view(r: Review) {
  return {
    reviewId: r.reviewId,
    expiresAt: r.expiresAt,
    slotId: Number(r.slotId),
    doctorId: Number(r.doctorId),
    providerName: r.providerName,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    consultationType: r.consultationType,
    scope: r.scope,
    family: r.familyId
      ? {
          id: Number(r.familyId),
          name: r.familyName,
          access: r.familyAccess,
          grantExpiresAt: r.grantExpiresAt,
        }
      : null,
    attachmentKind: r.attachmentKind,
    feePaise: 0,
  };
}
async function snapshot(tx: Sql, u: User, b: Request): Promise<Snapshot> {
  const family = b.familyId
    ? await familyBookingAccess(tx, u, b.familyId)
    : null;
  await validateOwnBooking(tx, u, {
    slotId: b.slotId,
    consultationType: b.consultationType,
    reason,
  });
  const [s] = await rows<{
    doctorId: number;
    providerName: string;
    startsAt: string;
    endsAt: string;
  }>(
    tx,
    `SELECT d.id AS doctorId,du.display_name AS providerName,${stamp("sl.starts_at")} AS startsAt,${stamp("sl.ends_at")} AS endsAt FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.role='doctor' AND du.is_active=TRUE WHERE sl.id=? FOR SHARE`,
    [b.slotId],
  );
  if (!s) fail(404, "Fictional provider slot unavailable");
  return {
    slotId: b.slotId,
    doctorId: Number(s.doctorId),
    providerName: s.providerName,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    consultationType: b.consultationType,
    scope: b.scope,
    familyId: b.familyId ?? null,
    familyName: family?.family.name ?? null,
    familyAccess: family?.access ?? null,
    grantId: family?.grantId ?? null,
    grantExpiresAt: family?.grantExpiresAt ?? null,
    attachmentKind: b.attachmentKind,
  };
}
const sqlTime = (s: string | null) =>
  s === null ? null : s.slice(0, 19).replace("T", " ");
function comparable(s: Snapshot) {
  return [
    Number(s.slotId),
    Number(s.doctorId),
    s.providerName,
    s.startsAt,
    s.endsAt,
    s.consultationType,
    s.scope,
    s.familyId === null ? null : Number(s.familyId),
    s.familyName,
    s.familyAccess,
    s.grantId === null ? null : Number(s.grantId),
    s.grantExpiresAt,
    s.attachmentKind,
  ];
}
demoBookingReview.post("/preview", async (req, res) => {
  const u = patient(req),
    b = preview.parse(req.body);
  const result = await transaction(async (tx) => {
    const s = await snapshot(tx, u, b);
    await execute(
      tx,
      "DELETE FROM demo_booking_reviews WHERE patient_id=? AND appointment_id IS NULL AND expires_at<=UTC_TIMESTAMP()",
      [u.id],
    );
    const [n] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) n FROM demo_booking_reviews WHERE patient_id=? AND appointment_id IS NULL",
      [u.id],
    );
    if (Number(n?.n ?? 0) >= 10)
      fail(409, "Wait for old fictional reviews to expire");
    const reviewId = randomUUID(),
      expiresAt =
        new Date(
          Math.min(
            Date.now() + 10 * 60000,
            Date.parse(s.startsAt),
            s.grantExpiresAt ? Date.parse(s.grantExpiresAt) : Infinity,
          ),
        )
          .toISOString()
          .slice(0, 19) + "Z";
    await execute(
      tx,
      "INSERT INTO demo_booking_reviews(review_id,patient_id,slot_id,doctor_id,provider_name,starts_at,ends_at,consultation_type,scope,family_id,family_name,family_access,grant_id,grant_expires_at,attachment_kind,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        reviewId,
        u.id,
        s.slotId,
        s.doctorId,
        s.providerName,
        sqlTime(s.startsAt),
        sqlTime(s.endsAt),
        s.consultationType,
        s.scope,
        s.familyId,
        s.familyName,
        s.familyAccess,
        s.grantId,
        sqlTime(s.grantExpiresAt),
        s.attachmentKind,
        sqlTime(expiresAt),
      ],
    );
    return view({
      ...s,
      reviewId,
      expiresAt,
      appointmentId: null,
      bookedAt: null,
    });
  });
  send(res, result, "Review only; no reservation or actual care", 201);
});
demoBookingReview.post("/:reviewId/confirm", async (req, res) => {
  const u = patient(req),
    rid = z.uuid().parse(req.params.reviewId);
  confirmation.parse(req.body);
  const result = await transaction(async (tx) => {
    const [r] = await rows<Review>(
      tx,
      "SELECT " +
        projection +
        " FROM demo_booking_reviews WHERE review_id=? AND patient_id=? FOR UPDATE",
      [rid, u.id],
    );
    if (!r) fail(404, "Fictional review unavailable");
    if (r.appointmentId || Date.parse(r.expiresAt) <= Date.now())
      fail(409, "Review expired or already confirmed");
    const s = await snapshot(tx, u, {
      slotId: Number(r.slotId),
      consultationType: r.consultationType,
      scope: r.scope,
      familyId: r.familyId === null ? undefined : Number(r.familyId),
      attachmentKind: r.attachmentKind,
    });
    if (JSON.stringify(comparable(s)) !== JSON.stringify(comparable(r)))
      fail(409, "Fictional selection changed; review again");
    const appointmentId =
      r.familyId === null
        ? await bookOwnAppointment(tx, u, {
            slotId: s.slotId,
            consultationType: s.consultationType,
            reason,
          })
        : (
            await bookFamilyAppointment(tx, u, Number(r.familyId), {
              slotId: s.slotId,
              consultationType: s.consultationType,
            })
          ).appointmentId;
    const update = await execute(
      tx,
      "UPDATE demo_booking_reviews SET appointment_id=?,booked_at=UTC_TIMESTAMP() WHERE review_id=? AND appointment_id IS NULL AND expires_at>UTC_TIMESTAMP()",
      [appointmentId, rid],
    );
    if (update.affectedRows !== 1)
      fail(409, "Review expired; no appointment created");
    return {
      appointmentId,
      status: "PENDING",
      attachmentKind: r.attachmentKind,
    };
  });
  send(res, result, "Fictional request created; confirmation pending", 201);
});
async function ownedReceipt(tx: Sql, u: User, aid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
        [u.id],
      )
    ).length
  )
    fail(404, "Fictional receipt unavailable");
  const [r] = await rows<Review>(
    tx,
    "SELECT " +
      projection +
      " FROM demo_booking_reviews WHERE patient_id=? AND appointment_id=? FOR SHARE",
    [u.id, aid],
  );
  if (!r) fail(404, "Fictional booking receipt unavailable");
  return r;
}
demoBookingReview.get("/appointments/:id", async (req, res) => {
  const u = patient(req),
    aid = id.parse(req.params.id);
  const result = await transaction(async (tx) => {
    const r = await ownedReceipt(tx, u, aid);
    const result = view(r);
    const grantVisible =
      r.grantId === null ||
      Boolean(
        (
          await rows(
            tx,
            "SELECT id FROM demo_family_grants WHERE id=? AND delegate_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR SHARE",
            [r.grantId, u.id],
          )
        ).length,
      );
    return {
      ...result,
      family: grantVisible ? result.family : null,
      familyAccessRevoked: !grantVisible,
      appointmentId: aid,
      bookedAt: r.bookedAt,
    };
  });
  send(res, result);
});
demoBookingReview.get("/appointments/:id/attachment.txt", async (req, res) => {
  const u = patient(req),
    aid = id.parse(req.params.id);
  const r = await transaction((tx) => ownedReceipt(tx, u, aid));
  if (r.attachmentKind === "none") fail(404, "No fictional attachment");
  res.set({
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Disposition":
      "attachment; filename=medisync-fictional-booking-note.txt",
    "Cache-Control": "no-store",
  });
  res.send(
    r.attachmentKind === "training_checklist"
      ? "Fictional workflow checklist: review selected slot and account. No clinical document, patient information or advice.\n"
      : "Fictional schedule context: review requested time and local calendar. No clinical document, patient information or advice.\n",
  );
});
