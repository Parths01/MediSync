// Explicit one-time EMPTY account schema bootstrap by separate migration principal.
// Never targets the legacy PostgreSQL database; no seed, real account, or cutover.
import mysql from "mysql2/promise";
import { readFile, readdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
const env = process.env;
if (env.PROD_SCHEMA_ACK !== "CREATE_EMPTY_MEDISYNC_PRODUCTION_SCHEMA")
  throw new Error("Explicit empty production schema acknowledgement required");
const hostname = env.PROD_MIGRATION_HOST;
if (
  !hostname ||
  isIP(hostname) ||
  !env.PROD_MIGRATION_CA_PATH ||
  env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
)
  throw new Error(
    "Certificate-matched DNS database host and trusted CA required",
  );
if (env.PROD_MIGRATION_USER !== "medisync_schema_migrator")
  throw new Error("Dedicated migration principal required");
let password = env.PROD_MIGRATION_PASSWORD;
if (env.PROD_MIGRATION_PASSWORD_FILE) {
  if (password) throw new Error("Choose one migration secret source");
  const info = await stat(env.PROD_MIGRATION_PASSWORD_FILE);
  if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 65536)
    throw new Error("Migration password requires owner-only regular file");
  password = (await readFile(env.PROD_MIGRATION_PASSWORD_FILE, "utf8")).replace(
    /\r?\n$/,
    "",
  );
}
if (!password || password.length < 20 || /[\r\n\0]/.test(password))
  throw new Error("Strong private migration password required");
const db = await mysql.createConnection({
  host: hostname,
  port: Number(env.PROD_MIGRATION_PORT || 3306),
  user: env.PROD_MIGRATION_USER,
  password,
  database: "medisync_production",
  multipleStatements: true,
  timezone: "Z",
  ssl: {
    ca: await readFile(env.PROD_MIGRATION_CA_PATH),
    rejectUnauthorized: true,
    verifyIdentity: true,
    minVersion: "TLSv1.2",
  },
});
try {
  await db.query("SET time_zone='+00:00'");
  const [[identity]] = await db.query(
    "SELECT CURRENT_USER() AS account,DATABASE() AS db,@@require_secure_transport AS secureTransport",
  );
  const [[ssl]] = await db.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  if (
    identity.db !== "medisync_production" ||
    !identity.account.startsWith("medisync_schema_migrator@") ||
    !["1", "ON"].includes(String(identity.secureTransport)) ||
    !ssl.Value
  )
    throw new Error(
      "Dedicated migration schema and verified private TLS required",
    );
  const [[lock]] = await db.query(
    "SELECT GET_LOCK('medisync_production:bootstrap',10) AS acquired",
  );
  if (lock.acquired !== 1)
    throw new Error("Production bootstrap lock unavailable");
  const [[existing]] = await db.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE()",
  );
  if (Number(existing.n) !== 0)
    throw new Error("Refusing non-empty production schema; no changes made");
  await db.query(
    "CREATE TABLE schema_migrations(version VARCHAR(100) PRIMARY KEY,checksum CHAR(64) NOT NULL,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB",
  );
  const dir = new URL("../database/migrations/", import.meta.url);
  for (const name of (await readdir(dir))
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    const sql = await readFile(new URL(name, dir), "utf8");
    await db.query(sql);
    await db.execute(
      "INSERT INTO schema_migrations(version,checksum) VALUES(?,?)",
      [name, createHash("sha256").update(sql).digest("hex")],
    );
    console.log("Applied reviewed empty-schema migration", name);
  }
  console.log(
    "Empty account schema prepared; no seed or real account created.",
  );
} finally {
  try {
    await db.query("SELECT RELEASE_LOCK('medisync_production:bootstrap')");
  } finally {
    await db.end();
  }
}
