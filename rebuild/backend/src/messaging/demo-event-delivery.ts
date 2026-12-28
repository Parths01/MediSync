import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { execute, rows, transaction, pool, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { quietAt } from "./inapp-delivery.js";
import { readLocalControls } from "../jobs/demo-local-job-controls.js";
import { id, date } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
const messages = {
  ACCOUNT_VERIFIED: "Synthetic account verification recorded",
  ACCOUNT_RECOVERY: "Synthetic account recovery recorded",
  INVOICE_CREATED: "Fictional invoice exercise created",
  PAYMENT_EXERCISE: "Fictional payment exercise updated",
  REFUND_EXERCISE: "Fictional refund exercise updated",
  CLAIM_CREATED: "Fictional insurance scenario created",
  CLAIM_STATUS: "Fictional insurance scenario updated",
  HOSPITAL_JOURNEY: "Fictional hospital workflow updated",
  EMERGENCY_EXERCISE: "Fictional training log updated",
  WAITLIST_STATUS: "Fictional waitlist workflow updated",
  QUEUE_STATUS: "Fictional queue workflow updated",
  PASSWORD_CHANGED: "Synthetic account password changed",
  APPOINTMENT_CONFIRMED: "Fictional appointment confirmation recorded",
  APPOINTMENT_RESCHEDULED: "Fictional appointment time updated",
  APPOINTMENT_CANCELLED: "Fictional appointment cancellation recorded",
  APPOINTMENT_REMINDER: "Fictional appointment reminder due",
  PROVIDER_AVAILABILITY_CHANGED:
    "Saved fictional provider has a current available time",
  PRESCRIPTION_SHARED: "Fictional prescription draft shared",
  LAB_REPORT_SHARED: "Fictional laboratory metadata shared",
  PHARMACY_REQUEST_UPDATED: "Fictional pharmacy request updated",
  NEW_MESSAGE: "Synthetic private conversation updated",
  SECURITY_ALERT: "Synthetic account security panel updated",
  SUPPORT_TICKET_UPDATED: "Synthetic support ticket updated",
} as const;
export type DemoEvent = keyof typeof messages;
const local = () => config.NODE_ENV !== "production" && config.ENABLE_DEMO_DATA;
async function enqueueRow(
  tx: Sql,
  uid: number,
  type: DemoEvent,
  sourceKey: string,
) {
  if (!local()) return null;
  if (
    typeof sourceKey !== "string" ||
    sourceKey.length < 1 ||
    sourceKey.length > 128
  )
    throw Error("Invalid internal event key");
  // Stable owner lock serializes absent/present preference with owner updates.
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length
  )
    return null;
  const [p] = await rows<{ enabled: number }>(
    tx,
    "SELECT enabled FROM demo_event_delivery_preferences WHERE user_id=? FOR UPDATE",
    [uid],
  );
  if (!p?.enabled) return null;
  const hash = createHash("sha256")
    .update(type + ":" + sourceKey)
    .digest("hex");
  await execute(
    tx,
    "INSERT INTO demo_event_outbox(user_id,event_type,dedup_key) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=id",
    [uid, type, hash],
  );
  const [r] = await rows<{ id: number }>(
    tx,
    "SELECT id FROM demo_event_outbox WHERE user_id=? AND event_type=? AND dedup_key=? FOR SHARE",
    [uid, type, hash],
  );
  if (!r) fail(503, "Local event receipt unavailable");
  return Number(r.id);
}
export async function enqueueDemoEvent(
  tx: Sql,
  uid: number,
  type: DemoEvent,
  sourceKey: string,
): Promise<boolean> {
  return (await enqueueRow(tx, uid, type, sourceKey)) !== null;
}
// Preserve the original baseline inbox notice when a synthetic recipient has
// not opted in. For an opted-in recipient, the durable outbox is the sole path.
export async function notifyDemoEventOrLegacy(
  tx: Sql,
  uid: number,
  type: DemoEvent,
  sourceKey: string,
  title: string,
  body: string,
): Promise<void> {
  if (await enqueueDemoEvent(tx, uid, type, sourceKey)) return;
  await execute(
    tx,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
    [uid, title, body],
  );
}
export const demoEventDelivery = Router(),
  demoEventStatus = Router();
demoEventDelivery.use(requireAuth);
demoEventStatus.use(requireAuth);
function actor(req: AuthRequest, admin = false) {
  const u = admin ? current(req, "super_admin") : current(req);
  if (!local() || !u.isDemo) fail(403, "Synthetic workspace required");
  return u;
}
async function lock(tx: Sql, uid: number, required = true) {
  const active = Boolean(
    (
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length,
  );
  if (!active && required) fail(403, "Synthetic account unavailable");
  return active;
}
async function pref(tx: Sql, uid: number) {
  const [p] = await rows<{ enabled: number }>(
    tx,
    "SELECT enabled FROM demo_event_delivery_preferences WHERE user_id=? FOR UPDATE",
    [uid],
  );
  return Boolean(p?.enabled);
}
async function history(uid: number) {
  return transaction(async (tx) => {
    await lock(tx, uid);
    const enabled = await pref(tx, uid);
    const [automatic] = await rows<{ enabled: number }>(
      tx,
      "SELECT automatic_enabled AS enabled FROM demo_event_delivery_preferences WHERE user_id=?",
      [uid],
    );
    const items = await rows(
      tx,
      "SELECT id,event_type AS event,status,attempts,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt,CONCAT(DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt FROM demo_event_outbox WHERE user_id=? ORDER BY id DESC LIMIT 100",
      [uid],
    );
    return {
      enabled,
      automatic: enabled && Boolean(automatic?.enabled),
      automaticAvailable: config.ENABLE_DEMO_QUEUE,
      items,
      availableEvents: Object.keys(messages),
    };
  });
}
demoEventDelivery.get("/", async (req, res) =>
  send(res, await history(actor(req).id)),
);
const eventNames = Object.keys(messages) as [DemoEvent, ...DemoEvent[]];
const eventStatuses = [
  "PENDING",
  "RETRY",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
] as const;
demoEventDelivery.get("/history", async (req, res) => {
  const u = actor(req);
  const q = listQuery
    .pick({ page: true, limit: true })
    .extend({
      sort: z.enum(["recent", "oldest"]).default("recent"),
      status: z.enum(["all", ...eventStatuses]).default("all"),
      event: z.enum(eventNames).optional(),
    })
    .strict()
    .parse(req.query);
  const data = await transaction(async (tx) => {
    await lock(tx, u.id);
    const source =
      "SELECT id,event_type AS event,event_type AS title,status,attempts,created_at AS observedAt,updated_at AS updatedAt,next_attempt_at AS nextAttemptAt FROM demo_event_outbox WHERE user_id=?" +
      (q.event ? " AND event_type=?" : "");
    return scopedPage(
      tx,
      source,
      [u.id, ...(q.event ? [q.event] : [])],
      q,
      "x.id,x.event,x.status,x.attempts,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt,CONCAT(DATE_FORMAT(x.updatedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt,CASE WHEN x.status IN ('PENDING','RETRY') THEN CONCAT(DATE_FORMAT(x.nextAttemptAt,'%Y-%m-%dT%H:%i:%s'),'Z') ELSE NULL END AS nextAttemptAt",
    );
  });
  send(res, data);
});
demoEventDelivery.patch("/preference", async (req, res) => {
  const u = actor(req),
    b = z
      .object({ enabled: z.boolean(), automatic: z.boolean().optional() })
      .strict()
      .parse(req.body);
  if (b.automatic === true && (!b.enabled || !config.ENABLE_DEMO_QUEUE))
    fail(409, "Automatic local delivery is not configured");
  await transaction(async (tx) => {
    await lock(tx, u.id);
    await execute(
      tx,
      "INSERT INTO demo_event_delivery_preferences(user_id,enabled,automatic_enabled) VALUES(?,?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled),automatic_enabled=CASE WHEN VALUES(enabled)=FALSE THEN FALSE WHEN ? IS NULL THEN automatic_enabled ELSE VALUES(automatic_enabled) END",
      [u.id, b.enabled, b.enabled && Boolean(b.automatic), b.automatic ?? null],
    );
    if (!b.enabled)
      await execute(
        tx,
        "UPDATE demo_event_outbox SET status='CANCELLED' WHERE user_id=? AND status IN ('PENDING','RETRY')",
        [u.id],
      );
  });
  send(res, await history(u.id));
});
async function dueView(tx: Sql, uid: number) {
  const [p] = await rows<{ enabled: number }>(
    tx,
    "SELECT appointment_reminders_enabled AS enabled FROM demo_event_delivery_preferences WHERE user_id=?",
    [uid],
  );
  const providers = await rows<{ doctorId: number; enabled: number }>(
    tx,
    "SELECT d.id AS doctorId,s.doctor_id IS NOT NULL AS enabled FROM favorite_doctors f JOIN doctors d ON d.id=f.doctor_id AND d.is_demo=TRUE JOIN users u ON u.id=d.user_id AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role='doctor' LEFT JOIN demo_provider_availability_subscriptions s ON s.patient_id=f.patient_id AND s.doctor_id=f.doctor_id WHERE f.patient_id=? ORDER BY d.id LIMIT 101",
    [uid],
  );
  return {
    appointmentReminders: Boolean(p?.enabled),
    savedProviders: providers.slice(0, 100).map((x) => ({
      doctorId: Number(x.doctorId),
      enabled: Boolean(x.enabled),
    })),
    hasMore: providers.length > 100,
  };
}
function dueOwner(req: AuthRequest) {
  const u = actor(req);
  if (u.role !== "patient")
    fail(403, "Own fictional patient due preferences only");
  return u;
}
demoEventDelivery.get("/due-preferences", async (req, res) => {
  const u = dueOwner(req);
  z.object({}).strict().parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id);
      return dueView(tx, u.id);
    }),
  );
});
demoEventDelivery.patch("/due-preferences", async (req, res) => {
  const u = dueOwner(req),
    b = z
      .object({ appointmentReminders: z.boolean() })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id);
      await execute(
        tx,
        "INSERT INTO demo_event_delivery_preferences(user_id,appointment_reminders_enabled) VALUES(?,?) ON DUPLICATE KEY UPDATE appointment_reminders_enabled=VALUES(appointment_reminders_enabled)",
        [u.id, b.appointmentReminders],
      );
      if (!b.appointmentReminders)
        await execute(
          tx,
          "UPDATE demo_event_outbox SET status='CANCELLED' WHERE user_id=? AND event_type='APPOINTMENT_REMINDER' AND status IN ('PENDING','RETRY')",
          [u.id],
        );
      return dueView(tx, u.id);
    }),
  );
});
demoEventDelivery.patch(
  "/provider-subscriptions/:doctorId",
  async (req, res) => {
    const u = dueOwner(req),
      did = id.parse(req.params.doctorId),
      b = z.object({ enabled: z.boolean() }).strict().parse(req.body);
    await transaction(async (tx) => {
      await lock(tx, u.id);
      if (b.enabled) {
        if (
          !(
            await rows(
              tx,
              "SELECT d.id FROM favorite_doctors f JOIN doctors d ON d.id=f.doctor_id AND d.is_demo=TRUE JOIN users u ON u.id=d.user_id AND u.is_demo=TRUE AND u.role='doctor' AND u.is_active=TRUE WHERE f.patient_id=? AND f.doctor_id=? FOR SHARE",
              [u.id, did],
            )
          ).length
        )
          fail(404, "Saved fictional provider unavailable");
        const own = await rows(
          tx,
          "SELECT doctor_id FROM demo_provider_availability_subscriptions WHERE patient_id=? ORDER BY doctor_id LIMIT 21 FOR UPDATE",
          [u.id],
        );
        if (
          own.length >= 20 &&
          !(
            await rows(
              tx,
              "SELECT doctor_id FROM demo_provider_availability_subscriptions WHERE patient_id=? AND doctor_id=?",
              [u.id, did],
            )
          ).length
        )
          fail(409, "Saved provider alert subscription limit reached");
        await execute(
          tx,
          "INSERT INTO demo_provider_availability_subscriptions(patient_id,doctor_id) VALUES(?,?) ON DUPLICATE KEY UPDATE doctor_id=doctor_id",
          [u.id, did],
        );
      } else {
        await execute(
          tx,
          "DELETE FROM demo_provider_availability_subscriptions WHERE patient_id=? AND doctor_id=?",
          [u.id, did],
        );
        await execute(
          tx,
          "UPDATE demo_event_outbox e JOIN demo_event_due_sources g ON g.outbox_id=e.id SET e.status='CANCELLED' WHERE e.user_id=? AND g.kind='PROVIDER_AVAILABILITY_CHANGED' AND g.doctor_id=? AND e.status IN ('PENDING','RETRY')",
          [u.id, did],
        );
      }
    });
    send(res, { doctorId: did, enabled: b.enabled });
  },
);
async function eligible(tx: Sql, uid: number, at: number, automatic = false) {
  if (!(await lock(tx, uid, !automatic))) return false;
  if (!(await pref(tx, uid)) || (await readLocalControls(tx)).maintenancePaused)
    return false;
  if (
    automatic &&
    (!config.ENABLE_DEMO_QUEUE ||
      !(
        await rows(
          tx,
          "SELECT user_id FROM demo_event_delivery_preferences WHERE user_id=? AND enabled=TRUE AND automatic_enabled=TRUE FOR UPDATE",
          [uid],
        )
      ).length)
  )
    return false;
  const [quiet] = await rows<{ start: string | null; end: string | null }>(
    tx,
    "SELECT TIME_FORMAT(quiet_start,'%H:%i') AS start,TIME_FORMAT(quiet_end,'%H:%i') AS end FROM demo_notification_delivery_preferences WHERE user_id=? FOR SHARE",
    [uid],
  );
  return (
    !quiet ||
    !quietAt(
      new Date(at + 19800000).toISOString().slice(11, 16),
      quiet.start,
      quiet.end,
    )
  );
}
const sqlTime = (at: number) =>
  new Date(at).toISOString().slice(0, 19).replace("T", " ");
type Due = {
  appointmentId: number | null;
  slotId: number;
  doctorId: number;
  rescheduleId: number | null;
};
const appointmentDueSql =
  "SELECT a.id AS appointmentId,sl.id AS slotId,d.id AS doctorId,NULL AS rescheduleId FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor' JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE AND p.role='patient' JOIN demo_event_delivery_preferences pr ON pr.user_id=p.id AND pr.appointment_reminders_enabled=TRUE WHERE a.patient_id=? AND a.status='CONFIRMED' AND sl.enabled=TRUE AND sl.starts_at>? AND sl.starts_at<=?";
async function latestReschedule(tx: Sql, appointmentId: number | null) {
  const [r] = await rows<{ id: number }>(
    tx,
    "SELECT id FROM appointment_reschedules WHERE appointment_id=? ORDER BY id DESC LIMIT 1 FOR SHARE",
    [appointmentId],
  );
  return r?.id ?? null;
}
const availabilitySql =
  "SELECT NULL AS appointmentId,sl.id AS slotId,d.id AS doctorId,NULL AS rescheduleId FROM demo_provider_availability_subscriptions sub JOIN favorite_doctors f ON f.patient_id=sub.patient_id AND f.doctor_id=sub.doctor_id JOIN doctors d ON d.id=sub.doctor_id AND d.is_demo=TRUE AND d.consultation_fee_paise=0 JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor' JOIN appointment_slots sl ON sl.doctor_id=d.id AND sl.enabled=TRUE WHERE sub.patient_id=? AND sub.doctor_id=? AND sl.starts_at>? AND sl.starts_at<=? AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.active_slot=sl.id) AND NOT EXISTS(SELECT 1 FROM demo_hospital_service_settings x WHERE x.hospital_id=d.organization_id AND x.appointments_open=FALSE) AND NOT EXISTS(SELECT 1 FROM demo_provider_leaves x WHERE x.doctor_id=d.id AND x.status='ACTIVE' AND sl.starts_at<DATE_SUB(DATE_ADD(x.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(x.start_date,INTERVAL 330 MINUTE))";
// The slot and doctor rows are locked by the outer availability query.
// Booking and leave writers lock those same anchors; hospital setting writers
// lock the organization before updating/inserting its settings row.
async function lockAvailabilitySources(tx: Sql, d: Due) {
  const [slot] = await rows<{
    organizationId: number | null;
    startsAt: string;
    endsAt: string;
  }>(
    tx,
    "SELECT d.organization_id AS organizationId,DATE_FORMAT(sl.starts_at,'%Y-%m-%d %H:%i:%s') AS startsAt,DATE_FORMAT(sl.ends_at,'%Y-%m-%d %H:%i:%s') AS endsAt FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id WHERE sl.id=? AND d.id=? AND sl.enabled=TRUE FOR SHARE",
    [d.slotId, d.doctorId],
  );
  if (!slot) return false;
  if (slot.organizationId !== null) {
    const hospital = await rows(
      tx,
      "SELECT id FROM organizations WHERE id=? AND type='hospital' AND is_demo=TRUE FOR SHARE",
      [slot.organizationId],
    );
    if (!hospital.length) return false;
    const [settings] = await rows<{ appointmentsOpen: number }>(
      tx,
      "SELECT appointments_open AS appointmentsOpen FROM demo_hospital_service_settings WHERE hospital_id=? FOR SHARE",
      [slot.organizationId],
    );
    if (settings && !settings.appointmentsOpen) return false;
  }
  if (
    (
      await rows(
        tx,
        "SELECT id FROM appointments WHERE active_slot=? FOR SHARE",
        [d.slotId],
      )
    ).length
  )
    return false;
  return !(
    await rows(
      tx,
      "SELECT id FROM demo_provider_leaves WHERE doctor_id=? AND status='ACTIVE' AND ?<DATE_SUB(DATE_ADD(end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND ?>DATE_SUB(start_date,INTERVAL 330 MINUTE) FOR SHARE",
      [d.doctorId, slot.startsAt, slot.endsAt],
    )
  ).length;
}
type DueKind = "APPOINTMENT_REMINDER" | "PROVIDER_AVAILABILITY_CHANGED";
async function enqueueDue(tx: Sql, uid: number, kind: DueKind, d: Due) {
  const key =
    kind === "APPOINTMENT_REMINDER"
      ? "appointment:" +
        d.appointmentId +
        ":" +
        d.slotId +
        ":" +
        (d.rescheduleId ?? 0)
      : "slot:" + d.doctorId + ":" + d.slotId;
  const oid = await enqueueRow(tx, uid, kind, key);
  if (oid !== null)
    await execute(
      tx,
      "INSERT INTO demo_event_due_sources(outbox_id,kind,appointment_id,slot_id,doctor_id,reschedule_id) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE outbox_id=outbox_id",
      [oid, kind, d.appointmentId, d.slotId, d.doctorId, d.rescheduleId],
    );
}
async function discoverDue(tx: Sql, uid: number, at: number) {
  const reminders = await rows<Due>(
    tx,
    appointmentDueSql + " ORDER BY sl.starts_at,a.id LIMIT 100 FOR SHARE",
    [uid, sqlTime(at), sqlTime(at + 86400000)],
  );
  let newReminders = 0;
  // Scan at most 100 current appointments, enqueue at most 20 unseen versions.
  for (const d of reminders) {
    d.rescheduleId = await latestReschedule(tx, d.appointmentId);
    const hash = createHash("sha256")
      .update(
        `APPOINTMENT_REMINDER:appointment:${d.appointmentId}:${d.slotId}:${d.rescheduleId ?? 0}`,
      )
      .digest("hex");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_event_outbox WHERE user_id=? AND event_type='APPOINTMENT_REMINDER' AND dedup_key=? FOR SHARE",
          [uid, hash],
        )
      ).length
    )
      continue;
    await enqueueDue(tx, uid, "APPOINTMENT_REMINDER", d);
    if (++newReminders >= 20) break;
  }
  const subscriptions = await rows<{ doctorId: number }>(
    tx,
    "SELECT doctor_id AS doctorId FROM demo_provider_availability_subscriptions WHERE patient_id=? ORDER BY doctor_id LIMIT 20 FOR SHARE",
    [uid],
  );
  for (const sub of subscriptions) {
    const [d] = await rows<Due>(
      tx,
      availabilitySql +
        " AND NOT EXISTS(SELECT 1 FROM demo_event_outbox e WHERE e.user_id=sub.patient_id AND e.event_type='PROVIDER_AVAILABILITY_CHANGED' AND e.dedup_key=SHA2(CONCAT('PROVIDER_AVAILABILITY_CHANGED:slot:',d.id,':',sl.id),256)) ORDER BY sl.starts_at,sl.id LIMIT 1 FOR SHARE",
      [uid, sub.doctorId, sqlTime(at), sqlTime(at + 7 * 86400000)],
    );
    if (d && (await lockAvailabilitySources(tx, d)))
      await enqueueDue(tx, uid, "PROVIDER_AVAILABILITY_CHANGED", d);
  }
}
async function currentDue(
  tx: Sql,
  uid: number,
  oid: number,
  kind: DemoEvent,
  at: number,
) {
  if (
    kind !== "APPOINTMENT_REMINDER" &&
    kind !== "PROVIDER_AVAILABILITY_CHANGED"
  )
    return true;
  const [g] = await rows<Due & { kind: DueKind }>(
    tx,
    "SELECT kind,appointment_id AS appointmentId,slot_id AS slotId,doctor_id AS doctorId,reschedule_id AS rescheduleId FROM demo_event_due_sources WHERE outbox_id=? FOR SHARE",
    [oid],
  );
  if (!g || g.kind !== kind) return false;
  if (kind === "APPOINTMENT_REMINDER") {
    const [d] = await rows<Due>(
      tx,
      appointmentDueSql + " AND a.id=? AND sl.id=? AND d.id=? FOR SHARE",
      [
        uid,
        sqlTime(at),
        sqlTime(at + 86400000),
        g.appointmentId,
        g.slotId,
        g.doctorId,
      ],
    );
    return Boolean(
      d &&
      Number((await latestReschedule(tx, d.appointmentId)) ?? 0) ===
        Number(g.rescheduleId ?? 0),
    );
  }
  const [d] = await rows<Due>(tx, availabilitySql + " AND sl.id=? FOR SHARE", [
    uid,
    g.doctorId,
    sqlTime(at),
    sqlTime(at + 7 * 86400000),
    g.slotId,
  ]);
  return Boolean(d && (await lockAvailabilitySources(tx, d)));
}
export async function runOwnerEventCheck(
  uid: number,
  now?: number,
  testFail = false,
  automatic = false,
) {
  if (!local() || (testFail && config.NODE_ENV !== "test"))
    return { checked: 0, delivered: 0, retry: 0, failed: 0 };
  const clock = () => now ?? Date.now();
  const selected = await transaction(async (tx) => {
    if (!(await eligible(tx, uid, clock(), automatic))) return [];
    await discoverDue(tx, uid, clock());
    return rows<{ id: number; attempts: number }>(
      tx,
      "SELECT id,attempts FROM demo_event_outbox WHERE user_id=? AND status IN ('PENDING','RETRY') AND attempts<3 AND next_attempt_at<=? ORDER BY id LIMIT 20",
      [uid, sqlTime(clock())],
    );
  });
  const result = {
    checked: selected.length,
    delivered: 0,
    retry: 0,
    failed: 0,
  };
  for (const item of selected) {
    try {
      const delivered = await transaction(async (tx) => {
        if (!(await eligible(tx, uid, clock(), automatic))) return false;
        const [r] = await rows<{ event: DemoEvent; attempts: number }>(
          tx,
          "SELECT event_type AS event,attempts FROM demo_event_outbox WHERE id=? AND user_id=? AND status IN ('PENDING','RETRY') AND attempts=? AND attempts<3 AND next_attempt_at<=? FOR UPDATE",
          [item.id, uid, item.attempts, sqlTime(clock())],
        );
        if (!r) return false;
        if (!(await currentDue(tx, uid, item.id, r.event, clock()))) {
          await execute(
            tx,
            "UPDATE demo_event_outbox SET status='CANCELLED' WHERE id=?",
            [item.id],
          );
          return false;
        }
        if (testFail) throw Error("Isolated injected test error");
        const n = await execute(
          tx,
          "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
          [
            uid,
            messages[r.event],
            "Open your private synthetic workspace. No real care, payment, insurance, dispatch or external message.",
          ],
        );
        await execute(
          tx,
          "UPDATE demo_event_outbox SET status='DELIVERED',attempts=attempts+1,notification_id=? WHERE id=?",
          [n.insertId, item.id],
        );
        return true;
      });
      if (delivered) result.delivered++;
    } catch {
      const status = await transaction(async (tx) => {
        if (!(await eligible(tx, uid, clock(), automatic))) return null;
        const [r] = await rows<{ attempts: number; event: DemoEvent }>(
          tx,
          "SELECT attempts,event_type AS event FROM demo_event_outbox WHERE id=? AND user_id=? AND status IN ('PENDING','RETRY') AND attempts=? AND attempts<3 AND next_attempt_at<=? FOR UPDATE",
          [item.id, uid, item.attempts, sqlTime(clock())],
        );
        if (!r) return null;
        if (!(await currentDue(tx, uid, item.id, r.event, clock()))) {
          await execute(
            tx,
            "UPDATE demo_event_outbox SET status='CANCELLED' WHERE id=?",
            [item.id],
          );
          return null;
        }
        const attempts = Number(r.attempts) + 1,
          status = attempts >= 3 ? "FAILED" : "RETRY";
        await execute(
          tx,
          "UPDATE demo_event_outbox SET status=?,attempts=?,next_attempt_at=? WHERE id=?",
          [status, attempts, sqlTime(clock() + 1000 * 2 ** attempts), item.id],
        );
        return status;
      });
      if (status === "FAILED") result.failed++;
      else if (status === "RETRY") result.retry++;
    }
  }
  return result;
}
demoEventDelivery.post("/check", async (req, res) => {
  const u = actor(req);
  z.object({ confirmedLocalDemo: z.literal(true) })
    .strict()
    .parse(req.body);
  send(res, await runOwnerEventCheck(u.id), "Local synthetic delivery only");
});
demoEventStatus.get("/", async (req, res) => {
  actor(req, true);
  const data = await rows(
    pool,
    "SELECT e.status,COUNT(*) AS count FROM demo_event_outbox e JOIN users u ON u.id=e.user_id AND u.is_demo=TRUE GROUP BY e.status ORDER BY e.status",
  );
  send(res, {
    statuses: data,
    automatic: config.ENABLE_DEMO_QUEUE,
    notice:
      "Local queue availability only; automatic delivery requires explicit owner opt-in and running worker, no external transport or live service",
  });
});

// Actual aggregate and last recorded job evidence; never infer live worker health.
demoEventStatus.get("/breakdown", async (req, res) => {
  const u = actor(req, true);
  const q = z.object({ from: date, to: date }).strict().parse(req.query);
  if (
    q.from < "1000-01-01" ||
    q.to > "9998-12-30" ||
    q.from > q.to ||
    Date.parse(q.to) - Date.parse(q.from) > 30 * 86400000
  )
    fail(400, "Choose an inclusive UTC window of at most 31 days");
  const data = await transaction(async (tx) => {
    await lock(tx, u.id);
    const groups = await rows<{
      event: string;
      status: string;
      count: number;
      dueCount: number;
      attempts: number;
    }>(
      tx,
      "SELECT e.event_type AS event,e.status,COUNT(*) AS count,SUM(CASE WHEN e.status IN ('PENDING','RETRY') AND e.next_attempt_at<=UTC_TIMESTAMP() THEN 1 ELSE 0 END) AS dueCount,SUM(e.attempts) AS attempts FROM demo_event_outbox e JOIN users owner ON owner.id=e.user_id AND owner.is_demo=TRUE WHERE e.created_at>=? AND e.created_at<DATE_ADD(?,INTERVAL 1 DAY) GROUP BY e.event_type,e.status ORDER BY e.event_type,e.status",
      [q.from, q.to],
    );
    const [lastRun] = await rows(
      tx,
      "SELECT status,trigger_kind AS triggerKind,CONCAT(DATE_FORMAT(started_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startedAt,CONCAT(DATE_FORMAT(finished_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS finishedAt,processed_count AS processedCount,created_count AS createdCount FROM demo_local_job_runs WHERE job='event_delivery' AND trigger_kind='SCHEDULED' ORDER BY id DESC LIMIT 1",
    );
    return {
      from: q.from,
      to: q.to,
      timezone: "UTC",
      groups: groups.map((g) => ({
        ...g,
        count: Number(g.count),
        dueCount: Number(g.dueCount),
        attempts: Number(g.attempts),
      })),
      lastRun: lastRun ?? null,
      automaticConfigured: config.ENABLE_DEMO_QUEUE,
      liveWorkerHealthVerified: false,
      simulationOnly: true,
    };
  });
  send(res, data);
});

let eventCursor = 0;
export async function runAutomaticEventBatch() {
  if (!local() || !config.ENABLE_DEMO_QUEUE)
    return {
      processedCount: 0,
      createdCount: 0,
      publishedCount: 0,
      cancelledCount: 0,
    };
  const batch = await rows<{ id: number }>(
    pool,
    "SELECT u.id FROM users u JOIN demo_event_delivery_preferences p ON p.user_id=u.id WHERE u.id>? AND u.is_demo=TRUE AND u.is_active=TRUE AND p.enabled=TRUE AND p.automatic_enabled=TRUE ORDER BY u.id LIMIT 50",
    [eventCursor],
  );
  let createdCount = 0;
  for (const u of batch) {
    const id = Number(u.id);
    eventCursor = id;
    createdCount += (await runOwnerEventCheck(id, undefined, false, true))
      .delivered;
  }
  if (batch.length < 50) eventCursor = 0;
  return {
    processedCount: batch.length,
    createdCount,
    publishedCount: 0,
    cancelledCount: 0,
  };
}
