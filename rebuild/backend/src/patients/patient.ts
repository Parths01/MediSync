import { Router } from "express";
import { z } from "zod";
import { pool, rows, execute, transaction } from "../db/database.js";
import { requireAuth, current } from "../accounts/auth.js";
import { fail, send } from "../http/errors.js";
import { config } from "../config/config.js";
import {
  id,
  text,
  date,
  timestamp,
  unitFor,
  metricBounds,
} from "../http/validation.js";
async function lockActivePatient(tx: import("../db/database.js").Sql, uid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length
  )
    fail(403, "Account inactive");
}
export const patients = Router(),
  health = Router(),
  reminders = Router(),
  records = Router(),
  notifications = Router(),
  support = Router(),
  consents = Router();
for (const r of [
  patients,
  health,
  reminders,
  records,
  notifications,
  support,
  consents,
])
  r.use(requireAuth);
patients.get("/profile", async (req, res) => {
  const u = current(req, "patient");
  const [p] = await rows(
    pool,
    "SELECT u.display_name AS displayName,p.phone,p.city,COALESCE(p.preferred_language,'en') AS preferredLanguage FROM users u LEFT JOIN patient_profiles p ON p.user_id=u.id WHERE u.id=? AND u.role='patient' AND u.is_active=TRUE",
    [u.id],
  );
  if (!p) fail(403, "Account inactive");
  send(res, p);
});
patients.patch("/profile", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({
      phone: z
        .string()
        .trim()
        .regex(/^\+?[0-9 -]{7,20}$/)
        .refine((v) => {
          const digits = v.replace(/[^0-9]/g, "");
          return digits.length >= 7 && digits.length <= 15;
        }, "Enter 7 to 15 phone digits")
        .nullable(),
      displayName: z
        .string()
        .trim()
        .min(2)
        .max(120)
        .refine(
          (v) =>
            Array.from(v).every((c) => {
              const n = c.charCodeAt(0);
              return n >= 32 && n !== 127;
            }),
          "Display name contains unsupported characters",
        )
        .optional(),
      city: z.string().trim().max(100).nullable(),
      preferredLanguage: z.enum(["en", "hi", "gu", "mr"]),
    })
    .strict()
    .parse(req.body);
  const displayName = await transaction(async (tx) => {
    await lockActivePatient(tx, u.id);
    if (b.displayName !== undefined) {
      await execute(
        tx,
        "UPDATE users SET display_name=? WHERE id=? AND role='patient' AND is_active=TRUE",
        [b.displayName, u.id],
      );
    }
    await execute(
      tx,
      "INSERT INTO patient_profiles(user_id,phone,city,preferred_language) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE phone=VALUES(phone),city=VALUES(city),preferred_language=VALUES(preferred_language)",
      [u.id, b.phone, b.city, b.preferredLanguage],
    );
    if (u.isDemo && config.ENABLE_DEMO_DATA)
      await execute(
        tx,
        "INSERT INTO demo_ui_preferences(user_id,language) VALUES(?,?) ON DUPLICATE KEY UPDATE language=VALUES(language)",
        [u.id, b.preferredLanguage],
      );
    const [account] = await rows<{ displayName: string }>(
      tx,
      "SELECT display_name AS displayName FROM users WHERE id=?",
      [u.id],
    );
    if (!account) fail(403, "Account inactive");
    return account.displayName;
  });
  send(res, { ...b, displayName }, "Profile updated");
});
health.get("/", async (req, res) => {
  const u = current(req, "patient");
  send(
    res,
    await rows(
      pool,
      "SELECT id,metric,value,unit,source,CONCAT(DATE_FORMAT(measured_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS measuredAt FROM health_measurements WHERE patient_id=? ORDER BY measured_at DESC LIMIT 250",
      [u.id],
    ),
  );
});
health.get("/trends", async (req, res) => {
  const u = current(req, "patient"),
    q = z
      .object({
        metric: z.enum(
          Object.keys(unitFor) as [
            keyof typeof unitFor,
            ...(keyof typeof unitFor)[],
          ],
        ),
        periodDays: z.enum(["7", "30", "90"]).default("30").transform(Number),
      })
      .strict()
      .parse(req.query);
  const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  const start = new Date(
    Date.parse(today + "T00:00:00+05:30") - (q.periodDays - 1) * 86400000,
  )
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  const raw = await rows<{
    date: string;
    average: string;
    min: string;
    max: string;
    count: number;
    unit: string;
  }>(
    pool,
    `SELECT DATE_FORMAT(DATE_ADD(measured_at,INTERVAL 330 MINUTE),'%Y-%m-%d') AS date,AVG(value) AS average,MIN(value) AS min,MAX(value) AS max,COUNT(*) AS count,unit FROM health_measurements WHERE patient_id=? AND metric=? AND unit=? AND source='patient_entered' AND measured_at>=? AND measured_at<=UTC_TIMESTAMP() GROUP BY date,unit ORDER BY date`,
    [u.id, q.metric, unitFor[q.metric], start],
  );
  send(res, {
    metric: q.metric,
    periodDays: q.periodDays,
    source: "patient_entered",
    points: raw.map((p) => ({
      ...p,
      average: Number(p.average),
      min: Number(p.min),
      max: Number(p.max),
      count: Number(p.count),
    })),
  });
});
health.post("/", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({
      metric: z.enum(
        Object.keys(unitFor) as [
          keyof typeof unitFor,
          ...(keyof typeof unitFor)[],
        ],
      ),
      value: z.number().finite(),
      unit: z.string(),
      measuredAt: timestamp,
    })
    .strict()
    .parse(req.body);
  if (b.unit !== unitFor[b.metric]) fail(400, "Unit does not match metric");
  const [min, max] = metricBounds[b.metric];
  if (b.value < min || b.value > max)
    fail(
      400,
      "Measurement outside supported input range; check value and unit",
    );
  if (b.measuredAt > new Date().toISOString().slice(0, 19).replace("T", " "))
    fail(400, "Measurement cannot be in the future");
  const r = await transaction(async (tx) => {
    await lockActivePatient(tx, u.id);
    return execute(
      tx,
      "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at) VALUES(?,?,?,?,?)",
      [u.id, b.metric, b.value, b.unit, b.measuredAt],
    );
  });
  send(res, { id: r.insertId }, "Patient-entered measurement saved", 201);
});
reminders.get("/", async (req, res) => {
  const u = current(req, "patient");
  send(
    res,
    await rows(
      pool,
      "SELECT r.id,r.medicine_name AS medicineName,r.dose_text AS doseText,r.instructions,TIME_FORMAT(r.reminder_time,'%H:%i') AS reminderTime,DATE_FORMAT(r.start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(r.end_date,'%Y-%m-%d') AS endDate,r.enabled,l.status AS todayStatus FROM medication_reminders r LEFT JOIN medication_logs l ON l.reminder_id=r.id AND l.occurrence_date=DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE)) WHERE r.patient_id=? ORDER BY r.reminder_time LIMIT 100",
      [u.id],
    ),
  );
});
reminders.post("/", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({
      medicineName: text(160),
      doseText: text(120),
      instructions: z.string().max(500).optional().default(""),
      reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      startDate: date,
      endDate: date.nullable().optional().default(null),
    })
    .strict()
    .parse(req.body);
  if (b.endDate && b.endDate < b.startDate)
    fail(400, "End date precedes start");
  const r = await transaction(async (tx) => {
    await lockActivePatient(tx, u.id);
    return execute(
      tx,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,instructions,reminder_time,start_date,end_date) VALUES(?,?,?,?,?,?,?)",
      [
        u.id,
        b.medicineName,
        b.doseText,
        b.instructions,
        b.reminderTime + ":00",
        b.startDate,
        b.endDate,
      ],
    );
  });
  send(
    res,
    { id: r.insertId },
    "Reminder saved; notifications are in-app only",
    201,
  );
});
reminders.patch("/:id", async (req, res) => {
  const u = current(req, "patient");
  const b = z.object({ enabled: z.boolean() }).strict().parse(req.body);
  const r = await transaction(async (tx) => {
    await lockActivePatient(tx, u.id);
    return execute(
      tx,
      "UPDATE medication_reminders SET enabled=? WHERE id=? AND patient_id=?",
      [b.enabled, id.parse(req.params.id), u.id],
    );
  });
  if (!r.affectedRows) fail(404, "Reminder not found");
  send(res, null, "Reminder updated");
});
reminders.post("/:id/log", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({ date, status: z.enum(["taken", "skipped"]) })
    .strict()
    .parse(req.body);
  const reminderId = id.parse(req.params.id);
  await transaction(async (tx) => {
    await lockActivePatient(tx, u.id);
    const [m] = await rows<{ startDate: string; endDate: string | null }>(
      tx,
      "SELECT DATE_FORMAT(start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(end_date,'%Y-%m-%d') AS endDate FROM medication_reminders WHERE id=? AND patient_id=? FOR UPDATE",
      [reminderId, u.id],
    );
    if (!m) fail(404, "Reminder not found");
    if (
      b.date < m.startDate ||
      (m.endDate && b.date > m.endDate) ||
      b.date > new Date(Date.now() + 19800000).toISOString().slice(0, 10)
    )
      fail(400, "Date outside scheduled days");
    await execute(
      tx,
      "INSERT INTO medication_logs(reminder_id,occurrence_date,status) VALUES(?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)",
      [reminderId, b.date, b.status],
    );
    if (u.isDemo)
      await execute(
        tx,
        "DELETE FROM demo_reminder_snoozes WHERE reminder_id=? AND occurrence_date=?",
        [reminderId, b.date],
      );
  });
  send(res, null, "Medication log saved");
});
records.get("/", async (req, res) => {
  const u = current(req, "patient", "doctor");
  const patientId = u.role === "doctor" ? id.parse(req.query.patientId) : u.id;
  const data = await transaction(async (tx) => {
    if (u.role === "doctor") {
      const grant = await rows(
        tx,
        "SELECT c.id FROM consent_records c JOIN doctors d ON d.user_id=c.grantee_id JOIN users p ON p.id=c.patient_id WHERE c.patient_id=? AND c.grantee_id=? AND c.scope='medical_records' AND c.revoked_at IS NULL AND c.expires_at>UTC_TIMESTAMP() AND p.is_active=TRUE AND p.is_demo=d.is_demo AND p.is_demo=? AND (d.verified OR (d.is_demo AND ?)) LIMIT 1 FOR SHARE",
        [patientId, u.id, u.isDemo, u.isDemo],
      );
      if (!grant.length)
        fail(403, "Active patient consent and verified provider required");
    }
    const data = await rows(
      tx,
      "SELECT id,title,category,content,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM medical_records WHERE patient_id=? ORDER BY created_at DESC LIMIT 100",
      [patientId],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','medical_records',?)",
      [u.id, String(patientId)],
    );
    return data;
  });
  send(res, data);
});
records.post("/", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({
      title: text(160),
      category: z.literal("patient_note").default("patient_note"),
      content: text(10000),
    })
    .strict()
    .parse(req.body);
  const r = await transaction(async (tx) => {
    await lockActivePatient(tx, u.id);
    const r = await execute(
      tx,
      "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,?,?,?,?)",
      [u.id, u.id, b.title, b.category, b.content],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'create','medical_record',?)",
      [u.id, String(r.insertId)],
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Personal note saved; not a clinician record",
    201,
  );
});
consents.get("/", async (req, res) => {
  const u = current(req, "patient");
  send(
    res,
    await rows(
      pool,
      "SELECT c.id,u.display_name AS granteeName,c.scope,CONCAT(DATE_FORMAT(c.expires_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS expiresAt,CONCAT(DATE_FORMAT(c.revoked_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS revokedAt FROM consent_records c JOIN users u ON u.id=c.grantee_id WHERE c.patient_id=? ORDER BY c.created_at DESC LIMIT 100",
      [u.id],
    ),
  );
});
consents.post("/", async (req, res) => {
  const u = current(req, "patient");
  const b = z
    .object({
      doctorId: id,
      scope: z.enum(["medical_records", "prescriptions"]),
      expiresAt: timestamp,
    })
    .strict()
    .parse(req.body);
  const dt = new Date(b.expiresAt.replace(" ", "T") + "Z").getTime();
  if (dt <= Date.now() || dt > Date.now() + 30 * 86400000)
    fail(400, "Choose expiry within 30 days");
  const [hint] = await rows<{ userId: number }>(
    pool,
    "SELECT user_id AS userId FROM doctors WHERE id=?",
    [b.doctorId],
  );
  if (!hint) fail(404, "Provider unavailable");
  const r = await transaction(async (tx) => {
    for (const uid of [u.id, Number(hint.userId)].sort((a, b) => a - b)) {
      if (uid === u.id) {
        await lockActivePatient(tx, u.id);
        continue;
      }
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM users WHERE id=? AND role='doctor' AND is_active=TRUE AND is_demo=? FOR UPDATE",
            [uid, u.isDemo],
          )
        ).length
      )
        fail(404, "Provider unavailable");
    }
    const [d] = await rows<{ userId: number }>(
      tx,
      "SELECT d.user_id AS userId FROM doctors d JOIN users du ON du.id=d.user_id AND du.role='doctor' AND du.is_active=TRUE AND du.is_demo=? WHERE d.id=? AND d.user_id=? AND d.is_demo=? AND (d.verified=TRUE OR (d.is_demo=TRUE AND ?)) FOR SHARE",
      [
        u.isDemo,
        b.doctorId,
        hint.userId,
        u.isDemo,
        u.isDemo && config.ENABLE_DEMO_DATA,
      ],
    );
    if (!d || d.userId === u.id) fail(404, "Provider unavailable");
    const r = await execute(
      tx,
      "INSERT INTO consent_records(patient_id,grantee_id,scope,expires_at) VALUES(?,?,?,?)",
      [u.id, d.userId, b.scope, b.expiresAt],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'grant','consent',?)",
      [u.id, String(r.insertId)],
    );
    return r;
  });
  send(res, { id: r.insertId }, "Consent granted", 201);
});
consents.patch("/:id/revoke", async (req, res) => {
  const u = current(req, "patient");
  const cid = id.parse(req.params.id);
  await transaction(async (tx) => {
    const r = await execute(
      tx,
      "UPDATE consent_records SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND patient_id=? AND revoked_at IS NULL",
      [cid, u.id],
    );
    if (!r.affectedRows) fail(404, "Active consent not found");
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'revoke','consent',?)",
      [u.id, String(cid)],
    );
  });
  send(res, null, "Access revoked");
});
async function notificationPreferences(uid: number) {
  const [p] = await rows<{ unreadOnly: number; pageSize: number }>(
    pool,
    "SELECT unread_only AS unreadOnly,page_size AS pageSize FROM notification_preferences WHERE user_id=?",
    [uid],
  );
  return { unreadOnly: Boolean(p?.unreadOnly), pageSize: p?.pageSize ?? 100 };
}
notifications.get("/", async (req, res) => {
  const u = current(req);
  const p = await notificationPreferences(u.id);
  send(
    res,
    await rows(
      pool,
      `SELECT id,title,body,CONCAT(DATE_FORMAT(read_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS readAt,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM notification_events WHERE user_id=? AND (?=FALSE OR read_at IS NULL) ORDER BY created_at DESC,id DESC LIMIT ?`,
      [u.id, p.unreadOnly, p.pageSize],
    ),
  );
});
notifications.get("/preferences", async (req, res) =>
  send(res, await notificationPreferences(current(req).id)),
);
notifications.patch("/preferences", async (req, res) => {
  const u = current(req),
    b = z
      .object({
        unreadOnly: z.boolean(),
        pageSize: z.union([z.literal(25), z.literal(50), z.literal(100)]),
      })
      .strict()
      .parse(req.body);
  await transaction(async (tx) => {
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
    await execute(
      tx,
      "INSERT INTO notification_preferences(user_id,unread_only,page_size) VALUES(?,?,?) ON DUPLICATE KEY UPDATE unread_only=VALUES(unread_only),page_size=VALUES(page_size)",
      [u.id, b.unreadOnly, b.pageSize],
    );
  });
  send(res, b, "In-app notification display preferences saved");
});
notifications.patch("/read-all", async (req, res) => {
  const u = current(req);
  z.object({})
    .strict()
    .parse(req.body || {});
  const result = await execute(
    pool,
    "UPDATE notification_events SET read_at=UTC_TIMESTAMP() WHERE user_id=? AND read_at IS NULL",
    [u.id],
  );
  send(
    res,
    { markedRead: result.affectedRows },
    "Own notifications marked read",
  );
});
notifications.patch("/:id/read", async (req, res) => {
  const u = current(req);
  const r = await execute(
    pool,
    "UPDATE notification_events SET read_at=COALESCE(read_at,UTC_TIMESTAMP()) WHERE id=? AND user_id=?",
    [id.parse(req.params.id), u.id],
  );
  if (!r.affectedRows) fail(404, "Notification not found");
  send(res, null, "Notification marked read");
});
support.get("/", async (req, res) => {
  const u = current(req);
  send(
    res,
    await rows(
      pool,
      "SELECT t.id,t.subject,t.message,t.status,CONCAT(DATE_FORMAT(t.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt,sc.ticket_id IS NOT NULL AS sharedWithSupport FROM support_tickets t LEFT JOIN support_demo_scope sc ON sc.ticket_id=t.id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 100",
      [u.id],
    ),
  );
});
support.post("/", async (req, res) => {
  const u = current(req);
  const b = z
    .object({
      subject: text(180),
      message: text(5000),
      shareWithSupport: z.boolean().optional().default(false),
    })
    .strict()
    .parse(req.body);
  if (b.shareWithSupport && (!u.isDemo || !config.ENABLE_DEMO_DATA))
    fail(403, "Only synthetic demo tickets can be shared with demo support");
  const r = await transaction(async (tx) => {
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
    const r = await execute(
      tx,
      "INSERT INTO support_tickets(user_id,subject,message) VALUES(?,?,?)",
      [u.id, b.subject, b.message],
    );
    if (b.shareWithSupport)
      await execute(tx, "INSERT INTO support_demo_scope(ticket_id) VALUES(?)", [
        r.insertId,
      ]);
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'create','support_ticket',?)",
      [u.id, String(r.insertId)],
    );
    return r;
  });
  send(res, { id: r.insertId }, "Support ticket opened", 201);
});
