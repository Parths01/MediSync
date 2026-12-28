import { Router } from "express";
import { z } from "zod";
import { current, requireAuth, roles, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date } from "../http/validation.js";
import {
  reportAdditions,
  additionRows,
} from "./demo-admin-report-additions.js";
import {
  reportCsv,
  reportPdf,
  reportXlsx,
  type ReportRows,
} from "./report-exports.js";

export const adminReports = Router(),
  supportWorkflowAnalytics = Router();
adminReports.use(requireAuth);
supportWorkflowAnalytics.use(requireAuth);
const query = z.object({ from: date, to: date }).strict();
const downloadQuery = query
  .extend({ format: z.enum(["csv", "pdf", "xlsx"]) })
  .strict();
type Range = z.infer<typeof query>;
const fixedRange = (r: Range) => {
  if (
    r.from < "1000-01-01" ||
    r.to > "9998-12-30" ||
    r.to < r.from ||
    Date.parse(r.to) - Date.parse(r.from) > 30 * 86400000
  )
    fail(400, "Choose an inclusive IST range of at most 31 days");
  return r;
};
const metadata = (r: Range) => ({
  from: r.from,
  to: r.to,
  timezone: "Asia/Kolkata",
  basis: "createdAt_currentStatus",
});
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic aggregate reports only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Account inactive");
}
const whereRange = (column: string) =>
  column +
  ">=DATE_SUB(?,INTERVAL 330 MINUTE) AND " +
  column +
  "<DATE_SUB(DATE_ADD(?,INTERVAL 1 DAY),INTERVAL 330 MINUTE)";
const apptStatuses = [
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
];
const requestStatuses = ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"];
const organizationTypes = [
  "hospital",
  "pharmacy",
  "laboratory",
  "ambulance",
  "insurer",
];
type DomainSpec = {
  domain: string;
  source: string;
  filter: string;
  created: string;
  bucket: string;
  statuses: string[];
};
const patient = (expr: string) =>
  " JOIN users owner ON owner.id=" +
  expr +
  " AND owner.is_demo=TRUE AND owner.is_active=TRUE AND owner.role='patient'";
const provider = (expr: string) =>
  " JOIN doctors d ON d.id=" +
  expr +
  " AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor'";
const organization = (expr: string, kind: string) =>
  " JOIN organizations o ON o.id=" +
  expr +
  " AND o.is_demo=TRUE AND o.type='" +
  kind +
  "'";
const apptSource =
  "appointments a" +
  patient("a.patient_id") +
  " JOIN appointment_slots sl ON sl.id=a.slot_id" +
  provider("sl.doctor_id");
const domains: DomainSpec[] = [
  {
    domain: "accounts",
    source: "users a",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "CONCAT(a.role,':',IF(a.is_active,'ACTIVE','INACTIVE'))",
    statuses: roles.flatMap((role) => [role + ":ACTIVE", role + ":INACTIVE"]),
  },
  {
    domain: "organizations",
    source: "organizations a",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "CONCAT(a.type,':',IF(a.verified,'VERIFIED','UNVERIFIED'))",
    statuses: organizationTypes.flatMap((type) => [
      type + ":VERIFIED",
      type + ":UNVERIFIED",
    ]),
  },
  // Doctor profiles have no creation date; this explicitly counts their linked
  // provider account creation cohort, not a fabricated date for profile creation.
  {
    domain: "doctorAccounts",
    source:
      "doctors a JOIN users du ON du.id=a.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor'",
    filter: "a.is_demo=TRUE",
    created: "du.created_at",
    bucket: "IF(a.verified,'VERIFIED','UNVERIFIED')",
    statuses: ["VERIFIED", "UNVERIFIED"],
  },
  {
    domain: "appointments",
    source: apptSource,
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: apptStatuses,
  },
  {
    domain: "waitlist",
    source:
      "demo_appointment_waitlist a" +
      patient("a.patient_id") +
      provider("a.doctor_id"),
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["WAITING", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  {
    domain: "appointmentQueue",
    source:
      "demo_appointment_queue a JOIN appointments ap ON ap.id=a.appointment_id" +
      patient("ap.patient_id") +
      " JOIN appointment_slots sl ON sl.id=ap.slot_id" +
      provider("sl.doctor_id"),
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["WAITING", "CALLED", "COMPLETED", "CANCELLED"],
  },
  {
    domain: "hospitalIntake",
    source:
      "hospital_intake_requests a" +
      patient("a.patient_id") +
      organization("a.hospital_id", "hospital") +
      " JOIN hospital_beds b ON b.id=a.bed_id AND b.is_demo=TRUE JOIN hospital_wards w ON w.id=b.ward_id AND w.is_demo=TRUE AND w.hospital_id=o.id",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["REQUESTED", "RESERVED", "DECLINED", "CANCELLED", "RELEASED"],
  },
  {
    domain: "labRequests",
    source:
      "lab_requests a" +
      patient("a.patient_id") +
      organization("a.lab_id", "laboratory") +
      " JOIN lab_tests l ON l.id=a.test_id AND l.is_demo=TRUE",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: requestStatuses,
  },
  {
    domain: "pharmacyRequests",
    source:
      "pharmacy_requests a" +
      patient("a.patient_id") +
      organization("a.pharmacy_id", "pharmacy") +
      " JOIN medicines m ON m.id=a.medicine_id AND m.is_demo=TRUE",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: requestStatuses,
  },
  {
    domain: "insuranceRequests",
    source:
      "insurance_requests a" +
      patient("a.patient_id") +
      " LEFT JOIN organizations o ON o.id=a.insurer_id AND o.type='insurer' AND o.is_demo=TRUE",
    filter: "a.is_demo=TRUE AND (a.insurer_id IS NULL OR o.id IS NOT NULL)",
    created: "a.created_at",
    bucket: "a.status",
    statuses: requestStatuses,
  },
  {
    domain: "organizationApplications",
    source:
      "organization_applications a JOIN users u ON u.id=a.applicant_id AND u.is_demo=TRUE AND u.is_active=TRUE",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: requestStatuses,
  },
  {
    domain: "paymentExercises",
    source: "demo_payment_simulations a" + patient("a.patient_id"),
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["SIMULATED_SUCCESS", "SIMULATED_DECLINED"],
  },
  {
    domain: "emergencyExercises",
    source:
      "demo_emergency_exercises a" +
      patient("a.patient_id") +
      organization("a.organization_id", "ambulance"),
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["RECORDED", "REVIEWED", "CANCELLED"],
  },
  {
    domain: "helpArticles",
    source:
      "demo_help_articles a JOIN users u ON u.id=a.author_id AND u.is_demo=TRUE AND u.is_active=TRUE",
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["DRAFT", "PUBLISHED", "ARCHIVED"],
  },
  {
    domain: "reviews",
    source:
      "demo_appointment_reviews a JOIN appointments ap ON ap.id=a.appointment_id AND ap.patient_id=a.patient_id" +
      patient("a.patient_id") +
      " JOIN appointment_slots sl ON sl.id=ap.slot_id AND sl.doctor_id=a.doctor_id" +
      provider("a.doctor_id"),
    filter: "a.is_demo=TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["PENDING", "PUBLISHED", "REJECTED", "WITHDRAWN"],
  },
  {
    domain: "healthMeasurements",
    source: "health_measurements a" + patient("a.patient_id"),
    filter: "TRUE",
    created: "a.created_at",
    bucket: "'RECORDED'",
    statuses: ["RECORDED"],
  },
  {
    domain: "medicationReminders",
    source: "medication_reminders a" + patient("a.patient_id"),
    filter: "TRUE",
    created: "a.created_at",
    bucket: "IF(a.enabled,'ENABLED','DISABLED')",
    statuses: ["ENABLED", "DISABLED"],
  },
  {
    domain: "patientRecords",
    source:
      "medical_records a" +
      patient("a.patient_id") +
      " JOIN users author ON author.id=a.created_by AND author.is_demo=TRUE AND author.is_active=TRUE",
    filter: "TRUE",
    created: "a.created_at",
    bucket: "'RECORDED'",
    statuses: ["RECORDED"],
  },
  {
    domain: "notifications",
    source:
      "notification_events a JOIN users u ON u.id=a.user_id AND u.is_demo=TRUE AND u.is_active=TRUE",
    filter: "TRUE",
    created: "a.created_at",
    bucket: "IF(a.read_at IS NULL,'UNREAD','READ')",
    statuses: ["UNREAD", "READ"],
  },
  {
    domain: "dataImports",
    source: "demo_dataset_imports a",
    filter: "TRUE",
    created: "a.created_at",
    bucket: "'IMPORTED'",
    statuses: ["IMPORTED"],
  },
  {
    domain: "pharmacyStockMovements",
    source:
      "demo_pharmacy_stock_movements a JOIN demo_pharmacy_batches b ON b.id=a.batch_id" +
      organization("b.pharmacy_id", "pharmacy") +
      " JOIN medicines m ON m.id=b.medicine_id AND m.is_demo=TRUE JOIN users u ON u.id=a.actor_id AND u.is_demo=TRUE AND u.is_active=TRUE",
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.action",
    statuses: ["ADD", "REMOVE"],
  },
  {
    domain: "labSampleEvents",
    source:
      "demo_lab_sample_events a JOIN demo_lab_samples s ON s.request_id=a.request_id JOIN lab_requests lr ON lr.id=s.request_id AND lr.is_demo=TRUE" +
      patient("lr.patient_id") +
      organization("lr.lab_id", "laboratory") +
      " JOIN lab_tests l ON l.id=lr.test_id AND l.is_demo=TRUE JOIN users u ON u.id=a.actor_id AND u.is_demo=TRUE AND u.is_active=TRUE",
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.stage",
    statuses: [
      "REGISTERED",
      "RECEIVED",
      "PROCESSING",
      "COMPLETED",
      "CANCELLED",
    ],
  },
  {
    domain: "hospitalShifts",
    source:
      "demo_hospital_shifts a" +
      organization("a.hospital_id", "hospital") +
      " JOIN users u ON u.id=a.staff_id AND u.is_demo=TRUE AND u.is_active=TRUE JOIN organization_members m ON m.organization_id=a.hospital_id AND m.user_id=a.staff_id",
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["ACTIVE", "CANCELLED"],
  },
  {
    domain: "hospitalEquipment",
    source:
      "demo_hospital_equipment a" + organization("a.hospital_id", "hospital"),
    filter: "TRUE",
    created: "a.created_at",
    bucket: "a.status",
    statuses: ["AVAILABLE", "MAINTENANCE", "RETIRED"],
  },
];
function count(n: unknown) {
  const v = Number(n);
  if (!Number.isSafeInteger(v) || v < 0) fail(503, "Aggregate unavailable");
  return v;
}
function duration(n: unknown) {
  if (n === null || n === undefined) return null;
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER)
    fail(503, "Aggregate unavailable");
  return Math.round(v);
}
async function support(tx: Sql, u: User, r: Range) {
  const validDuration =
    "t.status='RESOLVED' AND rr.resolved_at IS NOT NULL AND rr.resolved_at>=t.created_at";
  const [s] = await rows<Record<string, number | string | null>>(
    tx,
    `SELECT
 COUNT(*) AS total,
 COALESCE(SUM(t.status='OPEN'),0) AS \x60open\x60,
 COALESCE(SUM(t.status='IN_PROGRESS'),0) AS inProgress,
 COALESCE(SUM(t.status='RESOLVED'),0) AS resolved,
 COALESCE(SUM(op.assigned_worker_id IS NOT NULL),0) AS assigned,
 COALESCE(SUM(op.assigned_worker_id IS NULL),0) AS unassigned,
 COALESCE(SUM(op.escalation IS NOT NULL),0) AS escalated,
 COALESCE(SUM(COALESCE(op.priority,'NORMAL')='LOW'),0) AS lowCount,
 COALESCE(SUM(COALESCE(op.priority,'NORMAL')='NORMAL'),0) AS normalCount,
 COALESCE(SUM(COALESCE(op.priority,'NORMAL')='HIGH'),0) AS highCount,
 COALESCE(SUM(${validDuration}),0) AS resolvedWithTimestamp,
 AVG(CASE WHEN ${validDuration} THEN TIMESTAMPDIFF(SECOND,t.created_at,rr.resolved_at) END) AS averageResolutionSeconds,
 MIN(CASE WHEN ${validDuration} THEN TIMESTAMPDIFF(SECOND,t.created_at,rr.resolved_at) END) AS minResolutionSeconds,
 MAX(CASE WHEN ${validDuration} THEN TIMESTAMPDIFF(SECOND,t.created_at,rr.resolved_at) END) AS maxResolutionSeconds
 FROM support_tickets t JOIN support_demo_scope sc ON sc.ticket_id=t.id AND sc.is_demo=TRUE JOIN users owner ON owner.id=t.user_id AND owner.is_demo=TRUE AND owner.is_active=TRUE LEFT JOIN demo_support_ticket_operations op ON op.ticket_id=t.id LEFT JOIN demo_support_ticket_resolutions rr ON rr.ticket_id=t.id
 WHERE ${whereRange("t.created_at")}${u.role === "support_executive" ? " AND t.user_id<>? AND (op.assigned_worker_id IS NULL OR op.assigned_worker_id=?)" : ""}`,
    u.role === "support_executive"
      ? [r.from, r.to, u.id, u.id]
      : [r.from, r.to],
  );
  if (!s) fail(503, "Aggregate unavailable");
  return {
    ...metadata(r),
    total: count(s.total),
    open: count(s.open),
    inProgress: count(s.inProgress),
    resolved: count(s.resolved),
    assigned: count(s.assigned),
    unassigned: count(s.unassigned),
    escalated: count(s.escalated),
    byPriority: [
      { priority: "LOW", count: count(s.lowCount) },
      { priority: "NORMAL", count: count(s.normalCount) },
      { priority: "HIGH", count: count(s.highCount) },
    ],
    resolvedWithTimestamp: count(s.resolvedWithTimestamp),
    resolvedWithoutTimestamp:
      count(s.resolved) - count(s.resolvedWithTimestamp),
    averageResolutionSeconds: duration(s.averageResolutionSeconds),
    minResolutionSeconds: duration(s.minResolutionSeconds),
    maxResolutionSeconds: duration(s.maxResolutionSeconds),
  };
}
async function report(tx: Sql, u: User, r: Range) {
  await active(tx, u);
  const data = [];
  for (const d of domains) {
    const result = await rows<{ bucket: string; n: number }>(
      tx,
      `SELECT ${d.bucket} AS bucket,COUNT(*) AS n FROM ${d.source} WHERE ${d.filter} AND ${whereRange(d.created)} GROUP BY bucket`,
      [r.from, r.to],
    );
    if (result.some((x) => !d.statuses.includes(x.bucket)))
      fail(503, "Aggregate category unavailable");
    const by = new Map(result.map((x) => [x.bucket, count(x.n)]));
    const breakdown = d.statuses.map((status) => ({
      status,
      count: by.get(status) ?? 0,
    }));
    data.push({
      domain: d.domain,
      total: breakdown.reduce((n, x) => n + x.count, 0),
      breakdown,
    });
  }
  const s = await support(tx, u, r);
  data.push({
    domain: "sharedSupport",
    total: s.total,
    breakdown: [
      { status: "OPEN", count: s.open },
      { status: "IN_PROGRESS", count: s.inProgress },
      { status: "RESOLVED", count: s.resolved },
    ],
  });
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','demo_admin_report','0')",
    [u.id],
  );
  return {
    ...metadata(r),
    domains: data,
    support: s,
    ...(await reportAdditions(tx, r)),
  };
}
type Report = Awaited<ReturnType<typeof report>>;
function tabular(data: Report): ReportRows {
  const output: ReportRows = [
    ["domain", "status_or_metric", "count_or_value"],
    ["range", "from", data.from],
    ["range", "to", data.to],
    ["range", "timezone", data.timezone],
    ["range", "basis", data.basis],
    ["scope", "syntheticOnly", "Yes"],
  ];
  for (const d of data.domains) {
    output.push([d.domain, "TOTAL", d.total]);
    for (const b of d.breakdown) output.push([d.domain, b.status, b.count]);
  }
  for (const [key, value] of Object.entries(data.support)) {
    if (key === "byPriority") {
      for (const p of data.support.byPriority)
        output.push(["supportAnalytics", "priority:" + p.priority, p.count]);
    } else if (typeof value === "number" || value === null)
      output.push(["supportAnalytics", key, value]);
  }
  return [...output, ...additionRows(data)];
}
adminReports.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const r = fixedRange(query.parse(req.query));
  send(res, await transaction((tx) => report(tx, u, r)));
});
adminReports.get("/download", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const q = downloadQuery.parse(req.query),
    r = fixedRange({ from: q.from, to: q.to });
  const data = tabular(await transaction((tx) => report(tx, u, r)));
  const formats = {
    csv: { mime: "text/csv; charset=utf-8", generate: reportCsv },
    pdf: { mime: "application/pdf", generate: reportPdf },
    xlsx: {
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      generate: reportXlsx,
    },
  } as const;
  const selected = formats[q.format],
    content = await selected.generate(data);
  res.set({
    "Content-Type": selected.mime,
    "Content-Disposition":
      "attachment; filename=medisync-synthetic-aggregate." + q.format,
    "Cache-Control": "no-store",
  });
  res.send(content);
});
supportWorkflowAnalytics.get("/analytics", async (req, res) => {
  const u = current(req, "support_executive");
  demo(u);
  const r = fixedRange(query.parse(req.query));
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const analytics = await support(tx, u, r);
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','demo_support_analytics','0')",
      [u.id],
    );
    return analytics;
  });
  send(res, data);
});
