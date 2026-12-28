import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id } from "../http/validation.js";
import { DEMO_LOCK, clearDemoLoginLock } from "../accounts/demo-security-core.js";
export const demoSecurity = Router(),
  demoVaccination = Router();
for (const r of [demoSecurity, demoVaccination]) r.use(requireAuth);
function actor(req: AuthRequest, patient = false) {
  const u = patient ? current(req, "patient") : current(req);
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic workspace only");
  return u;
}
async function active(tx: Sql, u: User) {
  const [r] = await rows<{ passwordHash: string }>(
    tx,
    "SELECT password_hash AS passwordHash FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE AND role=? FOR UPDATE",
    [u.id, u.role],
  );
  if (!r) fail(403, "Synthetic account unavailable");
  return r;
}
const stamp = (x: string) =>
  `CONCAT(DATE_FORMAT(${x},'%Y-%m-%dT%H:%i:%s'),'Z')`;
demoSecurity.get("/", async (req, res) => {
  const u = actor(req);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    const [s] = await rows<{ failedCount: number; lockedUntil: string | null }>(
      tx,
      `SELECT IF(window_started_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 MINUTE) OR locked_until>UTC_TIMESTAMP(),failed_count,0) AS failedCount,IF(locked_until>UTC_TIMESTAMP(),${stamp("locked_until")},NULL) AS lockedUntil FROM demo_security_login_state WHERE user_id=?`,
      [u.id],
    );
    const alerts = await rows(
      tx,
      `SELECT id,kind,device_label AS deviceLabel,${stamp("created_at")} AS createdAt,${stamp("read_at")} AS readAt FROM demo_security_alerts WHERE user_id=? ORDER BY id DESC LIMIT 100`,
      [u.id],
    );
    return {
      failedCount: Number(s?.failedCount ?? 0),
      lockedUntil: s?.lockedUntil ?? null,
      alerts,
      policy: DEMO_LOCK,
    };
  });
  send(res, result);
});
demoSecurity.patch("/alerts/:id/read", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id);
  z.object({})
    .strict()
    .parse(req.body ?? {});
  await transaction(async (tx) => {
    await active(tx, u);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM demo_security_alerts WHERE id=? AND user_id=? FOR UPDATE",
          [rid, u.id],
        )
      ).length
    )
      fail(404, "Synthetic alert not found");
    await execute(
      tx,
      "UPDATE demo_security_alerts SET read_at=COALESCE(read_at,UTC_TIMESTAMP()) WHERE id=? AND user_id=?",
      [rid, u.id],
    );
  });
  send(res, { read: true });
});
demoSecurity.post(
  "/unlock",
  rateLimit({
    windowMs: 60000,
    limit: 3,
    keyGenerator: (req) => String(current(req).id),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Unlock rate limit reached" },
  }),
  async (req, res) => {
    const u = actor(req),
      b = z
        .object({
          password: z
            .string()
            .min(1)
            .max(72)
            .refine((x) => Buffer.byteLength(x, "utf8") <= 72),
          confirm: z.literal(true),
        })
        .strict()
        .parse(req.body);
    await transaction(async (tx) => {
      const r = await active(tx, u);
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM sessions WHERE id=? AND user_id=? AND generation=? AND revoked_at IS NULL AND expiry>UTC_TIMESTAMP() AND created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) FOR UPDATE",
            [(req as AuthRequest).sid, u.id, (req as AuthRequest).generation],
          )
        ).length
      )
        fail(401, "Authentication required");
      if (!(await bcrypt.compare(b.password, r.passwordHash)))
        fail(401, "Invalid password");
      await clearDemoLoginLock(tx, u.id, true);
      await execute(
        tx,
        "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'unlock','demo_security',?)",
        [u.id, String(u.id)],
      );
    });
    send(
      res,
      { unlocked: true },
      "Temporary synthetic new-signin lock cleared",
    );
  },
);
const today = (n = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + n * 86400000)
    .toISOString()
    .slice(0, 10);
const planned = z.object({
  plannedDate: date,
  confirmFictional: z.literal(true),
});
const checkDate = (x: string) => {
  if (x < today() || x > today(365))
    fail(400, "Choose today through 365 IST days");
};
const projection =
  "id,label,DATE_FORMAT(planned_date,'%Y-%m-%d') AS plannedDate,status,DATE_FORMAT(recorded_date,'%Y-%m-%d') AS recordedDate";
async function item(tx: Sql, uid: number, rid: number, lock = false) {
  const [r] = await rows<{
    id: number;
    status: "PLANNED" | "RECORDED" | "CANCELLED";
    plannedDate: string;
  }>(
    tx,
    "SELECT " +
      projection +
      " FROM demo_vaccination_plans WHERE id=? AND patient_id=?" +
      (lock ? " FOR UPDATE" : ""),
    [rid, uid],
  );
  if (!r) fail(404, "Fictional plan not found");
  return r;
}
async function audit(tx: Sql, u: User, action: string, rid: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,'demo_vaccination_plan',?)",
    [u.id, action, String(rid)],
  );
}
demoVaccination.get("/", async (req, res) => {
  const u = actor(req, true);
  const items = await rows<{ status: string; plannedDate: string }>(
    pool,
    "SELECT " +
      projection +
      " FROM demo_vaccination_plans WHERE patient_id=? ORDER BY planned_date,id LIMIT 100",
    [u.id],
  );
  const [summary] = await rows<{
    planned: number;
    recorded: number;
    cancelled: number;
    nextDate: string | null;
  }>(
    pool,
    "SELECT COALESCE(SUM(status='PLANNED'),0) AS planned,COALESCE(SUM(status='RECORDED'),0) AS recorded,COALESCE(SUM(status='CANCELLED'),0) AS cancelled,DATE_FORMAT(MIN(CASE WHEN status='PLANNED' THEN planned_date END),'%Y-%m-%d') AS nextDate FROM demo_vaccination_plans WHERE patient_id=?",
    [u.id],
  );
  send(res, {
    items,
    summary: {
      planned: Number(summary?.planned ?? 0),
      recorded: Number(summary?.recorded ?? 0),
      cancelled: Number(summary?.cancelled ?? 0),
      nextDate: summary?.nextDate ?? null,
    },
  });
});
demoVaccination.post("/", async (req, res) => {
  const u = actor(req, true),
    b = planned
      .extend({
        label: z.enum(["demo_primary", "demo_followup", "demo_optional"]),
      })
      .strict()
      .parse(req.body);
  checkDate(b.plannedDate);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const [n] = await rows<{ count: number }>(
      tx,
      "SELECT COUNT(*) AS count FROM demo_vaccination_plans WHERE patient_id=?",
      [u.id],
    );
    if (Number(n?.count ?? 0) >= 100) fail(409, "Fictional plan limit reached");
    const x = await execute(
      tx,
      "INSERT INTO demo_vaccination_plans(patient_id,label,planned_date) VALUES(?,?,?)",
      [u.id, b.label, b.plannedDate],
    );
    await audit(tx, u, "create", x.insertId);
    return item(tx, u.id, x.insertId);
  });
  send(
    res,
    r,
    "Fictional plan only; not medical advice or vaccination proof",
    201,
  );
});
demoVaccination.patch("/:id", async (req, res) => {
  const u = actor(req, true),
    rid = id.parse(req.params.id),
    b = planned.strict().parse(req.body);
  checkDate(b.plannedDate);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    if ((await item(tx, u.id, rid, true)).status !== "PLANNED")
      fail(409, "Only planned fictional markers can be edited");
    await execute(
      tx,
      "UPDATE demo_vaccination_plans SET planned_date=? WHERE id=?",
      [b.plannedDate, rid],
    );
    await audit(tx, u, "edit", rid);
    return item(tx, u.id, rid);
  });
  send(res, r);
});
demoVaccination.patch("/:id/status", async (req, res) => {
  const u = actor(req, true),
    rid = id.parse(req.params.id),
    b = z
      .object({
        status: z.enum(["RECORDED", "CANCELLED"]),
        confirmFictional: z.literal(true),
      })
      .strict()
      .parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const x = await item(tx, u.id, rid, true);
    if (
      x.status !== "PLANNED" ||
      (b.status === "RECORDED" && x.plannedDate > today())
    )
      fail(409, "Fictional marker must be due and planned to record");
    await execute(
      tx,
      "UPDATE demo_vaccination_plans SET status=?,recorded_date=IF(?='RECORDED',DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)),NULL) WHERE id=?",
      [b.status, b.status, rid],
    );
    await audit(tx, u, "transition", rid);
    return item(tx, u.id, rid);
  });
  send(res, r, "Local fictional marker; no actual vaccine administered");
});
