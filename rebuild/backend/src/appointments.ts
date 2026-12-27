import { Router } from "express";
import { z } from "zod";
import { pool, rows, execute, transaction } from "./database.js";
import { current, requireAuth } from "./auth.js";
import { config } from "./config.js";
import { fail, send } from "./errors.js";
import { id, text, timestamp, status, canTransition } from "./validation.js";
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
    "SELECT sl.id,CONCAT(DATE_FORMAT(sl.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,CONCAT(DATE_FORMAT(sl.ends_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS endsAt FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id LEFT JOIN appointments a ON a.active_slot=sl.id WHERE sl.doctor_id=? AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP() AND a.id IS NULL AND u.is_active AND ((d.verified AND NOT d.is_demo) OR (? AND d.is_demo)) ORDER BY sl.starts_at LIMIT 100",
    [d, config.ENABLE_DEMO_DATA],
  );
  send(res, data);
});
const listSql =
  "SELECT a.id,u.display_name AS doctorName,p.display_name AS patientName,CONCAT(DATE_FORMAT(sl.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,CONCAT(DATE_FORMAT(sl.ends_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS endsAt,a.status,a.consultation_type AS consultationType,a.reason FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id JOIN users p ON p.id=a.patient_id";
appointments.use(requireAuth);
appointments.get("/", async (req, res) => {
  const u = current(req, "patient", "doctor");
  const data = await rows(
    pool,
    listSql +
      (u.role === "patient"
        ? " WHERE a.patient_id=?"
        : " WHERE d.user_id=? AND (d.verified OR (d.is_demo AND ?))") +
      " ORDER BY sl.starts_at DESC LIMIT 100",
    u.role === "patient" ? [u.id] : [u.id, u.isDemo && config.ENABLE_DEMO_DATA],
  );
  send(res, data);
});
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
  const appointmentId = await transaction(async (tx) => {
    await rows(tx, "SELECT id FROM users WHERE id=? FOR UPDATE", [u.id]);
    const [slot] = await rows<{
      id: number;
      doctorOwner: number;
      isDemo: boolean;
      verified: boolean;
      feePaise: number;
    }>(
      tx,
      "SELECT sl.id,d.user_id AS doctorOwner,d.is_demo AS isDemo,d.verified,d.consultation_fee_paise AS feePaise FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id JOIN users u ON u.id=d.user_id WHERE sl.id=? AND sl.enabled AND sl.starts_at>UTC_TIMESTAMP() AND u.is_active FOR UPDATE",
      [b.slotId],
    );
    if (
      !slot ||
      (!slot.verified &&
        !(config.ENABLE_DEMO_DATA && slot.isDemo && u.isDemo)) ||
      Boolean(slot.isDemo) !== Boolean(u.isDemo)
    )
      fail(404, "Slot unavailable");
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
      "SELECT id FROM appointments WHERE active_slot=?",
      [b.slotId],
    );
    if (active) fail(409, "Slot already reserved");
    const overlap = await rows(
      tx,
      "SELECT a.id FROM appointments a JOIN appointment_slots existing ON existing.id=a.slot_id JOIN appointment_slots requested ON requested.id=? WHERE a.patient_id=? AND a.active_slot IS NOT NULL AND existing.starts_at<requested.ends_at AND existing.ends_at>requested.starts_at",
      [b.slotId, u.id],
    );
    if (overlap.length)
      fail(409, "You already have an overlapping appointment");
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
  });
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
    await execute(
      tx,
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Appointment cancelled','Your appointment was cancelled')",
      [u.id],
    );
  });
  send(res, null, "Appointment cancelled");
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
    await execute(
      tx,
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Appointment updated','Your appointment status has changed')",
      [a.patientId],
    );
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
