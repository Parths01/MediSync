import { test } from "node:test";
import assert from "node:assert/strict";
import { createFixtureServer } from "../../scripts/fixture-source-server.mjs";
import { refreshAndImportFixture } from "../../scripts/fixture-source-import.mjs";
import {
  expandedDataset,
  validateExpanded,
} from "../../scripts/expanded-dataset.mjs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

test("source import links exact validated snapshot, refuses unsafe apply and wrong reference date", async () => {
  const prev = { ...process.env };
  const directory = await mkdtemp(join(tmpdir(), "medisync-source-import-"));
  const referenceDate = "2026-12-27";
  Object.assign(process.env, {
    NODE_ENV: "test",
    ENABLE_DEMO_DATA: "true",
    DEMO_SOURCE_REFRESH_ACK: "LOCAL_SYNTHETIC_SOURCE_ONLY",
    DEMO_SOURCE_IMPORT_ACK: "VALIDATE_LOCAL_SYNTHETIC_SNAPSHOT",
    DB_NAME: "production",
  });
  const server = createFixtureServer(referenceDate);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const cfg = { port: server.address().port, referenceDate, directory };
    await assert.rejects(
      refreshAndImportFixture({ ...cfg, apply: true }),
      /DISPOSABLE_TEST_IMPORT_ACK_REQUIRED/,
    );
    assert.deepEqual(await readdir(directory), []);
    delete process.env.DEMO_SOURCE_IMPORT_ACK;
    await assert.rejects(
      refreshAndImportFixture(cfg),
      /SOURCE_IMPORT_ACK_REQUIRED/,
    );
    process.env.DEMO_SOURCE_IMPORT_ACK = "VALIDATE_LOCAL_SYNTHETIC_SNAPSHOT";
    const result = await refreshAndImportFixture(cfg);
    const snapshot = JSON.parse(
      await readFile(join(directory, result.snapshot), "utf8"),
    );
    const expected = validateExpanded(expandedDataset(referenceDate));
    assert.equal(result.status, "validated_snapshot");
    assert.equal(result.checksum, expected.checksum);
    assert.equal(result.totalRows, expected.baseRows + expected.extraRows);
    assert.deepEqual(snapshot, expected.manifest);
    await assert.rejects(
      refreshAndImportFixture({ ...cfg, referenceDate: "2026-12-28" }),
      /SOURCE_REFRESH_FAILED/,
    );
    assert.deepEqual(await readdir(directory), [result.snapshot]);
    const replay = await refreshAndImportFixture(cfg);
    assert.equal(replay.checksum, result.checksum);
    assert.notEqual(replay.snapshot, result.snapshot);
  } finally {
    server.close();
    await rm(directory, { recursive: true, force: true });
    for (const key of Object.keys(process.env))
      if (!(key in prev)) delete process.env[key];
    Object.assign(process.env, prev);
  }
});
