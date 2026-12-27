// Dependency-free, offline synthetic fixture contract. No DB/network access.
// All generated text is deterministic or an exact allow-listed workflow string.
export const SCHEMA_VERSION = "medisync-demo-dataset/1";
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_ROWS = 10_000;
const MAX_ISSUES = 200;
const DAY = 86_400_000;
const OWN = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const plain = (v) =>
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  [null, Object.prototype].includes(Object.getPrototypeOf(v));
export const cities = Object.freeze([
  "Pune",
  "Mumbai",
  "Bengaluru",
  "Hyderabad",
  "Delhi",
  "Chennai",
  "Kolkata",
  "Ahmedabad",
  "Jaipur",
  "Nagpur",
]);
export const languages = Object.freeze([
  "en",
  "hi",
  "mr",
  "ta",
  "te",
  "bn",
  "gu",
  "kn",
  "ml",
  "pa",
  "or",
]);
export const specialties = Object.freeze([
  "General Practice",
  "Cardiology",
  "Dermatology",
  "Pediatrics",
  "Orthopedics",
  "Neurology",
  "Ophthalmology",
  "Psychiatry",
]);
export const metrics = Object.freeze({
  weight: ["kg", 0.1, 1000],
  heart_rate: ["bpm", 1, 350],
  blood_glucose: ["mg/dL", 1, 2000],
  temperature: ["°C", 20, 50],
  oxygen_saturation: ["%", 0, 100],
  sleep: ["h", 0, 24],
  water: ["mL", 0, 30000],
  steps: ["steps", 0, 200000],
  systolic_bp: ["mmHg", 1, 350],
  diastolic_bp: ["mmHg", 1, 300],
});
export const fixtures = Object.freeze({
  doctorBio: "Synthetic educational profile. Not a real practitioner.",
  appointmentReason: "Synthetic scheduling exercise only",
  supportSubject: "Demo platform support request",
  supportMessage:
    "Synthetic workflow exercise only. No patient or clinical data.",
  reviewComment:
    "Synthetic workflow feedback only. Not a genuine patient testimonial.",
  articleTemplates: Object.freeze({
    platform_help: Object.freeze({
      title: "Demo platform navigation",
      summary: "Synthetic help for navigating the demonstration platform.",
      body: "Use the demo navigation to explore fictional workflows. No real services are offered.",
    }),
    privacy: Object.freeze({
      title: "Demo privacy notice",
      summary: "Privacy instructions for synthetic demo data.",
      body: "Use fictional identifiers only. Do not enter real names, contact details, medical records or credentials.",
    }),
    account: Object.freeze({
      title: "Demo account navigation",
      summary: "Synthetic help for account and session navigation.",
      body: "Use synthetic accounts to explore sign-in and session controls. Do not reuse credentials.",
    }),
    demo_workflow: Object.freeze({
      title: "Demo workflow practice",
      summary: "A fictional coordination workflow exercise.",
      body: "Practice fictional coordination requests. A demo status does not mean a real service was booked or delivered.",
    }),
  }),
});
const spec = (prefix, max, fields) =>
  Object.freeze({
    prefix,
    max,
    fields: Object.freeze(["id", "isDemo", ...fields.split(" ")]),
  });
export const arraySpecs = Object.freeze({
  patients: spec(
    "demo_patient",
    500,
    "email displayName city preferredLanguage",
  ),
  doctors: spec(
    "demo_doctor",
    200,
    "email displayName city hospitalId specialty bio consultationFeePaise",
  ),
  hospitals: spec("demo_hospital", 100, "name city"),
  pharmacies: spec("demo_pharmacy", 100, "name city"),
  laboratories: spec("demo_lab", 100, "name city"),
  insurers: spec("demo_insurer", 100, "name city"),
  appointment_slots: spec(
    "demo_slot",
    2500,
    "doctorId startsAt endsAt enabled",
  ),
  appointments: spec(
    "demo_appointment",
    2500,
    "patientId slotId consultationType status reason",
  ),
  lab_test_catalog: spec("demo_test", 1000, "laboratoryId name category"),
  medicine_catalog: spec(
    "demo_medicine",
    1000,
    "pharmacyId name category prescriptionRequired",
  ),
  health_logs: spec(
    "demo_health",
    3000,
    "patientId metric value unit measuredAt",
  ),
  support_tickets: spec(
    "demo_ticket",
    500,
    "patientId subject message status shareWithSupport",
  ),
  help_articles: spec(
    "demo_article",
    100,
    "title summary body category status",
  ),
  reviews: spec("demo_review", 1000, "appointmentId rating comment status"),
});
export const arrayNames = Object.freeze(Object.keys(arraySpecs));
const prefixes = Object.freeze({
  patients: "Demo Patient",
  doctors: "Demo Doctor",
  hospitals: "Demo Hospital",
  pharmacies: "Demo Pharmacy",
  laboratories: "Demo Laboratory",
  insurers: "Demo Insurer",
  lab_test_catalog: "Demo Laboratory Exercise",
  medicine_catalog: "Demo Catalog Item",
});
export const demoId = (v, prefix) =>
  typeof v === "string" &&
  new RegExp("^" + prefix + "_[0-9]{6}$").test(v) &&
  !v.endsWith("_000000");
const suffix = (v) => v.slice(-6);
export const expectedLabel = (name, id) => `${prefixes[name]} ${suffix(id)}`;
const enumOf = (v, choices) => choices.includes(v);
const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
const dateOnly = (s) => {
  if (typeof s !== "string" || !/^20[2-9][0-9]-\d{2}-\d{2}$/.test(s))
    return null;
  const time = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === s
    ? time
    : null;
};
const utcTime = (s) => {
  if (
    typeof s !== "string" ||
    !/^(?:20[1-9][0-9]|2100)-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s)
  )
    return null;
  const time = Date.parse(s);
  return Number.isFinite(time) &&
    new Date(time).toISOString() === s.slice(0, -1) + ".000Z"
    ? time
    : null;
};
const report = () => ({
  counts: Object.fromEntries(arrayNames.map((name) => [name, null])),
  totalRows: 0,
  issueCount: 0,
  issues: [],
  truncated: false,
});
const add = (r, path, code) => {
  r.issueCount++;
  if (r.issues.length < MAX_ISSUES) r.issues.push({ path, code });
  else r.truncated = true;
};
function done(r, data) {
  const result = { ok: r.issueCount === 0, ...r };
  // The validated object is for the importer only. Never include in CLI output.
  if (result.ok) result.data = data;
  return result;
}
const topKeys = [
  "schemaVersion",
  "datasetId",
  "isDemo",
  "referenceDate",
  ...arrayNames,
];
function shape(r, obj, path, keys) {
  if (!plain(obj)) {
    add(r, path, "OBJECT_REQUIRED");
    return false;
  }
  // Unknown keys may themselves contain personal identifiers: never echo them.
  if (Reflect.ownKeys(obj).some((k) => !keys.includes(k)))
    add(r, path, "UNKNOWN_FIELD");
  for (const k of keys)
    if (!OWN(obj, k)) add(r, path + "." + k, "MISSING_FIELD");
  return true;
}
function validateRow(r, row, name, index) {
  const path = `$.${name}[${index}]`;
  const start = r.issueCount;
  if (!shape(r, row, path, arraySpecs[name].fields)) return false;
  const check = (key, good, code = "INVALID_VALUE") => {
    if (OWN(row, key) && !good) add(r, path + "." + key, code);
  };
  const idOk = demoId(row.id, arraySpecs[name].prefix);
  check("id", idOk, "INVALID_SYNTHETIC_ID");
  check("isDemo", row.isDemo === true, "DEMO_ONLY");
  if (prefixes[name] && idOk) {
    const key =
      name === "patients" || name === "doctors" ? "displayName" : "name";
    check(
      key,
      row[key] === expectedLabel(name, row.id),
      "SYNTHETIC_LABEL_REQUIRED",
    );
  }
  if (name === "patients" || name === "doctors") {
    check(
      "email",
      idOk && row.email === row.id + "@demo.invalid",
      "SYNTHETIC_EMAIL_REQUIRED",
    );
  }
  if (
    [
      "patients",
      "doctors",
      "hospitals",
      "pharmacies",
      "laboratories",
      "insurers",
    ].includes(name)
  )
    check("city", enumOf(row.city, cities), "CITY_NOT_ALLOWED");
  if (name === "patients")
    check("preferredLanguage", enumOf(row.preferredLanguage, languages));
  if (name === "doctors") {
    check(
      "hospitalId",
      demoId(row.hospitalId, "demo_hospital"),
      "INVALID_REFERENCE",
    );
    check("specialty", enumOf(row.specialty, specialties));
    check("bio", row.bio === fixtures.doctorBio, "SYNTHETIC_TEXT_REQUIRED");
    check(
      "consultationFeePaise",
      integer(row.consultationFeePaise, 0, 1_000_000),
      "FEE_OUT_OF_RANGE",
    );
  }
  if (name === "appointment_slots") {
    check("doctorId", demoId(row.doctorId, "demo_doctor"), "INVALID_REFERENCE");
    const a = utcTime(row.startsAt),
      b = utcTime(row.endsAt);
    check(
      "startsAt",
      a !== null && a % 1_800_000 === 0,
      "UTC_HALF_HOUR_REQUIRED",
    );
    check(
      "endsAt",
      b !== null && a !== null && b - a === 1_800_000,
      "THIRTY_MINUTE_SLOT_REQUIRED",
    );
    check("enabled", typeof row.enabled === "boolean");
  }
  if (name === "appointments") {
    check(
      "patientId",
      demoId(row.patientId, "demo_patient"),
      "INVALID_REFERENCE",
    );
    check("slotId", demoId(row.slotId, "demo_slot"), "INVALID_REFERENCE");
    check(
      "consultationType",
      enumOf(row.consultationType, ["in_person", "online"]),
    );
    check(
      "status",
      enumOf(row.status, [
        "PENDING",
        "CONFIRMED",
        "COMPLETED",
        "CANCELLED",
        "NO_SHOW",
      ]),
    );
    check(
      "reason",
      row.reason === fixtures.appointmentReason,
      "SYNTHETIC_TEXT_REQUIRED",
    );
  }
  if (name === "lab_test_catalog") {
    check(
      "laboratoryId",
      demoId(row.laboratoryId, "demo_lab"),
      "INVALID_REFERENCE",
    );
    check(
      "category",
      row.category === "Educational example",
      "SYNTHETIC_CATEGORY_REQUIRED",
    );
  }
  if (name === "medicine_catalog") {
    check(
      "pharmacyId",
      demoId(row.pharmacyId, "demo_pharmacy"),
      "INVALID_REFERENCE",
    );
    check(
      "prescriptionRequired",
      typeof row.prescriptionRequired === "boolean",
    );
    check(
      "category",
      row.category ===
        (row.prescriptionRequired === true
          ? "Restricted example"
          : "Educational example"),
      "SYNTHETIC_CATEGORY_REQUIRED",
    );
  }
  if (name === "health_logs") {
    check(
      "patientId",
      demoId(row.patientId, "demo_patient"),
      "INVALID_REFERENCE",
    );
    const metric =
      typeof row.metric === "string" && OWN(metrics, row.metric)
        ? metrics[row.metric]
        : null;
    check("metric", metric !== null, "METRIC_NOT_ALLOWED");
    check("unit", metric !== null && row.unit === metric[0], "UNIT_MISMATCH");
    const n = row.value;
    check(
      "value",
      metric !== null &&
        typeof n === "number" &&
        Number.isFinite(n) &&
        n >= metric[1] &&
        n <= metric[2] &&
        Math.abs(n * 1000 - Math.round(n * 1000)) <= 1e-6,
      "METRIC_VALUE_OUT_OF_RANGE",
    );
    check(
      "measuredAt",
      utcTime(row.measuredAt) !== null,
      "UTC_TIMESTAMP_REQUIRED",
    );
  }
  if (name === "support_tickets") {
    check(
      "patientId",
      demoId(row.patientId, "demo_patient"),
      "INVALID_REFERENCE",
    );
    check(
      "subject",
      row.subject === fixtures.supportSubject,
      "SYNTHETIC_TEXT_REQUIRED",
    );
    check(
      "message",
      row.message === fixtures.supportMessage,
      "SYNTHETIC_TEXT_REQUIRED",
    );
    check("status", row.status === "OPEN", "OPEN_ONLY");
    check(
      "shareWithSupport",
      row.shareWithSupport === false,
      "PRIVATE_TICKET_ONLY",
    );
  }
  if (name === "help_articles") {
    const t =
      typeof row.category === "string" &&
      OWN(fixtures.articleTemplates, row.category)
        ? fixtures.articleTemplates[row.category]
        : null;
    check("category", t !== null, "CATEGORY_NOT_ALLOWED");
    check(
      "title",
      idOk && t !== null && row.title === t.title + " " + suffix(row.id),
      "SYNTHETIC_TEXT_REQUIRED",
    );
    check(
      "summary",
      t !== null && row.summary === t.summary,
      "SYNTHETIC_TEXT_REQUIRED",
    );
    check("body", t !== null && row.body === t.body, "SYNTHETIC_TEXT_REQUIRED");
    check("status", row.status === "DRAFT", "DRAFT_ONLY");
  }
  if (name === "reviews") {
    check(
      "appointmentId",
      demoId(row.appointmentId, "demo_appointment"),
      "INVALID_REFERENCE",
    );
    check("rating", integer(row.rating, 1, 5), "RATING_OUT_OF_RANGE");
    check(
      "comment",
      row.comment === fixtures.reviewComment,
      "SYNTHETIC_TEXT_REQUIRED",
    );
    check("status", row.status === "PENDING", "PENDING_ONLY");
  }
  return start === r.issueCount;
}
function overlaps(r, groups, code) {
  for (const list of groups.values()) {
    list.sort((a, b) => a.start - b.start || a.end - b.end);
    let latest = -Infinity;
    for (const x of list) {
      if (x.start < latest) add(r, x.path, code);
      latest = Math.max(latest, x.end);
    }
  }
}
function pushGroup(map, id, item) {
  const list = map.get(id) || [];
  list.push(item);
  map.set(id, list);
}
export function validateDataset(input) {
  const r = report();
  if (!shape(r, input, "$", topKeys)) return done(r);
  for (const name of arrayNames) {
    const rows = input[name];
    if (!Array.isArray(rows)) {
      if (OWN(input, name)) add(r, "$." + name, "ARRAY_REQUIRED");
      continue;
    }
    r.counts[name] = rows.length;
    r.totalRows += rows.length;
    if (rows.length > arraySpecs[name].max) add(r, "$." + name, "ARRAY_LIMIT");
  }
  if (r.totalRows > MAX_TOTAL_ROWS) add(r, "$", "TOTAL_ROW_LIMIT");
  if (input.schemaVersion !== SCHEMA_VERSION)
    add(r, "$.schemaVersion", "UNSUPPORTED_VERSION");
  if (!demoId(input.datasetId, "demo_dataset"))
    add(r, "$.datasetId", "INVALID_SYNTHETIC_ID");
  if (input.isDemo !== true) add(r, "$.isDemo", "DEMO_ONLY");
  const anchor = dateOnly(input.referenceDate);
  if (anchor === null) add(r, "$.referenceDate", "UTC_DATE_REQUIRED");
  if (r.totalRows === 0) add(r, "$", "EMPTY_DATASET");
  // Never process a rejected oversized dataset; issue and row counts remain explicit.
  if (r.issues.some((x) => ["ARRAY_LIMIT", "TOTAL_ROW_LIMIT"].includes(x.code)))
    return done(r);

  const tables = Object.fromEntries(
    arrayNames.map((name) => [name, new Map()]),
  );
  const ids = new Set();
  for (const name of arrayNames) {
    if (!Array.isArray(input[name])) continue;
    for (let index = 0; index < input[name].length; index++) {
      const row = input[name][index];
      const valid = validateRow(r, row, name, index);
      if (plain(row) && demoId(row.id, arraySpecs[name].prefix)) {
        if (ids.has(row.id)) {
          add(r, `$.${name}[${index}].id`, "DUPLICATE_ID");
          continue;
        }
        ids.add(row.id);
      }
      if (valid) tables[name].set(row.id, { row, path: `$.${name}[${index}]` });
    }
  }

  const reference = (x, key, table) => {
    const target = tables[table].get(x.row[key]);
    if (!target) add(r, x.path + "." + key, "MISSING_REFERENCE");
    return target;
  };
  for (const x of tables.doctors.values()) {
    const h = reference(x, "hospitalId", "hospitals");
    if (h && h.row.city !== x.row.city)
      add(r, x.path + ".city", "HOSPITAL_CITY_MISMATCH");
  }
  const byDoctor = new Map();
  for (const x of tables.appointment_slots.values()) {
    reference(x, "doctorId", "doctors");
    const start = utcTime(x.row.startsAt),
      end = utcTime(x.row.endsAt);
    if (
      anchor !== null &&
      (start < anchor - 30 * DAY || end > anchor + 91 * DAY)
    )
      add(r, x.path + ".startsAt", "SLOT_OUTSIDE_REFERENCE_WINDOW");
    pushGroup(byDoctor, x.row.doctorId, { start, end, path: x.path });
  }
  overlaps(r, byDoctor, "OVERLAPPING_DOCTOR_SLOT");
  const occupied = new Set(),
    byPatient = new Map();
  for (const x of tables.appointments.values()) {
    reference(x, "patientId", "patients");
    const slot = reference(x, "slotId", "appointment_slots");
    if (occupied.has(x.row.slotId))
      add(r, x.path + ".slotId", "DUPLICATE_APPOINTMENT_SLOT");
    occupied.add(x.row.slotId);
    if (!slot) continue;
    const start = utcTime(slot.row.startsAt),
      end = utcTime(slot.row.endsAt);
    const active = ["PENDING", "CONFIRMED"].includes(x.row.status);
    if (active && !slot.row.enabled)
      add(r, x.path + ".slotId", "ACTIVE_SLOT_DISABLED");
    if (
      anchor !== null &&
      ((active && start < anchor) ||
        (["COMPLETED", "NO_SHOW"].includes(x.row.status) && end > anchor))
    )
      add(r, x.path + ".status", "APPOINTMENT_DATE_STATUS_MISMATCH");
    if (!["CANCELLED", "NO_SHOW"].includes(x.row.status))
      pushGroup(byPatient, x.row.patientId, { start, end, path: x.path });
  }
  overlaps(r, byPatient, "OVERLAPPING_PATIENT_APPOINTMENT");
  for (const x of tables.lab_test_catalog.values())
    reference(x, "laboratoryId", "laboratories");
  for (const x of tables.medicine_catalog.values())
    reference(x, "pharmacyId", "pharmacies");
  const measurements = new Map();
  for (const x of tables.health_logs.values()) {
    reference(x, "patientId", "patients");
    const measured = utcTime(x.row.measuredAt);
    if (
      anchor !== null &&
      (measured < anchor - 365 * DAY || measured >= anchor + DAY)
    )
      add(r, x.path + ".measuredAt", "MEASUREMENT_OUTSIDE_REFERENCE_WINDOW");
    const key = [x.row.patientId, x.row.metric, x.row.measuredAt].join("|");
    if (measurements.has(key)) add(r, x.path, "DUPLICATE_MEASUREMENT");
    else measurements.set(key, x);
  }
  for (const x of tables.health_logs.values()) {
    if (x.row.metric !== "systolic_bp") continue;
    const pair = measurements.get(
      [x.row.patientId, "diastolic_bp", x.row.measuredAt].join("|"),
    );
    if (pair && x.row.value < pair.row.value)
      add(r, x.path + ".value", "INVERTED_BP_PAIR");
  }
  for (const x of tables.support_tickets.values())
    reference(x, "patientId", "patients");
  const reviewed = new Set();
  for (const x of tables.reviews.values()) {
    const a = reference(x, "appointmentId", "appointments");
    if (reviewed.has(x.row.appointmentId))
      add(r, x.path + ".appointmentId", "DUPLICATE_APPOINTMENT_REVIEW");
    reviewed.add(x.row.appointmentId);
    if (a && a.row.status !== "COMPLETED")
      add(
        r,
        x.path + ".appointmentId",
        "REVIEW_REQUIRES_COMPLETED_APPOINTMENT",
      );
  }
  return done(r, input);
}
// JSON.parse silently keeps the last duplicate object member; reject those
// separately, including escaped-equivalent keys. Only scan syntactically valid JSON.
function scanStrictJson(text) {
  let i = 0;
  const ws = () => {
    while (i < text.length && /[ \t\r\n]/.test(text[i])) i++;
  };
  const string = () => {
    const start = i++;
    while (i < text.length) {
      if (text[i] === "\\") {
        i += 2;
        continue;
      }
      if (text[i++] === '"') return text.slice(start, i);
    }
    throw "INVALID_JSON";
  };
  const value = (depth) => {
    if (depth > 32) throw "JSON_DEPTH_LIMIT";
    ws();
    const c = text[i];
    if (c === '"') {
      string();
      return;
    }
    if (c === "{") {
      i++;
      ws();
      const keys = new Set();
      if (text[i] === "}") {
        i++;
        return;
      }
      while (true) {
        ws();
        const k = JSON.parse(string());
        if (keys.has(k)) throw "DUPLICATE_JSON_KEY";
        keys.add(k);
        ws();
        i++; // colon
        value(depth + 1);
        ws();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") {
        i++;
        return;
      }
      while (true) {
        value(depth + 1);
        ws();
        if (text[i++] === "]") return;
      }
    }
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
  };
  value(0);
}
export function parseDatasetJson(text, validator = validateDataset) {
  const r = report();
  if (typeof text !== "string") {
    add(r, "$", "JSON_TEXT_REQUIRED");
    return done(r);
  }
  if (Buffer.byteLength(text, "utf8") > MAX_FILE_BYTES) {
    add(r, "$", "FILE_SIZE_LIMIT");
    return done(r);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    add(r, "$", "INVALID_JSON");
    return done(r);
  }
  try {
    scanStrictJson(text);
  } catch (error) {
    add(
      r,
      "$",
      ["DUPLICATE_JSON_KEY", "JSON_DEPTH_LIMIT"].includes(error)
        ? error
        : "INVALID_JSON",
    );
    return done(r);
  }
  return validator(data);
}
export function publicReport(result) {
  const { ok, counts, totalRows, issueCount, issues, truncated } = result;
  return { ok, counts, totalRows, issueCount, issues, truncated };
}

// Minimal synthetic executable fixture for validation/import integration tests.
// The caller chooses an anchor; no system time or external data is consulted.
export function exampleDataset(referenceDate = "2026-01-15") {
  const anchor = dateOnly(referenceDate);
  if (anchor === null) throw new Error("Invalid reference date");
  const at = (days, hours, minutes = 0) =>
    new Date(anchor + days * DAY + hours * 3600000 + minutes * 60000)
      .toISOString()
      .replace(".000Z", "Z");
  const withDemo = (id, fields) => ({ id, isDemo: true, ...fields });
  const id = (name, n = 1) =>
    arraySpecs[name].prefix + "_" + String(n).padStart(6, "0");
  const named = (name, n = 1) =>
    withDemo(id(name, n), {
      name: expectedLabel(name, id(name, n)),
      city: "Pune",
    });
  const article = fixtures.articleTemplates.platform_help;
  return {
    schemaVersion: SCHEMA_VERSION,
    datasetId: "demo_dataset_000001",
    isDemo: true,
    referenceDate,
    patients: [
      withDemo(id("patients"), {
        email: id("patients") + "@demo.invalid",
        displayName: expectedLabel("patients", id("patients")),
        city: "Pune",
        preferredLanguage: "en",
      }),
    ],
    doctors: [
      withDemo(id("doctors"), {
        email: id("doctors") + "@demo.invalid",
        displayName: expectedLabel("doctors", id("doctors")),
        city: "Pune",
        hospitalId: id("hospitals"),
        specialty: "General Practice",
        bio: fixtures.doctorBio,
        consultationFeePaise: 0,
      }),
    ],
    hospitals: [named("hospitals")],
    pharmacies: [named("pharmacies")],
    laboratories: [named("laboratories")],
    insurers: [named("insurers")],
    appointment_slots: [
      withDemo(id("appointment_slots"), {
        doctorId: id("doctors"),
        startsAt: at(-1, 9),
        endsAt: at(-1, 9, 30),
        enabled: true,
      }),
      withDemo(id("appointment_slots", 2), {
        doctorId: id("doctors"),
        startsAt: at(2, 9),
        endsAt: at(2, 9, 30),
        enabled: true,
      }),
    ],
    appointments: [
      withDemo(id("appointments"), {
        patientId: id("patients"),
        slotId: id("appointment_slots"),
        consultationType: "in_person",
        status: "COMPLETED",
        reason: fixtures.appointmentReason,
      }),
      withDemo(id("appointments", 2), {
        patientId: id("patients"),
        slotId: id("appointment_slots", 2),
        consultationType: "online",
        status: "PENDING",
        reason: fixtures.appointmentReason,
      }),
    ],
    lab_test_catalog: [
      withDemo(id("lab_test_catalog"), {
        laboratoryId: id("laboratories"),
        name: expectedLabel("lab_test_catalog", id("lab_test_catalog")),
        category: "Educational example",
      }),
    ],
    medicine_catalog: [
      withDemo(id("medicine_catalog"), {
        pharmacyId: id("pharmacies"),
        name: expectedLabel("medicine_catalog", id("medicine_catalog")),
        category: "Restricted example",
        prescriptionRequired: true,
      }),
    ],
    health_logs: [
      withDemo(id("health_logs"), {
        patientId: id("patients"),
        metric: "steps",
        unit: "steps",
        value: 400,
        measuredAt: at(-1, 8),
      }),
    ],
    support_tickets: [
      withDemo(id("support_tickets"), {
        patientId: id("patients"),
        subject: fixtures.supportSubject,
        message: fixtures.supportMessage,
        status: "OPEN",
        shareWithSupport: false,
      }),
    ],
    help_articles: [
      withDemo(id("help_articles"), {
        title: article.title + " 000001",
        summary: article.summary,
        body: article.body,
        category: "platform_help",
        status: "DRAFT",
      }),
    ],
    reviews: [
      withDemo(id("reviews"), {
        appointmentId: id("appointments"),
        rating: 4,
        comment: fixtures.reviewComment,
        status: "PENDING",
      }),
    ],
  };
}
