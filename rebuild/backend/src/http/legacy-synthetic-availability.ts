import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth } from "../accounts/auth.js";
import { rows, transaction, execute } from "../db/database.js";
import { fail } from "./errors.js";

// Only the exact approved P4 fictional projection is compatible. There is
// deliberately no fallback from a legacy identifier to a current database ID.
const fixtureId = "demo_dataset_700001";
const fixtureChecksum =
  "f7f4fc3cf52377785734db4291627ac871fd0b65224cd71ef5bf403d78c2c142";
const sourceId = z
  .string()
  .regex(/^[1-9]\d{0,4}$/)
  .transform(Number);
const noQuery = z.object({}).strict();
const local = "DATE_ADD(sl.starts_at,INTERVAL 330 MINUTE)";
export const legacySyntheticAvailability = Router({
  caseSensitive: true,
  strict: true,
});
legacySyntheticAvailability.get(
  "/api/v1/patient/doctors/:doctorId/availability",
  requireAuth,
  async (req, res) => {
    const u = current(req, "patient");
    if (
      config.NODE_ENV === "production" ||
      !config.ENABLE_DEMO_DATA ||
      !u.isDemo
    )
      fail(403, "Fictional legacy rehearsal only");
    const oldId = sourceId.parse(req.params.doctorId);
    noQuery.parse(req.query);
    const externalId = "demo_doctor_" + String(700000 + oldId);
    const data = await transaction(async (tx) => {
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
            [u.id],
          )
        ).length
      )
        fail(403, "Fictional patient unavailable");
      const [doctor] = await rows<{ id: number }>(
        tx,
        `SELECT d.id FROM demo_dataset_imports i
   JOIN demo_dataset_entities e ON e.dataset_id=i.dataset_id AND e.entity_type='doctors'
   JOIN doctors d ON d.id=e.internal_id AND d.is_demo=TRUE AND d.consultation_fee_paise=0
   JOIN users p ON p.id=d.user_id AND p.role='doctor' AND p.is_demo=TRUE AND p.is_active=TRUE
   JOIN organizations o ON o.id=d.organization_id AND o.type='hospital' AND o.is_demo=TRUE
   WHERE i.dataset_id=? AND i.checksum=? AND i.row_count=14 AND e.external_id=? AND p.email=? FOR SHARE`,
        [fixtureId, fixtureChecksum, externalId, externalId + "@demo.invalid"],
      );
      if (!doctor) fail(404, "Imported fictional provider mapping unavailable");
      // Preserve old IST 30-day business-window shape, but intersect with actual
      // stored enabled half-hour slots. Never fabricate old universal schedules.
      const slots = await rows<{ date: string; time: string }>(
        tx,
        `SELECT
    DATE_FORMAT(${local},'%Y-%m-%d') AS date,DATE_FORMAT(${local},'%H:%i') AS time
   FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id
   WHERE sl.doctor_id=? AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP()
    AND DATE(${local})<DATE_ADD(DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)),INTERVAL 30 DAY)
    AND DAYOFWEEK(${local})<>1 AND TIME(${local})>='09:00:00' AND TIME(${local})<'17:00:00'
    AND MOD(MINUTE(${local}),30)=0 AND SECOND(${local})=0
    AND TIMESTAMPDIFF(SECOND,sl.starts_at,sl.ends_at)=1800
    AND NOT EXISTS(SELECT 1 FROM appointments a JOIN appointment_slots booked ON booked.id=a.active_slot
      WHERE booked.doctor_id=d.id AND booked.starts_at<sl.ends_at AND booked.ends_at>sl.starts_at)
    AND NOT EXISTS(SELECT 1 FROM demo_hospital_service_settings settings WHERE settings.hospital_id=d.organization_id AND settings.appointments_open=FALSE)
    AND NOT EXISTS(SELECT 1 FROM demo_provider_leaves l WHERE l.doctor_id=d.id AND l.status='ACTIVE'
      AND sl.starts_at<DATE_SUB(DATE_ADD(l.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE)
      AND sl.ends_at>DATE_SUB(l.start_date,INTERVAL 330 MINUTE))
   ORDER BY sl.starts_at LIMIT 481 FOR SHARE`,
        [doctor.id],
      );
      // 30 days × 16 unique slots/day is a hard upper bound.
      if (slots.length > 480) fail(503, "Fictional availability unavailable");
      const grouped = new Map<string, string[]>();
      for (const s of slots) {
        if (!grouped.has(s.date)) grouped.set(s.date, []);
        grouped.get(s.date)!.push(s.time);
      }
      await execute(
        tx,
        "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','legacy_fictional_availability',?)",
        [u.id, String(oldId)],
      );
      return Array.from(grouped, ([date, slots]) => ({ date, slots }));
    });
    // Old FastAPI successful response was a raw array of AppointmentAvailabilityDay.
    res
      .set("Cache-Control", "no-store")
      .set("X-MediSync-Compatibility", "synthetic-import-only")
      .set("Link", '</api/v1/doctors>; rel="successor-version"')
      .json(data);
  },
);
