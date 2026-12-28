import { Router } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { current, requireAuth } from "./auth.js";
import { rows, transaction } from "./database.js";
import { fail, send } from "./errors.js";
import { date } from "./validation.js";
const domains = {
  appointments: {
    source:
      "SELECT a.id,du.display_name AS title,a.status,sl.starts_at AS observed_at FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE WHERE a.patient_id=?",
    statuses: [
      "PENDING",
      "CONFIRMED",
      "CHECKED_IN",
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
      "NO_SHOW",
    ],
  },
  records: {
    source:
      "SELECT id,title,category AS status,created_at AS observed_at FROM medical_records WHERE patient_id=?",
    statuses: [
      "patient_note",
      "consultation",
      "laboratory",
      "imaging",
      "vaccination",
      "allergy",
      "other",
    ],
  },
  notifications: {
    source:
      "SELECT id,title,CASE WHEN read_at IS NULL THEN 'UNREAD' ELSE 'READ' END AS status,created_at AS observed_at FROM notification_events WHERE user_id=?",
    statuses: ["READ", "UNREAD"],
  },
  reminders: {
    source:
      "SELECT id,medicine_name AS title,CASE WHEN enabled THEN 'ENABLED' ELSE 'DISABLED' END AS status,created_at AS observed_at FROM medication_reminders WHERE patient_id=?",
    statuses: ["ENABLED", "DISABLED"],
  },
  support: {
    source:
      "SELECT id,subject AS title,status,created_at AS observed_at FROM support_tickets WHERE user_id=?",
    statuses: ["OPEN", "IN_PROGRESS", "RESOLVED"],
  },
  invoices: {
    source:
      "SELECT id,reference AS title,status,created_at AS observed_at FROM demo_training_invoices WHERE patient_id=?",
    statuses: ["PENDING", "SUCCEEDED", "DECLINED", "REFUNDED"],
  },
  pharmacy: {
    source:
      "SELECT id,'Fictional pharmacy request' AS title,status,created_at AS observed_at FROM pharmacy_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  laboratory: {
    source:
      "SELECT id,'Fictional laboratory request' AS title,status,created_at AS observed_at FROM lab_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  insurance: {
    source:
      "SELECT id,'Fictional insurance request' AS title,status,created_at AS observed_at FROM insurance_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  intake: {
    source:
      "SELECT id,'Fictional intake request' AS title,status,created_at AS observed_at FROM hospital_intake_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "RESERVED", "DECLINED", "CANCELLED", "RELEASED"],
  },
  vaccinations: {
    source:
      "SELECT id,'Fictional vaccination plan' AS title,status,created_at AS observed_at FROM demo_vaccination_plans WHERE patient_id=?",
    statuses: ["PLANNED", "RECORDED", "CANCELLED"],
  },
  policies: {
    source:
      "SELECT p.id,'Fictional policy tracking' AS title,p.status,p.created_at AS observed_at FROM demo_insurance_policies p JOIN organizations o ON o.id=p.insurer_id AND o.type='insurer' AND o.is_demo=TRUE WHERE p.patient_id=?",
    statuses: ["TRACKING", "ARCHIVED"],
  },
  claims: {
    source:
      "SELECT c.id,'Fictional claim exercise' AS title,c.status,c.created_at AS observed_at FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id JOIN organizations o ON o.id=p.insurer_id AND o.type='insurer' AND o.is_demo=TRUE WHERE p.patient_id=?",
    statuses: ["REQUESTED", "REVIEWED", "NEEDS_INFORMATION", "CANCELLED"],
  },
  journey: {
    source:
      "SELECT id,'Fictional hospital journey' AS title,status,created_at AS observed_at FROM demo_hospital_journeys WHERE patient_id=?",
    statuses: [
      "REQUESTED",
      "ACCEPTED",
      "CHECKED_IN",
      "OPD_COMPLETED",
      "ADMISSION_PROPOSED",
      "ADMISSION_CONFIRMED",
      "ADMITTED",
      "DISCHARGED",
      "DECLINED",
      "CANCELLED",
    ],
  },
} as const;
const query = z
  .object({
    kind: z.enum([
      "appointments",
      "records",
      "notifications",
      "reminders",
      "support",
      "invoices",
      "pharmacy",
      "laboratory",
      "insurance",
      "intake",
      "journey",
      "vaccinations",
      "policies",
      "claims",
    ]),
    q: z.string().trim().min(1).max(100).optional(),
    status: z.string().min(1).max(32).default("all"),
    sort: z.enum(["recent", "oldest", "title"]).default("recent"),
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    from: date.optional(),
    to: date.optional(),
  })
  .strict()
  .refine(
    (x) => (x.from === undefined) === (x.to === undefined),
    "Choose both date bounds or neither",
  )
  .refine(
    (x) =>
      !x.from ||
      !x.to ||
      (x.from <= x.to &&
        Date.parse(x.to) - Date.parse(x.from) <= 366 * 86400000),
    "Choose an inclusive range of at most 367 days",
  );
export const demoOwnerLists = Router();
demoOwnerLists.use(requireAuth);
demoOwnerLists.get("/", async (req, res) => {
  const u = current(req, "patient");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Private synthetic patient lists only");
  const b = query.parse(req.query),
    d = domains[b.kind];
  if (
    b.status !== "all" &&
    !(d.statuses as readonly string[]).includes(b.status)
  )
    fail(400, "Status not valid for selected list");
  const result = await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
          [u.id],
        )
      ).length
    )
      fail(403, "Private synthetic patient unavailable");
    const terms: string[] = [],
      params: unknown[] = [u.id];
    if (b.status !== "all") {
      terms.push("x.status=?");
      params.push(b.status);
    }
    if (b.q) {
      terms.push("x.title LIKE ? ESCAPE '!'");
      params.push("%" + b.q.replace(/[!%_]/g, (m) => "!" + m) + "%");
    }
    if (b.from && b.to) {
      terms.push(
        "x.observed_at>=DATE_SUB(CONCAT(?,' 00:00:00'),INTERVAL 330 MINUTE) AND x.observed_at<DATE_SUB(DATE_ADD(CONCAT(?,' 00:00:00'),INTERVAL 1 DAY),INTERVAL 330 MINUTE)",
      );
      params.push(b.from, b.to);
    }
    const sql =
      " FROM (" +
      d.source +
      ") x" +
      (terms.length ? " WHERE " + terms.join(" AND ") : "");
    const [total] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n" + sql,
      params,
    );
    const order =
      b.sort === "title"
        ? "x.title,x.id"
        : b.sort === "oldest"
          ? "x.observed_at ASC,x.id ASC"
          : "x.observed_at DESC,x.id DESC";
    const items = await rows(
      tx,
      "SELECT x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observed_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt" +
        sql +
        " ORDER BY " +
        order +
        " LIMIT ? OFFSET ?",
      [...params, b.limit, (b.page - 1) * b.limit],
    );
    const n = Number(total?.n ?? 0);
    return {
      kind: b.kind,
      items,
      meta: {
        page: b.page,
        limit: b.limit,
        total: n,
        hasMore: b.page * b.limit < n,
      },
      statuses: ["all", ...d.statuses],
      notice:
        "Own fictional metadata only. No message body, clinical content, attachment data or actual charge.",
    };
  });
  send(res, result);
});
