import { config } from "../config/config.js";
import { rows, execute, type Sql } from "../db/database.js";
import { fail } from "../http/errors.js";
import {
  acceptedStep,
  openSecret,
  backupDigest,
  normalizedBackup,
  type SealedSecret,
} from "./mfa-crypto.js";
export type MfaCredential = SealedSecret & {
  status: "PENDING" | "ENABLED";
  lastUsedStep: number | null;
  pendingValid: number;
};
export function mfaAvailable() {
  return (
    config.ENABLE_DEMO_TOTP &&
    config.ENABLE_DEMO_DATA &&
    Boolean(config.DEMO_TOTP_KEY)
  );
}
export function mfaKey() {
  if (!mfaAvailable() || !config.DEMO_TOTP_KEY)
    fail(503, "Demo two-factor authentication is unavailable");
  return config.DEMO_TOTP_KEY;
}
export async function credential(tx: Sql, uid: number, lock = false) {
  const [m] = await rows<MfaCredential>(
    tx,
    "SELECT status,encrypted_secret AS encryptedSecret,iv,auth_tag AS authTag,last_used_step AS lastUsedStep,pending_expiry>UTC_TIMESTAMP() AS pendingValid FROM demo_mfa_credentials WHERE user_id=?" +
      (lock ? " FOR UPDATE" : ""),
    [uid],
  );
  return m;
}
export function decryptForUser(m: MfaCredential, uid: number) {
  try {
    return openSecret(m, mfaKey(), uid);
  } catch {
    fail(503, "Demo two-factor authentication is unavailable");
  }
}
export async function requireSecondFactor(
  tx: Sql,
  uid: number,
  isDemo: boolean,
  code: string | undefined,
) {
  const m = await credential(tx, uid, config.NODE_ENV !== "production");
  if (config.NODE_ENV === "production" && m)
    fail(503, "Restricted production synthetic MFA state unavailable");
  if (!m || m.status !== "ENABLED") return;
  if (!isDemo || !mfaAvailable())
    fail(503, "Demo two-factor authentication is unavailable");
  if (!code?.trim()) fail(428, "Two-factor authentication required");
  const value = code.trim();
  if (/^\d{6}$/.test(value)) {
    const step = acceptedStep(
      decryptForUser(m, uid),
      value,
      m.lastUsedStep === null ? null : Number(m.lastUsedStep),
    );
    if (step === null) fail(401, "Invalid two-factor code");
    await execute(
      tx,
      "UPDATE demo_mfa_credentials SET last_used_step=? WHERE user_id=?",
      [step, uid],
    );
    return;
  }
  if (!normalizedBackup(value)) fail(401, "Invalid two-factor code");
  const r = await execute(
    tx,
    "UPDATE demo_mfa_backup_codes SET used_at=UTC_TIMESTAMP() WHERE user_id=? AND code_digest=? AND used_at IS NULL",
    [uid, backupDigest(value, mfaKey(), uid)],
  );
  if (!r.affectedRows) fail(401, "Invalid two-factor code");
}
