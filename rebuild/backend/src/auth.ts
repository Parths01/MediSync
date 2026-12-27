import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { pool, rows, execute, transaction } from "./database.js";
import { config } from "./config.js";
import { ApiError, fail, send } from "./errors.js";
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
}
export interface AuthRequest extends Request {
  user?: User;
  sid?: string;
}
type UserRow = User & { passwordHash: string; isActive: boolean };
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
function setCookies(res: Response, sid: string, uid: number, refresh: string) {
  res.cookie(
    "ms_access",
    jwt.sign({ sid }, config.JWT_ACCESS_SECRET, {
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
    `SELECT ${projection} FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND u.is_active=TRUE`,
    [payload.sid, uid],
  );
  if (!u || (!config.ENABLE_DEMO_DATA && u.isDemo))
    return next(new ApiError(401, "Authentication required"));
  req.user = publicUser(u);
  req.sid = payload.sid;
  next();
}
export function current(req: AuthRequest, ...allowed: Role[]): User {
  if (!req.user) fail(401, "Please sign in");
  if (allowed.length && !allowed.includes(req.user.role))
    fail(403, "Access denied");
  return req.user;
}
async function issueSession(res: Response, uid: number) {
  const sid = randomUUID(),
    refresh = randomBytes(48).toString("base64url");
  await execute(
    pool,
    "INSERT INTO sessions(id,user_id,refresh_hash,expiry) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))",
    [sid, uid, hash(refresh)],
  );
  setCookies(res, sid, uid, refresh);
}
auth.post("/register", async (req, res) => {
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
    return r.insertId;
  });
  await issueSession(res, uid);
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
auth.post("/login", async (req, res) => {
  const b = z
    .object({
      email,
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
  if (
    !u ||
    !u.isActive ||
    (!config.ENABLE_DEMO_DATA && u.isDemo) ||
    !(await bcrypt.compare(b.password, u.passwordHash))
  )
    fail(401, "Invalid email or password");
  await issueSession(res, u.id);
  send(res, publicUser(u), "Signed in");
});
auth.get("/me", requireAuth, (req, res) => send(res, current(req)));
auth.post("/refresh", async (req, res) => {
  const old = req.cookies.ms_refresh;
  if (typeof old !== "string" || old.length > 128) fail(401, "Session expired");
  const next = randomBytes(48).toString("base64url");
  const result = await transaction(async (tx) => {
    const [s] = await rows<{ id: string; userId: number }>(
      tx,
      "SELECT s.id,s.user_id AS userId FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.refresh_hash=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND u.is_active=TRUE AND (? OR NOT u.is_demo) FOR UPDATE",
      [hash(old), config.ENABLE_DEMO_DATA],
    );
    if (!s) fail(401, "Session expired");
    await execute(
      tx,
      "UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=?",
      [s.id],
    );
    const sid = randomUUID();
    await execute(
      tx,
      "INSERT INTO sessions(id,user_id,refresh_hash,expiry) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))",
      [sid, s.userId, hash(next)],
    );
    return { sid, uid: s.userId };
  });
  setCookies(res, result.sid, result.uid, next);
  send(res, null, "Session refreshed");
});
auth.post("/logout", async (req, res) => {
  const old = req.cookies.ms_refresh;
  if (typeof old === "string" && old.length <= 128)
    await execute(
      pool,
      "UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE refresh_hash=?",
      [hash(old)],
    );
  res.clearCookie("ms_access", cookie);
  res.clearCookie("ms_refresh", cookie);
  send(res, null, "Signed out");
});
