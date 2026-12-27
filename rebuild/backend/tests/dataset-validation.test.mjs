import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MAX_FILE_BYTES,
  arrayNames,
  exampleDataset,
  expectedLabel,
  fixtures,
  parseDatasetJson,
  publicReport,
  validateDataset,
} from "../../scripts/dataset-schema.mjs";

const sample = () => exampleDataset("2026-12-28");
const codes = (r) => r.issues.map((x) => x.code);
function expectInvalid(data, code) {
  const result = validateDataset(data);
  assert.equal(result.ok, false, "Expected validator to refuse dataset");
  assert.equal(
    "data" in result,
    false,
    "Invalid result must never expose import data",
  );
  assert.ok(codes(result).includes(code), JSON.stringify(publicReport(result)));
  return result;
}
test("full 14-array deterministic fixture is valid and reports counts without contents", () => {
  const raw = sample(),
    out = parseDatasetJson(JSON.stringify(raw));
  assert.equal(out.ok, true);
  assert.equal(out.totalRows, 16);
  assert.deepEqual(out.data, raw);
  assert.deepEqual(Object.keys(out.counts), arrayNames);
  assert.ok(arrayNames.every((n) => out.counts[n] > 0));
  const safe = JSON.stringify(publicReport(out));
  assert.equal(safe.includes("demo_patient_000001"), false);
  assert.equal(safe.includes("Demo Patient"), false);
  assert.equal("data" in publicReport(out), false);
});
test("strict envelope rejects absent, unsupported, unknown and empty data", () => {
  const raw = sample();
  delete raw.insurers;
  expectInvalid(raw, "MISSING_FIELD");
  const other = sample();
  other.schemaVersion = "2";
  expectInvalid(other, "UNSUPPORTED_VERSION");
  const extra = sample();
  extra.medical_records = [];
  expectInvalid(extra, "UNKNOWN_FIELD");
  const empty = sample();
  for (const n of arrayNames) empty[n] = [];
  expectInvalid(empty, "EMPTY_DATASET");
});
test("strict row shape, real-data flags, IDs and deterministic labels/email", () => {
  const raw = sample();
  raw.patients[0].isDemo = false;
  raw.patients[0].id = "national-id-sentinel";
  raw.patients[0].email = "private-data@example.invalid";
  raw.patients[0].displayName = "Untrusted arbitrary name";
  raw.patients[0]["SENSITIVE_UNKNOWN_FIELD"] = "sensitive-value-sentinel";
  const result = expectInvalid(raw, "DEMO_ONLY");
  assert.ok(codes(result).includes("UNKNOWN_FIELD"));
  assert.ok(codes(result).includes("INVALID_SYNTHETIC_ID"));
  assert.ok(codes(result).includes("SYNTHETIC_EMAIL_REQUIRED"));
  const safe = JSON.stringify(publicReport(result));
  for (const unwanted of [
    "SENSITIVE_UNKNOWN_FIELD",
    "sensitive-value-sentinel",
    "private-data",
    "Untrusted",
    "national-id-sentinel",
  ])
    assert.equal(safe.includes(unwanted), false);
  const name = sample();
  name.doctors[0].displayName = "Demo Doctor Arbitrary Name";
  expectInvalid(name, "SYNTHETIC_LABEL_REQUIRED");
});
test("duplicate external IDs rejected, cross-prefix row IDs refused", () => {
  const raw = sample();
  raw.patients.push(structuredClone(raw.patients[0]));
  expectInvalid(raw, "DUPLICATE_ID");
  const other = sample();
  other.doctors[0].id = other.patients[0].id;
  expectInvalid(other, "INVALID_SYNTHETIC_ID");
});
test("checks doctor-to-hospital reference and matching city", () => {
  const raw = sample();
  raw.doctors[0].hospitalId = "demo_hospital_000099";
  expectInvalid(raw, "MISSING_REFERENCE");
  const city = sample();
  city.hospitals[0].city = "Mumbai";
  expectInvalid(city, "HOSPITAL_CITY_MISMATCH");
});
test("UTC timestamp and half-hour strict validation", () => {
  const raw = sample();
  raw.appointment_slots[0].startsAt = "2026-02-30T09:00:00Z";
  expectInvalid(raw, "UTC_HALF_HOUR_REQUIRED");
  const malformed = sample();
  malformed.appointment_slots[0].startsAt = "2026-12-27T09:00:00+05:30";
  expectInvalid(malformed, "UTC_HALF_HOUR_REQUIRED");
  const duration = sample();
  duration.appointment_slots[0].endsAt = "2026-12-27T10:00:00Z";
  expectInvalid(duration, "THIRTY_MINUTE_SLOT_REQUIRED");
  const reference = sample();
  reference.referenceDate = "2026-02-30";
  expectInvalid(reference, "UTC_DATE_REQUIRED");
});
test("slot reference windows, overlaps, disabled active slot and duplicate bookings", () => {
  const raw = sample();
  raw.appointment_slots[1].startsAt = "2027-12-30T09:00:00Z";
  raw.appointment_slots[1].endsAt = "2027-12-30T09:30:00Z";
  expectInvalid(raw, "SLOT_OUTSIDE_REFERENCE_WINDOW");
  const overlap = sample();
  overlap.appointment_slots.push({
    ...overlap.appointment_slots[1],
    id: "demo_slot_000003",
  });
  expectInvalid(overlap, "OVERLAPPING_DOCTOR_SLOT");
  const disabled = sample();
  disabled.appointment_slots[1].enabled = false;
  expectInvalid(disabled, "ACTIVE_SLOT_DISABLED");
  const duplicate = sample();
  duplicate.appointments.push({
    ...duplicate.appointments[1],
    id: "demo_appointment_000003",
  });
  expectInvalid(duplicate, "DUPLICATE_APPOINTMENT_SLOT");
  const activePast = sample();
  activePast.appointments[0].status = "CONFIRMED";
  expectInvalid(activePast, "APPOINTMENT_DATE_STATUS_MISMATCH");
});
test("patient overlap across different doctors is rejected", () => {
  const raw = sample();
  const doctorId = "demo_doctor_000002";
  raw.doctors.push({
    ...raw.doctors[0],
    id: doctorId,
    email: doctorId + "@demo.invalid",
    displayName: expectedLabel("doctors", doctorId),
  });
  raw.appointment_slots.push({
    ...raw.appointment_slots[1],
    doctorId,
    id: "demo_slot_000003",
  });
  raw.appointments.push({
    ...raw.appointments[1],
    slotId: "demo_slot_000003",
    id: "demo_appointment_000003",
  });
  expectInvalid(raw, "OVERLAPPING_PATIENT_APPOINTMENT");
});
test("catalog references and no actual clinical catalog names", () => {
  const raw = sample();
  raw.lab_test_catalog[0].laboratoryId = "demo_lab_000099";
  expectInvalid(raw, "MISSING_REFERENCE");
  const medicine = sample();
  medicine.medicine_catalog[0].name = "Real-drug-name-placeholder";
  expectInvalid(medicine, "SYNTHETIC_LABEL_REQUIRED");
  const mismatch = sample();
  mismatch.medicine_catalog[0].prescriptionRequired = false;
  expectInvalid(mismatch, "SYNTHETIC_CATEGORY_REQUIRED");
});
test("metric bounds, canonical unit, strict numeric type, date and duplicate checks", () => {
  for (const v of ["400", Infinity, -1, 200001, 1.23456])
    expectInvalid(
      Object.assign(sample(), {
        health_logs: [{ ...sample().health_logs[0], value: v }],
      }),
      "METRIC_VALUE_OUT_OF_RANGE",
    );
  const raw = sample();
  raw.health_logs[0].unit = "kg";
  expectInvalid(raw, "UNIT_MISMATCH");
  const date = sample();
  date.health_logs[0].measuredAt = "2027-01-01T09:00:00Z";
  expectInvalid(date, "MEASUREMENT_OUTSIDE_REFERENCE_WINDOW");
  const duplicate = sample();
  duplicate.health_logs.push({
    ...duplicate.health_logs[0],
    id: "demo_health_000002",
  });
  expectInvalid(duplicate, "DUPLICATE_MEASUREMENT");
  const pair = sample();
  pair.health_logs.push(
    {
      ...pair.health_logs[0],
      id: "demo_health_000002",
      metric: "systolic_bp",
      value: 80,
      unit: "mmHg",
    },
    {
      ...pair.health_logs[0],
      id: "demo_health_000003",
      metric: "diastolic_bp",
      value: 100,
      unit: "mmHg",
    },
  );
  expectInvalid(pair, "INVERTED_BP_PAIR");
});
test("private draft content and review restrictions; no fabricated public feedback", () => {
  const ticket = sample();
  ticket.support_tickets[0].shareWithSupport = true;
  expectInvalid(ticket, "PRIVATE_TICKET_ONLY");
  const article = sample();
  article.help_articles[0].body = "Arbitrary clinical instruction sentinel";
  expectInvalid(article, "SYNTHETIC_TEXT_REQUIRED");
  const publish = sample();
  publish.help_articles[0].status = "PUBLISHED";
  expectInvalid(publish, "DRAFT_ONLY");
  const review = sample();
  review.reviews[0].appointmentId = review.appointments[1].id;
  expectInvalid(review, "REVIEW_REQUIRES_COMPLETED_APPOINTMENT");
  const status = sample();
  status.reviews[0].status = "PUBLISHED";
  expectInvalid(status, "PENDING_ONLY");
  const duplicate = sample();
  duplicate.reviews.push({ ...duplicate.reviews[0], id: "demo_review_000002" });
  expectInvalid(duplicate, "DUPLICATE_APPOINTMENT_REVIEW");
  assert.equal(fixtures.reviewComment.includes("Not a genuine"), true);
});
test("bounded JSON parser rejects duplicate escaped keys, malformed/deep/oversize content", () => {
  const expected = parseDatasetJson('{"id":1,"\\u0069d":2}');
  assert.equal(expected.ok, false);
  assert.ok(codes(expected).includes("DUPLICATE_JSON_KEY"));
  assert.ok(codes(parseDatasetJson('{"id":')).includes("INVALID_JSON"));
  assert.ok(
    codes(parseDatasetJson("[".repeat(40) + "0" + "]".repeat(40))).includes(
      "JSON_DEPTH_LIMIT",
    ),
  );
  assert.ok(
    codes(parseDatasetJson(" ".repeat(MAX_FILE_BYTES + 1))).includes(
      "FILE_SIZE_LIMIT",
    ),
  );
  const oversized = sample();
  oversized.patients = Array.from({ length: 501 }, () => null);
  expectInvalid(oversized, "ARRAY_LIMIT");
  const sparse = sample();
  sparse.patients = new Array(1);
  expectInvalid(sparse, "OBJECT_REQUIRED");
});
test("CLI report redacts path and row secrets, accepts one synthetic file without DB", () => {
  const temp = mkdtempSync(join(tmpdir(), "medisync-dataset-test-"));
  try {
    const file = join(temp, "private-filename-sentinel.json");
    const cli = fileURLToPath(
      new URL("../../scripts/validate-demo-dataset.mjs", import.meta.url),
    );
    writeFileSync(file, JSON.stringify(sample()));
    const valid = spawnSync(process.execPath, [cli, file], {
      encoding: "utf8",
    });
    assert.equal(valid.status, 0, valid.stderr);
    assert.equal(JSON.parse(valid.stdout).ok, true);
    assert.equal(valid.stdout.includes("demo_patient_"), false);
    const bad = sample();
    bad.support_tickets[0].message = "untrusted-private-message-sentinel";
    writeFileSync(file, JSON.stringify(bad));
    const invalid = spawnSync(process.execPath, [cli, file], {
      encoding: "utf8",
    });
    assert.equal(invalid.status, 1, invalid.stderr);
    assert.equal(JSON.parse(invalid.stdout).ok, false);
    assert.equal(
      invalid.stdout.includes("untrusted-private-message-sentinel"),
      false,
    );
    assert.equal(invalid.stdout.includes("private-filename-sentinel"), false);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
