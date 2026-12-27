// Disposable GitHub Actions database only. Never used by runtime or production setup.
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { readFile } from "node:fs/promises";
const e = process.env;
if (
  e.GITHUB_ACTIONS !== "true" ||
  e.PROD_CI_FIXTURE_ACK !== "ISOLATED_DISPOSABLE_CI_DATABASE" ||
  e.PROD_MIGRATION_HOST !== "localhost" ||
  e.PROD_MIGRATION_PORT !== "3307" ||
  e.PROD_MIGRATION_USER !== "medisync_schema_migrator" ||
  !e.PROD_TEST_EMAIL?.endsWith("@example.invalid") ||
  !e.PROD_TEST_PASSWORD ||
  !e.PROD_TEST_EMAIL_2?.endsWith("@example.invalid") ||
  !e.PROD_TEST_PASSWORD_2
)
  throw new Error("Fixture restricted to isolated production-profile CI");
const db = await mysql.createConnection({
  host: "localhost",
  port: 3307,
  user: e.PROD_MIGRATION_USER,
  password: e.PROD_MIGRATION_PASSWORD,
  database: "medisync_production",
  ssl: {
    ca: await readFile(e.PROD_MIGRATION_CA_PATH),
    rejectUnauthorized: true,
    verifyIdentity: true,
    minVersion: "TLSv1.2",
  },
});
try {
  const [[count]] = await db.query("SELECT COUNT(*) AS n FROM users");
  if (Number(count.n) !== 0)
    throw new Error("Fixture requires empty disposable users table");
  for (const [email, password, name, verified] of [
    [e.PROD_TEST_EMAIL, e.PROD_TEST_PASSWORD, "CI verified account", true],
    [e.PROD_TEST_EMAIL_2, e.PROD_TEST_PASSWORD_2, "CI second account", true],
    [
      "unverified@example.invalid",
      e.PROD_TEST_PASSWORD,
      "CI unverified account",
      false,
    ],
  ]) {
    const [r] = await db.execute(
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',FALSE,IF(?,UTC_TIMESTAMP(),NULL))",
      [email, await bcrypt.hash(password, 12), name, verified],
    );
    if (verified)
      await db.execute(
        "INSERT INTO production_account_provisioning(user_id,evidence_ref,must_rotate,initial_expires_at,rotated_at) VALUES(?,'CI-REVIEW-FIXTURE',FALSE,UTC_TIMESTAMP(),UTC_TIMESTAMP())",
        [r.insertId],
      );
  }
  if (e.PROD_FIXTURE_PROFILE === "restricted_scheduling") {
    const accounts = [
      [e.SCHED_TEST_PATIENT_EMAIL, "patient"],
      [e.SCHED_TEST_DOCTOR_EMAIL, "doctor"],
      [e.SCHED_TEST_ADMIN_EMAIL, "super_admin"],
      [e.SCHED_API_PATIENT_EMAIL, "patient"],
      [e.SCHED_API_PATIENT_2_EMAIL, "patient"],
      [e.SCHED_API_DOCTOR_EMAIL, "doctor"],
      [e.SCHED_API_DOCTOR_2_EMAIL, "doctor"],
      [e.SCHED_API_ADMIN_EMAIL, "super_admin"],
    ];
    if (
      !e.SCHED_TEST_PASSWORD ||
      accounts.some(([email]) => !email?.endsWith("@example.invalid"))
    )
      throw new Error("Invalid disposable scheduling fixture");
    for (const [email, role] of accounts) {
      const [r] = await db.execute(
        "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,FALSE,UTC_TIMESTAMP())",
        [
          email,
          await bcrypt.hash(e.SCHED_TEST_PASSWORD, 12),
          "CI scheduling fixture",
          role,
        ],
      );
      await db.execute(
        "INSERT INTO production_account_provisioning(user_id,evidence_ref,must_rotate,initial_expires_at,rotated_at) VALUES(?,'CI-REVIEW-FIXTURE',FALSE,UTC_TIMESTAMP(),UTC_TIMESTAMP())",
        [r.insertId],
      );
    }
  }
  const [expired] = await db.execute(
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',FALSE,UTC_TIMESTAMP())",
    [
      "expired-bootstrap@example.invalid",
      await bcrypt.hash(e.PROD_TEST_PASSWORD, 12),
      "CI expired bootstrap",
    ],
  );
  await db.execute(
    "INSERT INTO production_account_provisioning(user_id,evidence_ref,must_rotate,initial_expires_at) VALUES(?,'CI-REVIEW-EXPIRED',TRUE,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 HOUR))",
    [expired.insertId],
  );
  console.log("Isolated CI account fixtures created, no clinical records.");
} finally {
  await db.end();
}
