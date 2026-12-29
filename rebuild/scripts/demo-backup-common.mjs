// Local synthetic rehearsal only. No application server/production database.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import {
  lstat,
  readFile,
  readdir,
  realpath,
  stat,
  open,
  unlink,
} from "node:fs/promises";
import { constants } from "node:fs";
import { execFileSync } from "node:child_process";
import { parseEnv } from "node:util";
import { dirname, resolve, join, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { parseDatasetJson } from "./dataset-schema.mjs";

export const MAX_BYTES = 16 * 1024 * 1024;
export const MAX_TOTAL_ROWS = 20_000;
// P40 reviewed migrations contain 151 non-omitted base tables. Review this
// bound explicitly when the schema grows; restore still verifies the exact schema.
const MAX_MANIFEST_TABLES = 151;
const MAX_TABLE_ROWS = 5_000;
const MAX_CELL_BYTES = 131072;
const MAGIC = Buffer.from("MEDISYNC-DEMO-BACKUP-V1\n");
const FORMAT = "medisync-demo-backup/1";
const SOURCE_DB = "medisync_rebuild",
  TARGET_DB = "medisync_rebuild_test";
const canonical = (x) =>
  Array.isArray(x)
    ? x.map(canonical)
    : x && typeof x === "object"
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, canonical(x[k])]),
        )
      : x;
const OMIT = new Set([
  "sessions",
  "account_action_tokens",
  "demo_checkin_tokens",
  "demo_mfa_credentials",
  "demo_mfa_backup_codes",
  "passport_shares",
  "passport_access_events",
  "login_history",
  "demo_security_login_state",
  "demo_security_alerts",
]);
const prodTable = (n) => /^(?:production_|scheduling_)/.test(n);
const OMIT_TABLE = (n) => OMIT.has(n) || prodTable(n);
const migrationsDir = fileURLToPath(
  new URL("../database/migrations/", import.meta.url),
);
const sampleState = fileURLToPath(
  new URL("../.sample-local/", import.meta.url),
).replace(/\/$/, "");
const repository = fileURLToPath(new URL("../../", import.meta.url)).replace(
  /\/$/,
  "",
);
const nameOk = (v) => typeof v === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(v);
const hashOk = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const ident = (v) => {
  gate(nameOk(v), "IDENTIFIER_INVALID");
  return "`" + v + "`";
};
const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (v) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;
const exactKeys = (v, keys) =>
  plain(v) && Object.keys(v).sort().join("|") === [...keys].sort().join("|");
const finiteInt = (v, min, max) =>
  Number.isSafeInteger(v) && v >= min && v <= max;
export class BackupError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
export const gate = (ok, code) => {
  if (!ok) throw new BackupError(code);
};
export const failureCode = (e) =>
  e instanceof BackupError ? e.code : "REHEARSAL_FAILED";
export const maintenanceRequired = () =>
  gate(
    process.env.MEDISYNC_BACKUP_MAINTENANCE_ACK ===
      "API_STOPPED_EXCLUSIVE_MAINTENANCE",
    "EXCLUSIVE_MAINTENANCE_ACK_REQUIRED",
  );

async function privateFile(path, max) {
  const st = await lstat(path);
  gate(
    st.isFile() && !(st.mode & 0o077) && st.size > 0 && st.size <= max,
    "PRIVATE_REGULAR_FILE_REQUIRED",
  );
  const fd = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const actual = await fd.stat();
    gate(
      actual.isFile() &&
        actual.dev === st.dev &&
        actual.ino === st.ino &&
        !(actual.mode & 0o077) &&
        actual.size <= max,
      "PRIVATE_FILE_CHANGED",
    );
    const b = Buffer.alloc(max + 1);
    let n = 0;
    while (n < b.length) {
      const { bytesRead } = await fd.read(b, n, b.length - n, null);
      if (!bytesRead) break;
      n += bytesRead;
    }
    gate(n > 0 && n <= max, "PRIVATE_FILE_TOO_LARGE");
    return b.subarray(0, n);
  } finally {
    await fd.close();
  }
}
async function privateDir(path) {
  const st = await lstat(path);
  gate(
    st.isDirectory() &&
      !(st.mode & 0o077) &&
      (await realpath(path)) === resolve(path),
    "PRIVATE_DIRECTORY_REQUIRED",
  );
}
export async function keyFile(path) {
  const b = await privateFile(path, 80);
  try {
    const text = b.toString("utf8").trim();
    gate(/^[a-fA-F0-9]{64}$/.test(text), "KEY_FILE_INVALID");
    return Buffer.from(text, "hex");
  } finally {
    b.fill(0);
  }
}
function cell(value) {
  if (
    value === null ||
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return value;
  if (Buffer.isBuffer(value)) return { b64: value.toString("base64") };
  throw new BackupError("UNSUPPORTED_CELL_TYPE");
}
function validCell(v) {
  if (v === null) return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return Buffer.byteLength(v) <= MAX_CELL_BYTES;
  return (
    exactKeys(v, ["b64"]) &&
    typeof v.b64 === "string" &&
    v.b64.length <= Math.ceil(MAX_CELL_BYTES / 3) * 4 &&
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      v.b64,
    ) &&
    Buffer.from(v.b64, "base64").length <= MAX_CELL_BYTES &&
    Buffer.from(v.b64, "base64").toString("base64") === v.b64
  );
}
const decodeCell = (v) => (plain(v) ? Buffer.from(v.b64, "base64") : v);
const manifestBody = (p) => ({
  format: p.format,
  sourceSchema: p.sourceSchema,
  createdAt: p.createdAt,
  fingerprint: p.fingerprint,
  ledger: p.ledger,
  omitted: p.omitted,
  tables: p.tables,
});
export function makeManifest({
  fingerprint,
  ledger,
  omitted,
  tables,
  createdAt = new Date().toISOString(),
}) {
  const p = {
    format: FORMAT,
    sourceSchema: SOURCE_DB,
    createdAt,
    fingerprint,
    ledger,
    omitted,
    tables,
  };
  return { ...p, checksum: sha(JSON.stringify(p)) };
}
export function validateManifest(p) {
  gate(
    exactKeys(p, [
      "format",
      "sourceSchema",
      "createdAt",
      "fingerprint",
      "ledger",
      "omitted",
      "tables",
      "checksum",
    ]) &&
      p.format === FORMAT &&
      p.sourceSchema === SOURCE_DB &&
      hashOk(p.fingerprint) &&
      hashOk(p.checksum) &&
      typeof p.createdAt === "string" &&
      Number.isFinite(Date.parse(p.createdAt)) &&
      Array.isArray(p.ledger) &&
      p.ledger.length > 0 &&
      p.ledger.length <= 100 &&
      plain(p.omitted) &&
      Object.keys(p.omitted).length <= 100 &&
      Array.isArray(p.tables) &&
      p.tables.length > 0 &&
      p.tables.length <= MAX_MANIFEST_TABLES,
    "MANIFEST_SHAPE_INVALID",
  );
  const migrationNames = new Set();
  for (const row of p.ledger) {
    gate(
      exactKeys(row, ["version", "checksum"]) &&
        typeof row.version === "string" &&
        /^[0-9]{3}_[a-z0-9_]+\.sql$/.test(row.version) &&
        hashOk(row.checksum) &&
        !migrationNames.has(row.version),
      "MANIFEST_LEDGER_INVALID",
    );
    migrationNames.add(row.version);
  }
  for (const [n, count] of Object.entries(p.omitted))
    gate(
      nameOk(n) &&
        OMIT_TABLE(n) &&
        finiteInt(count, 0, MAX_TOTAL_ROWS) &&
        (!prodTable(n) || count === 0),
      "MANIFEST_OMISSIONS_INVALID",
    );
  const names = new Set();
  let total = 0;
  for (const t of p.tables) {
    gate(
      exactKeys(t, ["name", "columns", "count", "rows"]) &&
        nameOk(t.name) &&
        !names.has(t.name) &&
        t.name !== "schema_migrations" &&
        !OMIT_TABLE(t.name) &&
        Array.isArray(t.columns) &&
        t.columns.length > 0 &&
        t.columns.length <= 100 &&
        t.columns.every(nameOk) &&
        new Set(t.columns).size === t.columns.length &&
        finiteInt(t.count, 0, MAX_TABLE_ROWS) &&
        Array.isArray(t.rows) &&
        t.rows.length === t.count,
      "MANIFEST_TABLE_INVALID",
    );
    names.add(t.name);
    total += t.count;
    gate(total <= MAX_TOTAL_ROWS, "ROW_LIMIT");
    for (const row of t.rows)
      gate(
        Array.isArray(row) &&
          row.length === t.columns.length &&
          row.every(validCell),
        "MANIFEST_ROW_INVALID",
      );
  }
  gate(
    names.has("users") && names.has("specialties"),
    "MANIFEST_BASE_TABLES_MISSING",
  );
  gate(
    sha(JSON.stringify(manifestBody(p))) === p.checksum,
    "MANIFEST_CHECKSUM_MISMATCH",
  );
  return p;
}
export function encryptManifest(p, key) {
  validateManifest(p);
  gate(Buffer.isBuffer(key) && key.length === 32, "KEY_INVALID");
  const bytes = Buffer.from(JSON.stringify(p));
  try {
    gate(bytes.length <= MAX_BYTES, "ARTIFACT_SIZE_LIMIT");
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(MAGIC);
    const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
    return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
  } finally {
    bytes.fill(0);
  }
}
export function decryptManifest(artifact, key) {
  gate(Buffer.isBuffer(key) && key.length === 32, "KEY_INVALID");
  gate(
    Buffer.isBuffer(artifact) &&
      artifact.length > MAGIC.length + 28 &&
      artifact.length <= MAX_BYTES + MAGIC.length + 28 &&
      artifact.subarray(0, MAGIC.length).equals(MAGIC),
    "ARTIFACT_HEADER_INVALID",
  );
  let json;
  let decrypted;
  try {
    const iv = artifact.subarray(MAGIC.length, MAGIC.length + 12);
    const tag = artifact.subarray(MAGIC.length + 12, MAGIC.length + 28);
    const dec = createDecipheriv("aes-256-gcm", key, iv);
    dec.setAAD(MAGIC);
    dec.setAuthTag(tag);
    // Never parse, connect or restore anything before GCM final authenticates.
    const first = dec.update(artifact.subarray(MAGIC.length + 28));
    try {
      decrypted = Buffer.concat([first, dec.final()]);
    } finally {
      first.fill(0);
    }
  } catch {
    throw new BackupError("ARTIFACT_AUTHENTICATION_FAILED");
  }
  try {
    json = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(decrypted),
    );
  } catch {
    throw new BackupError("ARTIFACT_CONTENT_INVALID");
  } finally {
    decrypted.fill(0);
  }
  return validateManifest(json);
}
// Offline, in addition to GCM: ensure the authenticated file really represents
// the checked-in synthetic sample and this exact migration release before a target
// may be created. This does not claim to de-identify arbitrary free text.
export async function assertArtifactSample(manifest) {
  const names = (await readdir(migrationsDir))
    .filter((n) => n.endsWith(".sql"))
    .sort();
  const ledger = [];
  for (const version of names)
    ledger.push({
      version,
      checksum: sha(await readFile(join(migrationsDir, version))),
    });
  gate(same(ledger, manifest.ledger), "ARTIFACT_MIGRATION_LEDGER_REFUSED");
  const checked = parseDatasetJson(
    await readFile(
      new URL(
        "../database/examples/fictional-demo-dataset.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  gate(checked.ok, "CHECKED_IN_FIXTURE_INVALID");
  const table = (name, fields) => {
    const t = manifest.tables.find((x) => x.name === name);
    gate(
      t && fields.every((f) => t.columns.includes(f)),
      "ARTIFACT_SAMPLE_TABLE_SHAPE_REFUSED",
    );
    const positions = fields.map((f) => t.columns.indexOf(f));
    return t.rows.map((row) =>
      Object.fromEntries(fields.map((f, i) => [f, row[positions[i]]])),
    );
  };
  const truth = (v) => v === 1 || v === "1" || v === true;
  const falsehood = (v) => v === 0 || v === "0" || v === false;
  const syntheticLabel = (v) => typeof v === "string" && v.startsWith("Demo ");
  const users = table("users", ["email", "display_name", "is_demo"]);
  gate(
    users.length > 0 &&
      users.every(
        (u) =>
          truth(u.is_demo) &&
          syntheticLabel(u.display_name) &&
          typeof u.email === "string" &&
          u.email.endsWith("@demo.invalid"),
      ),
    "ARTIFACT_NON_SYNTHETIC_ACCOUNTS",
  );
  for (const name of ["organizations", "medicines", "lab_tests"]) {
    const fields =
      name === "organizations"
        ? ["name", "is_demo", "verified"]
        : ["name", "is_demo"];
    gate(
      table(name, fields).every(
        (x) =>
          syntheticLabel(x.name) &&
          truth(x.is_demo) &&
          (name !== "organizations" || falsehood(x.verified)),
      ),
      "ARTIFACT_NON_SYNTHETIC_REFERENCE",
    );
  }
  gate(
    table("doctors", ["is_demo", "verified", "registration_number"]).every(
      (x) =>
        truth(x.is_demo) &&
        falsehood(x.verified) &&
        (x.registration_number === null || x.registration_number === ""),
    ),
    "ARTIFACT_NON_SYNTHETIC_PROVIDER",
  );
  gate(
    table("patient_profiles", ["phone"]).every(
      (x) => x.phone === null || x.phone === "",
    ),
    "ARTIFACT_PRIVATE_IDENTIFIER",
  );
  const receipts = table("demo_dataset_imports", [
    "dataset_id",
    "checksum",
    "row_count",
  ]);
  const map = table("demo_dataset_entities", ["dataset_id"]);
  const expected = sha(JSON.stringify(canonical(checked.data)));
  gate(
    receipts.length === 1 &&
      receipts[0].dataset_id === checked.data.datasetId &&
      receipts[0].checksum === expected &&
      Number(receipts[0].row_count) === checked.totalRows &&
      map.length === checked.totalRows &&
      map.every((x) => x.dataset_id === checked.data.datasetId),
    "ARTIFACT_SAMPLE_RECEIPT_REFUSED",
  );
}

export async function readArtifact(path, key) {
  const artifact = await privateFile(path, MAX_BYTES + MAGIC.length + 28);
  return {
    manifest: decryptManifest(artifact, key),
    artifactSha256: sha(artifact),
  };
}
export async function writeArtifact(path, bytes) {
  gate(isAbsolute(path), "ABSOLUTE_PRIVATE_OUTPUT_REQUIRED");
  const dir = dirname(path);
  await privateDir(dir);
  gate(
    !(dir === repository || dir.startsWith(repository + "/")),
    "OUTPUT_OUTSIDE_REPOSITORY_REQUIRED",
  );
  gate(
    Buffer.isBuffer(bytes) && bytes.length <= MAX_BYTES + MAGIC.length + 28,
    "ARTIFACT_SIZE_LIMIT",
  );
  let fd;
  try {
    fd = await open(
      path,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        (constants.O_NOFOLLOW || 0),
      0o600,
    );
    try {
      await fd.writeFile(bytes);
      await fd.sync();
    } catch (e) {
      await fd.close();
      fd = null;
      await unlink(path).catch(() => {});
      throw e;
    }
  } catch (e) {
    if (e.code === "EEXIST") throw new BackupError("OUTPUT_EXISTS");
    throw e;
  } finally {
    if (fd) await fd.close();
  }
}
function cleanDockerEnv() {
  const e = { PATH: process.env.PATH || "", HOME: process.env.HOME || "" };
  return e;
}
function inspectDocker(daemon, container, format) {
  try {
    return execFileSync(
      "docker",
      ["--host", daemon, "container", "inspect", "--format", format, container],
      {
        encoding: "utf8",
        env: cleanDockerEnv(),
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 12000,
      },
    ).trim();
  } catch {
    throw new BackupError("LOCAL_CONTAINER_INSPECTION_FAILED");
  }
}
async function checkedState(state, kind) {
  const source = kind === "source",
    db = source ? SOURCE_DB : TARGET_DB,
    user = source ? "medisync_sample" : "medisync_restore";
  await privateDir(state);
  const name = (await privateFile(join(state, "container-name"), 128))
    .toString()
    .trim();
  const daemon = (await privateFile(join(state, "docker-daemon"), 512))
    .toString()
    .trim();
  const prefix = source ? "medisync-sample" : "medisync-restore";
  gate(
    new RegExp("^" + prefix + "-[a-f0-9]{12}$").test(name),
    "UNEXPECTED_CONTAINER_NAME",
  );
  gate(
    /^unix:\/\/(?:\/var\/run\/docker\.sock|\/run\/docker\.sock|\/run\/user\/[0-9]+\/docker\.sock)$/.test(
      daemon,
    ),
    "LOCAL_DOCKER_SOCKET_REQUIRED",
  );
  gate(
    (await stat(daemon.slice("unix://".length))).isSocket(),
    "LOCAL_DOCKER_SOCKET_REQUIRED",
  );
  const raw = await privateFile(join(state, "runtime.env"), 8192);
  let env;
  try {
    env = parseEnv(raw.toString());
  } finally {
    raw.fill(0);
  }
  const port = Number(env.DB_PORT),
    caPath = join(state, "tls", "ca.pem");
  gate(
    env.NODE_ENV === (source ? "development" : "test") &&
      env.PRODUCTION_PROFILE === "disabled" &&
      env.ENABLE_DEMO_DATA === "true" &&
      env.DB_HOST === "localhost" &&
      env.DB_NAME === db &&
      env.DB_USER === user &&
      finiteInt(port, 1024, 65535) &&
      env.DB_TLS_CA_PATH === caPath,
    "SAMPLE_CONFIG_REFUSED",
  );
  let password;
  if (source) {
    gate(
      typeof env.DB_PASSWORD === "string" &&
        /^[a-f0-9]{64}$/.test(env.DB_PASSWORD),
      "SAMPLE_CREDENTIAL_REFUSED",
    );
    password = env.DB_PASSWORD;
  } else {
    gate(
      env.DB_PASSWORD_FILE === join(state, "db-password") && !env.DB_PASSWORD,
      "RESTORE_CREDENTIAL_REFUSED",
    );
    password = (await privateFile(env.DB_PASSWORD_FILE, 80)).toString().trim();
    gate(/^[a-f0-9]{64}$/.test(password), "RESTORE_CREDENTIAL_REFUSED");
  }
  const containerId = inspectDocker(daemon, name, "{{.Id}}");
  gate(/^[a-f0-9]{64}$/.test(containerId), "CONTAINER_ID_INVALID");
  const labels = JSON.parse(
    inspectDocker(daemon, containerId, "{{json .Config.Labels}}") || "{}",
  );
  const ports = JSON.parse(
    inspectDocker(daemon, containerId, "{{json .NetworkSettings.Ports}}") ||
      "{}",
  );
  const mounts = JSON.parse(
    inspectDocker(daemon, containerId, "{{json .Mounts}}") || "[]",
  );
  const bound = ports["3306/tcp"];
  gate(
    labels[source ? "medisync.local-sample" : "medisync.local-restore"] ===
      "true" &&
      inspectDocker(daemon, containerId, "{{.State.Running}}") === "true" &&
      Array.isArray(bound) &&
      bound.length === 1 &&
      bound[0].HostIp === "127.0.0.1" &&
      bound[0].HostPort === String(port) &&
      Object.entries(ports).every(
        ([p, v]) =>
          p === "3306/tcp" ||
          v === null ||
          (Array.isArray(v) && v.length === 0),
      ) &&
      mounts.some(
        (x) =>
          x.Type === "volume" &&
          x.Name === name + "-data" &&
          x.Destination === "/var/lib/mysql",
      ) &&
      mounts.some(
        (x) =>
          x.Type === "volume" &&
          x.Name === name + "-tls" &&
          x.Destination === "/run/medisync-tls",
      ),
    "ISOLATED_CONTAINER_PROOF_FAILED",
  );
  const ca = await readFile(caPath);
  return { daemon, name, containerId, port, db, user, password, ca };
}
export async function sourceConfig() {
  return checkedState(sampleState, "source");
}
export async function targetConfig(state) {
  gate(
    isAbsolute(state) &&
      state !== sampleState &&
      !state.startsWith(repository + "/"),
    "FRESH_TARGET_STATE_REQUIRED",
  );
  const source = await sourceConfig(),
    target = await checkedState(state, "target");
  gate(
    source.containerId !== target.containerId &&
      source.port !== target.port &&
      source.daemon === target.daemon,
    "TARGET_IS_NOT_SEPARATE",
  );
  return target;
}
export function grantsAllowed(statements, c, kind) {
  const allowed = kind === "source" ? ["ALLPRIVILEGES"] : ["SELECT", "INSERT"];
  let scoped = false;
  for (const raw of statements) {
    const s = raw.replace(/`/g, "").replace(/\s+/g, " ").trim().toUpperCase();
    if (/WITH (GRANT|ADMIN) OPTION/.test(s)) return false;
    if (/^GRANT USAGE ON \*\.\* TO /.test(s)) continue;
    // The official MySQL image escapes underscores in schema grants because
    // database-level GRANT names are wildcard patterns unless escaped.
    const m = s.match(/^GRANT (.+?) ON ((?:[A-Z0-9]|\\_)+)\.\* TO /);
    const exactSchema = c.db.toUpperCase().replace(/_/g, "\\_");
    if (!m || m[2] !== exactSchema) return false;
    const priv = m[1]
      .split(",")
      .map((x) => x.replace(/\s/g, ""))
      .sort();
    if (!same(priv, [...allowed].sort())) return false;
    scoped = true;
  }
  return scoped;
}
export async function connectSample(c, kind) {
  const conn = await mysql.createConnection({
    host: "localhost",
    port: c.port,
    user: c.user,
    password: c.password,
    database: c.db,
    ssl: {
      ca: c.ca,
      rejectUnauthorized: true,
      verifyIdentity: true,
      minVersion: "TLSv1.2",
    },
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    jsonStrings: true,
    multipleStatements: false,
    connectTimeout: 10000,
    timezone: "Z",
  });
  try {
    await conn.query("SET time_zone='+00:00'");
    const [[info]] = await conn.query(
      "SELECT CURRENT_USER() AS account,DATABASE() AS db,@@require_secure_transport AS secure,CURRENT_ROLE() AS activeRole",
    );
    gate(
      info.db === c.db &&
        info.account.startsWith(c.user + "@") &&
        ["1", "ON"].includes(String(info.secure)) &&
        info.activeRole === "NONE",
      "DATABASE_IDENTITY_REFUSED",
    );
    const [[cipher]] = await conn.query(
      "SHOW SESSION STATUS LIKE 'Ssl_cipher'",
    );
    const [[version]] = await conn.query(
      "SHOW SESSION STATUS LIKE 'Ssl_version'",
    );
    gate(
      Boolean(cipher?.Value) && ["TLSv1.2", "TLSv1.3"].includes(version?.Value),
      "DATABASE_TLS_REQUIRED",
    );
    const [grants] = await conn.query("SHOW GRANTS FOR CURRENT_USER()");
    gate(
      grantsAllowed(
        grants.map((x) => Object.values(x)[0]),
        c,
        kind,
      ),
      "DATABASE_GRANTS_REFUSED",
    );
    const [[others]] = await conn.execute(
      "SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE USER=? AND ID<>CONNECTION_ID()",
      [c.user],
    );
    gate(Number(others.n) === 0, "OTHER_DATABASE_CONNECTIONS_PRESENT");
    const [[lock]] = await conn.query(
      "SELECT GET_LOCK(CONCAT(DATABASE(),':demo-backup-rehearsal'),0) AS acquired",
    );
    gate(Number(lock.acquired) === 1, "EXCLUSIVE_DATABASE_LOCK_REQUIRED");
    return conn;
  } catch (e) {
    await conn.end().catch(() => {});
    throw e;
  }
}
export async function assertNoRealDemoData(conn) {
  const [[users]] = await conn.query(
    "SELECT COUNT(*) AS n FROM users WHERE is_demo<>TRUE OR email NOT LIKE '%@demo.invalid' OR display_name NOT LIKE 'Demo %'",
  );
  gate(Number(users.n) === 0, "NON_SYNTHETIC_ACCOUNTS_REFUSED");
  const [[privateFields]] = await conn.query(
    "SELECT (SELECT COUNT(*) FROM patient_profiles WHERE phone IS NOT NULL AND phone<>'') + (SELECT COUNT(*) FROM doctors WHERE registration_number IS NOT NULL AND registration_number<>'') AS n",
  );
  gate(Number(privateFields.n) === 0, "PRIVATE_IDENTIFIER_FIELDS_REFUSED");
  for (const n of ["organizations", "doctors", "medicines", "lab_tests"]) {
    const verify =
      (["organizations", "doctors"].includes(n) ? " OR verified=TRUE" : "") +
      (n !== "doctors" ? " OR name NOT LIKE 'Demo %'" : "");
    const [[r]] = await conn.query(
      "SELECT COUNT(*) AS n FROM " + ident(n) + " WHERE is_demo<>TRUE" + verify,
    );
    gate(Number(r.n) === 0, "NON_SYNTHETIC_PROVIDER_OR_CATALOG_REFUSED");
  }
}
async function assertCheckedInSampleReceipt(conn) {
  const raw = await readFile(
    new URL(
      "../database/examples/fictional-demo-dataset.json",
      import.meta.url,
    ),
    "utf8",
  );
  const checked = parseDatasetJson(raw);
  gate(checked.ok, "CHECKED_IN_FIXTURE_INVALID");
  const digest = sha(JSON.stringify(canonical(checked.data)));
  const [rows] = await conn.query(
    "SELECT dataset_id AS datasetId,checksum,row_count AS rowCount FROM demo_dataset_imports",
  );
  const [[mapping]] = await conn.query(
    "SELECT COUNT(*) AS n FROM demo_dataset_entities",
  );
  gate(
    rows.length === 1 &&
      rows[0].datasetId === checked.data.datasetId &&
      rows[0].checksum === digest &&
      Number(rows[0].rowCount) === checked.totalRows &&
      Number(mapping.n) === checked.totalRows,
    "CHECKED_IN_SAMPLE_RECEIPT_REQUIRED",
  );
}
export async function schemaMetadata(conn) {
  const files = (await readdir(migrationsDir))
      .filter((n) => n.endsWith(".sql"))
      .sort(),
    expected = ["schema_migrations"],
    ledger = [];
  for (const version of files) {
    gate(
      /^[0-9]{3}_[a-z0-9_]+\.sql$/.test(version),
      "MIGRATION_FILENAME_REFUSED",
    );
    const sql = await readFile(join(migrationsDir, version), "utf8");
    gate(
      !/CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?TRIGGER\b/i.test(sql),
      "UNREVIEWED_TRIGGER_REFUSED",
    );
    for (const m of sql.matchAll(
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-z][a-z0-9_]*)`?/gi,
    ))
      expected.push(m[1].toLowerCase());
    ledger.push({ version, checksum: sha(sql) });
  }
  const [actualLedger] = await conn.query(
    "SELECT version,checksum FROM schema_migrations ORDER BY version",
  );
  gate(same(actualLedger, ledger), "MIGRATION_LEDGER_MISMATCH");
  const [names] = await conn.query(
    "SELECT TABLE_NAME AS name,ENGINE AS engine,TABLE_TYPE AS `type` FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME",
  );
  gate(
    names.every(
      (n) => nameOk(n.name) && n.engine === "InnoDB" && n.type === "BASE TABLE",
    ) && same(names.map((n) => n.name).sort(), [...new Set(expected)].sort()),
    "SCHEMA_TABLE_SET_MISMATCH",
  );
  const [cols] = await conn.query(
    "SELECT TABLE_NAME AS tbl,COLUMN_NAME AS name,COLUMN_TYPE AS colType,IS_NULLABLE AS nullable,COLUMN_DEFAULT AS defaultValue,EXTRA AS extra,GENERATION_EXPRESSION AS `generated`,COLLATION_NAME AS `collation` FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION",
  );
  const [pkeys] = await conn.query(
    "SELECT TABLE_NAME AS tbl,COLUMN_NAME AS name FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND CONSTRAINT_NAME='PRIMARY' ORDER BY TABLE_NAME,ORDINAL_POSITION",
  );
  const [fkeys] = await conn.query(
    "SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col,CONSTRAINT_NAME AS fk,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parentCol,REFERENCED_TABLE_SCHEMA=DATABASE() AS localSchema FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION",
  );
  gate(
    fkeys.every((f) => Number(f.localSchema) === 1),
    "CROSS_SCHEMA_REFERENCE_REFUSED",
  );
  const tableInfo = names.map((n) => {
    const columns = cols
      .filter((c) => c.tbl === n.name && !c.generated)
      .map((c) => c.name);
    const pk = pkeys.filter((c) => c.tbl === n.name).map((c) => c.name);
    gate(
      columns.every(nameOk) && pk.length > 0 && pk.every(nameOk),
      "TABLE_METADATA_REFUSED",
    );
    if (!OMIT_TABLE(n.name))
      gate(
        columns.every(
          (c) =>
            !/(?:token|secret|credential|refresh_hash|backup_code|auth_tag|^iv$|password)/i.test(
              c,
            ) ||
            (n.name === "users" && c === "password_hash"),
        ),
        "UNREVIEWED_SECRET_COLUMN",
      );
    return {
      name: n.name,
      columns,
      pk,
      parents: [
        ...new Set(fkeys.filter((f) => f.tbl === n.name).map((f) => f.parent)),
      ],
    };
  });
  return {
    ledger,
    tableInfo,
    fingerprint: sha(JSON.stringify({ names, cols, pkeys, fkeys })),
  };
}
export function topological(tables) {
  const map = new Map(tables.map((t) => [t.name, t])),
    remaining = new Set(map.keys()),
    sorted = [];
  while (remaining.size) {
    const ready = [...remaining]
      .filter((n) => map.get(n).parents.every((p) => !remaining.has(p)))
      .sort();
    gate(ready.length > 0, "CYCLIC_TABLE_DEPENDENCIES");
    for (const n of ready) {
      remaining.delete(n);
      sorted.push(map.get(n));
    }
  }
  return sorted;
}
async function countRows(conn, n) {
  const [[r]] = await conn.query("SELECT COUNT(*) AS n FROM " + ident(n));
  const count = Number(r.n);
  gate(finiteInt(count, 0, MAX_TOTAL_ROWS), "ROW_LIMIT");
  return count;
}
async function readRows(conn, t, max) {
  const n = await countRows(conn, t.name);
  gate(n <= MAX_TABLE_ROWS && n <= max, "ROW_LIMIT");
  const result = [];
  let bytes = 0;
  const sql =
    "SELECT " +
    t.columns.map(ident).join(",") +
    " FROM " +
    ident(t.name) +
    " ORDER BY " +
    t.pk.map(ident).join(",") +
    " LIMIT ? OFFSET ?";
  for (let i = 0; i < n; i += 50) {
    const [batch] = await conn.query({ sql, rowsAsArray: true }, [
      Math.min(50, n - i),
      i,
    ]);
    for (const row of batch) {
      const out = row.map(cell);
      gate(out.every(validCell), "CELL_LIMIT");
      bytes += Buffer.byteLength(JSON.stringify(out));
      gate(bytes <= MAX_BYTES, "ARTIFACT_SIZE_LIMIT");
      result.push(out);
    }
  }
  gate(result.length === n, "ROW_COUNT_CHANGED");
  return { name: t.name, columns: t.columns, count: n, rows: result };
}
export async function snapshot(conn) {
  await conn.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
  try {
    await assertNoRealDemoData(conn);
    await assertCheckedInSampleReceipt(conn);
    const meta = await schemaMetadata(conn);
    const tables = [],
      omitted = {};
    let total = 0,
      bytes = 0;
    for (const t of topological(meta.tableInfo)) {
      if (t.name === "schema_migrations") continue;
      if (OMIT_TABLE(t.name)) {
        const n = await countRows(conn, t.name);
        gate(!prodTable(t.name) || n === 0, "PRODUCTION_ROWS_PRESENT");
        omitted[t.name] = n;
        continue;
      }
      gate(!t.parents.some(OMIT_TABLE), "UNREVIEWED_EXCLUDED_DEPENDENCY");
      const rows = await readRows(conn, t, MAX_TOTAL_ROWS - total);
      total += rows.count;
      bytes += Buffer.byteLength(JSON.stringify(rows));
      gate(bytes <= MAX_BYTES, "ARTIFACT_SIZE_LIMIT");
      tables.push(rows);
    }
    await conn.commit();
    return makeManifest({ ...meta, omitted, tables });
  } catch (e) {
    await conn.rollback();
    throw e;
  }
}
// Only migration-seeded, immutable reference catalogs may be populated.
// They must match the authenticated archive exactly before any restore write.
const RESTORE_REFERENCE_BASELINES = new Set(["specialties", "demo_coupons"]);
async function emptyBaseline(conn, meta, manifest) {
  const data = new Map(manifest.tables.map((t) => [t.name, t]));
  for (const t of meta.tableInfo) {
    if (t.name === "schema_migrations") continue;
    if (RESTORE_REFERENCE_BASELINES.has(t.name)) {
      const baseline = await readRows(conn, t, MAX_TOTAL_ROWS);
      gate(same(baseline, data.get(t.name)), "REFERENCE_BASELINE_MISMATCH");
    } else gate((await countRows(conn, t.name)) === 0, "TARGET_NOT_FRESH");
  }
}
export async function restoreSnapshot(conn, manifest) {
  validateManifest(manifest);
  const meta = await schemaMetadata(conn);
  gate(
    meta.fingerprint === manifest.fingerprint &&
      same(meta.ledger, manifest.ledger),
    "RESTORE_SCHEMA_MISMATCH",
  );
  const expected = topological(meta.tableInfo).filter(
    (t) => t.name !== "schema_migrations" && !OMIT_TABLE(t.name),
  );
  gate(
    same(
      expected.map((t) => ({ name: t.name, columns: t.columns })),
      manifest.tables.map((t) => ({ name: t.name, columns: t.columns })),
    ),
    "RESTORE_TABLE_ORDER_OR_COLUMNS_MISMATCH",
  );
  gate(
    same(
      meta.tableInfo
        .filter((t) => OMIT_TABLE(t.name))
        .map((t) => t.name)
        .sort(),
      Object.keys(manifest.omitted).sort(),
    ),
    "RESTORE_OMISSIONS_MISMATCH",
  );
  await emptyBaseline(conn, meta, manifest);
  await conn.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
  await conn.beginTransaction();
  try {
    await emptyBaseline(conn, meta, manifest);
    for (const t of manifest.tables) {
      if (RESTORE_REFERENCE_BASELINES.has(t.name)) continue; // exact reference baseline already verified
      const sql =
        "INSERT INTO " +
        ident(t.name) +
        " (" +
        t.columns.map(ident).join(",") +
        ") VALUES (" +
        t.columns.map(() => "?").join(",") +
        ")";
      for (const row of t.rows) await conn.execute(sql, row.map(decodeCell));
    }
    for (const t of expected) {
      const actual = await readRows(conn, t, MAX_TOTAL_ROWS);
      gate(
        same(
          actual,
          manifest.tables.find((x) => x.name === t.name),
        ),
        "RESTORE_CONTENT_MISMATCH",
      );
    }
    await assertNoRealDemoData(conn);
    await assertCheckedInSampleReceipt(conn);
    for (const t of meta.tableInfo.filter((t) => OMIT_TABLE(t.name)))
      gate(
        (await countRows(conn, t.name)) === 0,
        "SECURITY_OR_PRODUCTION_ROWS_RESTORED",
      );
    await conn.commit();
    return {
      rowCount: manifest.tables.reduce((n, t) => n + t.count, 0),
      tableCount: manifest.tables.length,
      checksum: manifest.checksum,
      exactContentVerified: true,
    };
  } catch (e) {
    await conn.rollback();
    await emptyBaseline(conn, meta, manifest);
    throw new BackupError("RESTORE_ROLLED_BACK_EMPTY_TARGET");
  }
}
export function redactedSummary(manifest) {
  return {
    format: manifest.format,
    tableCount: manifest.tables.length,
    rowCount: manifest.tables.reduce((n, t) => n + t.count, 0),
    counts: Object.fromEntries(manifest.tables.map((t) => [t.name, t.count])),
    excludedCounts: manifest.omitted,
    integrityVerified: true,
  };
}
