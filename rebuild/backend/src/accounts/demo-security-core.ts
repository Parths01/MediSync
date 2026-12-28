import { config } from "../config/config.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail } from "../http/errors.js";
export const DEMO_LOCK = {
  threshold: 5,
  windowMinutes: 5,
  lockMinutes: 5,
} as const;
export const demoSecurityEnabled = (isDemo: boolean) =>
  config.NODE_ENV !== "production" && config.ENABLE_DEMO_DATA && isDemo;
const device = (d: string) =>
  [
    "Edge",
    "Firefox",
    "Chrome",
    "Safari",
    "Other browser",
    "Unknown browser",
  ].includes(d)
    ? d
    : "Unknown browser";
export async function securityAlert(
  tx: Sql,
  uid: number,
  kind: "REPEATED_FAILED_SIGNIN" | "NEW_BROWSER_CATEGORY" | "PASSWORD_RECOVERY",
  label: string | null = null,
  recoveryEventId?: number,
) {
  const alert = await execute(
    tx,
    "INSERT INTO demo_security_alerts(user_id,kind,device_label) VALUES(?,?,?)",
    [uid, kind, label === null ? null : device(label)],
  );
  const title =
    kind === "PASSWORD_RECOVERY"
      ? "Demo account recovery completed"
      : kind === "NEW_BROWSER_CATEGORY"
        ? "Demo sign-in browser category changed"
        : "Repeated demo sign-in failures";
  const { notifyDemoEventOrLegacy } = await import("../messaging/demo-event-delivery.js");
  const body =
    "Review your private account security panel. This does not identify a real device or location.";
  if (kind === "PASSWORD_RECOVERY" && recoveryEventId !== undefined) {
    await notifyDemoEventOrLegacy(
      tx,
      uid,
      "ACCOUNT_RECOVERY",
      String(recoveryEventId),
      title,
      body,
    );
  } else {
    await notifyDemoEventOrLegacy(
      tx,
      uid,
      "SECURITY_ALERT",
      String(alert.insertId),
      title,
      body,
    );
  }
}
export async function recordDemoFailure(uid: number, expectedHash: string) {
  if (!demoSecurityEnabled(true)) return;
  await transaction(async (tx) => {
    const [u] = await rows<{ passwordHash: string }>(
      tx,
      "SELECT password_hash AS passwordHash FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
      [uid],
    );
    if (!u || u.passwordHash !== expectedHash) return;
    const [state] = await rows<{
      failedCount: number;
      inWindow: number;
      locked: number;
    }>(
      tx,
      "SELECT failed_count AS failedCount,COALESCE(window_started_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 5 MINUTE),FALSE) AS inWindow,COALESCE(locked_until>UTC_TIMESTAMP(),FALSE) AS locked FROM demo_security_login_state WHERE user_id=? FOR UPDATE",
      [uid],
    );
    if (state?.locked) return;
    const count = state?.inWindow
      ? Math.min(Number(state.failedCount) + 1, 5)
      : 1;
    await execute(
      tx,
      "INSERT INTO demo_security_login_state(user_id,failed_count,window_started_at,locked_until) VALUES(?,?,UTC_TIMESTAMP(),IF(?=5,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE),NULL)) ON DUPLICATE KEY UPDATE failed_count=VALUES(failed_count),window_started_at=IF(?,window_started_at,UTC_TIMESTAMP()),locked_until=VALUES(locked_until)",
      [uid, count, count, Boolean(state?.inWindow)],
    );
    if (count === 5) await securityAlert(tx, uid, "REPEATED_FAILED_SIGNIN");
  });
}
// Caller already holds the user row lock. Locked accounts return the same generic
// error as bad credentials; active authenticated sessions remain available.
export async function assertDemoLoginUnlocked(
  tx: Sql,
  uid: number,
  isDemo: boolean,
) {
  if (!demoSecurityEnabled(isDemo)) return;
  const [state] = await rows<{ locked: number }>(
    tx,
    "SELECT COALESCE(locked_until>UTC_TIMESTAMP(),FALSE) AS locked FROM demo_security_login_state WHERE user_id=? FOR UPDATE",
    [uid],
  );
  if (state?.locked) fail(401, "Invalid email or password");
}
export async function demoLoginSucceeded(
  tx: Sql,
  uid: number,
  isDemo: boolean,
  label: string,
) {
  if (!demoSecurityEnabled(isDemo)) return;
  const [state] = await rows<{ last: string | null }>(
    tx,
    "SELECT last_browser_category AS last FROM demo_security_login_state WHERE user_id=? FOR UPDATE",
    [uid],
  );
  const safe = device(label);
  if (state?.last && state.last !== safe)
    await securityAlert(tx, uid, "NEW_BROWSER_CATEGORY", safe);
  await execute(
    tx,
    "INSERT INTO demo_security_login_state(user_id,last_browser_category) VALUES(?,?) ON DUPLICATE KEY UPDATE failed_count=0,window_started_at=NULL,locked_until=NULL,last_browser_category=VALUES(last_browser_category)",
    [uid, safe],
  );
}
export async function clearDemoLoginLock(
  tx: Sql,
  uid: number,
  isDemo: boolean,
  recovery = false,
  recoveryEventId?: number,
) {
  if (!demoSecurityEnabled(isDemo)) return;
  await execute(
    tx,
    "UPDATE demo_security_login_state SET failed_count=0,window_started_at=NULL,locked_until=NULL WHERE user_id=?",
    [uid],
  );
  if (recovery)
    await securityAlert(tx, uid, "PASSWORD_RECOVERY", null, recoveryEventId);
}
