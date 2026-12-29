import { canonicalPatientPage } from "../patients/canonical-patient-pages.js";
import { notifyDemoEventOrLegacy } from "../messaging/demo-event-delivery.js";
import { assertDemoHospitalGate } from "../organizations/demo-hospital-policy.js";
import { Router } from "express";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { fail, send } from "../http/errors.js";
import {
  id,
  text,
  timestamp,
  status,
  canTransition,
  date,
} from "../http/validation.js";
// Convert inclusive leave dates in IST to half-open UTC instants; works even
// for slots that cross local midnight.
const leaveOverlap =
  "sl.starts_at<DATE_SUB(DATE_ADD(l.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(l.start_date,INTERVAL 330 MINUTE)";
export async function assertSlotNotOnLeave(tx: Sql, slotId: number) {
  if (
    (
      await rows(
        tx,
        `SELECT l.id FROM demo_provider_leaves l JOIN appointment_slots sl ON sl.doctor_id=l.doctor_id WHERE sl.id=? AND l.status='ACTIVE' AND ${leaveOverlap} FOR SHARE`,
        [slotId],
      )
    ).length
  )
    fail(409, "Provider is unavailable on a demo leave date");
}
function istDate(offset = 0) {
  return new Date(Date.now() + 5.5 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export const doctors = Router(),
  appointments = Router();
doctors.get("/", async (req, res) => {
  const q = z
    .object({
      q: z.string().max(120).optional(),
      city: z.string().max(100).optional(),
      specialty: z.string().max(120).optional(),
    })
    .parse(req.query);
  const where = [
    "((d.verified=TRUE AND d.is_demo=FALSE) OR (? AND d.is_demo=TRUE))",
    "u.is_active=TRUE",
  ];
  const args: any[] = [config.ENABLE_DEMO_DATA];
  if (q.q) {
    where.push("(u.display_name LIKE ? OR d.bio LIKE ? OR s.name LIKE ?)");
    args.push(...Array(3).fill("%" + q.q + "%"));
  }
  if (q.city) {
    where.push("d.city LIKE ?");
    args.push("%" + q.city + "%");
  }
  if (q.specialty) {
    where.push("s.name LIKE ?");
    args.push("%" + q.specialty + "%");
  }
  const data = await rows(
    pool,
    `SELECT d.id,u.display_name AS displayName,s.name AS specialty,d.city,d.bio,d.consultation_fee_paise AS feePaise,d.is_demo AS isDemo,d.verified FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties s ON s.id=d.specialty_id WHERE ${where.join(" AND ")} ORDER BY u.display_name LIMIT 100`,
    args,
  );
  send(res, data);
});
doctors.get("/:id/slots", async (req, res) => {
  const d = id.parse(req.params.id);
  const data = await rows(
    pool,
    `SELECT sl.id,CONCAT(DATE_FORMAT(sl.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,CONCAT(DATE_FORMAT(sl.ends_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS endsAt FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id LEFT JOIN appointments a ON a.active_slot=sl.id WHERE sl.doctor_id=? AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP() AND a.id IS NULL AND u.is_active AND ((d.verified AND NOT d.is_demo) OR (? AND d.is_demo)) AND NOT EXISTS(SELECT 1 FROM demo_hospital_service_settings settings WHERE d.is_demo=TRUE AND settings.hospital_id=d.organization_id AND settings.appointments_open=FALSE) AND NOT EXISTS(SELECT 1 FROM demo_provider_leaves l WHERE l.doctor_id=d.id AND l.status='ACTIVE' AND ${leaveOverlap}) ORDER BY sl.starts_at LIMIT 100`,
    [d, config.ENABLE_DEMO_DATA],
  );
  send(res, data);
});
const listSql =
  "SELECT a.id,d.id AS doctorId,u.display_name AS doctorName,p.display_name AS patientName,CONCAT(DATE_FORMAT(sl.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,CONCAT(DATE_FORMAT(sl.ends_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS endsAt,a.status,a.consultation_type AS consultationType,a.reason FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id JOIN users p ON p.id=a.patient_id";
appointments.use(requireAuth);
appointments.get("/page", async (req, res) => {
  res.set("Cache-Control", "no-store");
  send(
    res,
    await canonicalPatientPage(
      current(req, "patient", "doctor"),
      "appointments",
      req.query,
    ),
  );
});
appointments.get("/", async (req, res) => {
  const u = current(req, "patient", "doctor");
  const data = await rows(
    pool,
    (u.role === "patient"
      ? listSql.replace(
          "SELECT a.id,",
          "SELECT a.id,EXISTS(SELECT 1 FROM demo_booking_reviews br WHERE br.appointment_id=a.id AND br.patient_id=a.patient_id) AS hasReviewReceipt,",
        )
      : listSql) +
      (u.role === "patient"
        ? " WHERE a.patient_id=?"
        : " WHERE d.user_id=? AND (d.verified OR (d.is_demo AND ?))") +
      " ORDER BY sl.starts_at DESC LIMIT 100",
    u.role === "patient" ? [u.id] : [u.id, u.isDemo && config.ENABLE_DEMO_DATA],
  );
  send(res, data);
});
appointments.get("/:id/calendar.ics", async (req, res) => {
  const u = current(req, "patient", "doctor"),
    appointmentId = id.parse(req.params.id);
  const [a] = await rows<{
    start: string;
    end: string;
    status: string;
    isDemo: number;
  }>(
    pool,
    `SELECT DATE_FORMAT(sl.starts_at,'%Y%m%dT%H%i%sZ') AS start,DATE_FORMAT(sl.ends_at,'%Y%m%dT%H%i%sZ') AS end,a.status,d.is_demo AS isDemo FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users owner ON owner.id=a.patient_id JOIN users provider ON provider.id=d.user_id WHERE a.id=? AND sl.ends_at>UTC_TIMESTAMP() AND a.status IN ('PENDING','CONFIRMED','CHECKED_IN','IN_PROGRESS') AND owner.is_active=TRUE AND provider.is_active=TRUE AND d.is_demo=? AND owner.is_demo=d.is_demo AND provider.is_demo=d.is_demo AND ((d.verified=TRUE AND d.is_demo=FALSE) OR (? AND d.is_demo=TRUE)) AND ${u.role === "patient" ? "a.patient_id=?" : "d.user_id=?"}`,
    [appointmentId, u.isDemo, u.isDemo && config.ENABLE_DEMO_DATA, u.id],
  );
  if (!a) fail(404, "Eligible appointment not found");
  const uid =
    createHmac("sha256", config.JWT_ACCESS_SECRET)
      .update("calendar:" + appointmentId)
      .digest("hex")
      .slice(0, 32) + "@medisync.local.invalid";
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MediSync//Private appointment calendar//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + uid,
    "DTSTAMP:" + stamp,
    "DTSTART:" + a.start,
    "DTEND:" + a.end,
    "SUMMARY:MediSync " + (a.isDemo ? "demo " : "") + "appointment",
    "STATUS:" + (a.status === "PENDING" ? "TENTATIVE" : "CONFIRMED"),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  res.set({
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": "attachment; filename=medisync-appointment.ics",
    "Cache-Control": "no-store",
  });
  res.send(ics);
});
export async function validateOwnBooking(
  tx: Sql,
  u: User,
  b: {
    slotId: number;
    consultationType: "in_person" | "online";
    reason: string;
  },
) {
  if (u.role !== "patient") fail(403, "Access denied");
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Account inactive");
  const [slot] = await rows<{
    id: number;
    doctorOwner: number;
    isDemo: boolean;
    verified: boolean;
    feePaise: number;
    organizationId: number | null;
  }>(
    tx,
    "SELECT sl.id,d.user_id AS doctorOwner,d.is_demo AS isDemo,d.verified,d.consultation_fee_paise AS feePaise,d.organization_id AS organizationId FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id WHERE sl.id=? AND sl.enabled AND sl.starts_at>UTC_TIMESTAMP() AND u.is_active FOR UPDATE",
    [b.slotId],
  );
  if (
    !slot ||
    (!slot.verified && !(config.ENABLE_DEMO_DATA && slot.isDemo && u.isDemo)) ||
    Boolean(slot.isDemo) !== Boolean(u.isDemo)
  )
    fail(404, "Slot unavailable");
  if (slot.isDemo) {
    await assertDemoHospitalGate(tx, slot.organizationId, "appointments_open");
    const [mode] = await rows<{ supported: number }>(
      tx,
      "SELECT JSON_CONTAINS(m.consultation_types,JSON_QUOTE(?)) AS supported FROM demo_provider_training_profiles m JOIN appointment_slots sl ON sl.doctor_id=m.doctor_id WHERE sl.id=? AND m.review_status='APPROVED' FOR SHARE",
      [b.consultationType, b.slotId],
    );
    if (mode && !mode.supported)
      fail(409, "Selected fictional consultation mode is unavailable");
  }
  await assertSlotNotOnLeave(tx, b.slotId);
  if (!slot.isDemo && !u.emailVerified)
    fail(
      403,
      "Email verification required before booking; service not configured",
    );
  if (slot.feePaise > 0)
    fail(503, "Online payment is not configured; paid bookings unavailable");
  if (!slot.isDemo && b.consultationType === "online")
    fail(503, "Online consultation integration not configured");
  const [active] = await rows(
    tx,
    "SELECT id FROM appointments WHERE active_slot=? FOR UPDATE",
    [b.slotId],
  );
  if (active) fail(409, "Slot already reserved");
  const overlap = await rows(
    tx,
    "SELECT a.id FROM appointments a JOIN appointment_slots existing ON existing.id=a.slot_id JOIN appointment_slots requested ON requested.id=? WHERE a.patient_id=? AND a.active_slot IS NOT NULL AND existing.starts_at<requested.ends_at AND existing.ends_at>requested.starts_at FOR UPDATE",
    [b.slotId, u.id],
  );
  if (overlap.length) fail(409, "You already have an overlapping appointment");
  return slot;
}
export async function bookOwnAppointment(
  tx: Sql,
  u: User,
  b: {
    slotId: number;
    consultationType: "in_person" | "online";
    reason: string;
  },
) {
  const slot = await validateOwnBooking(tx, u, b);
  const r = await execute(
    tx,
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,?,?,'PENDING')",
    [u.id, b.slotId, b.consultationType, b.reason],
  );
  await execute(
    tx,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Appointment request created','Check your appointment for status updates')",
    [u.id],
  );
  await execute(
    tx,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,'New appointment request','Open your schedule to review the request')",
    [slot.doctorOwner],
  );
  return r.insertId;
}
appointments.post("/", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({
      slotId: id,
      consultationType: z.enum(["in_person", "online"]),
      reason: text(1000),
    })
    .strict()
    .parse(req.body);
  const appointmentId = await transaction((tx) => bookOwnAppointment(tx, u, b));
  send(
    res,
    { id: appointmentId },
    "Appointment requested; doctor confirmation pending",
    201,
  );
});
appointments.patch("/:id/cancel", async (req, res) => {
  const u = current(req, "patient");
  const appointment = id.parse(req.params.id);
  await transaction(async (tx) => {
    const [a] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM appointments WHERE id=? AND patient_id=? FOR UPDATE",
      [appointment, u.id],
    );
    if (!a) fail(404, "Appointment not found");
    if (!["PENDING", "CONFIRMED"].includes(a.status))
      fail(409, "Appointment cannot be cancelled from this state");
    await execute(tx, "UPDATE appointments SET status='CANCELLED' WHERE id=?", [
      appointment,
    ]);
    if (u.isDemo && config.ENABLE_DEMO_DATA)
      await execute(
        tx,
        "UPDATE demo_checkin_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE appointment_id=? AND consumed_at IS NULL",
        [appointment],
      );
    await execute(
      tx,
      "UPDATE demo_appointment_queue SET status='CANCELLED' WHERE appointment_id=? AND status IN ('WAITING','CALLED')",
      [appointment],
    );
    await notifyDemoEventOrLegacy(
      tx,
      u.id,
      "APPOINTMENT_CANCELLED",
      String(appointment),
      "Appointment cancelled",
      "Your appointment was cancelled",
    );
  });
  send(res, null, "Appointment cancelled");
});
appointments.patch("/:id/reschedule", async (req, res) => {
  const u = current(req, "patient"),
    appointment = id.parse(req.params.id);
  const b = z.object({ slotId: id }).strict().parse(req.body);
  await transaction(async (tx) => {
    const [patient] = await rows(
      tx,
      "SELECT id FROM users WHERE id=? AND is_active=TRUE FOR UPDATE",
      [u.id],
    );
    if (!patient) fail(403, "Account inactive");
    const [existing] = await rows<{
      slotId: number;
      doctorId: number;
      status: string;
      consultationType: string;
    }>(
      tx,
      "SELECT a.slot_id AS slotId,sl.doctor_id AS doctorId,a.status,a.consultation_type AS consultationType FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id WHERE a.id=? AND a.patient_id=? AND sl.starts_at>UTC_TIMESTAMP() FOR UPDATE",
      [appointment, u.id],
    );
    if (!existing) fail(404, "Future appointment not found");
    if (!["PENDING", "CONFIRMED"].includes(existing.status))
      fail(409, "Appointment cannot be rescheduled from this state");
    if (Number(existing.slotId) === b.slotId)
      fail(409, "Choose a different slot");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_appointment_queue WHERE appointment_id=? AND status IN ('WAITING','CALLED') FOR UPDATE",
          [appointment],
        )
      ).length
    )
      fail(409, "Cancel the active demo queue ticket before rescheduling");

    const [slot] = await rows<{
      id: number;
      doctorOwner: number;
      isDemo: boolean;
      verified: boolean;
      feePaise: number;
      organizationId: number | null;
    }>(
      tx,
      "SELECT sl.id,d.user_id AS doctorOwner,d.is_demo AS isDemo,d.verified,d.consultation_fee_paise AS feePaise,d.organization_id AS organizationId FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id WHERE sl.id=? AND sl.doctor_id=? AND sl.enabled AND sl.starts_at>UTC_TIMESTAMP() AND u.is_active FOR UPDATE",
      [b.slotId, existing.doctorId],
    );
    if (
      !slot ||
      Boolean(slot.isDemo) !== u.isDemo ||
      (!slot.verified && !(config.ENABLE_DEMO_DATA && u.isDemo && slot.isDemo))
    )
      fail(404, "Same-provider future slot unavailable");
    if (slot.isDemo)
      await assertDemoHospitalGate(
        tx,
        slot.organizationId,
        "appointments_open",
      );
    await assertSlotNotOnLeave(tx, b.slotId);
    if (
      !slot.isDemo &&
      (!u.emailVerified ||
        slot.feePaise > 0 ||
        existing.consultationType === "online")
    )
      fail(503, "Required booking integrations unavailable");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM appointments WHERE active_slot=? FOR UPDATE",
          [b.slotId],
        )
      ).length
    )
      fail(409, "New slot already reserved; original appointment unchanged");
    if (
      (
        await rows(
          tx,
          "SELECT a.id FROM appointments a JOIN appointment_slots existing ON existing.id=a.slot_id JOIN appointment_slots requested ON requested.id=? WHERE a.patient_id=? AND a.id<>? AND a.active_slot IS NOT NULL AND existing.starts_at<requested.ends_at AND existing.ends_at>requested.starts_at FOR UPDATE",
          [b.slotId, u.id, appointment],
        )
      ).length
    )
      fail(409, "New slot overlaps your appointment; original unchanged");
    await execute(
      tx,
      "UPDATE appointments SET slot_id=?,status='PENDING' WHERE id=?",
      [b.slotId, appointment],
    );
    if (u.isDemo && config.ENABLE_DEMO_DATA)
      await execute(
        tx,
        "UPDATE demo_checkin_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE appointment_id=? AND consumed_at IS NULL",
        [appointment],
      );
    const revision = await execute(
      tx,
      "INSERT INTO appointment_reschedules(appointment_id,patient_id,previous_slot_id,new_slot_id) VALUES(?,?,?,?)",
      [appointment, u.id, existing.slotId, b.slotId],
    );
    await notifyDemoEventOrLegacy(
      tx,
      u.id,
      "APPOINTMENT_RESCHEDULED",
      String(revision.insertId),
      "Appointment reschedule requested",
      "Review your new appointment time",
    );
    await notifyDemoEventOrLegacy(
      tx,
      slot.doctorOwner,
      "APPOINTMENT_RESCHEDULED",
      String(revision.insertId),
      "Appointment reschedule requested",
      "Review the updated request",
    );
  });
  send(res, null, "Appointment rescheduled; provider confirmation pending");
});
appointments.patch("/:id/status", async (req, res) => {
  const u = current(req, "doctor");
  const appointment = id.parse(req.params.id);
  const { status: next } = z
    .object({ status: z.enum(status) })
    .strict()
    .parse(req.body);
  await transaction(async (tx) => {
    const [a] = await rows<{
      status: string;
      patientId: number;
      verified: boolean;
      isDemo: boolean;
    }>(
      tx,
      "SELECT a.status,a.patient_id AS patientId,d.verified,d.is_demo AS isDemo FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id WHERE a.id=? AND d.user_id=? FOR UPDATE",
      [appointment, u.id],
    );
    if (!a) fail(404, "Appointment not found");
    if (!a.verified && !(config.ENABLE_DEMO_DATA && a.isDemo && u.isDemo))
      fail(403, "Verified provider required");
    if (!canTransition(a.status, next)) fail(409, "Invalid status transition");
    await execute(tx, "UPDATE appointments SET status=? WHERE id=?", [
      next,
      appointment,
    ]);
    if (a.isDemo && config.ENABLE_DEMO_DATA && next !== "CONFIRMED")
      await execute(
        tx,
        "UPDATE demo_checkin_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE appointment_id=? AND consumed_at IS NULL",
        [appointment],
      );
    if (["CANCELLED", "NO_SHOW", "COMPLETED"].includes(next))
      await execute(
        tx,
        "UPDATE demo_appointment_queue SET status='CANCELLED' WHERE appointment_id=? AND status IN ('WAITING','CALLED')",
        [appointment],
      );
    if (next === "CONFIRMED") {
      const [revision] = await rows<{ id: number }>(
        tx,
        "SELECT id FROM appointment_reschedules WHERE appointment_id=? ORDER BY id DESC LIMIT 1 FOR SHARE",
        [appointment],
      );
      await notifyDemoEventOrLegacy(
        tx,
        a.patientId,
        "APPOINTMENT_CONFIRMED",
        appointment + ":" + (revision?.id ?? "original"),
        "Appointment updated",
        "Your appointment status has changed",
      );
    } else if (next === "CANCELLED") {
      await notifyDemoEventOrLegacy(
        tx,
        a.patientId,
        "APPOINTMENT_CANCELLED",
        String(appointment),
        "Appointment updated",
        "Your appointment status has changed",
      );
    } else {
      await execute(
        tx,
        "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Appointment updated','Your appointment status has changed')",
        [a.patientId],
      );
    }
  });
  send(res, null, "Appointment status updated");
});
export const availability = Router();
availability.use(requireAuth);
availability.get("/", async (req, res) => {
  const u = current(req, "doctor");
  send(
    res,
    await rows(
      pool,
      "SELECT sl.id,CONCAT(DATE_FORMAT(sl.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,CONCAT(DATE_FORMAT(sl.ends_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS endsAt,sl.enabled FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id WHERE d.user_id=? ORDER BY sl.starts_at DESC LIMIT 100",
      [u.id],
    ),
  );
});
availability.post("/", async (req, res) => {
  const u = current(req, "doctor");
  const b = z
    .object({ startsAt: timestamp, endsAt: timestamp })
    .strict()
    .parse(req.body);
  if (
    b.endsAt <= b.startsAt ||
    b.startsAt <= new Date().toISOString().slice(0, 19).replace("T", " ")
  )
    fail(400, "Select a future valid time range");
  const r = await transaction(async (tx) => {
    const [d] = await rows<{ id: number; verified: boolean; isDemo: boolean }>(
      tx,
      "SELECT id,verified,is_demo AS isDemo FROM doctors WHERE user_id=? FOR UPDATE",
      [u.id],
    );
    if (
      !d ||
      (!d.verified && !(u.isDemo && config.ENABLE_DEMO_DATA && d.isDemo))
    )
      fail(403, "Verified provider required");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_provider_leaves WHERE doctor_id=? AND status='ACTIVE' AND ?<DATE_SUB(DATE_ADD(end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND ?>DATE_SUB(start_date,INTERVAL 330 MINUTE) FOR SHARE",
          [d.id, b.startsAt, b.endsAt],
        )
      ).length
    )
      fail(409, "Availability overlaps an active demo leave");
    const overlap = await rows(
      tx,
      "SELECT id FROM appointment_slots WHERE doctor_id=? AND starts_at<? AND ends_at>? AND enabled=TRUE",
      [d.id, b.endsAt, b.startsAt],
    );
    if (overlap.length) fail(409, "Time overlaps an existing slot");
    return execute(
      tx,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [d.id, b.startsAt, b.endsAt],
    );
  });
  send(res, { id: r.insertId }, "Availability added", 201);
});

async function ownDemoDoctor(tx: Sql, u: import("../accounts/auth.js").User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic provider leave only");
  const [d] = await rows<{ id: number }>(
    tx,
    "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.user_id=? AND d.is_demo=TRUE AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role='doctor' FOR UPDATE",
    [u.id],
  );
  if (!d) fail(403, "Active synthetic provider required");
  return d.id;
}
availability.get("/leave", async (req, res) => {
  const u = current(req, "doctor");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA)
    fail(403, "Synthetic provider leave only");
  send(
    res,
    await rows(
      pool,
      "SELECT l.id,DATE_FORMAT(l.start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(l.end_date,'%Y-%m-%d') AS endDate,l.status,CONCAT(DATE_FORMAT(l.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM demo_provider_leaves l JOIN doctors d ON d.id=l.doctor_id WHERE d.user_id=? AND d.is_demo=TRUE ORDER BY l.start_date DESC,l.id DESC LIMIT 100",
      [u.id],
    ),
  );
});
availability.post("/leave", async (req, res) => {
  const u = current(req, "doctor"),
    b = z.object({ startDate: date, endDate: date }).strict().parse(req.body);
  if (
    b.startDate < istDate() ||
    b.endDate > istDate(90) ||
    b.endDate < b.startDate ||
    Date.parse(b.endDate) - Date.parse(b.startDate) > 29 * 86400000
  )
    fail(400, "Choose an IST date range within 90 days, up to 30 days");
  const leaveId = await transaction(async (tx) => {
    const doctorId = await ownDemoDoctor(tx, u);
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_provider_leaves WHERE doctor_id=? AND status='ACTIVE' AND start_date<=? AND end_date>=? FOR UPDATE",
          [doctorId, b.endDate, b.startDate],
        )
      ).length
    )
      fail(409, "Overlapping active demo leave");
    if (
      (
        await rows(
          tx,
          "SELECT a.id FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id WHERE sl.doctor_id=? AND a.active_slot IS NOT NULL AND sl.ends_at>UTC_TIMESTAMP() AND sl.starts_at<DATE_SUB(DATE_ADD(?, INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(?,INTERVAL 330 MINUTE) FOR UPDATE",
          [doctorId, b.endDate, b.startDate],
        )
      ).length
    )
      fail(409, "Active appointment conflicts; no booking was changed");
    const r = await execute(
      tx,
      "INSERT INTO demo_provider_leaves(doctor_id,start_date,end_date) VALUES(?,?,?)",
      [doctorId, b.startDate, b.endDate],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'create','demo_provider_leave',?)",
      [u.id, String(r.insertId)],
    );
    return r.insertId;
  });
  send(
    res,
    { id: leaveId },
    "Demo leave blocks covered availability; no existing appointment changed",
    201,
  );
});
availability.patch("/leave/:id/cancel", async (req, res) => {
  const u = current(req, "doctor"),
    lid = id.parse(req.params.id);
  z.object({})
    .strict()
    .parse(req.body || {});
  await transaction(async (tx) => {
    const doctorId = await ownDemoDoctor(tx, u);
    const r = await execute(
      tx,
      "UPDATE demo_provider_leaves SET status='CANCELLED' WHERE id=? AND doctor_id=? AND status='ACTIVE'",
      [lid, doctorId],
    );
    if (!r.affectedRows) fail(404, "Active own demo leave not found");
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'cancel','demo_provider_leave',?)",
      [u.id, String(lid)],
    );
  });
  send(
    res,
    null,
    "Demo leave cancelled; eligible unreserved slots are available again",
  );
});
