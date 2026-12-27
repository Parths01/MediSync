import test from "node:test";
import assert from "node:assert/strict";
import {
  readFile,
  mkdtemp,
  writeFile,
  rm,
  stat,
  access,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  normalizeLegacyProjection,
  parseLegacyProjection,
} from "../../scripts/legacy-demo-rehearsal.mjs";
import { validateDataset, arrayNames } from "../../scripts/dataset-schema.mjs";
const fixturePath = fileURLToPath(
  new URL(
    "../../database/examples/legacy-fictional-rehearsal.json",
    import.meta.url,
  ),
);
const script = fileURLToPath(
  new URL("../../scripts/legacy-demo-rehearsal.mjs", import.meta.url),
);
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const copy = () => structuredClone(fixture);
const codes = (r) => r.issues.map((x) => x.code);

test("legacy projection yields deterministic 14 canonical rows, reserved IDs, explicit same-city placeholders and mappings", () => {
  const a = normalizeLegacyProjection(copy());
  const b = copy();
  b.users.reverse();
  b.doctors.reverse();
  b.appointments.reverse();
  const other = normalizeLegacyProjection(b);
  assert.equal(a.ok, true);
  assert.deepEqual(a.canonical, other.canonical);
  assert.equal(a.canonicalTotalRows, 14);
  assert.equal(a.canonical.datasetId, "demo_dataset_700001");
  assert.equal(validateDataset(a.canonical).issueCount, 0);
  assert.equal(
    a.canonical.patients[0].email,
    "demo_patient_700001@demo.invalid",
  );
  assert.equal(a.canonical.doctors[0].hospitalId, a.canonical.hospitals[0].id);
  assert.equal(a.canonical.doctors[0].consultationFeePaise, 0);
  assert.deepEqual(
    a.canonical.appointments.map((x) => x.status),
    ["COMPLETED", "CONFIRMED", "PENDING", "CANCELLED"],
  );
  assert.deepEqual(a.assignmentProvenance, { user: 3, admin: 1 });
  assert.ok(arrayNames.every((n) => Array.isArray(a.canonical[n])));
  assert.equal(a.canonical.health_logs.length, 0);
});

test("raw/private or unknown fields, labels, real flags and missing fixture annotation fail closed without leaking field names", () => {
  for (const [table, key, value] of [
    ["users", "password_hash", "PRIVATE-SENTINEL"],
    ["users", "contact", "PRIVATE-SENTINEL"],
    ["doctors", "contact_details", "PRIVATE-SENTINEL"],
    ["appointments", "PRIVATE-SENTINEL", "content"],
  ]) {
    const f = copy();
    f[table][0][key] = value;
    const r = normalizeLegacyProjection(f);
    assert.equal(r.ok, false);
    assert.ok(codes(r).includes("UNKNOWN_OR_PRIVATE_FIELD"));
    assert.equal("canonical" in r, false);
    assert.ok(!JSON.stringify(r).includes("PRIVATE-SENTINEL"));
  }
  const f = copy();
  f.isDemo = false;
  assert.equal(normalizeLegacyProjection(f).ok, false);
  const a = copy();
  a.users[0].email = "outside@example.com";
  assert.equal(normalizeLegacyProjection(a).ok, false);
  const b = copy();
  delete b.doctors[0].fixtureCity;
  assert.equal(normalizeLegacyProjection(b).ok, false);
  const c = copy();
  c.doctors[0].specialization = "Unrecognized";
  assert.equal(normalizeLegacyProjection(c).ok, false);
});

test("unsupported original admin/rejected statuses report counts and refuse entire fixture", () => {
  const f = copy();
  Object.assign(f.users[0], {
    role: "admin",
    name: "Legacy Demo Admin 000001",
    email: "legacy_admin_000001@demo.invalid",
  });
  f.appointments[0].status = "rejected";
  const r = normalizeLegacyProjection(f);
  assert.equal(r.ok, false);
  assert.equal(r.unsupported.adminUsers, 1);
  assert.equal(r.unsupported.rejectedAppointments, 1);
  assert.equal("canonical" in r, false);
  assert.ok(codes(r).includes("UNSUPPORTED_ADMIN_ROLE"));
  assert.ok(codes(r).includes("UNSUPPORTED_REJECTED_STATUS"));
});

test("duplicate IDs/references, nonaligned timestamps and canonical doctor/patient overlap or temporal inconsistency fail", () => {
  const f = copy();
  f.users[1].user_id = f.users[0].user_id;
  assert.ok(codes(normalizeLegacyProjection(f)).includes("DUPLICATE_ID"));
  const ref = copy();
  ref.appointments[0].doctor_id = 99;
  assert.ok(
    codes(normalizeLegacyProjection(ref)).includes("MISSING_REFERENCE"),
  );
  const t = copy();
  t.appointments[0].appointment_date = "2026-12-26T09:07:00Z";
  assert.ok(
    codes(normalizeLegacyProjection(t)).includes("ALIGNED_UTC_REQUIRED"),
  );
  const doctor = copy();
  doctor.appointments[1].doctor_id = 1;
  assert.ok(
    codes(normalizeLegacyProjection(doctor)).includes(
      "OVERLAPPING_DOCTOR_SLOT",
    ),
  );
  const patient = copy();
  patient.appointments[2].user_id = 1;
  assert.ok(
    codes(normalizeLegacyProjection(patient)).includes(
      "OVERLAPPING_PATIENT_APPOINTMENT",
    ),
  );
  const past = copy();
  past.appointments[1].appointment_date = "2026-12-25T09:00:00Z";
  assert.ok(
    codes(normalizeLegacyProjection(past)).includes(
      "APPOINTMENT_DATE_STATUS_MISMATCH",
    ),
  );
  const window = copy();
  window.appointments[1].appointment_date = "2027-08-30T09:00:00Z";
  assert.ok(
    codes(normalizeLegacyProjection(window)).includes(
      "SLOT_OUTSIDE_REFERENCE_WINDOW",
    ),
  );
});

test("strict bounded parser rejects malformed duplicate escaped key and deep input without echoing raw data", () => {
  assert.ok(codes(parseLegacyProjection("{")).includes("INVALID_JSON"));
  assert.ok(
    codes(parseLegacyProjection('{"x":1,"\\u0078":2}')).includes(
      "DUPLICATE_JSON_KEY",
    ),
  );
  assert.ok(
    codes(
      parseLegacyProjection("[".repeat(25) + "0" + "]".repeat(25)),
    ).includes("JSON_DEPTH_LIMIT"),
  );
  assert.ok(
    codes(parseLegacyProjection(" ".repeat(1024 * 1024 + 1))).includes(
      "FILE_SIZE_LIMIT",
    ),
  );
});

test("CLI dry run redacts contents, output private and exclusive, invalid fixture writes no file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "medisync-legacy-test-"));
  try {
    const run = (...args) =>
      spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    const dry = run(fixturePath, "--dry-run");
    assert.equal(dry.status, 0);
    assert.equal(JSON.parse(dry.stdout).mode, "dry_run");
    assert.ok(
      !dry.stdout.includes("legacy_patient") &&
        !dry.stdout.includes(fixturePath),
    );
    const dest = join(dir, "canonical.json");
    const out = run(fixturePath, "--output", dest);
    assert.equal(out.status, 0);
    assert.equal((await stat(dest)).mode & 0o777, 0o600);
    const stored = await readFile(dest, "utf8");
    assert.equal(validateDataset(JSON.parse(stored)).ok, true);
    const replay = run(fixturePath, "--output", dest);
    assert.equal(replay.status, 2);
    assert.equal(await readFile(dest, "utf8"), stored);
    const bad = copy();
    bad.users[0].password_hash = "PRIVATE-SENTINEL";
    const badPath = join(dir, "bad.json");
    await writeFile(badPath, JSON.stringify(bad));
    const refused = join(dir, "refused.json");
    const rejected = run(badPath, "--output", refused);
    assert.equal(rejected.status, 2);
    assert.ok(
      !rejected.stdout.includes("PRIVATE-SENTINEL") &&
        !rejected.stdout.includes(badPath),
    );
    await assert.rejects(access(refused));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
