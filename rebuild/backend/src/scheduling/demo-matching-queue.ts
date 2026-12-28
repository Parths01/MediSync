import { jsonArray } from "../providers/demo-provider-tools.js";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth } from "../accounts/auth.js";
import { pool, rows } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date } from "../http/validation.js";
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
      consultationType: z.enum(["in_person", "online"]).optional(),
      maxFeePaise: z
        .string()
        .regex(/^\d{1,6}$/)
        .transform(Number)
        .refine((x) => x <= 100000)
        .optional(),
      language: z.enum(["en", "hi", "mr", "gu"]).optional(),
      accessibility: z
        .enum(["step_free", "speech_text", "hearing_support"])
        .optional(),
      qualification: z
        .enum(["foundation_training", "advanced_training", "workflow_training"])
        .optional(),
      reviewedProfile: z.literal("true").optional(),
      minRating: z
        .string()
        .regex(/^[1-5](?:\.\d)?$/)
        .transform(Number)
        .refine((x) => x <= 5)
        .optional(),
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
  const ratingFrom =
    " FROM demo_appointment_reviews r JOIN users rp ON rp.id=r.patient_id AND rp.is_demo=TRUE AND rp.is_active=TRUE JOIN appointments ra ON ra.id=r.appointment_id AND ra.patient_id=r.patient_id AND ra.status='COMPLETED' JOIN appointment_slots rs ON rs.id=ra.slot_id AND rs.doctor_id=d.id WHERE r.doctor_id=d.id AND r.is_demo=TRUE AND r.status='PUBLISHED'";
  const ratingAvg = "(SELECT AVG(r.rating)" + ratingFrom + ")",
    ratingCount = "(SELECT COUNT(*)" + ratingFrom + ")";
  const reviewed =
    "m.review_status='APPROVED' AND (m.affiliation_id IS NULL OR EXISTS(SELECT 1 FROM organization_members mm WHERE mm.organization_id=m.affiliation_id AND mm.user_id=d.user_id))";
  if (q.maxFeePaise !== undefined) {
    conditions.push(
      `COALESCE(CASE WHEN ${reviewed} THEN m.illustrative_fee_paise END,d.consultation_fee_paise)<=?`,
    );
    params.push(q.maxFeePaise);
  }
  for (const [column, value] of [
    ["consultation_types", q.consultationType],
    ["languages", q.language],
    ["accessibility", q.accessibility],
    ["qualifications", q.qualification],
  ] as const) {
    if (value) {
      conditions.push(
        "(" +
          reviewed +
          ") AND JSON_CONTAINS(m." +
          column +
          ",JSON_QUOTE(?))=TRUE",
      );
      params.push(value);
    }
  }
  if (q.reviewedProfile) conditions.push("(" + reviewed + ")");
  if (q.minRating !== undefined) {
    conditions.push(ratingAvg + ">=?");
    params.push(q.minRating);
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
    consultationFeePaise: number;
    consultationTypes: unknown;
    languages: unknown;
    accessibility: unknown;
    qualifications: unknown;
    profileReviewStatus: string;
    reviewCount: number;
    averageRating: number | null;
  };
  const query = `SELECT d.id,u.display_name AS name,sp.name AS specialty,d.city,COALESCE(CASE WHEN ${reviewed} THEN m.illustrative_fee_paise END,d.consultation_fee_paise) AS consultationFeePaise,CASE WHEN ${reviewed} THEN m.consultation_types END AS consultationTypes,CASE WHEN ${reviewed} THEN m.languages END AS languages,CASE WHEN ${reviewed} THEN m.accessibility END AS accessibility,CASE WHEN ${reviewed} THEN m.qualifications END AS qualifications,CASE WHEN ${reviewed} THEN 'APPROVED' WHEN m.doctor_id IS NULL THEN 'NOT_SUBMITTED' WHEN m.review_status='APPROVED' THEN 'PENDING' ELSE m.review_status END AS profileReviewStatus,${ratingCount} AS reviewCount,${ratingAvg} AS averageRating,(SELECT CONCAT(DATE_FORMAT(MIN(sl.starts_at),'%Y-%m-%dT%H:%i:%s'),'Z') FROM appointment_slots sl WHERE sl.doctor_id=d.id AND d.consultation_fee_paise=0 AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP() AND NOT EXISTS(SELECT 1 FROM demo_hospital_service_settings settings WHERE settings.hospital_id=d.organization_id AND settings.appointments_open=FALSE) AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.active_slot=sl.id) AND NOT EXISTS(SELECT 1 FROM demo_provider_leaves x WHERE x.doctor_id=d.id AND x.status='ACTIVE' AND sl.starts_at<DATE_SUB(DATE_ADD(x.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(x.start_date,INTERVAL 330 MINUTE))${dayFilter}) AS nextSlotStartsAt FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties sp ON sp.id=d.specialty_id LEFT JOIN demo_provider_training_profiles m ON m.doctor_id=d.id WHERE ${conditions.join(" AND ")} ORDER BY nextSlotStartsAt IS NULL,nextSlotStartsAt,d.id LIMIT 50`;
  const data = await rows<Match>(pool, query, [
    ...(q.date ? [q.date] : []),
    ...params,
  ]);
  let list = data;
  if (q.date) list = list.filter((x) => x.nextSlotStartsAt !== null);
  const matches = list.map((x) => ({
    ...x,
    consultationFeePaise: Number(x.consultationFeePaise),
    consultationTypes: jsonArray(x.consultationTypes),
    languages: jsonArray(x.languages),
    accessibility: jsonArray(x.accessibility),
    qualifications: jsonArray(x.qualifications),
    reviewCount: Number(x.reviewCount),
    averageRating: x.averageRating === null ? null : Number(x.averageRating),
    reasons: [
      ...(q.consultationType
        ? ["Exact selected training consultation type matches"]
        : []),
      ...(q.maxFeePaise !== undefined
        ? ["Within selected illustrative fee ceiling"]
        : []),
      ...(q.language ? ["Exact selected recorded language matches"] : []),
      ...(q.accessibility
        ? ["Exact selected fictional accessibility marker matches"]
        : []),
      ...(q.qualification
        ? ["Exact selected fictional qualification marker matches"]
        : []),
      ...(q.reviewedProfile
        ? ["Independent synthetic profile review approved; not licensure"]
        : []),
      ...(q.minRating !== undefined
        ? ["Meets selected moderated fictional feedback average"]
        : []),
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
      consultationType: q.consultationType ?? null,
      maxFeePaise: q.maxFeePaise ?? null,
      language: q.language ?? null,
      accessibility: q.accessibility ?? null,
      qualification: q.qualification ?? null,
      reviewedProfile: Boolean(q.reviewedProfile),
      minRating: q.minRating ?? null,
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
