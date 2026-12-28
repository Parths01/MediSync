// Actual redacted synthetic counts and current local system observations. No
// clinical values, individual identities, financial settlement or revenue.
import { rows, type Sql } from "../db/database.js";
import { queryObservationSnapshot } from "../db/query-observation.js";
import { fail } from "../http/errors.js";
import { readLocalControls } from "../jobs/demo-local-job-controls.js";
import type { ReportRows } from "./report-exports.js";
type Range = { from: string; to: string };
const day = 86400000;
const range = (c: string) =>
  c +
  ">=DATE_SUB(?,INTERVAL 330 MINUTE) AND " +
  c +
  "<DATE_SUB(DATE_ADD(?,INTERVAL 1 DAY),INTERVAL 330 MINUTE)";
const safe = (n: unknown) => {
  const x = Number(n);
  if (!Number.isSafeInteger(x) || x < 0)
    fail(503, "Synthetic aggregate unavailable");
  return x;
};
const patient = " JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE";
const appointmentSource =
  "appointments a" +
  patient +
  " JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.role='doctor'";
async function daily(
  tx: Sql,
  r: Range,
  source: string,
  filter: string,
  column = "a.created_at",
) {
  const result = await rows<{ date: string; n: number }>(
    tx,
    `SELECT DATE_FORMAT(DATE_ADD(${column},INTERVAL 330 MINUTE),'%Y-%m-%d') AS date,COUNT(*) AS n FROM ${source} WHERE ${filter} AND ${range(column)} GROUP BY date ORDER BY date`,
    [r.from, r.to],
  );
  return new Map(result.map((d) => [d.date, safe(d.n)]));
}
const statuses = ["PENDING", "SUCCEEDED", "DECLINED", "REFUNDED"] as const;
export async function reportAdditions(tx: Sql, r: Range) {
  const accounts = await daily(tx, r, "users a", "a.is_demo=TRUE");
  const organizations = await daily(tx, r, "organizations a", "a.is_demo=TRUE");
  const appointments = await daily(tx, r, appointmentSource, "TRUE");
  const invoices = await daily(
    tx,
    r,
    "demo_training_invoices a" + patient,
    "TRUE",
  );
  const growth = [];
  for (let d = Date.parse(r.from); d <= Date.parse(r.to); d += day) {
    const date = new Date(d).toISOString().slice(0, 10);
    growth.push({
      date,
      accountsCreated: accounts.get(date) ?? 0,
      organizationsCreated: organizations.get(date) ?? 0,
      appointmentsCreated: appointments.get(date) ?? 0,
      invoiceExercisesCreated: invoices.get(date) ?? 0,
    });
  }
  const states = await rows<{ status: string; n: number; paise: number }>(
    tx,
    `SELECT a.status,COUNT(*) AS n,COALESCE(SUM(a.total_paise),0) AS paise FROM demo_training_invoices a${patient} WHERE ${range("a.created_at")} GROUP BY a.status`,
    [r.from, r.to],
  );
  if (
    states.some(
      (x) => !statuses.includes(x.status as (typeof statuses)[number]),
    )
  )
    fail(503, "Synthetic invoice category unavailable");
  const invoiceStates = statuses.map((status) => {
    const x = states.find((s) => s.status === status);
    return {
      status,
      count: safe(x?.n ?? 0),
      illustrativePaise: safe(x?.paise ?? 0),
    };
  });
  const [s] = await rows<Record<string, number>>(
    tx,
    `SELECT COALESCE(SUM(a.status='SIMULATED_SUCCESS'),0) AS successCount,COALESCE(SUM(a.status='SIMULATED_DECLINED'),0) AS declinedCount,COALESCE(SUM(IF(a.status='SIMULATED_SUCCESS',a.amount_paise,0)),0) AS simulatedSuccessPaise,COALESCE(SUM(IF(a.status='SIMULATED_DECLINED',a.amount_paise,0)),0) AS simulatedDeclinedPaise,COALESCE(SUM(i.id IS NOT NULL),0) AS linkedToInvoiceCount FROM demo_payment_simulations a${patient} LEFT JOIN demo_training_invoices i ON i.payment_simulation_id=a.id AND i.patient_id=a.patient_id WHERE ${range("a.created_at")}`,
    [r.from, r.to],
  );
  if (!s) fail(503, "Synthetic payment aggregate unavailable");
  const paymentTraining = {
    invoiceStates,
    paymentScenarios: {
      successCount: safe(s.successCount),
      declinedCount: safe(s.declinedCount),
      simulatedSuccessPaise: safe(s.simulatedSuccessPaise),
      simulatedDeclinedPaise: safe(s.simulatedDeclinedPaise),
      linkedToInvoiceCount: safe(s.linkedToInvoiceCount),
    },
    notice:
      "Fictional exercise amounts only, not actual revenue, charges or refunds. Invoice and simulator cohorts overlap; never add them together.",
  };
  const controls = await readLocalControls(tx);
  const [m] = await rows<{ n: number; checkedAt: string }>(
    tx,
    "SELECT COUNT(*) AS n,CONCAT(DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%dT%H:%i:%s'),'Z') AS checkedAt FROM schema_migrations",
  );
  if (!m) fail(503, "Local data health unavailable");
  const [latestRun] = await rows<{
    job: string;
    status: string;
    finishedAt: string | null;
  }>(
    tx,
    "SELECT job,status,CONCAT(DATE_FORMAT(finished_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS finishedAt FROM demo_local_job_runs ORDER BY id DESC LIMIT 1",
  );
  const systemHealth = {
    database: "REACHABLE",
    checkedAt: m.checkedAt,
    localMode: "DEMO_ONLY",
    migrationCount: safe(m.n),
    queryObservation: queryObservationSnapshot(),
    maintenancePaused: controls.maintenancePaused,
    reminderChecksEnabled: controls.reminderChecksEnabled,
    articlePublicationEnabled: controls.articlePublicationEnabled,
    latestRun: latestRun ?? null,
  };
  return { growth, paymentTraining, systemHealth };
}
export function additionRows(
  data: Awaited<ReturnType<typeof reportAdditions>>,
): ReportRows {
  const out: ReportRows = [];
  for (const p of data.growth) {
    out.push(
      ["growth " + p.date, "accountsCreated", p.accountsCreated],
      ["growth " + p.date, "organizationsCreated", p.organizationsCreated],
      ["growth " + p.date, "appointmentsCreated", p.appointmentsCreated],
      [
        "growth " + p.date,
        "invoiceExercisesCreated",
        p.invoiceExercisesCreated,
      ],
    );
  }
  out.push([
    "paymentTraining",
    "fictional nonadditive cohorts",
    "No real revenue",
  ]);
  for (const s of data.paymentTraining.invoiceStates)
    out.push(
      ["invoiceState", s.status + " count", s.count],
      ["invoiceState", s.status + " illustrative paise", s.illustrativePaise],
    );
  for (const [k, v] of Object.entries(data.paymentTraining.paymentScenarios))
    out.push(["paymentScenarios", k, v]);
  const h = data.systemHealth;
  out.push(
    ["systemHealth", "database", h.database],
    ["systemHealth", "checkedAt", h.checkedAt],
    ["systemHealth", "localMode", h.localMode],
    ["systemHealth", "migrationCount", h.migrationCount],
    ["systemHealth", "maintenancePaused", String(h.maintenancePaused)],
    ["systemHealth", "reminderChecksEnabled", String(h.reminderChecksEnabled)],
    [
      "systemHealth",
      "articlePublicationEnabled",
      String(h.articlePublicationEnabled),
    ],
    ["systemHealth", "latestJob", h.latestRun?.job ?? null],
    ["systemHealth", "latestJobStatus", h.latestRun?.status ?? null],
    ["systemHealth", "latestJobFinishedAt", h.latestRun?.finishedAt ?? null],
  );
  for (const [k, v] of Object.entries(h.queryObservation))
    out.push(["queryObservation", k, v]);
  return out;
}
