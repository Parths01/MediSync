import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { requireAuth, current, type AuthRequest } from "../accounts/auth.js";
import { pool, rows, execute, transaction } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { todayIST } from "../patients/patient-extended.js";
import {
  localJobAllowed,
  runTrackedLocalJob,
  noEffects,
} from "../jobs/demo-local-job-controls.js";
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const prefs = z
  .object({
    reminderDelivery: z.boolean(),
    quietStart: time.nullable(),
    quietEnd: time.nullable(),
  })
  .strict()
  .refine(
    (x) =>
      (x.quietStart === null && x.quietEnd === null) ||
      (x.quietStart !== null &&
        x.quietEnd !== null &&
        x.quietStart !== x.quietEnd),
    "Quiet hours require two distinct times or both empty",
  );
const demo = (req: AuthRequest, patient = false) => {
  const u = patient ? current(req, "patient") : current(req);
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic demo workspace required");
  return u;
};
function istTime(now: number) {
  return new Date(now + 19800000).toISOString().slice(11, 16);
}
export function quietAt(now: string, start: string | null, end: string | null) {
  return (
    start !== null &&
    end !== null &&
    (start < end ? now >= start && now < end : now >= start || now < end)
  );
}
async function deliveryPrefs(uid: number) {
  const [x] = await rows<{
    reminderDelivery: number;
    quietStart: string | null;
    quietEnd: string | null;
  }>(
    pool,
    "SELECT reminder_delivery AS reminderDelivery,TIME_FORMAT(quiet_start,'%H:%i') AS quietStart,TIME_FORMAT(quiet_end,'%H:%i') AS quietEnd FROM demo_notification_delivery_preferences WHERE user_id=?",
    [uid],
  );
  return {
    reminderDelivery: Boolean(x?.reminderDelivery),
    quietStart: x?.quietStart ?? null,
    quietEnd: x?.quietEnd ?? null,
  };
}
export async function deliverDueReminders(uid: number, now = Date.now()) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA) return 0;
  const date = todayIST(now),
    time = istTime(now),
    nowSql = new Date(now).toISOString().slice(0, 19).replace("T", " ");
  return transaction(async (tx) => {
    const [u] = await rows(
      tx,
      "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
      [uid],
    );
    if (!u) return 0;
    if (!(await localJobAllowed(tx, "reminder_delivery"))) return 0;
    const [p] = await rows<{
      enabled: number;
      start: string | null;
      end: string | null;
    }>(
      tx,
      "SELECT reminder_delivery AS enabled,TIME_FORMAT(quiet_start,'%H:%i') AS start,TIME_FORMAT(quiet_end,'%H:%i') AS end FROM demo_notification_delivery_preferences WHERE user_id=? FOR UPDATE",
      [uid],
    );
    if (!p?.enabled || quietAt(time, p.start, p.end)) return 0;
    const due = await rows<{ id: number }>(
      tx,
      "SELECT r.id FROM medication_reminders r WHERE r.patient_id=? AND r.enabled=TRUE AND r.start_date<=? AND (r.end_date IS NULL OR r.end_date>=?) AND r.reminder_time<=? AND NOT EXISTS(SELECT 1 FROM medication_logs l WHERE l.reminder_id=r.id AND l.occurrence_date=?) AND NOT EXISTS(SELECT 1 FROM demo_reminder_delivery_receipts x WHERE x.reminder_id=r.id AND x.occurrence_date=?) AND NOT EXISTS(SELECT 1 FROM demo_reminder_snoozes s WHERE s.reminder_id=r.id AND s.occurrence_date=? AND s.snoozed_until>?) ORDER BY r.id LIMIT 100 FOR UPDATE",
      [uid, date, date, time + ":00", date, date, date, nowSql],
    );
    let count = 0;
    for (const m of due) {
      if (
        (
          await rows(
            tx,
            "SELECT reminder_id FROM medication_logs WHERE reminder_id=? AND occurrence_date=? FOR UPDATE",
            [m.id, date],
          )
        ).length
      )
        continue;
      if (
        (
          await rows(
            tx,
            "SELECT reminder_id FROM demo_reminder_snoozes WHERE reminder_id=? AND occurrence_date=? AND snoozed_until>? FOR UPDATE",
            [m.id, date, nowSql],
          )
        ).length
      )
        continue;
      if (
        (
          await rows(
            tx,
            "SELECT notification_id FROM demo_reminder_delivery_receipts WHERE reminder_id=? AND occurrence_date=? FOR UPDATE",
            [m.id, date],
          )
        ).length
      )
        continue;
      const n = await execute(
        tx,
        "INSERT INTO notification_events(user_id,title,body) VALUES(?,'An in-app reminder is due','Open your private reminders page to review your own previously entered schedule. No medication advice.')",
        [uid],
      );
      await execute(
        tx,
        "INSERT INTO demo_notification_event_types(notification_id,category) VALUES(?,'reminder')",
        [n.insertId],
      );
      await execute(
        tx,
        "INSERT INTO demo_reminder_delivery_receipts(reminder_id,occurrence_date,notification_id) VALUES(?,?,?)",
        [m.id, date, n.insertId],
      );
      count++;
    }
    return count;
  });
}
export const notificationDelivery = Router();

notificationDelivery.get(
  "/delivery-preferences",
  requireAuth,
  async (req, res) => send(res, await deliveryPrefs(demo(req, true).id)),
);
notificationDelivery.patch(
  "/delivery-preferences",
  requireAuth,
  async (req, res) => {
    const u = demo(req, true),
      b = prefs.parse(req.body);
    await transaction(async (tx) => {
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE AND role='patient' FOR UPDATE",
            [u.id],
          )
        ).length
      )
        fail(403, "Demo patient unavailable");
      await execute(
        tx,
        "INSERT INTO demo_notification_delivery_preferences(user_id,reminder_delivery,quiet_start,quiet_end) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE reminder_delivery=VALUES(reminder_delivery),quiet_start=VALUES(quiet_start),quiet_end=VALUES(quiet_end)",
        [
          u.id,
          b.reminderDelivery,
          b.quietStart === null ? null : b.quietStart + ":00",
          b.quietEnd === null ? null : b.quietEnd + ":00",
        ],
      );
    });
    send(res, b, "Optional local in-app delivery preference saved");
  },
);
notificationDelivery.post("/check-reminders", requireAuth, async (req, res) => {
  const u = demo(req, true);
  z.object({})
    .strict()
    .parse(req.body ?? {});
  send(
    res,
    { createdCount: await deliverDueReminders(u.id) },
    "Local in-app check complete; no external delivery",
  );
});
notificationDelivery.get("/inbox", requireAuth, async (req, res) => {
  const u = demo(req),
    q = z
      .object({
        category: z.enum(["all", "general", "reminder"]).default("all"),
        page: z.coerce.number().int().min(1).max(50).default(1),
        limit: z
          .union([z.literal("25"), z.literal("50"), z.literal("100")])
          .default("25")
          .transform(Number),
        unreadOnly: z
          .enum(["true", "false"])
          .default("false")
          .transform((x) => x === "true"),
      })
      .strict()
      .parse(req.query);
  const data = await rows(
    pool,
    "SELECT n.id,n.title,n.body,COALESCE(t.category,'general') AS category,CONCAT(DATE_FORMAT(n.read_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS readAt,CONCAT(DATE_FORMAT(n.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM notification_events n LEFT JOIN demo_notification_event_types t ON t.notification_id=n.id WHERE n.user_id=? AND (?='all' OR COALESCE(t.category,'general')=?) AND (?=FALSE OR n.read_at IS NULL) ORDER BY n.created_at DESC,n.id DESC LIMIT ? OFFSET ?",
    [
      u.id,
      q.category,
      q.category,
      q.unreadOnly,
      q.limit + 1,
      (q.page - 1) * q.limit,
    ],
  );
  send(res, {
    items: data.slice(0, q.limit),
    page: q.page,
    limit: q.limit,
    hasMore: data.length > q.limit,
  });
});
export function startDemoReminderDelivery() {
  if (
    !config.ENABLE_DEMO_LOCAL_REMINDER_DELIVERY ||
    config.NODE_ENV !== "development" ||
    !config.ENABLE_DEMO_DATA
  )
    return () => {};
  let running = false,
    last = 0;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runTrackedLocalJob("reminder_delivery", "SCHEDULED", async () => {
        const batch = await rows<{ id: number }>(
          pool,
          "SELECT u.id FROM users u JOIN demo_notification_delivery_preferences p ON p.user_id=u.id WHERE u.id>? AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role='patient' AND p.reminder_delivery=TRUE ORDER BY u.id LIMIT 100",
          [last],
        );
        let createdCount = 0;
        for (const u of batch) {
          last = u.id;
          createdCount += await deliverDueReminders(Number(u.id));
        }
        if (batch.length < 100) last = 0;
        return { ...noEffects(), processedCount: batch.length, createdCount };
      });
    } catch {
      console.error("Local demo reminder check unavailable");
    } finally {
      running = false;
    }
  };
  const ticker = setInterval(() => void run(), 60000);
  ticker.unref();
  return () => clearInterval(ticker);
}
