import { Router } from "express";
import { z } from "zod";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { transaction, rows, execute, type Sql, pool } from "../db/database.js";
import { send, fail } from "../http/errors.js";
import { unitFor, metricBounds, date, id } from "../http/validation.js";
import { rangeIST, todayIST, occurrenceStatus } from "./patient-extended.js";
export const demoDescriptiveHealth = Router();
demoDescriptiveHealth.use(requireAuth);
const DAY = 86400000,
  round = (x: number) => Math.round(x * 1000) / 1000;
const extras = {
  height: "cm",
  bmi: "kg/m²",
  activity_minutes: "min",
  recorded_calories: "kcal",
  mood_score: "score",
  cycle_day: "day",
} as const;
const extBounds = {
  height: [1, 300],
  bmi: [1, 100],
  activity_minutes: [0, 1440],
  recorded_calories: [0, 20000],
  mood_score: [1, 5],
  cycle_day: [1, 90],
} as const;
const units = {
  ...unitFor,
  ...extras,
  medication_adherence: "%",
  vaccination_history: "count",
} as const;
type Metric = keyof typeof units;
type Extra = keyof typeof extras;
const metric = z.enum(Object.keys(units) as [Metric, ...Metric[]]),
  extra = z.enum(Object.keys(extras) as [Extra, ...Extra[]]);
const isExtra = (m: Metric): m is Extra => m in extras;
const source = (m: Metric) =>
  m === "medication_adherence" || m === "vaccination_history"
    ? "local_synthetic_records"
    : "patient_entered";
const labels: Record<Metric, string> = {
  weight: "Weight",
  heart_rate: "Heart rate",
  blood_glucose: "Glucose",
  temperature: "Temperature",
  oxygen_saturation: "Oxygen saturation",
  sleep: "Sleep duration",
  water: "Water intake",
  steps: "Steps",
  systolic_bp: "Blood pressure systolic",
  diastolic_bp: "Blood pressure diastolic",
  height: "Height",
  bmi: "BMI (recorded value only)",
  activity_minutes: "Physical activity minutes",
  recorded_calories: "Recorded calories",
  mood_score: "Fictional mood score",
  cycle_day: "Private fictional cycle-day marker",
  medication_adherence: "Fictional reminder adherence",
  vaccination_history: "Fictional vaccination marker count",
};
function actor(req: AuthRequest) {
  const u = current(req, "patient");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional patient-entered workspace only");
  return u;
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE AND role='patient' FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Synthetic account unavailable");
}
async function cycleEnabled(tx: Sql, uid: number, lock = false) {
  const [r] = await rows<{ enabled: number }>(
    tx,
    "SELECT cycle_enabled AS enabled FROM demo_private_measurement_preferences WHERE patient_id=?" +
      (lock ? " FOR SHARE" : ""),
    [uid],
  );
  return Boolean(r?.enabled);
}
async function checkPrivate(tx: Sql, uid: number, m: Metric) {
  if (m === "cycle_day" && !(await cycleEnabled(tx, uid, true)))
    fail(403, "Private fictional marker is disabled");
}
function bounds(m: Metric, v: number) {
  const b = isExtra(m)
    ? extBounds[m]
    : m in metricBounds
      ? metricBounds[m as keyof typeof metricBounds]
      : m === "medication_adherence"
        ? [0, 100]
        : [0, 100];
  if (
    !Number.isFinite(v) ||
    v < b[0]! ||
    v > b[1]! ||
    (["mood_score", "cycle_day", "vaccination_history"].includes(m) &&
      !Number.isInteger(v))
  )
    fail(400, "Value outside fictional input bounds");
}
const dateFor = (n: number) => todayIST(Date.now() + n * DAY);
const measured = z.iso.datetime({ offset: true });
function checkMeasured(s: string) {
  const n = Date.parse(s);
  if (n > Date.now() || n < Date.now() - 366 * DAY)
    fail(400, "Choose a recorded time within the previous 366 days");
  return new Date(n).toISOString().slice(0, 19).replace("T", " ");
}
demoDescriptiveHealth.get("/options", async (req, res) => {
  const u = actor(req);
  send(res, {
    metrics: Object.keys(units).map((key) => {
      const m = key as Metric;
      return {
        metric: m,
        unit: units[m],
        label: labels[m],
        source: source(m),
        extra: isExtra(m),
        private: m === "cycle_day",
      };
    }),
    cycleEnabled: await cycleEnabled(pool, u.id),
  });
});
demoDescriptiveHealth.patch("/preferences", async (req, res) => {
  const u = actor(req),
    b = z
      .object({ cycleEnabled: z.boolean(), confirmFictional: z.literal(true) })
      .strict()
      .parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    await execute(
      tx,
      "INSERT INTO demo_private_measurement_preferences(patient_id,cycle_enabled) VALUES(?,?) ON DUPLICATE KEY UPDATE cycle_enabled=VALUES(cycle_enabled)",
      [u.id, b.cycleEnabled],
    );
    if (!b.cycleEnabled)
      await execute(
        tx,
        "UPDATE demo_measurement_reminders SET enabled=FALSE WHERE patient_id=? AND metric='cycle_day'",
        [u.id],
      );
  });
  send(res, { cycleEnabled: b.cycleEnabled });
});
demoDescriptiveHealth.post("/measurements", async (req, res) => {
  const u = actor(req),
    b = z
      .object({
        metric: extra,
        value: z.number(),
        measuredAt: measured,
        confirmFictional: z.literal(true),
        confirmPrivate: z.literal(true).optional(),
      })
      .strict()
      .parse(req.body);
  bounds(b.metric, b.value);
  const at = checkMeasured(b.measuredAt);
  if (b.metric === "cycle_day" && !b.confirmPrivate)
    fail(400, "Explicit private fictional marker confirmation required");
  const r = await transaction(async (tx) => {
    await active(tx, u);
    await checkPrivate(tx, u.id, b.metric);
    const count = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_extra_measurements WHERE patient_id=?",
      [u.id],
    );
    if (Number(count[0]?.n ?? 0) >= 10000)
      fail(409, "Fictional measurement limit reached");
    return execute(
      tx,
      "INSERT INTO demo_extra_measurements(patient_id,metric,value,unit,measured_at) VALUES(?,?,?,?,?)",
      [u.id, b.metric, b.value, units[b.metric], at],
    );
  });
  send(res, { id: r.insertId }, "Fictional patient-entered marker saved", 201);
});
demoDescriptiveHealth.post("/blood-pressure", async (req, res) => {
  const u = actor(req),
    b = z
      .object({
        systolic: z.number(),
        diastolic: z.number(),
        measuredAt: measured,
        confirmFictional: z.literal(true),
      })
      .strict()
      .parse(req.body);
  bounds("systolic_bp", b.systolic);
  bounds("diastolic_bp", b.diastolic);
  const at = checkMeasured(b.measuredAt);
  const ids = await transaction(async (tx) => {
    await active(tx, u);
    const a = await execute(
      tx,
      "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'systolic_bp',?,'mmHg',?,'patient_entered')",
      [u.id, b.systolic, at],
    );
    const b2 = await execute(
      tx,
      "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'diastolic_bp',?,'mmHg',?,'patient_entered')",
      [u.id, b.diastolic, at],
    );
    return [a.insertId, b2.insertId];
  });
  send(
    res,
    { ids },
    "Paired fictional timestamped components only; no interpretation",
    201,
  );
});
type Point = { date: string; value: number; count: number };
async function series(
  tx: Sql,
  uid: number,
  m: Metric,
  from: string,
  to: string,
) {
  if (from > to) return [] as Point[];
  const r = rangeIST(from, to, 366);
  if (m === "medication_adherence") {
    const rs = await rows<{
      id: number;
      time: string;
      start: string;
      end: string | null;
      enabled: number;
    }>(
      tx,
      "SELECT id,TIME_FORMAT(reminder_time,'%H:%i') AS time,DATE_FORMAT(start_date,'%Y-%m-%d') AS start,DATE_FORMAT(end_date,'%Y-%m-%d') AS end,enabled FROM medication_reminders WHERE patient_id=? ORDER BY id LIMIT 101",
      [uid],
    );
    if (rs.length > 100) fail(413, "Too many synthetic reminders");
    const ls = await rows<{ id: number; date: string; status: string }>(
      tx,
      "SELECT l.reminder_id AS id,DATE_FORMAT(l.occurrence_date,'%Y-%m-%d') AS date,l.status FROM medication_logs l JOIN medication_reminders r ON r.id=l.reminder_id WHERE r.patient_id=? AND l.occurrence_date BETWEEN ? AND ?",
      [uid, from, to],
    );
    const ss = await rows<{ id: number; date: string; until: string }>(
      tx,
      "SELECT s.reminder_id AS id,DATE_FORMAT(s.occurrence_date,'%Y-%m-%d') AS date,CONCAT(DATE_FORMAT(s.snoozed_until,'%Y-%m-%dT%H:%i:%s'),'Z') AS until FROM demo_reminder_snoozes s JOIN medication_reminders r ON r.id=s.reminder_id WHERE r.patient_id=? AND s.occurrence_date BETWEEN ? AND ?",
      [uid, from, to],
    );
    const lm = new Map(ls.map((x) => [x.id + ":" + x.date, x.status])),
      sm = new Map(ss.map((x) => [x.id + ":" + x.date, x.until]));
    const out: Point[] = [];
    const now = Date.now();
    for (let i = 0; i < r.days; i++) {
      const d = todayIST(r.startMs + i * DAY);
      let eligible = 0,
        taken = 0;
      for (const x of rs) {
        if (
          d < x.start ||
          (x.end && d > x.end) ||
          Date.parse(d + "T" + x.time + ":00+05:30") > now
        )
          continue;
        const l = lm.get(x.id + ":" + d) ?? null,
          s = sm.get(x.id + ":" + d) ?? null;
        if (!x.enabled && !l && !s) continue;
        const status = occurrenceStatus(d, x.time, l, s, now);
        if (["TAKEN", "SKIPPED", "MISSED"].includes(status)) {
          eligible++;
          if (status === "TAKEN") taken++;
        }
      }
      if (eligible)
        out.push({
          date: d,
          value: round((taken / eligible) * 100),
          count: eligible,
        });
    }
    return out;
  }
  if (m === "vaccination_history") {
    const out = await rows<Point>(
      tx,
      "SELECT DATE_FORMAT(recorded_date,'%Y-%m-%d') AS date,COUNT(*) AS value,COUNT(*) AS count FROM demo_vaccination_plans WHERE patient_id=? AND status='RECORDED' AND recorded_date BETWEEN ? AND ? GROUP BY recorded_date ORDER BY recorded_date",
      [uid, from, to],
    );
    return out.map((x) => ({
      ...x,
      value: Number(x.value),
      count: Number(x.count),
    }));
  }
  const table = isExtra(m) ? "demo_extra_measurements" : "health_measurements";
  const out = await rows<Point>(
    tx,
    `SELECT DATE_FORMAT(DATE_ADD(measured_at,INTERVAL 330 MINUTE),'%Y-%m-%d') AS date,AVG(value) AS value,COUNT(*) AS count FROM ${table} WHERE patient_id=? AND metric=? AND unit=? AND measured_at>=? AND measured_at<? AND measured_at<=UTC_TIMESTAMP()${isExtra(m) ? "" : " AND source='patient_entered'"} GROUP BY DATE_FORMAT(DATE_ADD(measured_at,INTERVAL 330 MINUTE),'%Y-%m-%d') ORDER BY date`,
    [uid, m, units[m], r.start, r.end],
  );
  return out.map((x) => ({
    ...x,
    value: round(Number(x.value)),
    count: Number(x.count),
  }));
}
function average(m: Metric, x: Point[]) {
  if (!x.length) return null;
  if (m === "vaccination_history") return x.reduce((n, p) => n + p.value, 0);
  const den = x.reduce((n, p) => n + p.count, 0);
  if (m === "medication_adherence")
    return den
      ? round(
          (x.reduce((n, p) => n + Math.round((p.value * p.count) / 100), 0) *
            100) /
            den,
        )
      : null;
  return den ? round(x.reduce((n, p) => n + p.value * p.count, 0) / den) : null;
}
const query = z
  .object({
    metric,
    range: z.enum(["day", "week", "month", "year", "custom"]),
    from: date.optional(),
    to: date.optional(),
  })
  .strict();
demoDescriptiveHealth.get("/series", async (req, res) => {
  const u = actor(req),
    q = query.parse(req.query);
  if (q.range === "custom" ? !q.from || !q.to : q.from || q.to)
    fail(400, "Choose exact custom dates only for custom range");
  const days = { day: 1, week: 7, month: 30, year: 365, custom: 1 }[q.range],
    from = q.from ?? dateFor(1 - days),
    to = q.to ?? dateFor(0);
  if (to > dateFor(0) || from < dateFor(-730))
    fail(400, "Choose bounded historical dates without future values");
  const r = rangeIST(from, to, 366),
    comparisonFrom = todayIST(r.startMs - r.days * DAY),
    comparisonTo = todayIST(r.startMs - DAY);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await checkPrivate(tx, u.id, q.metric);
    const points = await series(tx, u.id, q.metric, from, to),
      previousPoints = await series(
        tx,
        u.id,
        q.metric,
        comparisonFrom,
        comparisonTo,
      );
    const currentAverage = average(q.metric, points),
      previousAverage = average(q.metric, previousPoints);
    return {
      metric: q.metric,
      unit: units[q.metric],
      source: source(q.metric),
      from,
      to,
      comparisonFrom,
      comparisonTo,
      points,
      previousPoints,
      currentAverage,
      previousAverage,
      change:
        currentAverage === null || previousAverage === null
          ? null
          : round(currentAverage - previousAverage),
      notice:
        "Fictional descriptive values only. Missing observations are not zero; averages weighted by recorded sample count, vaccination is total marker count, adherence is eligible logged reminder arithmetic. No clinical thresholds or recommendation.",
    };
  });
  send(res, data);
});
const goalShape = z
  .object({
    metric,
    target: z.number(),
    direction: z.enum(["at_least", "at_most"]),
    startDate: date,
    endDate: date,
    confirmFictional: z.literal(true),
  })
  .strict();
const reminderShape = z
  .object({
    metric,
    reminderTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    startDate: date,
    endDate: date,
    enabled: z.boolean(),
    confirmFictional: z.literal(true),
  })
  .strict();
const checkedPeriod = (start: string, end: string) => {
  if (
    start < dateFor(-365) ||
    end > dateFor(365) ||
    start > end ||
    Date.parse(end) - Date.parse(start) > 365 * DAY
  )
    fail(400, "Choose a bounded fictional date period");
};
const goalProjection =
  "id,metric,target,direction,DATE_FORMAT(start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(end_date,'%Y-%m-%d') AS endDate,status";
type Goal = {
  id: number;
  metric: Metric;
  target: number;
  direction: "at_least" | "at_most";
  startDate: string;
  endDate: string;
  status: "ACTIVE" | "ARCHIVED";
};
async function goalRows(tx: Sql, uid: number) {
  const list = await rows<Goal>(
    tx,
    "SELECT " +
      goalProjection +
      " FROM demo_descriptive_goals WHERE patient_id=? ORDER BY id DESC LIMIT 100",
    [uid],
  );
  const privateEnabled = await cycleEnabled(tx, uid);
  const result = [];
  for (const g of list) {
    if (g.metric === "cycle_day" && !privateEnabled) continue;
    const pts = await series(
      tx,
      uid,
      g.metric,
      g.startDate,
      g.endDate < dateFor(0) ? g.endDate : dateFor(0),
    );
    const latestValue = [
      "vaccination_history",
      "medication_adherence",
    ].includes(g.metric)
      ? average(g.metric, pts)
      : (pts.at(-1)?.value ?? null);
    const target = Number(g.target);
    result.push({
      ...g,
      target,
      unit: units[g.metric],
      latestValue,
      reached:
        latestValue === null
          ? null
          : g.direction === "at_least"
            ? latestValue >= target
            : latestValue <= target,
    });
  }
  return result;
}
demoDescriptiveHealth.get("/goals", async (req, res) => {
  const u = actor(req);
  send(
    res,
    await transaction(async (tx) => {
      await active(tx, u);
      return goalRows(tx, u.id);
    }),
  );
});
demoDescriptiveHealth.post("/goals", async (req, res) => {
  const u = actor(req),
    b = goalShape.parse(req.body);
  bounds(b.metric, b.target);
  checkedPeriod(b.startDate, b.endDate);
  const rid = await transaction(async (tx) => {
    await active(tx, u);
    await checkPrivate(tx, u.id, b.metric);
    const [n] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_descriptive_goals WHERE patient_id=?",
      [u.id],
    );
    if (Number(n?.n ?? 0) >= 25) fail(409, "Fictional goal limit reached");
    const r = await execute(
      tx,
      "INSERT INTO demo_descriptive_goals(patient_id,metric,target,direction,start_date,end_date) VALUES(?,?,?,?,?,?)",
      [u.id, b.metric, b.target, b.direction, b.startDate, b.endDate],
    );
    return r.insertId;
  });
  send(
    res,
    { id: rid },
    "User-defined fictional target saved; not a clinical recommendation",
    201,
  );
});
demoDescriptiveHealth.patch("/goals/:id", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id),
    b = goalShape.parse(req.body);
  bounds(b.metric, b.target);
  checkedPeriod(b.startDate, b.endDate);
  await transaction(async (tx) => {
    await active(tx, u);
    await checkPrivate(tx, u.id, b.metric);
    const [g] = await rows<Goal>(
      tx,
      "SELECT " +
        goalProjection +
        " FROM demo_descriptive_goals WHERE id=? AND patient_id=? FOR UPDATE",
      [rid, u.id],
    );
    if (!g) fail(404, "Fictional goal not found");
    if (g.status !== "ACTIVE" || g.metric !== b.metric)
      fail(409, "Cannot change goal metric or archived target");
    await execute(
      tx,
      "UPDATE demo_descriptive_goals SET target=?,direction=?,start_date=?,end_date=? WHERE id=?",
      [b.target, b.direction, b.startDate, b.endDate, rid],
    );
  });
  send(res, { id: rid });
});
demoDescriptiveHealth.delete("/goals/:id", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id);
  await transaction(async (tx) => {
    await active(tx, u);
    const [g] = await rows<{ metric: Metric }>(
      tx,
      "SELECT metric FROM demo_descriptive_goals WHERE id=? AND patient_id=? AND status='ACTIVE' FOR UPDATE",
      [rid, u.id],
    );
    if (!g) fail(404, "Active fictional goal not found");
    await checkPrivate(tx, u.id, g.metric);
    await execute(
      tx,
      "UPDATE demo_descriptive_goals SET status='ARCHIVED' WHERE id=? AND patient_id=?",
      [rid, u.id],
    );
  });
  send(res, { archived: true });
});
const remProjection =
  "r.id,r.metric,TIME_FORMAT(r.reminder_time,'%H:%i') AS reminderTime,DATE_FORMAT(r.start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(r.end_date,'%Y-%m-%d') AS endDate,r.enabled,CASE WHEN r.enabled=FALSE OR DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)) NOT BETWEEN r.start_date AND r.end_date THEN 'DISABLED' WHEN d.marked_at IS NOT NULL THEN 'MARKED' WHEN d.notified_at IS NOT NULL THEN 'NOTIFIED' WHEN r.reminder_time<=TIME(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)) THEN 'DUE' ELSE 'UPCOMING' END AS todayStatus";
const remJoin =
  " FROM demo_measurement_reminders r LEFT JOIN demo_measurement_reminder_receipts d ON d.reminder_id=r.id AND d.occurrence_date=DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE))";
type Rem = {
  id: number;
  metric: Metric;
  reminderTime: string;
  startDate: string;
  endDate: string;
  enabled: number;
  todayStatus: string;
};
demoDescriptiveHealth.get("/reminders", async (req, res) => {
  const u = actor(req);
  const list = await transaction(async (tx) => {
    await active(tx, u);
    const privateEnabled = await cycleEnabled(tx, u.id);
    const items = await rows<Rem>(
      tx,
      "SELECT " +
        remProjection +
        remJoin +
        " WHERE r.patient_id=? ORDER BY r.id DESC LIMIT 100",
      [u.id],
    );
    return items
      .filter((x) => x.metric !== "cycle_day" || privateEnabled)
      .map((x) => ({ ...x, enabled: Boolean(x.enabled) }));
  });
  send(res, list);
});
demoDescriptiveHealth.post("/reminders", async (req, res) => {
  const u = actor(req),
    b = reminderShape.parse(req.body);
  checkedPeriod(b.startDate, b.endDate);
  const rid = await transaction(async (tx) => {
    await active(tx, u);
    await checkPrivate(tx, u.id, b.metric);
    const [n] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_measurement_reminders WHERE patient_id=?",
      [u.id],
    );
    if (Number(n?.n ?? 0) >= 25)
      fail(409, "Fictional measurement reminder limit reached");
    return (
      await execute(
        tx,
        "INSERT INTO demo_measurement_reminders(patient_id,metric,reminder_time,start_date,end_date,enabled) VALUES(?,?,?,?,?,?)",
        [u.id, b.metric, b.reminderTime, b.startDate, b.endDate, b.enabled],
      )
    ).insertId;
  });
  send(res, { id: rid }, "Local fictional measurement reminder saved", 201);
});
demoDescriptiveHealth.patch("/reminders/:id", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id),
    b = reminderShape.parse(req.body);
  checkedPeriod(b.startDate, b.endDate);
  await transaction(async (tx) => {
    await active(tx, u);
    const [old] = await rows<{ metric: Metric }>(
      tx,
      "SELECT metric FROM demo_measurement_reminders WHERE id=? AND patient_id=? FOR UPDATE",
      [rid, u.id],
    );
    if (!old) fail(404, "Fictional reminder not found");
    await checkPrivate(tx, u.id, old.metric);
    if (old.metric !== b.metric)
      fail(409, "Create a new reminder for a different measurement");
    await execute(
      tx,
      "UPDATE demo_measurement_reminders SET metric=?,reminder_time=?,start_date=?,end_date=?,enabled=? WHERE id=?",
      [b.metric, b.reminderTime, b.startDate, b.endDate, b.enabled, rid],
    );
  });
  send(res, { id: rid });
});
const confirm = z.object({ confirmFictional: z.literal(true) }).strict();
async function pinnedClock(tx: Sql) {
  const [clock] = await rows<{ day: string; time: string }>(
    tx,
    "SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE),'%Y-%m-%d') AS day,TIME_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE),'%H:%i:%s') AS time",
  );
  if (!clock) fail(503, "Measurement reminder clock unavailable");
  return clock;
}
const pinnedProjection = remProjection
  .replace("DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE))", "?")
  .replace("TIME(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE))", "?");
const pinnedJoin = remJoin.replace(
  "DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE))",
  "?",
);
demoDescriptiveHealth.post("/reminders/check", async (req, res) => {
  const u = actor(req);
  confirm.parse(req.body);
  const delivered = await transaction(async (tx) => {
    await active(tx, u);
    const privateEnabled = await cycleEnabled(tx, u.id);
    const clock = await pinnedClock(tx);
    const list = await rows<Rem>(
      tx,
      "SELECT " +
        pinnedProjection +
        pinnedJoin +
        " WHERE r.patient_id=? AND r.enabled=TRUE AND ? BETWEEN r.start_date AND r.end_date AND r.reminder_time<=? AND d.reminder_id IS NULL ORDER BY r.id LIMIT 25 FOR UPDATE",
      [clock.day, clock.time, clock.day, u.id, clock.day, clock.time],
    );
    let count = 0;
    for (const r of list) {
      if (r.metric === "cycle_day" && !privateEnabled) continue;
      const n = await execute(
        tx,
        "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Fictional measurement reminder','Open your private synthetic tracking workspace. Not a clinical instruction.')",
        [u.id],
      );
      await execute(
        tx,
        "INSERT INTO demo_measurement_reminder_receipts(reminder_id,occurrence_date,notification_id,notified_at) VALUES(?,?,?,UTC_TIMESTAMP())",
        [r.id, clock.day, n.insertId],
      );
      count++;
    }
    return count;
  });
  send(res, { delivered });
});
demoDescriptiveHealth.post("/reminders/:id/mark", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id);
  confirm.parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    const clock = await pinnedClock(tx);
    const [r] = await rows<Rem>(
      tx,
      "SELECT " +
        pinnedProjection +
        pinnedJoin +
        " WHERE r.id=? AND r.patient_id=? FOR UPDATE",
      [clock.day, clock.time, clock.day, rid, u.id],
    );
    if (!r) fail(404, "Fictional reminder not found");
    await checkPrivate(tx, u.id, r.metric);
    if (!["DUE", "NOTIFIED", "MARKED"].includes(r.todayStatus))
      fail(409, "Only a due fictional occurrence can be marked");
    await execute(
      tx,
      "INSERT INTO demo_measurement_reminder_receipts(reminder_id,occurrence_date,marked_at) VALUES(?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE marked_at=COALESCE(marked_at,VALUES(marked_at))",
      [rid, clock.day],
    );
  });
  send(res, { marked: true });
});
