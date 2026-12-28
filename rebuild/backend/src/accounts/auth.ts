import {
  demoSecurityEnabled,
  recordDemoFailure,
  assertDemoLoginUnlocked,
  demoLoginSucceeded,
  clearDemoLoginLock,
} from "./demo-security-core.js";
import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { requireSecondFactor, credential, mfaAvailable } from "./mfa-core.js";
import jwt from "jsonwebtoken";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { config } from "../config/config.js";
import { ApiError, fail, send } from "../http/errors.js";
export const roles = [
  "patient",
  "doctor",
  "hospital_admin",
  "receptionist",
  "pharmacist",
  "lab_technician",
  "ambulance_operator",
  "insurance_manager",
  "support_executive",
  "super_admin",
] as const;
export type Role = (typeof roles)[number];
export interface User {
  id: number;
  email: string;
  displayName: string;
  role: Role;
  isDemo: boolean;
  emailVerified: boolean;
  mustRotatePassword?: boolean;
}
export interface AuthRequest extends Request {
  user?: User;
  sid?: string;
  generation?: number;
}
type UserRow = User & {
  passwordHash: string;
  isActive: boolean;
  mfaStatus?: "PENDING" | "ENABLED" | null;
  provisioningValid?: number;
};
const projection =
  "u.id,u.email,u.display_name AS displayName,u.role,u.is_demo AS isDemo,u.is_active AS isActive,u.email_verified_at IS NOT NULL AS emailVerified";
export function publicUser(u: User) {
  return {
    id: Number(u.id),
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    isDemo: Boolean(u.isDemo),
    emailVerified: Boolean(u.emailVerified),
    ...(config.NODE_ENV === "production"
      ? { mustRotatePassword: Boolean(u.mustRotatePassword) }
      : {}),
  };
}
const cookie = {
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/v1",
};
const accessCookie = { ...cookie, maxAge: 900_000 };
const refreshCookie = { ...cookie, maxAge: 7 * 24 * 3600 * 1000 };
const hash = (s: string) =>
  createHash("sha256")
    .update(config.JWT_REFRESH_SECRET)
    .update(s)
    .digest("hex");
function setCookies(
  res: Response,
  sid: string,
  uid: number,
  refresh: string,
  generation = 0,
) {
  res.cookie(
    "ms_access",
    jwt.sign({ sid, generation }, config.JWT_ACCESS_SECRET, {
      subject: String(uid),
      expiresIn: "15m",
      algorithm: "HS256",
      audience: "medisync-api",
      issuer: "medisync",
    }),
    accessCookie,
  );
  res.cookie("ms_refresh", refresh, refreshCookie);
}
export const auth = Router();
const email = z.string().trim().toLowerCase().email().max(255);
const password = z
  .string()
  .min(12)
  .max(72)
  .refine(
    (x) => Buffer.byteLength(x, "utf8") <= 72,
    "Password exceeds 72 bytes",
  );
const registration = z
  .object({ email, password, displayName: z.string().trim().min(2).max(120) })
  .strict();
async function productionProvisioning(tx: Sql, uid: number, lock = false) {
  if (config.NODE_ENV !== "production") return false;
  const [p] = await rows<{ mustRotatePassword: number; valid: number }>(
    tx,
    "SELECT must_rotate AS mustRotatePassword,(NOT must_rotate OR initial_expires_at>UTC_TIMESTAMP()) AS valid FROM production_account_provisioning WHERE user_id=?" +
      (lock ? " FOR UPDATE" : ""),
    [uid],
  );
  if (!p || !p.valid) fail(401, "Authentication required");
  return Boolean(p.mustRotatePassword);
}
export async function requireAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) {
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(
      req.cookies.ms_access || "",
      config.JWT_ACCESS_SECRET,
      { algorithms: ["HS256"], issuer: "medisync", audience: "medisync-api" },
    ) as jwt.JwtPayload;
  } catch {
    return next(new ApiError(401, "Authentication required"));
  }
  const uid = Number(payload.sub);
  if (!Number.isSafeInteger(uid) || uid <= 0 || typeof payload.sid !== "string")
    return next(new ApiError(401, "Authentication required"));
  const [u] = await rows<UserRow>(
    pool,
    `SELECT ${projection},m.status AS mfaStatus${config.NODE_ENV === "production" ? ",p.must_rotate AS mustRotatePassword,(p.user_id IS NOT NULL AND (NOT p.must_rotate OR p.initial_expires_at>UTC_TIMESTAMP())) AS provisioningValid" : ""} FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN demo_mfa_credentials m ON m.user_id=u.id ${config.NODE_ENV === "production" ? "LEFT JOIN production_account_provisioning p ON p.user_id=u.id" : ""} WHERE s.id=? AND s.user_id=? AND s.generation=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND s.created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) AND u.is_active=TRUE`,
    [
      payload.sid,
      uid,
      Number.isSafeInteger(payload.generation) ? payload.generation : 0,
    ],
  );
  if (
    !u ||
    (!config.ENABLE_DEMO_DATA && u.isDemo) ||
    (config.NODE_ENV === "production" && !u.emailVerified)
  )
    return next(new ApiError(401, "Authentication required"));
  if (config.NODE_ENV === "production" && u.mfaStatus)
    return next(
      new ApiError(
        503,
        "Restricted production synthetic MFA state unavailable",
      ),
    );
  if (u.mfaStatus === "ENABLED" && !mfaAvailable())
    return next(
      new ApiError(503, "Demo two-factor authentication is unavailable"),
    );

  if (config.NODE_ENV === "production") {
    // Same statement snapshot binds rotation to the valid session, avoiding a stale initial session race.
    if (!u.provisioningValid)
      return next(new ApiError(401, "Authentication required"));
    const path = req.originalUrl.split("?")[0];
    if (
      u.mustRotatePassword &&
      !["/api/v1/auth/me", "/api/v1/auth/password/change"].includes(path!)
    )
      return next(new ApiError(403, "Initial password rotation required"));
  }
  await execute(
    pool,
    "UPDATE sessions SET last_seen_at=UTC_TIMESTAMP() WHERE id=? AND revoked_at IS NULL AND (last_seen_at IS NULL OR last_seen_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE))",
    [payload.sid],
  );
  req.user = publicUser(u);
  req.sid = payload.sid;
  req.generation = Number.isSafeInteger(payload.generation)
    ? payload.generation
    : 0;
  next();
}
export function current(req: AuthRequest, ...allowed: Role[]): User {
  if (!req.user) fail(401, "Please sign in");
  if (allowed.length && !allowed.includes(req.user.role))
    fail(403, "Access denied");
  return req.user;
}
type HistoryEvent =
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILED"
  | "PASSWORD_CHANGED"
  | "LOGOUT_ALL"
  | "SESSION_REVOKED";
function deviceLabel(req: Request): string {
  const ua = req.get("user-agent") || "";
  if (/Edg\//.test(ua)) return "Edge";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return ua ? "Other browser" : "Unknown browser";
}
async function history(
  tx: Sql,
  uid: number,
  event: HistoryEvent,
  device: string,
) {
  return (
    await execute(
      tx,
      "INSERT INTO login_history(user_id,event,device_label) VALUES(?,?,?)",
      [uid, event, device],
    )
  ).insertId;
}
const dummyHash = bcrypt.hashSync(randomBytes(24).toString("hex"), 12);
async function issueSession(
  res: Response,
  req: Request,
  uid: number,
  expectedHash: string,
  mfaCode?: string,
) {
  const sid = randomUUID(),
    refresh = randomBytes(48).toString("base64url"),
    device = deviceLabel(req);
  const mustRotatePassword = await transaction(async (tx) => {
    const [u] = await rows<{
      passwordHash: string;
      isDemo: number;
      emailVerified: number;
    }>(
      tx,
      "SELECT password_hash AS passwordHash,is_demo AS isDemo,email_verified_at IS NOT NULL AS emailVerified FROM users WHERE id=? AND is_active=TRUE AND (? OR NOT is_demo) FOR UPDATE",
      [uid, config.ENABLE_DEMO_DATA],
    );
    if (
      !u ||
      u.passwordHash !== expectedHash ||
      (config.NODE_ENV === "production" && (u.isDemo || !u.emailVerified))
    )
      fail(401, "Invalid email or password");
    await assertDemoLoginUnlocked(tx, uid, Boolean(u.isDemo));
    const rotate = await productionProvisioning(tx, uid, true);
    await requireSecondFactor(tx, uid, Boolean(u.isDemo), mfaCode);
    await execute(
      tx,
      "INSERT INTO sessions(id,user_id,refresh_hash,expiry,device_label,last_seen_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY),?,UTC_TIMESTAMP())",
      [sid, uid, hash(refresh), device],
    );
    await demoLoginSucceeded(tx, uid, Boolean(u.isDemo), device);
    await history(tx, uid, "LOGIN_SUCCESS", device);
    return rotate;
  });
  setCookies(res, sid, uid, refresh);
  return mustRotatePassword;
}
function clearCookies(res: Response) {
  res.clearCookie("ms_access", cookie);
  res.clearCookie("ms_refresh", cookie);
}
auth.post("/register", async (req, res) => {
  if (config.NODE_ENV === "production")
    fail(503, "Public registration is unavailable in restricted production");
  const b = registration.parse(req.body);
  if (b.email.endsWith(".invalid")) fail(400, "Use a real email address");
  const passwordHash = await bcrypt.hash(b.password, 12);
  const uid = await transaction(async (tx) => {
    const r = await execute(
      tx,
      "INSERT INTO users(email,password_hash,display_name) VALUES(?,?,?)",
      [b.email, passwordHash, b.displayName],
    );
    await execute(tx, "INSERT INTO patient_profiles(user_id) VALUES(?)", [
      r.insertId,
    ]);
    // Persist the owner-only registration receipt in the same transaction.
    // This is an account notice, not a synthetic event or an external email.
    await execute(
      tx,
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
      [
        r.insertId,
        "Account registration completed",
        "Your patient account was created. Email verification is not configured.",
      ],
    );
    return r.insertId;
  });
  await issueSession(res, req, uid, passwordHash);
  send(
    res,
    {
      id: uid,
      email: b.email,
      displayName: b.displayName,
      role: "patient",
      isDemo: false,
      emailVerified: false,
    },
    "Patient account created; email verification is not configured",
    201,
  );
});
const accountLoginThrottle = rateLimit({
  windowMs: 5 * 60_000,
  limit:
    config.NODE_ENV === "test" &&
    config.DB_NAME === "medisync_rebuild_test" &&
    config.ENABLE_DEMO_DATA
      ? 150
      : 12,
  keyGenerator: (req) =>
    hash(
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "invalid-email",
    ),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Account sign-in rate limit reached" },
});
auth.post("/login", accountLoginThrottle, async (req, res) => {
  const b = z
    .object({
      email,
      mfaCode: z.string().trim().max(40).optional(),
      password: z
        .string()
        .min(1)
        .max(72)
        .refine(
          (x) => Buffer.byteLength(x, "utf8") <= 72,
          "Password exceeds 72 bytes",
        ),
    })
    .strict()
    .parse(req.body);
  const [u] = await rows<UserRow>(
    pool,
    `SELECT ${projection},u.password_hash AS passwordHash FROM users u WHERE email=?`,
    [b.email],
  );
  const valid = await bcrypt.compare(b.password, u?.passwordHash || dummyHash);
  if (
    !u ||
    !u.isActive ||
    (!config.ENABLE_DEMO_DATA && u.isDemo) ||
    (config.NODE_ENV === "production" && !u.emailVerified) ||
    !valid
  ) {
    if (u?.isActive && (config.ENABLE_DEMO_DATA || !u.isDemo)) {
      if (!valid && demoSecurityEnabled(Boolean(u.isDemo)))
        await recordDemoFailure(u.id, u.passwordHash);
      await history(pool, u.id, "LOGIN_FAILED", deviceLabel(req));
    }
    fail(401, "Invalid email or password");
  }
  const mustRotatePassword = await issueSession(
    res,
    req,
    u.id,
    u.passwordHash,
    b.mfaCode,
  );
  send(res, publicUser({ ...u, mustRotatePassword }), "Signed in");
});
auth.get("/me", requireAuth, (req, res) => send(res, current(req)));
auth.post("/refresh", async (req, res) => {
  const old = req.cookies.ms_refresh;
  if (typeof old !== "string" || old.length > 128) fail(401, "Session expired");
  const next = randomBytes(48).toString("base64url");
  // Identify the owner without locking the session first. All auth mutations lock
  // the owner before session rows, serializing refresh/revocation/password changes.
  const [owner] = await rows<{ userId: number }>(
    pool,
    "SELECT user_id AS userId FROM sessions WHERE refresh_hash=?",
    [hash(old)],
  );
  if (!owner) fail(401, "Session expired");
  const result = await transaction(async (tx) => {
    const [u] = await rows(
      tx,
      "SELECT id FROM users WHERE id=? AND is_active=TRUE AND (? OR NOT is_demo) AND (? OR email_verified_at IS NOT NULL) FOR UPDATE",
      [owner.userId, config.ENABLE_DEMO_DATA, config.NODE_ENV !== "production"],
    );
    if (!u) fail(401, "Session expired");
    await productionProvisioning(tx, owner.userId, true);
    const mfa = await credential(
      tx,
      owner.userId,
      config.NODE_ENV !== "production",
    );
    if (config.NODE_ENV === "production" && mfa)
      fail(503, "Restricted production synthetic MFA state unavailable");
    if (mfa?.status === "ENABLED" && !mfaAvailable())
      fail(503, "Demo two-factor authentication is unavailable");
    const [s] = await rows<{ id: string; generation: number }>(
      tx,
      "SELECT id,generation FROM sessions WHERE user_id=? AND refresh_hash=? AND revoked_at IS NULL AND expiry>UTC_TIMESTAMP() AND created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) FOR UPDATE",
      [owner.userId, hash(old)],
    );
    if (!s) fail(401, "Session expired");
    const generation = s.generation + 1;
    await execute(
      tx,
      "UPDATE sessions SET refresh_hash=?,generation=?,expiry=LEAST(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY),DATE_ADD(created_at,INTERVAL 30 DAY)),last_seen_at=UTC_TIMESTAMP() WHERE id=?",
      [hash(next), generation, s.id],
    );
    return { sid: s.id, uid: owner.userId, generation };
  });
  setCookies(res, result.sid, result.uid, next, result.generation);
  send(res, null, "Session refreshed");
});
auth.post("/logout", async (req, res) => {
  const old = req.cookies.ms_refresh;
  let sid: string | undefined, uid: number | undefined;
  // A still-valid signed access token identifies the stable session even if refresh
  // just rotated its credential in another tab; never trust a caller-provided id.
  try {
    const p = jwt.verify(
      req.cookies.ms_access || "",
      config.JWT_ACCESS_SECRET,
      { algorithms: ["HS256"], issuer: "medisync", audience: "medisync-api" },
    ) as jwt.JwtPayload;
    if (typeof p.sid === "string" && Number.isSafeInteger(Number(p.sub))) {
      sid = p.sid;
      uid = Number(p.sub);
    }
  } catch {}
  if (!sid && typeof old === "string" && old.length <= 128) {
    const [s] = await rows<{ id: string; userId: number }>(
      pool,
      "SELECT id,user_id AS userId FROM sessions WHERE refresh_hash=?",
      [hash(old)],
    );
    sid = s?.id;
    uid = s?.userId;
  }
  if (sid && uid)
    await transaction(async (tx) => {
      await rows(tx, "SELECT id FROM users WHERE id=? FOR UPDATE", [uid]);
      await execute(
        tx,
        "UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND user_id=? AND revoked_at IS NULL",
        [sid, uid],
      );
    });
  clearCookies(res);
  send(res, null, "Signed out");
});
auth.get("/sessions", requireAuth, async (req: AuthRequest, res) => {
  const u = current(req);
  const data = await rows(
    pool,
    `SELECT id,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt,CONCAT(DATE_FORMAT(expiry,'%Y-%m-%dT%H:%i:%s'),'Z') AS expiresAt,CONCAT(DATE_FORMAT(last_seen_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS lastSeenAt,id=? AS isCurrent,device_label AS deviceLabel,CONCAT(DATE_FORMAT(revoked_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS revokedAt FROM sessions WHERE user_id=? AND (expiry>UTC_TIMESTAMP() OR created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY)) ORDER BY (id=?) DESC,created_at DESC LIMIT 100`,
    [req.sid, u.id, req.sid],
  );
  send(res, data);
});
auth.get("/login-history", requireAuth, async (req, res) =>
  send(
    res,
    await rows(
      pool,
      `SELECT id,event,device_label AS deviceLabel,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM login_history WHERE user_id=? ORDER BY id DESC LIMIT 100`,
      [current(req).id],
    ),
  ),
);
auth.patch(
  "/sessions/:id/revoke",
  requireAuth,
  async (req: AuthRequest, res) => {
    const u = current(req),
      sid = z.uuid().parse(req.params.id);
    if (sid === req.sid) fail(400, "Use sign out for the current session");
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
        fail(401, "Authentication required");
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM sessions WHERE id=? AND user_id=? AND revoked_at IS NULL AND expiry>UTC_TIMESTAMP() FOR UPDATE",
            [req.sid, u.id],
          )
        ).length
      )
        fail(401, "Authentication required");
      const result = await execute(
        tx,
        "UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND user_id=? AND revoked_at IS NULL AND expiry>UTC_TIMESTAMP()",
        [sid, u.id],
      );
      if (!result.affectedRows) fail(404, "Active session not found");
      await history(tx, u.id, "SESSION_REVOKED", deviceLabel(req));
    });
    send(res, null, "Session revoked");
  },
);
const reauthPassword = z
  .string()
  .min(1)
  .max(72)
  .refine((v) => Buffer.byteLength(v, "utf8") <= 72);
async function revokeAll(
  req: AuthRequest,
  res: Response,
  currentPassword: string,
  newPassword?: string,
) {
  const u = current(req),
    [account] = await rows<{ passwordHash: string }>(
      pool,
      "SELECT password_hash AS passwordHash FROM users WHERE id=? AND is_active=TRUE",
      [u.id],
    );
  if (
    !account ||
    !(await bcrypt.compare(currentPassword, account.passwordHash))
  )
    fail(401, "Password verification failed");
  if (
    newPassword !== undefined &&
    (await bcrypt.compare(newPassword, account.passwordHash))
  )
    fail(400, "Choose a different password");
  const nextHash =
    newPassword === undefined ? null : await bcrypt.hash(newPassword, 12);
  await transaction(async (tx) => {
    const [locked] = await rows<{ passwordHash: string }>(
      tx,
      "SELECT password_hash AS passwordHash FROM users WHERE id=? AND is_active=TRUE FOR UPDATE",
      [u.id],
    );
    if (!locked || locked.passwordHash !== account.passwordHash)
      fail(401, "Authentication required");
    const [session] = await rows(
      tx,
      "SELECT id FROM sessions WHERE id=? AND user_id=? AND generation=? AND revoked_at IS NULL AND expiry>UTC_TIMESTAMP() AND created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) FOR UPDATE",
      [req.sid, u.id, req.generation],
    );
    if (!session) fail(401, "Authentication required");
    const rotate = await productionProvisioning(tx, u.id, true);
    if (rotate && !nextHash) fail(403, "Initial password rotation required");
    if (nextHash) {
      await execute(tx, "UPDATE users SET password_hash=? WHERE id=?", [
        nextHash,
        u.id,
      ]);
      await clearDemoLoginLock(tx, u.id, u.isDemo);
      if (rotate)
        await execute(
          tx,
          "UPDATE production_account_provisioning SET must_rotate=FALSE,rotated_at=UTC_TIMESTAMP() WHERE user_id=? AND must_rotate=TRUE",
          [u.id],
        );
      await execute(
        tx,
        "UPDATE account_action_tokens SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND purpose='PASSWORD_RECOVERY' AND consumed_at IS NULL AND revoked_at IS NULL",
        [u.id],
      );
    }
    await execute(
      tx,
      "UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND revoked_at IS NULL",
      [u.id],
    );
    const eventId = await history(
      tx,
      u.id,
      nextHash ? "PASSWORD_CHANGED" : "LOGOUT_ALL",
      deviceLabel(req),
    );
    // Only a non-secret numeric audit event ID is used for deduplication.
    // No session ID, password, token or user-supplied text enters the outbox.
    if (
      nextHash &&
      u.isDemo &&
      config.ENABLE_DEMO_DATA &&
      config.NODE_ENV !== "production"
    ) {
      const { enqueueDemoEvent } = await import("../messaging/demo-event-delivery.js");
      await enqueueDemoEvent(tx, u.id, "PASSWORD_CHANGED", String(eventId));
    }
  });
  clearCookies(res);
  send(
    res,
    null,
    nextHash ? "Password changed; sign in again" : "All sessions revoked",
  );
}
auth.post("/logout-all", requireAuth, async (req, res) => {
  const b = z.object({ password: reauthPassword }).strict().parse(req.body);
  await revokeAll(req, res, b.password);
});
auth.post("/password/change", requireAuth, async (req, res) => {
  const b = z
    .object({ currentPassword: reauthPassword, newPassword: password })
    .strict()
    .parse(req.body);
  await revokeAll(req, res, b.currentPassword, b.newPassword);
});
