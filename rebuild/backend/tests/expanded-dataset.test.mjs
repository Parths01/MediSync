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

import { createServer } from "node:http";
import { refreshFixtureSource } from "../../scripts/fixture-source-refresh.mjs";
const sourceEnv = {
  NODE_ENV: "test",
  ENABLE_DEMO_DATA: "true",
  DEMO_SOURCE_REFRESH_ACK: "LOCAL_SYNTHETIC_SOURCE_ONLY",
};
test("local HTTP fixture refresh retries transient status, validates provenance and writes private no-clobber snapshot", async () => {
  const date = "2026-12-27",
    fixture = expandedDataset(date);
  const temp = await mkdtemp(join(tmpdir(), "medisync-fixture-http-"));
  let mode = "retry",
    calls = 0;
  const server = createServer((req, res) => {
    calls++;
    assert.equal(req.url, "/medisync-expanded-fixture.json");
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers.cookie, undefined);
    if (mode === "retry" && calls === 1) {
      res.writeHead(503);
      res.end();
      return;
    }
    if (mode === "redirect") {
      res.writeHead(302, { Location: "/other" });
      res.end();
      return;
    }
    if (mode === "oversize") {
      res.writeHead(200, {
        "content-type": "application/json",
        "content-length": String(9 * 1024 * 1024),
      });
      res.end();
      return;
    }
    const data = mode === "invalid" ? { ...fixture, isDemo: false } : fixture;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const port = server.address().port,
      out = join(temp, "checked.json");
    await assert.rejects(
      refreshFixtureSource(port, date, out, {}),
      /ACK_REQUIRED/,
    );
    assert.equal(calls, 0);
    const receipt = await refreshFixtureSource(port, date, out, sourceEnv);
    assert.equal(receipt.attempts, 2);
    assert.equal(receipt.checksum, validateExpanded(fixture).checksum);
    assert.equal(receipt.status, "validated_snapshot");
    assert.deepEqual(JSON.parse(await readFile(out, "utf8")), fixture);
    assert.equal((await stat(out)).mode & 0o777, 0o600);
    await assert.rejects(refreshFixtureSource(port, date, out, sourceEnv), {
      code: "EEXIST",
    });
    assert.deepEqual(JSON.parse(await readFile(out, "utf8")), fixture);
    for (const kind of ["invalid", "redirect", "oversize"]) {
      mode = kind;
      const dest = join(temp, kind + ".json");
      await assert.rejects(
        refreshFixtureSource(port, date, dest, sourceEnv),
        /SOURCE_REFRESH_FAILED/,
      );
      await assert.rejects(stat(dest), { code: "ENOENT" });
    }
    mode = "valid";
    await assert.rejects(
      refreshFixtureSource(
        port,
        "2026-12-28",
        join(temp, "wrong.json"),
        sourceEnv,
      ),
      /SOURCE_REFRESH_FAILED/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(temp, { recursive: true, force: true });
  }
});
