// Offline cryptographic and structural regression tests; no MySQL, Docker or network.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  grantsAllowed,
  makeManifest,
  validateManifest,
  encryptManifest,
  decryptManifest,
  keyFile,
  readArtifact,
  writeArtifact,
  topological,
  redactedSummary,
} from "../../scripts/demo-backup-common.mjs";

const fixedHash = "a".repeat(64);
const manifest = () =>
  makeManifest({
    fingerprint: fixedHash,
    ledger: [{ version: "001_core.sql", checksum: fixedHash }],
    omitted: {
      sessions: 2,
      login_history: 3,
      scheduling_slots: 0,
      production_account_provisioning: 0,
    },
    tables: [
      {
        name: "specialties",
        columns: ["id", "name"],
        count: 1,
        rows: [["1", "Synthetic category"]],
      },
      {
        name: "users",
        columns: ["id", "email", "password_hash"],
        count: 1,
        rows: [["1", "fictional@demo.invalid", "synthetic-hash-placeholder"]],
      },
      {
        name: "patient_profiles",
        columns: ["user_id"],
        count: 1,
        rows: [["1"]],
      },
    ],
  });
test("AES-256-GCM randomized encryption and exact authenticated roundtrip", () => {
  const key = randomBytes(32);
  try {
    const a = encryptManifest(manifest(), key),
      b = encryptManifest(manifest(), key);
    assert.notDeepEqual(a, b);
    assert.equal(a.includes(Buffer.from("fictional@demo.invalid")), false);
    assert.equal(a.includes(Buffer.from("synthetic-hash-placeholder")), false);
    const reopened = decryptManifest(a, key);
    assert.deepEqual(reopened.tables, manifest().tables);
    const report = JSON.stringify(redactedSummary(reopened));
    assert.equal(report.includes("password_hash"), false);
    assert.equal(report.includes("fictional"), false);
  } finally {
    key.fill(0);
  }
});
test("tampered IV, tag, ciphertext and wrong key fail before plaintext parse", () => {
  const key = randomBytes(32),
    wrong = randomBytes(32),
    a = encryptManifest(manifest(), key);
  try {
    for (const i of [25, 39, a.length - 1]) {
      const bad = Buffer.from(a);
      bad[i] ^= 1;
      assert.throws(
        () => decryptManifest(bad, key),
        /ARTIFACT_(?:AUTHENTICATION_FAILED|HEADER_INVALID)/,
      );
    }
    assert.throws(
      () => decryptManifest(a, wrong),
      /ARTIFACT_AUTHENTICATION_FAILED/,
    );
    const malformed = Buffer.from(a);
    malformed[0] ^= 1;
    assert.throws(
      () => decryptManifest(malformed, key),
      /ARTIFACT_HEADER_INVALID/,
    );
  } finally {
    key.fill(0);
    wrong.fill(0);
  }
});
test("manifest checksum, unsafe included security table and production omission count are rejected", () => {
  const p = manifest();
  p.tables[1].rows[0][1] = "changed@demo.invalid";
  assert.throws(() => validateManifest(p), /MANIFEST_CHECKSUM_MISMATCH/);
  const bad = manifest();
  bad.tables.push({
    name: "sessions",
    columns: ["id"],
    count: 1,
    rows: [["fake"]],
  });
  assert.throws(
    () => validateManifest(makeManifest(bad)),
    /MANIFEST_TABLE_INVALID/,
  );
  const checkin = manifest();
  checkin.tables.push({
    name: "demo_checkin_tokens",
    columns: ["token_hash"],
    count: 1,
    rows: [["synthetic-placeholder"]],
  });
  assert.throws(
    () => validateManifest(makeManifest(checkin)),
    /MANIFEST_TABLE_INVALID/,
  );
  for (const name of ["demo_security_login_state", "demo_security_alerts"]) {
    const security = manifest();
    security.tables.push({ name, columns: ["user_id"], count: 1, rows: [[1]] });
    assert.throws(
      () => validateManifest(makeManifest(security)),
      /MANIFEST_TABLE_INVALID/,
    );
  }
  const production = manifest();
  production.omitted.scheduling_slots = 1;
  assert.throws(
    () => validateManifest(makeManifest(production)),
    /MANIFEST_OMISSIONS_INVALID/,
  );
});
test("duplicate table, malformed row width and identifier injection refused", () => {
  const duplicate = manifest();
  duplicate.tables.push(duplicate.tables[0]);
  assert.throws(
    () => validateManifest(makeManifest(duplicate)),
    /MANIFEST_TABLE_INVALID/,
  );
  const wrong = manifest();
  wrong.tables[0].rows = [["1"]];
  assert.throws(
    () => validateManifest(makeManifest(wrong)),
    /MANIFEST_ROW_INVALID/,
  );
  const unsafe = manifest();
  unsafe.tables[1].columns[0] = "id;drop_table";
  assert.throws(
    () => validateManifest(makeManifest(unsafe)),
    /MANIFEST_TABLE_INVALID/,
  );
});
test("P40 reviewed 151-table manifest roundtrips and a 152nd table is refused", () => {
  const fixture = manifest();
  for (let i = fixture.tables.length; i < 151; i++)
    fixture.tables.push({
      name: "fictional_table_" + i,
      columns: ["id"],
      count: 0,
      rows: [],
    });
  const reviewed = makeManifest(fixture);
  const key = randomBytes(32);
  try {
    assert.equal(validateManifest(reviewed).tables.length, 151);
    assert.deepEqual(
      decryptManifest(encryptManifest(reviewed, key), key).tables,
      reviewed.tables,
    );
    fixture.tables.push({
      name: "fictional_table_over_limit",
      columns: ["id"],
      count: 0,
      rows: [],
    });
    assert.throws(
      () => encryptManifest(makeManifest(fixture), key),
      /MANIFEST_SHAPE_INVALID/,
    );
  } finally {
    key.fill(0);
  }
});
test("FK topological order and cycles are explicitly checked", () => {
  assert.deepEqual(
    topological([
      { name: "child", parents: ["parent"] },
      { name: "parent", parents: [] },
    ]).map((t) => t.name),
    ["parent", "child"],
  );
  assert.throws(
    () =>
      topological([
        { name: "a", parents: ["b"] },
        { name: "b", parents: ["a"] },
      ]),
    /CYCLIC_TABLE_DEPENDENCIES/,
  );
});
test("private key/archive, no overwrite and bounded malformed key", async () => {
  const dir = await mkdtemp(join(tmpdir(), "medisync-crypto-test-"));
  await chmod(dir, 0o700);
  const k = join(dir, "key"),
    archive = join(dir, "archive.aead");
  const raw = randomBytes(32);
  try {
    await writeFile(k, raw.toString("hex") + "\n", { mode: 0o600 });
    const key = await keyFile(k);
    const data = encryptManifest(manifest(), key);
    await writeArtifact(archive, data);
    const decoded = await readArtifact(archive, key);
    assert.deepEqual(decoded.manifest.tables, manifest().tables);
    await assert.rejects(
      writeArtifact(archive, Buffer.from("attempt overwrite")),
      /OUTPUT_EXISTS/,
    );
    assert.deepEqual(await readFile(archive), data);
    await chmod(k, 0o644);
    await assert.rejects(keyFile(k), /PRIVATE_REGULAR_FILE_REQUIRED/);
    await chmod(k, 0o600);
    await writeFile(k, "invalid");
    await assert.rejects(keyFile(k), /KEY_FILE_INVALID/);
    key.fill(0);
  } finally {
    raw.fill(0);
    await rm(dir, { recursive: true, force: true });
  }
});

// SHOW GRANTS emits escaped underscores for exact schema grants; do not
// accidentally accept unescaped database wildcard scope or broader grants.
test("database grant verification accepts only exact escaped schema scope", () => {
  const source = { db: "medisync_rebuild" },
    target = { db: "medisync_rebuild_test" };
  const usage = "GRANT USAGE ON *.* TO `medisync_sample`@`%`";
  const scoped = String.raw`GRANT ALL PRIVILEGES ON medisync\_rebuild.* TO account`;
  assert.equal(grantsAllowed([usage, scoped], source, "source"), true);
  assert.equal(
    grantsAllowed(
      [
        usage,
        String.raw`GRANT INSERT, SELECT ON medisync\_rebuild\_test.* TO account`,
      ],
      target,
      "target",
    ),
    true,
  );
  assert.equal(
    grantsAllowed([usage, scoped.replace("\\_", "_")], source, "source"),
    false,
  );
  assert.equal(
    grantsAllowed([usage, scoped + " WITH GRANT OPTION"], source, "source"),
    false,
  );
  assert.equal(
    grantsAllowed(
      [usage, scoped, "GRANT SELECT ON *.* TO account"],
      source,
      "source",
    ),
    false,
  );
  assert.equal(grantsAllowed([usage, scoped], target, "target"), false);
});
