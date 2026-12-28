import type { RowDataPacket } from "mysql2/promise";
import { pool } from "./database.js";
import { makeReadinessProbe } from "./readiness-probe.js";
const queryTimeout = 2000;
const development = makeReadinessProbe(async () => {
  await pool.query({ sql: "SELECT 1", timeout: queryTimeout });
  return true;
});
const production = makeReadinessProbe(async () => {
  // The same restricted account-schema checks, executed as one bounded query.
  const [result] = await pool.query<
    (RowDataPacket & {
      demoRows: number;
      demoMfa: number;
      unreviewed: number;
    })[]
  >({
    sql: "SELECT (SELECT COUNT(*) FROM users WHERE is_demo=TRUE) AS demoRows,(SELECT COUNT(*) FROM demo_mfa_credentials) AS demoMfa,(SELECT COUNT(*) FROM users u LEFT JOIN production_account_provisioning p ON p.user_id=u.id WHERE u.is_active=TRUE AND u.is_demo=FALSE AND u.email_verified_at IS NOT NULL AND p.user_id IS NULL) AS unreviewed",
    timeout: queryTimeout,
  });
  const row = result[0];
  if (!row) return false;
  return (
    Number(row.demoRows) === 0 &&
    Number(row.demoMfa) === 0 &&
    Number(row.unreviewed) === 0
  );
});
export function databaseReadiness(restrictedProduction: boolean) {
  return restrictedProduction ? production() : development();
}
