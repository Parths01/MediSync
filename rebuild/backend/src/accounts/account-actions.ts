import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
import { clearDemoLoginLock } from "./demo-security-core.js";
import { Router } from "express";
import { createHmac, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { z } from "zod";
import { current, requireAuth } from "./auth.js";
import { config } from "../config/config.js";
import { rows, execute, transaction, pool } from "../db/database.js";
import { fail, send } from "../http/errors.js";
type Purpose = "EMAIL_VERIFICATION" | "PASSWORD_RECOVERY";
export type SandboxMail = (message: {
  to: string;
  purpose: Purpose;
  link: string;
}) => Promise<void>;
const email = z.string().trim().toLowerCase().email().max(255);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const password = z
  .string()
  .min(12)
  .max(72)
  .refine((v) => Buffer.byteLength(v, "utf8") <= 72);
const demoAddress = (value: string) =>
  /^[A-Za-z0-9._+-]+@demo\.invalid$/i.test(value);
const hash = (value: string, purpose: Purpose) =>
  createHmac("sha256", config.JWT_REFRESH_SECRET)
    .update("account-action:" + purpose + ":" + value)
    .digest("hex");
function localTransport(): SandboxMail | undefined {
  if (!config.ENABLE_DEMO_SMTP) return undefined;
  const transporter = nodemailer.createTransport({
    host: "127.0.0.1",
    port: config.DEMO_SMTP_PORT,
    secure: false,
    ignoreTLS: true,
    logger: false,
    debug: false,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
  return async (msg) => {
    if (!demoAddress(msg.to)) throw new Error("Synthetic recipient required");
    await transporter.sendMail({
      from: "MediSync educational sandbox <no-reply@medisync.demo.invalid>",
      to: msg.to,
      subject:
        msg.purpose === "EMAIL_VERIFICATION"
          ? "Demo email verification"
          : "Demo password recovery",
      text:
        "Synthetic local training message. No real email delivery. Open the following private one-time link within its expiry.\n" +
        msg.link,
    });
  };
}
export function accountActions(fixture?: SandboxMail) {
  const router = Router();
  const isolated =
    config.NODE_ENV === "test" &&
    config.DB_NAME === "medisync_rebuild_test" &&
    config.ENABLE_DEMO_DATA;
  if (fixture && !isolated)
    throw new Error(
      "Test mail transport restricted to isolated synthetic tests",
    );
  const delivery = fixture || localTransport();
  const mode = fixture
    ? "isolated_test_transport"
    : delivery
      ? "local_demo_smtp"
      : "disabled";
  const guard = () => {
    if (!delivery) fail(503, "Synthetic account email sandbox is disabled");
    return delivery!;
  };
  router.get("/action-status", (_req, res) =>
    send(res, {
      available: Boolean(delivery),
      mode,
      message: delivery
        ? "Synthetic account links are delivered only to the configured capture sandbox, not real email."
        : "Synthetic email verification and recovery are disabled until a local mail capture sandbox is configured.",
    }),
  );
  async function issue(uid: number, recipient: string, purpose: Purpose) {
    const transport = guard();
    if (!demoAddress(recipient)) fail(403, "Synthetic account required");
    const raw = randomBytes(32).toString("base64url"),
      digest = hash(raw, purpose);
    const tokenId = await transaction(async (tx) => {
      const [u] = await rows<{ email: string; verified: number }>(
        tx,
        "SELECT email,email_verified_at IS NOT NULL AS verified FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE FOR UPDATE",
        [uid],
      );
      if (!u || u.email !== recipient)
        fail(403, "Synthetic account unavailable");
      if (purpose === "EMAIL_VERIFICATION" && u.verified)
        fail(409, "Demo email is already verified");
      // Anonymous recovery cannot repeatedly invalidate a still-live recently
      // issued link; generic response is identical whether or not a new mail sends.
      if (
        purpose === "PASSWORD_RECOVERY" &&
        (
          await rows(
            tx,
            "SELECT id FROM account_action_tokens WHERE user_id=? AND purpose=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() AND created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) FOR UPDATE",
            [uid, purpose],
          )
        ).length
      )
        return null;
      await execute(
        tx,
        "UPDATE account_action_tokens SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND purpose=? AND consumed_at IS NULL AND revoked_at IS NULL",
        [uid, purpose],
      );
      const result = await execute(
        tx,
        "INSERT INTO account_action_tokens(user_id,purpose,token_hash,expires_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 20 MINUTE))",
        [uid, purpose, digest],
      );
      return result.insertId;
    });
    if (tokenId === null) return false;
    try {
      const path =
        purpose === "EMAIL_VERIFICATION" ? "/verify-email" : "/reset-password";
      await transport({
        to: recipient,
        purpose,
        link: config.CLIENT_URL.replace(/\/$/, "") + path + "#token=" + raw,
      });
      return true;
    } catch {
      await execute(
        pool,
        "UPDATE account_action_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE id=? AND consumed_at IS NULL",
        [tokenId],
      );
      return false;
    }
  }
  async function consume(raw: string, purpose: Purpose, newPassword?: string) {
    guard();
    const digest = hash(raw, purpose);
    const [guess] = await rows<{ userId: number }>(
      pool,
      "SELECT user_id AS userId FROM account_action_tokens WHERE token_hash=? AND purpose=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP()",
      [digest, purpose],
    );
    if (!guess) fail(400, "Invalid or expired synthetic account link");
    const nextHash =
      newPassword === undefined ? null : await bcrypt.hash(newPassword, 12);
    await transaction(async (tx) => {
      const [u] = await rows<{ email: string }>(
        tx,
        "SELECT email FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE FOR UPDATE",
        [guess.userId],
      );
      if (!u || !demoAddress(u.email))
        fail(400, "Invalid or expired synthetic account link");
      const [t] = await rows<{ id: number }>(
        tx,
        "SELECT id FROM account_action_tokens WHERE token_hash=? AND user_id=? AND purpose=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
        [digest, guess.userId, purpose],
      );
      if (!t) fail(400, "Invalid or expired synthetic account link");
      await execute(
        tx,
        "UPDATE account_action_tokens SET consumed_at=UTC_TIMESTAMP() WHERE id=?",
        [t.id],
      );
      if (purpose === "EMAIL_VERIFICATION") {
        await execute(
          tx,
          "UPDATE users SET email_verified_at=COALESCE(email_verified_at,UTC_TIMESTAMP()) WHERE id=?",
          [guess.userId],
        );
      } else {
        if (!nextHash) fail(400, "New password required");
        await execute(tx, "UPDATE users SET password_hash=? WHERE id=?", [
          nextHash,
          guess.userId,
        ]);
        await clearDemoLoginLock(tx, guess.userId, true, true, t.id);
        await execute(
          tx,
          "UPDATE sessions SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=?",
          [guess.userId],
        );
        await execute(
          tx,
          "INSERT INTO login_history(user_id,event,device_label) VALUES(?,'PASSWORD_CHANGED','Recovery sandbox')",
          [guess.userId],
        );
      }
      if (purpose === "EMAIL_VERIFICATION")
        await enqueueDemoEvent(
          tx,
          Number(guess.userId),
          "ACCOUNT_VERIFIED",
          String(t.id),
        );
      // Recovery's generic inbox notice is emitted once by securityAlert using
      // this same immutable action ID; its immediate private security row remains.
      await execute(
        tx,
        "UPDATE account_action_tokens SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND purpose=? AND id<>? AND consumed_at IS NULL AND revoked_at IS NULL",
        [guess.userId, purpose, t.id],
      );
    });
  }
  router.post("/email-verification/request", requireAuth, async (req, res) => {
    guard();
    z.object({})
      .strict()
      .parse(req.body || {});
    const u = current(req);
    if (!u.isDemo) fail(403, "Synthetic account required");
    if (!(await issue(u.id, u.email, "EMAIL_VERIFICATION")))
      fail(503, "Local synthetic mail capture unavailable");
    send(
      res,
      null,
      "Synthetic verification link sent to local capture mailbox; no real email",
      202,
    );
  });
  router.post("/email-verification/confirm", async (req, res) => {
    const b = z.object({ token }).strict().parse(req.body);
    await consume(b.token, "EMAIL_VERIFICATION");
    send(res, null, "Synthetic email verified");
  });
  router.post("/password-recovery/request", async (req, res) => {
    guard();
    const b = z.object({ email }).strict().parse(req.body);
    if (demoAddress(b.email)) {
      const [u] = await rows<{ id: number }>(
        pool,
        "SELECT id FROM users WHERE email=? AND is_demo=TRUE AND is_active=TRUE",
        [b.email],
      );
      if (u) {
        try {
          await issue(u.id, b.email, "PASSWORD_RECOVERY");
        } catch {
          /* same generic response; no account enumeration */
        }
      }
    }
    send(
      res,
      null,
      "If the synthetic account is eligible and capture is available, a private recovery link will appear in the local mailbox. No real email is sent.",
      202,
    );
  });
  router.post("/password-recovery/confirm", async (req, res) => {
    const b = z
      .object({ token, newPassword: password })
      .strict()
      .parse(req.body);
    await consume(b.token, "PASSWORD_RECOVERY", b.newPassword);
    const cookie = {
      httpOnly: true,
      secure: false,
      sameSite: "lax" as const,
      path: "/api/v1",
    };
    res.clearCookie("ms_access", cookie);
    res.clearCookie("ms_refresh", cookie);
    send(
      res,
      null,
      "Synthetic password recovered; all sessions revoked, sign in again",
    );
  });
  return router;
}
