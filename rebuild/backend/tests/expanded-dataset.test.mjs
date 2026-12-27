import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  expandedDataset,
  validateExpanded,
} from "../../scripts/expanded-dataset.mjs";
test("expanded original synthetic fixture exact deterministic scale and strict source provenance", () => {
  const x = expandedDataset("2026-12-27"),
    r = validateExpanded(x);
  assert.equal(r.ok, true);
  assert.equal(r.baseRows, 729);
  assert.equal(r.extraRows, 460);
  assert.deepEqual(r.counts, {
    patients: 100,
    doctors: 30,
    hospitals: 10,
    pharmacies: 10,
    laboratories: 10,
    appointments: 200,
    prescriptions: 100,
    medicalReports: 100,
    transactions: 100,
    notifications: 50,
    labRequests: 100,
    labStaff: 10,
  });
  assert.deepEqual(expandedDataset("2026-12-27"), x);
  for (const change of [
    (m) => (m.base.patients[0].email = "unsafe@example.com"),
    (m) => (m.extras.reports[0].staffId = "bad"),
    (m) => (m.source.permission = "PUBLIC"),
    (m) => m.extras.prescriptions.pop(),
    (m) => (m.extra = "unsafe"),
  ]) {
    const y = structuredClone(x);
    change(y);
    assert.deepEqual(validateExpanded(y), {
      ok: false,
      code: "EXPANDED_MANIFEST_MISMATCH",
    });
  }
  assert.throws(() => expandedDataset("2026-02-30"));
});
test("private atomic snapshot cannot replace an existing file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "medisync-expanded-"));
  try {
    const output = join(dir, "fixture.json");
    const cli = (...args) =>
      spawnSync(
        process.execPath,
        ["scripts/expanded-dataset-cli.mjs", ...args],
        { encoding: "utf8" },
      );
    const first = cli("--generate", "2026-12-27", output);
    assert.equal(first.status, 0, first.stderr);
    assert.equal((await stat(output)).mode & 0o777, 0o600);
    const original = await readFile(output, "utf8");
    assert.equal(cli("--check", output).status, 0);
    const second = cli("--generate", "2026-12-28", output);
    assert.equal(second.status, 1);
    assert.ok(!second.stderr.includes(dir));
    assert.equal(await readFile(output, "utf8"), original);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
