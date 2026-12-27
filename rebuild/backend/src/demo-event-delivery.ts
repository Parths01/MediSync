import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { current, requireAuth, type AuthRequest } from "./auth.js";
import { execute, rows, transaction, pool, type Sql } from "./database.js";
import { fail, send } from "./errors.js";
import { quietAt } from "./inapp-delivery.js";
import { readLocalControls } from "./demo-local-job-controls.js";
const messages = {
  ACCOUNT_VERIFIED: "Synthetic account verification recorded",
  ACCOUNT_RECOVERY: "Synthetic account recovery recorded",
  INVOICE_CREATED: "Fictional invoice exercise created",
  PAYMENT_EXERCISE: "Fictional payment exercise updated",
  REFUND_EXERCISE: "Fictional refund exercise updated",
  CLAIM_CREATED: "Fictional insurance scenario created",
  CLAIM_STATUS: "Fictional insurance scenario updated",
  HOSPITAL_JOURNEY: "Fictional hospital workflow updated",
} as const;
export type DemoEvent = keyof typeof messages;
const local = () => config.NODE_ENV !== "production" && config.ENABLE_DEMO_DATA;
export async function enqueueDemoEvent(
  tx: Sql,
  uid: number,
  type: DemoEvent,
  sourceKey: string,
) {
  if (!local()) return;
  // Domain transaction owns the transition; no event can be invented by a client.
  const [p] = await rows<{ enabled: number }>(
    tx,
    "SELECT p.enabled FROM demo_event_delivery_preferences p JOIN users u ON u.id=p.user_id AND u.is_demo=TRUE AND u.is_active=TRUE WHERE p.user_id=? FOR UPDATE",
    [uid],
  );
  if (!p?.enabled) return;
  const hash = createHash("sha256")
    .update(type + ":" + sourceKey)
    .digest("hex");
  await execute(
    tx,
    "INSERT IGNORE INTO demo_event_outbox(user_id,event_type,dedup_key) VALUES(?,?,?)",
    [uid, type, hash],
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
async function lock(tx: Sql, uid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length
  )
    fail(403, "Synthetic account unavailable");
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
    const items = await rows(
      tx,
      "SELECT id,event_type AS event,status,attempts,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt,CONCAT(DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt FROM demo_event_outbox WHERE user_id=? ORDER BY id DESC LIMIT 100",
      [uid],
    );
    return { enabled, items, availableEvents: Object.keys(messages) };
  });
}
demoEventDelivery.get("/", async (req, res) =>
  send(res, await history(actor(req).id)),
);
demoEventDelivery.patch("/preference", async (req, res) => {
  const u = actor(req),
    b = z.object({ enabled: z.boolean() }).strict().parse(req.body);
  await transaction(async (tx) => {
    await lock(tx, u.id);
    await execute(
      tx,
      "INSERT INTO demo_event_delivery_preferences(user_id,enabled) VALUES(?,?) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)",
      [u.id, b.enabled],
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
async function eligible(tx: Sql, uid: number, at: number) {
  await lock(tx, uid);
  if (!(await pref(tx, uid)) || (await readLocalControls(tx)).maintenancePaused)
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
export async function runOwnerEventCheck(
  uid: number,
  now?: number,
  testFail = false,
) {
  if (!local() || (testFail && config.NODE_ENV !== "test"))
    return { checked: 0, delivered: 0, retry: 0, failed: 0 };
  const clock = () => now ?? Date.now();
  const selected = await transaction(async (tx) => {
    if (!(await eligible(tx, uid, clock()))) return [];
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
        if (!(await eligible(tx, uid, clock()))) return false;
        const [r] = await rows<{ event: DemoEvent; attempts: number }>(
          tx,
          "SELECT event_type AS event,attempts FROM demo_event_outbox WHERE id=? AND user_id=? AND status IN ('PENDING','RETRY') AND attempts=? AND attempts<3 AND next_attempt_at<=? FOR UPDATE",
          [item.id, uid, item.attempts, sqlTime(clock())],
        );
        if (!r) return false;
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
        if (!(await eligible(tx, uid, clock()))) return null;
        const [r] = await rows<{ attempts: number }>(
          tx,
          "SELECT attempts FROM demo_event_outbox WHERE id=? AND user_id=? AND status IN ('PENDING','RETRY') AND attempts=? AND attempts<3 AND next_attempt_at<=? FOR UPDATE",
          [item.id, uid, item.attempts, sqlTime(clock())],
        );
        if (!r) return null;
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
    automatic: false,
    notice: "Manual owner checks only; no external transport or live service",
  });
});
