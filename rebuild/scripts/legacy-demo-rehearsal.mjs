// Offline projection rehearsal: NEVER read a real legacy database or raw export.
import { constants } from "node:fs";
import { open, link, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { TextDecoder } from "node:util";
import {
  arrayNames,
  cities,
  languages,
  specialties,
  fixtures,
  expectedLabel,
  SCHEMA_VERSION,
  validateDataset,
  parseDatasetJson,
} from "./dataset-schema.mjs";

export const LEGACY_SCHEMA = "medisync-legacy-fictional-projection/1";
const LIMIT = 1024 * 1024;
const MAX_ISSUES = 100;
const statuses = Object.freeze({
  pending: "PENDING",
  confirmed: "CONFIRMED",
  completed: "COMPLETED",
  cancelled: "CANCELLED",
});
const keys = (name) =>
  ({
    users: [
      "user_id",
      "name",
      "email",
      "role",
      "fixtureCity",
      "fixtureLanguage",
    ],
    doctors: ["doctor_id", "name", "specialization", "fixtureCity"],
    appointments: [
      "appointment_id",
      "user_id",
      "doctor_id",
      "appointment_date",
      "status",
      "assigned_by",
      "fixtureConsultationType",
    ],
  })[name];
const plain = (v) =>
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  [null, Object.prototype].includes(Object.getPrototypeOf(v));
const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);
const numericId = (v) => Number.isInteger(v) && v >= 1 && v <= 99999;
const suffix = (v) => String(v).padStart(6, "0");
const mappedId = (prefix, n) => prefix + "_" + String(700000 + n);
const date = (s) =>
  typeof s === "string" &&
  /^20[2-9][0-9]-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s + "T00:00:00Z")) &&
  new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
const alignedTime = (s) =>
  typeof s === "string" &&
  /^(?:20[1-9][0-9]|2100)-\d{2}-\d{2}T\d{2}:(00|30):00Z$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString() === s.slice(0, -1) + ".000Z";
const withDemo = (id, fields) => ({ id, isDemo: true, ...fields });

function result() {
  return {
    ok: false,
    counts: { users: 0, doctors: 0, appointments: 0 },
    unsupported: {
      adminUsers: 0,
      rejectedAppointments: 0,
      otherRoles: 0,
      otherStatuses: 0,
    },
    assignmentProvenance: { user: 0, admin: 0 },
    issueCount: 0,
    issues: [],
    truncated: false,
    canonicalCounts: null,
  };
}
function issue(r, path, code) {
  r.issueCount++;
  if (r.issues.length < MAX_ISSUES) r.issues.push({ path, code });
  else r.truncated = true;
}
function shape(r, v, fields, path) {
  if (!plain(v)) {
    issue(r, path, "OBJECT_REQUIRED");
    return false;
  }
  // Do not echo unexpected keys; their names may be confidential.
  if (Object.keys(v).some((k) => !fields.includes(k)))
    issue(r, path, "UNKNOWN_OR_PRIVATE_FIELD");
  for (const k of fields)
    if (!own(v, k)) issue(r, path + "." + k, "MISSING_FIELD");
  return (
    fields.every((k) => own(v, k)) && Object.keys(v).length === fields.length
  );
}

// Scan a JSON.parse-accepted string for duplicate escaped-equivalent keys and
// bounded nesting. JSON.parse alone would silently accept duplicate keys.
function strictKeys(text) {
  let i = 0;
  const ws = () => {
    while (/\s/.test(text[i] ?? "") && i < text.length) i++;
  };
  function quoted() {
    const start = i++;
    while (i < text.length) {
      if (text[i] === "\\") {
        i += 2;
        continue;
      }
      if (text[i++] === '"') return JSON.parse(text.slice(start, i));
    }
    throw new Error("INVALID_JSON");
  }
  function value(depth) {
    if (depth > 20) throw new Error("JSON_DEPTH_LIMIT");
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      ws();
      const seen = new Set();
      if (text[i] === "}") {
        i++;
        return;
      }
      while (i < text.length) {
        ws();
        const key = quoted();
        if (seen.has(key)) throw new Error("DUPLICATE_JSON_KEY");
        seen.add(key);
        ws();
        i++;
        value(depth + 1);
        ws();
        if (text[i++] === "}") return;
      }
    } else if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") {
        i++;
        return;
      }
      while (i < text.length) {
        value(depth + 1);
        ws();
        if (text[i++] === "]") return;
      }
    } else if (c === '"') quoted();
    else while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
  }
  value(0);
}
export function parseLegacyProjection(text) {
  const r = result();
  if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > LIMIT) {
    issue(r, "$", "FILE_SIZE_LIMIT");
    return r;
  }
  let data;
  try {
    data = JSON.parse(text);
    strictKeys(text);
  } catch (e) {
    const code = ["DUPLICATE_JSON_KEY", "JSON_DEPTH_LIMIT"].includes(e?.message)
      ? e.message
      : "INVALID_JSON";
    issue(r, "$", code);
    return r;
  }
  return normalizeLegacyProjection(data);
}
export function normalizeLegacyProjection(input) {
  const r = result();
  if (
    !shape(
      r,
      input,
      [
        "schemaVersion",
        "isDemo",
        "fixtureId",
        "referenceDate",
        "users",
        "doctors",
        "appointments",
      ],
      "$",
    )
  )
    return r;
  if (input.schemaVersion !== LEGACY_SCHEMA)
    issue(r, "$.schemaVersion", "UNSUPPORTED_VERSION");
  if (input.isDemo !== true) issue(r, "$.isDemo", "DEMO_ONLY");
  if (!numericId(input.fixtureId))
    issue(r, "$.fixtureId", "SYNTHETIC_ID_RANGE");
  if (!date(input.referenceDate))
    issue(r, "$.referenceDate", "UTC_DATE_REQUIRED");
  const caps = { users: 500, doctors: 200, appointments: 2500 };
  for (const [name, cap] of Object.entries(caps)) {
    if (!Array.isArray(input[name])) issue(r, "$." + name, "ARRAY_REQUIRED");
    else {
      r.counts[name] = input[name].length;
      if (input[name].length > cap) issue(r, "$." + name, "ARRAY_LIMIT");
    }
  }
  if (r.issueCount) return r;
  if (!r.counts.users || !r.counts.doctors || !r.counts.appointments) {
    issue(r, "$", "EMPTY_REQUIRED_TABLE");
    return r;
  }
  const ids = { users: new Set(), doctors: new Set(), appointments: new Set() };
  const takeId = (name, row, field, path) => {
    const n = row[field];
    if (!numericId(n)) issue(r, path + "." + field, "SYNTHETIC_ID_RANGE");
    else if (ids[name].has(n)) issue(r, path + "." + field, "DUPLICATE_ID");
    else ids[name].add(n);
  };
  for (const [i, row] of input.users.entries()) {
    const path = "$.users[" + i + "]";
    if (!shape(r, row, keys("users"), path)) continue;
    takeId("users", row, "user_id", path);
    if (row.role === "admin") {
      r.unsupported.adminUsers++;
      issue(r, path + ".role", "UNSUPPORTED_ADMIN_ROLE");
    } else if (row.role !== "patient") {
      r.unsupported.otherRoles++;
      issue(r, path + ".role", "UNSUPPORTED_ROLE");
    }
    const kind = row.role === "admin" ? "Admin" : "Patient";
    const n = numericId(row.user_id) ? suffix(row.user_id) : "";
    if (
      !n ||
      row.name !== "Legacy Demo " + kind + " " + n ||
      row.email !== "legacy_" + kind.toLowerCase() + "_" + n + "@demo.invalid"
    )
      issue(r, path, "EXACT_FICTIONAL_IDENTITY_REQUIRED");
    if (!cities.includes(row.fixtureCity))
      issue(r, path + ".fixtureCity", "CITY_NOT_ALLOWED");
    if (!languages.includes(row.fixtureLanguage))
      issue(r, path + ".fixtureLanguage", "LANGUAGE_NOT_ALLOWED");
  }
  for (const [i, row] of input.doctors.entries()) {
    const path = "$.doctors[" + i + "]";
    if (!shape(r, row, keys("doctors"), path)) continue;
    takeId("doctors", row, "doctor_id", path);
    if (
      !numericId(row.doctor_id) ||
      row.name !== "Legacy Demo Doctor " + suffix(row.doctor_id)
    )
      issue(r, path, "EXACT_FICTIONAL_IDENTITY_REQUIRED");
    if (!specialties.includes(row.specialization))
      issue(r, path + ".specialization", "SPECIALTY_NOT_ALLOWED");
    if (!cities.includes(row.fixtureCity))
      issue(r, path + ".fixtureCity", "CITY_NOT_ALLOWED");
  }
  for (const [i, row] of input.appointments.entries()) {
    const path = "$.appointments[" + i + "]";
    if (!shape(r, row, keys("appointments"), path)) continue;
    takeId("appointments", row, "appointment_id", path);
    if (!numericId(row.user_id) || !ids.users.has(row.user_id))
      issue(r, path + ".user_id", "MISSING_REFERENCE");
    if (!numericId(row.doctor_id) || !ids.doctors.has(row.doctor_id))
      issue(r, path + ".doctor_id", "MISSING_REFERENCE");
    if (!alignedTime(row.appointment_date))
      issue(r, path + ".appointment_date", "ALIGNED_UTC_REQUIRED");
    if (row.status === "rejected") {
      r.unsupported.rejectedAppointments++;
      issue(r, path + ".status", "UNSUPPORTED_REJECTED_STATUS");
    } else if (typeof row.status !== "string" || !own(statuses, row.status)) {
      r.unsupported.otherStatuses++;
      issue(r, path + ".status", "UNSUPPORTED_STATUS");
    }
    if (row.assigned_by === "user" || row.assigned_by === "admin")
      r.assignmentProvenance[row.assigned_by]++;
    else issue(r, path + ".assigned_by", "UNSUPPORTED_ASSIGNMENT_SOURCE");
    if (!["in_person", "online"].includes(row.fixtureConsultationType))
      issue(r, path + ".fixtureConsultationType", "CONSULTATION_TYPE_REQUIRED");
  }
  // Refuse entire fixture on any unsupported record or field. No silent subset.
  if (r.issueCount) return r;
  const canonical = {
    schemaVersion: SCHEMA_VERSION,
    datasetId: mappedId("demo_dataset", input.fixtureId),
    isDemo: true,
    referenceDate: input.referenceDate,
    ...Object.fromEntries(arrayNames.map((n) => [n, []])),
  };
  const hospitalId = (city) =>
    mappedId("demo_hospital", cities.indexOf(city) + 1);
  const byId = (rows, field) => [...rows].sort((a, b) => a[field] - b[field]);
  for (const u of byId(input.users, "user_id")) {
    const id = mappedId("demo_patient", u.user_id);
    canonical.patients.push(
      withDemo(id, {
        email: id + "@demo.invalid",
        displayName: expectedLabel("patients", id),
        city: u.fixtureCity,
        preferredLanguage: u.fixtureLanguage,
      }),
    );
  }
  for (const city of cities.filter((c) =>
    input.doctors.some((d) => d.fixtureCity === c),
  )) {
    const id = hospitalId(city);
    canonical.hospitals.push(
      withDemo(id, { name: expectedLabel("hospitals", id), city }),
    );
  }
  for (const d of byId(input.doctors, "doctor_id")) {
    const id = mappedId("demo_doctor", d.doctor_id);
    canonical.doctors.push(
      withDemo(id, {
        email: id + "@demo.invalid",
        displayName: expectedLabel("doctors", id),
        city: d.fixtureCity,
        hospitalId: hospitalId(d.fixtureCity),
        specialty: d.specialization,
        bio: fixtures.doctorBio,
        consultationFeePaise: 0,
      }),
    );
  }
  for (const a of byId(input.appointments, "appointment_id")) {
    const slot = mappedId("demo_slot", a.appointment_id);
    canonical.appointment_slots.push(
      withDemo(slot, {
        doctorId: mappedId("demo_doctor", a.doctor_id),
        startsAt: a.appointment_date,
        endsAt: new Date(Date.parse(a.appointment_date) + 1800000)
          .toISOString()
          .replace(".000Z", "Z"),
        enabled: true,
      }),
    );
    canonical.appointments.push(
      withDemo(mappedId("demo_appointment", a.appointment_id), {
        patientId: mappedId("demo_patient", a.user_id),
        slotId: slot,
        consultationType: a.fixtureConsultationType,
        status: statuses[a.status],
        reason: fixtures.appointmentReason,
      }),
    );
  }
  const verified = validateDataset(canonical);
  // Re-validate actual serialized JSON through the established strict parser.
  const serialized = parseDatasetJson(JSON.stringify(canonical));
  if (!verified.ok || !serialized.ok) {
    for (const error of verified.issues) issue(r, error.path, error.code);
    if (!verified.issues.length) issue(r, "$", "CANONICAL_VALIDATION_FAILED");
    if (verified.issueCount > verified.issues.length) {
      r.issueCount += verified.issueCount - verified.issues.length;
      r.truncated = true;
    }
    return r;
  }
  r.ok = true;
  r.canonicalCounts = serialized.counts;
  r.canonicalTotalRows = serialized.totalRows;
  return { ...r, canonical };
}
function redacted(r) {
  const { canonical: _private, ...report } = r;
  return report;
}
async function readFileBounded(path) {
  const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await f.stat();
    if (!stat.isFile() || stat.size > LIMIT || stat.size < 2)
      throw Error("INVALID_FILE");
    const buffer = Buffer.alloc(LIMIT + 1);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await f.read(
        buffer,
        used,
        buffer.length - used,
        null,
      );
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used > LIMIT) throw Error("FILE_SIZE_LIMIT");
    return new TextDecoder("utf-8", { fatal: true }).decode(
      buffer.subarray(0, used),
    );
  } finally {
    await f.close();
  }
}
async function writePrivateExclusive(path, data) {
  // Same-directory private temporary file and exclusive hard link: never
  // truncate an existing destination, even a symlink. No partly valid output.
  const temp = join(
    dirname(path),
    ".legacy-rehearsal-" + randomUUID() + ".tmp",
  );
  const f = await open(
    temp,
    constants.O_CREAT |
      constants.O_EXCL |
      constants.O_WRONLY |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await f.writeFile(JSON.stringify(data, null, 2) + "\n", "utf8");
    await f.sync();
    await f.close();
    await link(temp, path);
  } finally {
    await f.close().catch(() => {});
    await unlink(temp).catch(() => {});
  }
}
async function main() {
  const args = process.argv.slice(2);
  if (
    !args[0] ||
    args[0].startsWith("-") ||
    !(
      args.length === 1 ||
      (args.length === 2 && args[1] === "--dry-run") ||
      (args.length === 3 &&
        args[1] === "--output" &&
        args[2] &&
        !args[2].startsWith("-"))
    )
  )
    throw Error("INVALID_ARGS");
  const r = parseLegacyProjection(await readFileBounded(args[0]));
  if (!r.ok) {
    console.log(JSON.stringify(redacted(r)));
    process.exitCode = 2;
    return;
  }
  if (args[1] === "--output") await writePrivateExclusive(args[2], r.canonical);
  console.log(
    JSON.stringify({
      ...redacted(r),
      mode: args[1] === "--output" ? "private_output_created" : "dry_run",
      databaseAccessed: false,
    }),
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.log(
      JSON.stringify({
        ok: false,
        issues: [{ path: "$", code: "INPUT_OUTPUT_OR_ARGUMENT_REFUSED" }],
        databaseAccessed: false,
      }),
    );
    process.exitCode = 2;
  });
