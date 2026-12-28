import { Router, type Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { current, requireAuth, type AuthRequest } from "./auth.js";
import { config } from "../config/config.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import {
  credential,
  decryptForUser,
  mfaAvailable,
  mfaKey,
  requireSecondFactor,
} from "./mfa-core.js";
import {
  acceptedStep,
  backupDigest,
  createBackupCodes,
  newSecret,
  sealSecret,
  totp,
} from "./mfa-crypto.js";
export const mfaRouter = Router();
mfaRouter.use(requireAuth);
const inputPassword = z
  .string()
  .min(1)
  .max(72)
  .refine((x) => Buffer.byteLength(x, "utf8") <= 72);
const code = z.string().trim().min(1).max(40);
const testMode =
  config.NODE_ENV === "test" &&
  config.DB_NAME === "medisync_rebuild_test" &&
  config.ENABLE_DEMO_DATA;
const throttle = rateLimit({
  windowMs: 60_000,
  limit: testMode ? 30 : 6,
  keyGenerator: (req) => String(current(req).id),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Two-factor action rate limit reached" },
});
function clearCookies(res: Response) {
  const cookie = {
    httpOnly: true,
    secure: false,
    sameSite: "lax" as const,
    path: "/api/v1",
  };
  res.clearCookie("ms_access", cookie);
  res.clearCookie("ms_refresh", cookie);
}
async function lockOwner(tx: Sql, req: AuthRequest, password?: string) {
  const u = current(req);
  if (!u.isDemo || !mfaAvailable())
    fail(403, "Synthetic two-factor authentication is unavailable");
  const [account] = await rows<{ passwordHash: string; email: string }>(
    tx,
    "SELECT password_hash AS passwordHash,email FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
    [u.id],
  );
  if (!account) fail(401, "Authentication required");
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM sessions WHERE id=? AND user_id=? AND generation=? AND revoked_at IS NULL AND expiry>UTC_TIMESTAMP() FOR UPDATE",
        [req.sid, u.id, req.generation],
      )
    ).length
  )
    fail(401, "Authentication required");
  if (
    password !== undefined &&
    !(await bcrypt.compare(password, account.passwordHash))
  )
    fail(401, "Password verification failed");
  return { u, email: account.email };
}
async function revokeSessions(tx: Sql, uid: number) {
  await execute(
    tx,
    "UPDATE sessions SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=?",
    [uid],
  );
}
mfaRouter.get("/status", async (req, res) => {
  const u = current(req),
    m = await credential(pool, u.id);
  const [count] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_mfa_backup_codes WHERE user_id=? AND used_at IS NULL",
    [u.id],
  );
  send(res, {
    available: u.isDemo && mfaAvailable(),
    enabled: m?.status === "ENABLED",
    enrollmentPending: m?.status === "PENDING" && Boolean(m.pendingValid),
    backupCodesRemaining: Number(count?.n || 0),
  });
});
mfaRouter.post("/enroll", throttle, async (req: AuthRequest, res) => {
  const b = z.object({ password: inputPassword }).strict().parse(req.body);
  const result = await transaction(async (tx) => {
    const { u, email } = await lockOwner(tx, req, b.password);
    const existing = await credential(tx, u.id, true);
    if (existing?.status === "ENABLED")
      fail(409, "Two-factor authentication already enabled");
    const secret = newSecret(),
      sealed = sealSecret(secret, mfaKey(), u.id);
    await execute(
      tx,
      "INSERT INTO demo_mfa_credentials(user_id,status,encrypted_secret,iv,auth_tag,pending_expiry,last_used_step) VALUES(?,'PENDING',?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE),NULL) ON DUPLICATE KEY UPDATE status='PENDING',encrypted_secret=VALUES(encrypted_secret),iv=VALUES(iv),auth_tag=VALUES(auth_tag),pending_expiry=VALUES(pending_expiry),last_used_step=NULL",
      [u.id, sealed.encryptedSecret, sealed.iv, sealed.authTag],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'enroll_pending','demo_mfa',?)",
      [u.id, String(u.id)],
    );
    const [expiry] = await rows<{ expiresAt: string }>(
      tx,
      "SELECT CONCAT(DATE_FORMAT(pending_expiry,'%Y-%m-%dT%H:%i:%s'),'Z') AS expiresAt FROM demo_mfa_credentials WHERE user_id=?",
      [u.id],
    );
    return {
      otpauthUri: totp(secret, email).toString(),
      expiresAt: expiry!.expiresAt,
    };
  });
  send(
    res,
    result,
    "Private one-time demo enrollment; scan locally and verify",
  );
});
mfaRouter.post("/enable", throttle, async (req: AuthRequest, res) => {
  const b = z
    .object({ code: z.string().regex(/^\d{6}$/) })
    .strict()
    .parse(req.body);
  const result = await transaction(async (tx) => {
    const { u } = await lockOwner(tx, req),
      m = await credential(tx, u.id, true);
    if (!m || m.status !== "PENDING" || !m.pendingValid)
      fail(409, "Active enrollment not found or expired");
    const step = acceptedStep(decryptForUser(m, u.id), b.code, null);
    if (step === null) fail(401, "Invalid two-factor code");
    const backupCodes = createBackupCodes();
    await execute(tx, "DELETE FROM demo_mfa_backup_codes WHERE user_id=?", [
      u.id,
    ]);
    for (const c of backupCodes)
      await execute(
        tx,
        "INSERT INTO demo_mfa_backup_codes(user_id,code_digest) VALUES(?,?)",
        [u.id, backupDigest(c, mfaKey(), u.id)],
      );
    await execute(
      tx,
      "UPDATE demo_mfa_credentials SET status='ENABLED',pending_expiry=NULL,last_used_step=? WHERE user_id=?",
      [step, u.id],
    );
    await revokeSessions(tx, u.id);
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'enable','demo_mfa',?)",
      [u.id, String(u.id)],
    );
    return { backupCodes };
  });
  clearCookies(res);
  send(
    res,
    result,
    "Demo MFA enabled; save these one-time backup codes privately, then sign in",
  );
});
mfaRouter.post("/cancel", throttle, async (req: AuthRequest, res) => {
  z.object({})
    .strict()
    .parse(req.body || {});
  await transaction(async (tx) => {
    const { u } = await lockOwner(tx, req);
    const result = await execute(
      tx,
      "DELETE FROM demo_mfa_credentials WHERE user_id=? AND status='PENDING'",
      [u.id],
    );
    if (!result.affectedRows) fail(404, "Pending enrollment not found");
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'cancel_pending','demo_mfa',?)",
      [u.id, String(u.id)],
    );
  });
  send(res, null, "Pending synthetic enrollment cancelled");
});
mfaRouter.post("/disable", throttle, async (req: AuthRequest, res) => {
  const b = z
    .object({ password: inputPassword, code })
    .strict()
    .parse(req.body);
  await transaction(async (tx) => {
    const { u } = await lockOwner(tx, req, b.password);
    const m = await credential(tx, u.id, true);
    if (!m || m.status !== "ENABLED")
      fail(409, "Two-factor authentication is not enabled");
    await requireSecondFactor(tx, u.id, u.isDemo, b.code);
    await execute(tx, "DELETE FROM demo_mfa_credentials WHERE user_id=?", [
      u.id,
    ]);
    await revokeSessions(tx, u.id);
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'disable','demo_mfa',?)",
      [u.id, String(u.id)],
    );
  });
  clearCookies(res);
  send(res, null, "Demo MFA disabled; all sessions revoked, sign in again");
});
