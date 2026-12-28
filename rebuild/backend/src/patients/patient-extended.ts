import { Router } from "express";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { rows, execute, transaction, pool, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id, date, unitFor, metricBounds } from "../http/validation.js";
const DAY = 86400000,
  IST = 19800000;
const metric = z.enum(
  Object.keys(unitFor) as [keyof typeof unitFor, ...(keyof typeof unitFor)[]],
);
const isoSql = (n: number) =>
  new Date(n).toISOString().slice(0, 19).replace("T", " ");
export const todayIST = (now = Date.now()) =>
  new Date(now + IST).toISOString().slice(0, 10);
export function rangeIST(
  from: string,
  to: string,
  maxDays: number,
  now = Date.now(),
  future = false,
) {
  const start = Date.parse(from + "T00:00:00+05:30"),
    last = Date.parse(to + "T00:00:00+05:30");
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(last) ||
    last < start ||
    (last - start) / DAY + 1 > maxDays ||
    (!future && to > todayIST(now))
  )
    fail(400, "Invalid or oversized IST date range");
  return {
    start: isoSql(start),
    end: isoSql(last + DAY),
    days: (last - start) / DAY + 1,
    startMs: start,
    lastMs: last,
  };
}
const demoPatient = (req: AuthRequest) => {
  const u = current(req, "patient");
  if (!config.ENABLE_DEMO_DATA || !u.isDemo || config.NODE_ENV === "production")
    fail(403, "Synthetic demo patient required");
  return u;
};
async function lockPatient(tx: Sql, uid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length
  )
    fail(403, "Synthetic demo patient unavailable");
}
const goalInput = z
  .object({
    metric,
    target: z.number().finite(),
    unit: z.string(),
    direction: z.enum(["at_least", "at_most", "track_only"]),
    startDate: date,
    endDate: date,
  })
  .strict();
function validGoal(b: z.infer<typeof goalInput>) {
  const [min, max] = metricBounds[b.metric];
  if (b.unit !== unitFor[b.metric] || b.target < min || b.target > max)
    fail(400, "Check the self-entered target and matching unit");
  const range = rangeIST(b.startDate, b.endDate, 366, Date.now(), true);
  if (
    range.startMs < Date.now() - 367 * DAY ||
    range.lastMs > Date.now() + 366 * DAY
  )
    fail(400, "Goal dates must be within one year");
  return b;
}
async function goalConflict(
  tx: Sql,
  uid: number,
  b: z.infer<typeof goalInput>,
  except?: number,
) {
  if (
    (
      await rows(
        tx,
        "SELECT id FROM demo_health_goals WHERE patient_id=? AND status='ACTIVE' AND metric=? AND start_date<=? AND end_date>=? AND (? IS NULL OR id<>?) FOR UPDATE",
        [uid, b.metric, b.endDate, b.startDate, except ?? null, except ?? null],
      )
    ).length
  )
    fail(409, "An active goal for this metric overlaps these dates");
}
const healthProj =
  "g.id,g.metric,g.target,g.unit,g.direction,DATE_FORMAT(g.start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(g.end_date,'%Y-%m-%d') AS endDate,g.status,m.value AS latestValue,CONCAT(DATE_FORMAT(m.measured_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS latestMeasuredAt";
export const healthExtended = Router();

healthExtended.get("/goals", requireAuth, async (req, res) => {
  const u = demoPatient(req);
  const result = await rows<{
    target: string;
    latestValue: string | null;
    direction: string;
    [key: string]: unknown;
  }>(
    pool,
    `SELECT ${healthProj} FROM demo_health_goals g LEFT JOIN health_measurements m ON m.id=(SELECT h.id FROM health_measurements h WHERE h.patient_id=g.patient_id AND h.metric=g.metric AND h.unit=g.unit AND h.source='patient_entered' AND DATE(DATE_ADD(h.measured_at,INTERVAL 330 MINUTE)) BETWEEN g.start_date AND g.end_date AND h.measured_at<=UTC_TIMESTAMP() ORDER BY h.measured_at DESC,h.id DESC LIMIT 1) WHERE g.patient_id=? ORDER BY FIELD(g.status,'ACTIVE','ARCHIVED'),g.created_at DESC LIMIT 100`,
    [u.id],
  );
  send(
    res,
    result.map((x) => {
      const latest = x.latestValue == null ? null : Number(x.latestValue),
        target = Number(x.target);
      return {
        ...x,
        target,
        latestValue: latest,
        targetMet:
          latest === null || x.direction === "track_only"
            ? null
            : x.direction === "at_least"
              ? latest >= target
              : latest <= target,
      };
    }),
  );
});
healthExtended.post("/goals", requireAuth, async (req, res) => {
  const u = demoPatient(req),
    b = validGoal(goalInput.parse(req.body));
  const newId = await transaction(async (tx) => {
    await lockPatient(tx, u.id);
    const [count] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_health_goals WHERE patient_id=? AND status='ACTIVE'",
      [u.id],
    );
    if (Number(count?.n) >= 20) fail(409, "Archive a goal before adding more");
    await goalConflict(tx, u.id, b);
    return (
      await execute(
        tx,
        "INSERT INTO demo_health_goals(patient_id,metric,target,unit,direction,start_date,end_date) VALUES(?,?,?,?,?,?,?)",
        [u.id, b.metric, b.target, b.unit, b.direction, b.startDate, b.endDate],
      )
    ).insertId;
  });
  send(
    res,
    { id: newId },
    "Self-entered tracking goal saved; not medical advice",
    201,
  );
});
healthExtended.patch("/goals/:id", requireAuth, async (req, res) => {
  const u = demoPatient(req),
    key = id.parse(req.params.id),
    body = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("archive") }).strict(),
        goalInput.extend({ action: z.literal("edit") }).strict(),
      ])
      .parse(req.body);
  await transaction(async (tx) => {
    await lockPatient(tx, u.id);
    const [own] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM demo_health_goals WHERE id=? AND patient_id=? FOR UPDATE",
      [key, u.id],
    );
    if (!own) fail(404, "Goal not found");
    if (own.status !== "ACTIVE") fail(409, "Archived goal is read-only");
    if (body.action === "archive")
      await execute(
        tx,
        "UPDATE demo_health_goals SET status='ARCHIVED' WHERE id=?",
        [key],
      );
    else {
      const b = validGoal(body);
      await goalConflict(tx, u.id, b, key);
      await execute(
        tx,
        "UPDATE demo_health_goals SET metric=?,target=?,unit=?,direction=?,start_date=?,end_date=? WHERE id=?",
        [b.metric, b.target, b.unit, b.direction, b.startDate, b.endDate, key],
      );
    }
  });
  send(res, { id: key }, "Goal updated");
});
const reportQuery = z
  .object({ from: date, to: date, metric: metric.optional() })
  .strict();
type Measurement = {
  id: number;
  metric: string;
  value: number | string;
  unit: string;
  measuredAt: string;
};
async function report(req: AuthRequest) {
  const u = demoPatient(req),
    q = reportQuery.parse(req.query),
    r = rangeIST(q.from, q.to, 366);
  const data = await rows<Measurement>(
    pool,
    `SELECT id,metric,value,unit,CONCAT(DATE_FORMAT(measured_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS measuredAt FROM health_measurements WHERE patient_id=? AND source='patient_entered' AND measured_at>=? AND measured_at<? AND measured_at<=UTC_TIMESTAMP()${q.metric ? " AND metric=?" : ""} ORDER BY measured_at DESC,id DESC LIMIT 1001`,
    [u.id, r.start, r.end, ...(q.metric ? [q.metric] : [])],
  );
  if (data.length > 1000)
    fail(
      413,
      "Choose a smaller date range; report is limited to 1000 measurements",
    );
  return {
    from: q.from,
    to: q.to,
    metric: q.metric ?? null,
    timezone: "Asia/Kolkata",
    source: "patient_entered",
    measurements: data.map((x) => ({ ...x, value: Number(x.value) })),
  };
}
healthExtended.get("/report", requireAuth, async (req, res) =>
  send(res, await report(req)),
);
healthExtended.get("/export.csv", requireAuth, async (req, res) => {
  const r = await report(req);
  res.set({
    "Cache-Control": "no-store",
    "Content-Disposition":
      'attachment; filename="medisync-demo-health-measurements.csv"',
    "Content-Type": "text/csv; charset=utf-8",
  });
  res.send(
    [
      "measured_at_utc,metric,value,unit,source",
      ...r.measurements.map((x) =>
        [x.measuredAt, x.metric, x.value, x.unit, "patient_entered"].join(","),
      ),
    ].join("\r\n") + "\r\n",
  );
});
healthExtended.get("/export.pdf", requireAuth, async (req, res) => {
  const r = await report(req),
    doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle("MediSync synthetic measurement report");
  doc.setSubject("Patient-entered demo values, not a clinical report");
  const lines = r.measurements.map(
    (x) => `${x.measuredAt}  |  ${x.metric}  |  ${x.value} ${x.unit}`,
  );
  for (let offset = 0; offset < Math.max(lines.length, 1); offset += 42) {
    const page = doc.addPage([595, 842]);
    page.drawText("MediSync | Synthetic measurement report", {
      x: 42,
      y: 790,
      size: 17,
      font: bold,
      color: rgb(0.05, 0.35, 0.32),
    });
    page.drawText(`IST dates ${r.from} to ${r.to} | Patient-entered values`, {
      x: 42,
      y: 765,
      size: 10,
      font,
    });
    page.drawText("Not a clinical report, diagnosis, or medical advice.", {
      x: 42,
      y: 747,
      size: 10,
      font,
    });
    page.drawText("Time (UTC)   |   Metric   |   Value and unit", {
      x: 42,
      y: 719,
      size: 10,
      font: bold,
    });
    let y = 700;
    for (const line of lines.slice(offset, offset + 42)) {
      page.drawText(line, { x: 42, y, size: 9, font });
      y -= 15;
    }
    if (!lines.length)
      page.drawText("No measurements in the selected date range.", {
        x: 42,
        y: 695,
        size: 11,
        font,
      });
    page.drawText(`Page ${offset / 42 + 1} | Fictional demo data only`, {
      x: 42,
      y: 28,
      size: 9,
      font,
    });
  }
  res.set({
    "Cache-Control": "no-store",
    "Content-Disposition":
      'attachment; filename="medisync-demo-health-measurements.pdf"',
    "Content-Type": "application/pdf",
  });
  res.send(Buffer.from(await doc.save()));
});
export const remindersExtended = Router();

const timeRange = z.object({ from: date, to: date }).strict();
export type OccurrenceStatus =
  "TAKEN" | "SKIPPED" | "MISSED" | "DUE" | "UPCOMING" | "SNOOZED";
export function occurrenceStatus(
  d: string,
  t: string,
  log: string | null,
  snooze: string | null,
  now = Date.now(),
): OccurrenceStatus {
  if (log === "taken") return "TAKEN";
  if (log === "skipped") return "SKIPPED";
  if (d < todayIST(now)) return "MISSED";
  if (snooze && Date.parse(snooze) > now) return "SNOOZED";
  return Date.parse(d + "T" + t + ":00+05:30") <= now ? "DUE" : "UPCOMING";
}
remindersExtended.get("/adherence", requireAuth, async (req, res) => {
  const u = demoPatient(req),
    q = timeRange.parse(req.query),
    r = rangeIST(q.from, q.to, 31);
  const configRows = await rows<{
    id: number;
    medicineName: string;
    reminderTime: string;
    startDate: string;
    endDate: string | null;
    enabled: number;
    refillDueDate: string | null;
  }>(
    pool,
    "SELECT r.id,r.medicine_name AS medicineName,TIME_FORMAT(r.reminder_time,'%H:%i') AS reminderTime,DATE_FORMAT(r.start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(r.end_date,'%Y-%m-%d') AS endDate,r.enabled,DATE_FORMAT(f.refill_due_date,'%Y-%m-%d') AS refillDueDate FROM medication_reminders r LEFT JOIN demo_reminder_refills f ON f.reminder_id=r.id WHERE r.patient_id=? ORDER BY r.id LIMIT 101",
    [u.id],
  );
  if (configRows.length > 100)
    fail(413, "Too many reminders for the adherence report");
  const logs = await rows<{ id: number; date: string; status: string }>(
    pool,
    "SELECT l.reminder_id AS id,DATE_FORMAT(l.occurrence_date,'%Y-%m-%d') AS date,l.status FROM medication_logs l JOIN medication_reminders r ON r.id=l.reminder_id WHERE r.patient_id=? AND l.occurrence_date BETWEEN ? AND ?",
    [u.id, q.from, q.to],
  );
  const snoozes = await rows<{ id: number; date: string; until: string }>(
    pool,
    "SELECT s.reminder_id AS id,DATE_FORMAT(s.occurrence_date,'%Y-%m-%d') AS date,CONCAT(DATE_FORMAT(s.snoozed_until,'%Y-%m-%dT%H:%i:%s'),'Z') AS until FROM demo_reminder_snoozes s JOIN medication_reminders r ON r.id=s.reminder_id WHERE r.patient_id=? AND s.occurrence_date BETWEEN ? AND ?",
    [u.id, q.from, q.to],
  );
  const logMap = new Map(logs.map((x) => [x.id + ":" + x.date, x.status])),
    snoozeMap = new Map(snoozes.map((x) => [x.id + ":" + x.date, x.until]));
  const summary = {
      scheduled: 0,
      TAKEN: 0,
      SKIPPED: 0,
      MISSED: 0,
      DUE: 0,
      UPCOMING: 0,
      SNOOZED: 0,
    },
    occurrences = [];
  let eligibleDue = 0,
    eligibleTaken = 0;
  const now = Date.now();
  for (let i = 0; i < r.days; i++) {
    const d = todayIST(r.startMs + i * DAY);
    for (const item of configRows) {
      if (d < item.startDate || (item.endDate && d > item.endDate)) continue;
      const key = item.id + ":" + d,
        log = logMap.get(key) || null,
        snooze = snoozeMap.get(key) || null;
      if (!item.enabled && !log && !snooze) continue;
      const status = occurrenceStatus(d, item.reminderTime, log, snooze, now);
      summary.scheduled++;
      summary[status]++;
      if (
        Date.parse(d + "T" + item.reminderTime + ":00+05:30") <= now &&
        ["TAKEN", "SKIPPED", "MISSED"].includes(status)
      ) {
        eligibleDue++;
        if (status === "TAKEN") eligibleTaken++;
      }
      occurrences.push({
        reminderId: item.id,
        medicineName: item.medicineName,
        date: d,
        reminderTime: item.reminderTime,
        status,
        snoozedUntil: status === "SNOOZED" ? snooze : null,
      });
    }
  }
  send(res, {
    from: q.from,
    to: q.to,
    timezone: "Asia/Kolkata",
    summary: {
      ...summary,
      eligibleDue,
      eligibleTaken,
      adherencePercentage:
        eligibleDue === 0
          ? null
          : Math.round((1000 * eligibleTaken) / eligibleDue) / 10,
    },
    occurrences: occurrences.reverse(),
    reminders: configRows.map((x) => ({ ...x, enabled: Boolean(x.enabled) })),
    notice:
      "Based on current reminder schedule and recorded logs. Not medication advice; no external alerts.",
  });
});
async function ownReminder(tx: Sql, uid: number, key: number) {
  const [m] = await rows<{
    startDate: string;
    endDate: string | null;
    time: string;
    enabled: number;
  }>(
    tx,
    "SELECT DATE_FORMAT(start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(end_date,'%Y-%m-%d') AS endDate,TIME_FORMAT(reminder_time,'%H:%i') AS time,enabled FROM medication_reminders WHERE id=? AND patient_id=? FOR UPDATE",
    [key, uid],
  );
  if (!m) fail(404, "Reminder not found");
  return m;
}
remindersExtended.post("/:id/snooze", requireAuth, async (req, res) => {
  const u = demoPatient(req),
    key = id.parse(req.params.id),
    b = z
      .object({
        date,
        timespanMinutes: z.union([
          z.literal(5),
          z.literal(10),
          z.literal(15),
          z.literal(30),
          z.literal(60),
        ]),
      })
      .strict()
      .parse(req.body);
  const now = Date.now(),
    until = now + b.timespanMinutes * 60000;
  if (b.date !== todayIST(now) || todayIST(until) !== b.date)
    fail(400, "Snooze must stay within the current IST date");
  await transaction(async (tx) => {
    await lockPatient(tx, u.id);
    const m = await ownReminder(tx, u.id, key);
    if (
      !m.enabled ||
      b.date < m.startDate ||
      (m.endDate && b.date > m.endDate) ||
      Date.parse(b.date + "T" + m.time + ":00+05:30") > now
    )
      fail(409, "Reminder occurrence is not due");
    if (
      (
        await rows(
          tx,
          "SELECT reminder_id FROM medication_logs WHERE reminder_id=? AND occurrence_date=? FOR UPDATE",
          [key, b.date],
        )
      ).length
    )
      fail(409, "Occurrence already logged");
    await execute(
      tx,
      "INSERT INTO demo_reminder_snoozes(reminder_id,occurrence_date,snoozed_until) VALUES(?,?,?) ON DUPLICATE KEY UPDATE snoozed_until=VALUES(snoozed_until)",
      [key, b.date, isoSql(until)],
    );
  });
  send(
    res,
    {
      reminderId: key,
      date: b.date,
      snoozedUntil: new Date(until).toISOString(),
    },
    "In-app snooze saved; no external notification",
  );
});
remindersExtended.patch("/:id/refill", requireAuth, async (req, res) => {
  const u = demoPatient(req),
    key = id.parse(req.params.id),
    b = z.object({ refillDueDate: date.nullable() }).strict().parse(req.body);
  if (b.refillDueDate) {
    const d = Date.parse(b.refillDueDate + "T00:00:00+05:30");
    if (d < Date.now() - 366 * DAY || d > Date.now() + 730 * DAY)
      fail(400, "Refill date outside supported tracking range");
  }
  await transaction(async (tx) => {
    await lockPatient(tx, u.id);
    await ownReminder(tx, u.id, key);
    await execute(
      tx,
      "INSERT INTO demo_reminder_refills(reminder_id,refill_due_date) VALUES(?,?) ON DUPLICATE KEY UPDATE refill_due_date=VALUES(refill_due_date)",
      [key, b.refillDueDate],
    );
  });
  send(
    res,
    { id: key, refillDueDate: b.refillDueDate },
    "Self-entered refill date saved; not a refill order",
  );
});
