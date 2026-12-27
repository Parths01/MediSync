import {
  validateExpanded,
  verifyExpandedReceipt,
  applyExpandedExtras,
} from "./expanded-dataset.mjs";
// Offline validation is the default. Database writes require explicit local demo-only acknowledgement.
import { open } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
import { parseDatasetJson, validateDataset } from "./dataset-schema.mjs";
const LIMIT = 5 * 1024 * 1024;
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
function safeEnvironment(e = process.env) {
  if (
    !["development", "test"].includes(e.NODE_ENV) ||
    e.ENABLE_DEMO_DATA !== "true" ||
    !["medisync_rebuild", "medisync_rebuild_test"].includes(e.DB_NAME) ||
    e.DB_HOST !== "localhost" ||
    e.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    e.DEMO_DATASET_MAINTENANCE_ACK !== "API_STOPPED_EXCLUSIVE_MAINTENANCE" ||
    !e.DB_TLS_CA_PATH ||
    e.DEMO_DATASET_APPLY_ACK !== "IMPORT_SYNTHETIC_DEMO_DATASET" ||
    !e.DEMO_PASSWORD ||
    e.DEMO_PASSWORD.length < 12 ||
    Buffer.byteLength(e.DEMO_PASSWORD, "utf8") > 72
  )
    throw Error(
      "Explicit isolated TLS demo import configuration required; no writes performed",
    );
}
export async function readDatasetFile(path) {
  const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stats = await f.stat();
    if (!stats.isFile() || stats.size > LIMIT || stats.size < 2)
      throw Error("Invalid bounded regular dataset file");
    const bytes = await f.readFile();
    if (bytes.length > LIMIT) throw Error("Dataset size exceeded");
    return parseDatasetJson(bytes.toString("utf8"));
  } finally {
    await f.close();
  }
}
export async function importDemoDataset(input, expandedManifest = null) {
  const expanded =
    expandedManifest === null ? null : validateExpanded(expandedManifest);
  if (
    expanded &&
    (!expanded.ok ||
      JSON.stringify(canonical(input)) !==
        JSON.stringify(canonical(expanded.manifest.base)))
  )
    throw Error("Expanded fixture did not pass exact deterministic validation");
  // Repeat validation at the write boundary; callers cannot bypass using a precomputed result.
  const validated = validateDataset(input);
  if (!validated.ok) throw Error("Dataset did not pass offline validation");
  safeEnvironment();
  const data = validated.data ?? input;
  const checksum = createHash("sha256")
    .update(JSON.stringify(canonical(data)))
    .digest("hex");
  const c = await mysql.createConnection({
    host: "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    timezone: "Z",
    ssl: {
      ca: await readFile(process.env.DB_TLS_CA_PATH),
      rejectUnauthorized: true,
      verifyIdentity: true,
      minVersion: "TLSv1.2",
    },
  });
  await c.query("SET time_zone='+00:00'");
  try {
    const [[identity]] = await c.query("SELECT DATABASE() AS db");
    const [[ssl]] = await c.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    const [[tls]] = await c.query("SHOW SESSION STATUS LIKE 'Ssl_version'");
    if (
      identity.db !== process.env.DB_NAME ||
      !ssl.Value ||
      !["TLSv1.2", "TLSv1.3"].includes(tls.Value)
    )
      throw Error("Isolated TLS database required");
    const [[locked]] = await c.query(
      "SELECT GET_LOCK(CONCAT(DATABASE(),':demo_seed'),10) AS acquired",
    );
    if (locked.acquired !== 1)
      throw Error("Concurrent demo import or seed active");
    await c.beginTransaction();
    try {
      // Exclusive maintenance guard + locking full primary-key scans protect against concurrent inserts.
      const [users] = await c.query(
        "SELECT id,is_demo,email FROM users ORDER BY id FOR UPDATE",
      );
      if (
        users.some(
          (r) =>
            Number(r.is_demo) !== 1 || !String(r.email).endsWith(".invalid"),
        )
      )
        throw Error("Refusing mixed/non-demo accounts database");
      for (const table of [
        "organizations",
        "doctors",
        "medicines",
        "lab_tests",
      ]) {
        const [existing] = await c.query(
          `SELECT id,is_demo FROM ${table} ORDER BY id FOR UPDATE`,
        );
        if (existing.some((r) => Number(r.is_demo) !== 1))
          throw Error("Refusing mixed/non-demo catalog database");
      }
      for (const table of [
        "scheduling_providers",
        "scheduling_slots",
        "scheduling_bookings",
        "scheduling_audit",
        "production_account_provisioning",
      ]) {
        const [existing] = await c.query(
          `SELECT ${table === "production_account_provisioning" ? "user_id" : "id"} FROM ${table} FOR UPDATE`,
        );
        if (existing.length)
          throw Error(
            "Refusing production coordination/provisioning state in demo dataset import",
          );
      }
      const [[receipt]] = await c.execute(
        "SELECT checksum,row_count AS rowCount FROM demo_dataset_imports WHERE dataset_id=? FOR UPDATE",
        [data.datasetId],
      );
      if (receipt) {
        if (receipt.checksum !== checksum)
          throw Error("Dataset ID already used for different content");
        if (expanded) {
          const result = await verifyExpandedReceipt(c, expanded);
          await c.rollback();
          return result;
        }
        const [[expandedReceipt]] = await c.execute(
          "SELECT dataset_id FROM demo_expanded_dataset_runs WHERE dataset_id=?",
          [data.datasetId],
        );
        if (expandedReceipt)
          throw Error("Expanded fixture requires full manifest replay");
        await c.rollback();
        return {
          status: "already_imported",
          totalRows: Number(receipt.rowCount),
          checksum,
        };
      }
      await c.execute(
        "INSERT INTO demo_dataset_imports(dataset_id,checksum,row_count) VALUES(?,?,?)",
        [data.datasetId, checksum, validated.totalRows],
      );
      const map = new Map();
      const put = async (kind, external, internal) => {
        if (map.has(external)) throw Error("Duplicate source ID");
        if (!Number.isSafeInteger(Number(internal)) || Number(internal) <= 0)
          throw Error("Invalid internal mapping ID");
        map.set(external, Number(internal));
        await c.execute(
          "INSERT INTO demo_dataset_entities(dataset_id,entity_type,external_id,internal_id) VALUES(?,?,?,?)",
          [data.datasetId, kind, external, internal],
        );
      };
      const get = (external) => {
        const n = map.get(external);
        if (!n) throw Error("Missing validated source reference");
        return n;
      };
      const insert = async (sql, args) => {
        const [r] = await c.execute(sql, args);
        return Number(r.insertId);
      };
      const hash = await bcrypt.hash(process.env.DEMO_PASSWORD, 12);
      for (const [array, type] of [
        ["hospitals", "hospital"],
        ["pharmacies", "pharmacy"],
        ["laboratories", "laboratory"],
        ["insurers", "insurer"],
      ])
        for (const row of data[array]) {
          const [[existing]] = await c.execute(
            "SELECT id FROM organizations WHERE name=? AND type=? FOR UPDATE",
            [row.name, type],
          );
          if (existing)
            throw Error(
              "Organization identity already exists; cannot overwrite",
            );
          const n = await insert(
            "INSERT INTO organizations(name,type,city,verified,is_demo) VALUES(?,?,?,FALSE,TRUE)",
            [row.name, type, row.city],
          );
          await put(array, row.id, n);
        }
      for (const patient of data.patients) {
        const uid = await insert(
          "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
          [patient.email, hash, patient.displayName],
        );
        await c.execute(
          "INSERT INTO patient_profiles(user_id,city,preferred_language) VALUES(?,?,?)",
          [uid, patient.city, patient.preferredLanguage],
        );
        await put("patients", patient.id, uid);
      }
      for (const doctor of data.doctors) {
        const [[specialty]] = await c.execute(
          "SELECT id FROM specialties WHERE name=?",
          [doctor.specialty],
        );
        if (!specialty) throw Error("Approved seeded specialty unavailable");
        const uid = await insert(
          "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'doctor',TRUE,UTC_TIMESTAMP())",
          [doctor.email, hash, doctor.displayName],
        );
        const did = await insert(
          "INSERT INTO doctors(user_id,organization_id,specialty_id,bio,city,consultation_fee_paise,verified,is_demo) VALUES(?,?,?,?,?,?,FALSE,TRUE)",
          [
            uid,
            get(doctor.hospitalId),
            specialty.id,
            doctor.bio,
            doctor.city,
            doctor.consultationFeePaise,
          ],
        );
        await c.execute(
          "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
          [get(doctor.hospitalId), uid],
        );
        await put("doctors", doctor.id, did);
      }
      const sqlTime = (x) =>
        new Date(x).toISOString().slice(0, 19).replace("T", " ");
      for (const slot of data.appointment_slots) {
        const n = await insert(
          "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at,enabled) VALUES(?,?,?,?)",
          [
            get(slot.doctorId),
            sqlTime(slot.startsAt),
            sqlTime(slot.endsAt),
            slot.enabled,
          ],
        );
        await put("appointment_slots", slot.id, n);
      }
      for (const appt of data.appointments) {
        const n = await insert(
          "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,?,?,?)",
          [
            get(appt.patientId),
            get(appt.slotId),
            appt.consultationType,
            appt.reason,
            appt.status,
          ],
        );
        await put("appointments", appt.id, n);
      }
      for (const item of data.medicine_catalog) {
        const n = await insert(
          "INSERT INTO medicines(name,category,prescription_required,is_demo,source_reference) VALUES(?,?,?,TRUE,'Synthetic dataset; not real medication')",
          [item.name, item.category, item.prescriptionRequired],
        );
        await c.execute(
          "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
          [get(item.pharmacyId), n],
        );
        await put("medicine_catalog", item.id, n);
      }
      for (const item of data.lab_test_catalog) {
        const n = await insert(
          "INSERT INTO lab_tests(name,category,is_demo,source_reference) VALUES(?,?,TRUE,'Synthetic dataset; not real clinical test')",
          [item.name, item.category],
        );
        await c.execute("INSERT INTO lab_catalog(lab_id,test_id) VALUES(?,?)", [
          get(item.laboratoryId),
          n,
        ]);
        await put("lab_test_catalog", item.id, n);
      }
      for (const log of data.health_logs) {
        const n = await insert(
          "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,?,?,?,?,'patient_entered')",
          [
            get(log.patientId),
            log.metric,
            log.value,
            log.unit,
            sqlTime(log.measuredAt),
          ],
        );
        await put("health_logs", log.id, n);
      }
      for (const ticket of data.support_tickets) {
        const n = await insert(
          "INSERT INTO support_tickets(user_id,subject,message,status) VALUES(?,?,?,'OPEN')",
          [get(ticket.patientId), ticket.subject, ticket.message],
        );
        await put("support_tickets", ticket.id, n);
      }
      if (data.help_articles.length) {
        const [[author]] = await c.execute(
          "SELECT id FROM users WHERE email='super_admin@demo.invalid' AND role='super_admin' AND is_demo=TRUE AND is_active=TRUE",
        );
        if (!author)
          throw Error(
            "Seeded synthetic administrator required for draft articles",
          );
        for (const article of data.help_articles) {
          const n = await insert(
            "INSERT INTO demo_help_articles(author_id,title,summary,body,category,status,is_demo) VALUES(?,?,?,?,?,'DRAFT',TRUE)",
            [
              author.id,
              article.title,
              article.summary,
              article.body,
              article.category,
            ],
          );
          await put("help_articles", article.id, n);
        }
      }
      const appointments = new Map(data.appointments.map((x) => [x.id, x])),
        slots = new Map(data.appointment_slots.map((x) => [x.id, x]));
      for (const review of data.reviews) {
        const appt = appointments.get(review.appointmentId),
          slot = slots.get(appt.slotId);
        if (appt.status !== "COMPLETED")
          throw Error("Review requires completed synthetic appointment");
        const n = await insert(
          "INSERT INTO demo_appointment_reviews(appointment_id,patient_id,doctor_id,rating,comment,status,is_demo) VALUES(?,?,?,?,?,'PENDING',TRUE)",
          [
            get(appt.id),
            get(appt.patientId),
            get(slot.doctorId),
            review.rating,
            review.comment,
          ],
        );
        await put("reviews", review.id, n);
      }
      if (map.size !== validated.totalRows)
        throw Error("Dataset row accounting mismatch");
      const expandedResult = expanded
        ? await applyExpandedExtras(c, expanded, { get, insert, hash })
        : null;
      await c.commit();
      return (
        expandedResult ?? { status: "imported", totalRows: map.size, checksum }
      );
    } catch (err) {
      await c.rollback();
      throw err;
    }
  } finally {
    try {
      await c.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(),':demo_seed'))");
    } finally {
      await c.end();
    }
  }
}
async function main() {
  const args = process.argv.slice(2);
  if (
    args.length < 1 ||
    args.length > 2 ||
    (args.length === 2 && args[1] !== "--apply")
  )
    throw Error("Usage: import-demo-dataset.mjs <private.json> [--apply]");
  const result = await readDatasetFile(args[0]);
  // Only safe paths/codes/counts, no user rows or source path.
  console.log(
    JSON.stringify({
      ok: result.ok,
      counts: result.counts,
      totalRows: result.totalRows,
      issueCount: result.issueCount,
      issues: result.issues,
      truncated: result.truncated,
    }),
  );
  if (!result.ok) {
    process.exitCode = 2;
    return;
  }
  if (args[1] === "--apply")
    console.log(JSON.stringify(await importDemoDataset(result.data)));
  else console.log("Dry run only; no database connection or writes.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((err) => {
    console.error(
      "Dataset import refused; no raw dataset or database details printed.",
      err?.code
        ? String(err.code)
            .replace(/[^A-Z0-9_]/g, "")
            .slice(0, 40)
        : "Validation or configuration error",
    );
    process.exitCode = 1;
  });
