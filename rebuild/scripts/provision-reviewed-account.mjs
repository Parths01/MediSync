// Operator-only, reviewed account provisioning. Never invoked by server or normal deploy.
import { open, readFile, readdir } from "node:fs/promises";
import { constants } from "node:fs";
import { isIP } from "node:net";
import { createHash } from "node:crypto";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { z } from "zod";
const e = process.env;
async function privateFile(path, max = 65536) {
  if (!path) throw Error("Private input file missing");
  const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const s = await f.stat();
    if (
      !s.isFile() ||
      (s.mode & 0o077) !== 0 ||
      s.size > max ||
      s.size < 1 ||
      (process.getuid && s.uid !== process.getuid())
    )
      throw Error("Private owner-only bounded input required");
    const b = await f.readFile();
    if (b.length > max) throw Error("Private input too large");
    return b.toString("utf8").replace(/\r?\n$/, "");
  } finally {
    await f.close();
  }
}
const allowed = new Map([
  ["SCHEMA_MIGRATIONS", ["SELECT"]],
  ["USERS", ["INSERT", "SELECT"]],
  ["PRODUCTION_ACCOUNT_PROVISIONING", ["INSERT", "SELECT"]],
]);
function exactGrants(lines) {
  const got = new Map();
  for (const x of lines) {
    const s = x.replace(/`/g, "").replace(/\s+/g, " ").trim().toUpperCase();
    if (/WITH (GRANT|ADMIN) OPTION/.test(s)) return false;
    if (/^GRANT USAGE ON \*\.\* TO /.test(s)) continue;
    const m = s.match(/^GRANT (.+?) ON MEDISYNC_PRODUCTION\.([A-Z_]+) TO /);
    if (!m || !allowed.has(m[2])) return false;
    const perms = m[1]
      .split(",")
      .map((a) => a.trim())
      .sort();
    if (JSON.stringify(perms) !== JSON.stringify(allowed.get(m[2])))
      return false;
    got.set(m[2], perms);
  }
  return got.size === allowed.size;
}
async function provision() {
  if (
    e.PROD_ACCOUNT_PROVISION_ACK !== "CREATE_REVIEWED_VERIFIED_ACCOUNT" ||
    e.PROD_PROVISION_DB_USER !== "medisync_account_provisioner" ||
    !e.PROD_PROVISION_DB_HOST ||
    isIP(e.PROD_PROVISION_DB_HOST) ||
    !e.PROD_PROVISION_DB_CA_PATH ||
    e.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  )
    throw Error(
      "Explicit reviewed account provisioning, dedicated DNS/TLS principal required",
    );
  const schema = z
    .object({
      email: z.string().trim().toLowerCase().email().max(255),
      displayName: z
        .string()
        .trim()
        .min(2)
        .max(120)
        .regex(/^[\p{L}\p{M}\p{N} .'-]+$/u),
      role: z.enum(["patient", "doctor", "super_admin"]),
      evidenceRef: z.string().regex(/^[A-Z0-9][A-Z0-9_-]{5,79}$/),
    })
    .strict();
  const raw = await privateFile(e.PROD_PROVISION_ACCOUNT_FILE, 8192);
  // The contract is a flat four-string object. Detect repeated/escaped key names before JSON.parse.
  const keys = (raw.match(/"(?:[^"\\]|\\.)*"\s*:/g) || []).map((token) =>
    JSON.parse(token.slice(0, token.lastIndexOf(":")).trim()),
  );
  if (keys.length !== 4 || new Set(keys).size !== 4)
    throw Error("Unique four-field metadata required");
  const input = schema.parse(JSON.parse(raw));
  const isolated =
    e.GITHUB_ACTIONS === "true" &&
    e.PROD_CI_FIXTURE_ACK === "ISOLATED_DISPOSABLE_CI_DATABASE" &&
    e.PROD_PROVISION_DB_HOST === "localhost" &&
    e.PROD_PROVISION_DB_PORT === "3307";
  if (
    isolated
      ? !input.email.endsWith("@example.invalid")
      : /\.(invalid|example|test|localhost)$/i.test(input.email)
  )
    throw Error("Reserved-domain policy violated");
  if (
    input.role === "super_admin" &&
    e.PROD_PROVISION_ADMIN_ACK !== "APPROVED_SUPER_ADMIN_ACCOUNT"
  )
    throw Error("Independent privileged account approval required");
  const secret = await privateFile(e.PROD_PROVISION_INITIAL_PASSWORD_FILE, 256),
    dbPassword = await privateFile(e.PROD_PROVISION_DB_PASSWORD_FILE, 256);
  if (
    secret.length < 20 ||
    Buffer.byteLength(secret) > 72 ||
    dbPassword.length < 20 ||
    secret === dbPassword ||
    /[\r\n\0]/.test(secret + dbPassword)
  )
    throw Error("Independent strong private credentials required");
  const db = await mysql.createConnection({
    host: e.PROD_PROVISION_DB_HOST,
    port: Number(e.PROD_PROVISION_DB_PORT || 3306),
    user: e.PROD_PROVISION_DB_USER,
    password: dbPassword,
    database: "medisync_production",
    ssl: {
      ca: await readFile(e.PROD_PROVISION_DB_CA_PATH),
      rejectUnauthorized: true,
      verifyIdentity: true,
      minVersion: "TLSv1.2",
    },
    timezone: "Z",
  });
  try {
    const [[identity]] = await db.query(
      "SELECT CURRENT_USER() AS account,DATABASE() AS db,@@require_secure_transport AS secureTransport,CURRENT_ROLE() AS activeRole",
    );
    const [[ssl]] = await db.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    if (
      identity.db !== "medisync_production" ||
      !identity.account.startsWith("medisync_account_provisioner@") ||
      !["1", "ON"].includes(String(identity.secureTransport)) ||
      identity.activeRole !== "NONE" ||
      !ssl.Value
    )
      throw Error(
        "Dedicated least-privilege TLS production principal required",
      );
    const [grants] = await db.query("SHOW GRANTS FOR CURRENT_USER()");
    if (!exactGrants(grants.map((r) => Object.values(r)[0])))
      throw Error("Provisioner grants do not exactly match reviewed policy");
    const dir = new URL("../database/migrations/", import.meta.url);
    const names = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
    const [ledger] = await db.query(
      "SELECT version,checksum FROM schema_migrations ORDER BY version",
    );
    if (ledger.length !== names.length)
      throw Error("Schema ledger incomplete or unexpected");
    for (let i = 0; i < names.length; i++) {
      const name = names[i],
        checksum = createHash("sha256")
          .update(await readFile(new URL(name, dir)))
          .digest("hex");
      if (ledger[i].version !== name || ledger[i].checksum !== checksum)
        throw Error("Schema ledger mismatch");
    }
    const [[lock]] = await db.query(
      "SELECT GET_LOCK('medisync_production:reviewed_provisioning',10) AS acquired",
    );
    if (lock.acquired !== 1)
      throw Error("Concurrent reviewed provisioning in progress");
    await db.beginTransaction();
    try {
      const [[exists]] = await db.execute(
        "SELECT id FROM users WHERE email=?",
        [input.email],
      );
      if (exists) throw Error("Existing account must not be overwritten");
      const [user] = await db.execute(
        "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,FALSE,UTC_TIMESTAMP())",
        [
          input.email,
          await bcrypt.hash(secret, 12),
          input.displayName,
          input.role,
        ],
      );
      await db.execute(
        "INSERT INTO production_account_provisioning(user_id,evidence_ref,must_rotate,initial_expires_at) VALUES(?,?,TRUE,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 24 HOUR))",
        [user.insertId, input.evidenceRef],
      );
      await db.commit();
      console.log(
        "Reviewed account created. Initial password expires in 24 hours and must be changed before any protected operation. Deliver through separately approved secure channel.",
      );
    } catch (error) {
      await db.rollback();
      throw error;
    }
  } finally {
    try {
      await db.query(
        "SELECT RELEASE_LOCK('medisync_production:reviewed_provisioning')",
      );
    } finally {
      await db.end();
    }
  }
}
provision().catch((error) => {
  console.error(
    "Reviewed provisioning refused; no raw account details, paths or credentials printed.",
    typeof error?.code === "string"
      ? error.code.replace(/[^A-Z0-9_]/g, "").slice(0, 40)
      : "Review/configuration error",
  );
  process.exitCode = 1;
});
