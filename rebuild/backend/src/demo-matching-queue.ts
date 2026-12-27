import { Router } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { current, requireAuth } from "./auth.js";
import { pool, rows } from "./database.js";
import { fail, send } from "./errors.js";
import { date } from "./validation.js";
export const demoDirectoryMatch = Router(),
  demoQueueEstimates = Router();
const filter = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[\p{L}\p{N} .&()'-]+$/u);
const today = (offset = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
demoDirectoryMatch.get("/", async (req, res) => {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
    fail(403, "Synthetic directory only");
  const q = z
    .object({
      specialty: filter.optional(),
      city: filter.optional(),
      date: date.optional(),
    })
    .strict()
    .parse(req.query);
  if (q.date && (q.date < today() || q.date > today(90)))
    fail(400, "Date must be within the next 90 IST days");
  const conditions = [
    "d.is_demo=TRUE",
    "u.is_demo=TRUE",
    "u.is_active=TRUE",
    "u.role='doctor'",
  ];
  const params: unknown[] = [];
  if (q.specialty) {
    conditions.push("sp.name=?");
    params.push(q.specialty);
  }
  if (q.city) {
    conditions.push("d.city=?");
    params.push(q.city);
  }
  const dayFilter = q.date
    ? " AND DATE(DATE_ADD(sl.starts_at,INTERVAL 330 MINUTE))=?"
    : "";
  type Match = {
    id: number;
    name: string;
    specialty: string;
    city: string;
    nextSlotStartsAt: string | null;
  };
  const query = `SELECT d.id,u.display_name AS name,sp.name AS specialty,d.city,(SELECT CONCAT(DATE_FORMAT(MIN(sl.starts_at),'%Y-%m-%dT%H:%i:%s'),'Z') FROM appointment_slots sl WHERE sl.doctor_id=d.id AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP() AND NOT EXISTS(SELECT 1 FROM demo_hospital_service_settings settings WHERE settings.hospital_id=d.organization_id AND settings.appointments_open=FALSE) AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.active_slot=sl.id) AND NOT EXISTS(SELECT 1 FROM demo_provider_leaves x WHERE x.doctor_id=d.id AND x.status='ACTIVE' AND sl.starts_at<DATE_SUB(DATE_ADD(x.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(x.start_date,INTERVAL 330 MINUTE))${dayFilter}) AS nextSlotStartsAt FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties sp ON sp.id=d.specialty_id WHERE ${conditions.join(" AND ")} ORDER BY nextSlotStartsAt IS NULL,nextSlotStartsAt,d.id LIMIT 50`;
  const data = await rows<Match>(pool, query, [
    ...(q.date ? [q.date] : []),
    ...params,
  ]);
  let list = data;
  if (q.date) list = list.filter((x) => x.nextSlotStartsAt !== null);
  const matches = list.map((x) => ({
    ...x,
    reasons: [
      ...(q.specialty ? ["Exact selected specialty matches"] : []),
      ...(q.city ? ["Exact selected city matches"] : []),
      ...(x.nextSlotStartsAt
        ? ["A future unreserved synthetic slot is currently listed"]
        : ["No future available slot shown"]),
    ],
  }));
  send(res, {
    criteria: {
      specialty: q.specialty ?? null,
      city: q.city ?? null,
      date: q.date ?? null,
    },
    matches,
    notice:
      "Directory filters only; not a clinical recommendation, credential verification or care guarantee. Synthetic provider profiles only; professional credentials are not verified.",
  });
});
demoQueueEstimates.use(requireAuth);
demoQueueEstimates.get("/", async (req, res) => {
  const u = current(req, "patient");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic patient workspace required");
  type Estimate = {
    queueId: number;
    appointmentId: number;
    status: string;
    ahead: number;
  };
  const list = await rows<Estimate>(
    pool,
    `SELECT q.id AS queueId,a.id AS appointmentId,q.status,(SELECT COUNT(*) FROM demo_appointment_queue q2 JOIN appointments a2 ON a2.id=q2.appointment_id JOIN appointment_slots sl2 ON sl2.id=a2.slot_id JOIN users p2 ON p2.id=a2.patient_id WHERE sl2.doctor_id=sl.doctor_id AND DATE(DATE_ADD(sl2.starts_at,INTERVAL 330 MINUTE))=DATE(DATE_ADD(sl.starts_at,INTERVAL 330 MINUTE)) AND p2.is_demo=TRUE AND p2.is_active=TRUE AND a2.status IN ('CONFIRMED','CHECKED_IN','IN_PROGRESS') AND q2.status IN ('WAITING','CALLED') AND (q2.created_at<q.created_at OR (q2.created_at=q.created_at AND q2.id<q.id))) AS ahead FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users du ON du.id=d.user_id WHERE a.patient_id=? AND d.is_demo=TRUE AND du.is_demo=TRUE AND du.is_active=TRUE AND q.status IN ('WAITING','CALLED') AND a.status IN ('CONFIRMED','CHECKED_IN','IN_PROGRESS') ORDER BY q.created_at,q.id LIMIT 100`,
    [u.id],
  );
  send(
    res,
    list.map((x) => ({
      ...x,
      ahead: x.status === "CALLED" ? 0 : Number(x.ahead),
      estimateMinutes:
        x.status === "CALLED" ? 0 : Math.min(Number(x.ahead) * 10, 10000),
      baselineMinutes: 10,
      notice:
        "Training estimate only: 10 illustrative minutes per preceding active same-provider/same-IST-day ticket, not measured service time or guarantee. Does not change any queue or appointment.",
    })),
  );
});
