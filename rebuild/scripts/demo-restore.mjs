#!/usr/bin/env node
// Authenticate the entire encrypted artifact before any target connection.
import { resolve } from "node:path";
import {
  keyFile,
  readArtifact,
  assertArtifactSample,
  redactedSummary,
  targetConfig,
  connectSample,
  restoreSnapshot,
  failureCode,
  maintenanceRequired,
  gate,
} from "./demo-backup-common.mjs";
let conn, key;
try {
  const [mode, artifactPath, keyPath, state, ...extra] = process.argv.slice(2);
  gate(
    !extra.length &&
      artifactPath &&
      keyPath &&
      ((mode === "--verify" && !state) || (mode === "--apply" && state)),
    "RESTORE_ARGUMENTS_INVALID",
  );
  key = await keyFile(resolve(keyPath));
  // This completes GCM authentication, structural validation and checksum
  // verification before target inspection/connection or restore SQL.
  const { manifest, artifactSha256 } = await readArtifact(
    resolve(artifactPath),
    key,
  );
  await assertArtifactSample(manifest);
  if (mode === "--verify")
    console.log(
      JSON.stringify({
        ok: true,
        ...redactedSummary(manifest),
        artifactSha256,
        verifyOnly: true,
      }),
    );
  else {
    maintenanceRequired();
    gate(
      process.env.MEDISYNC_RESTORE_ACK === "RESTORE_INTO_NEW_ISOLATED_DEMO",
      "FRESH_RESTORE_ACK_REQUIRED",
    );
    gate(
      process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
      "UNVERIFIED_TLS_REFUSED",
    );
    conn = await connectSample(await targetConfig(resolve(state)), "target");
    const result = await restoreSnapshot(conn, manifest);
    console.log(JSON.stringify({ ok: true, ...result, artifactSha256 }));
  }
} catch (e) {
  console.log(JSON.stringify({ ok: false, code: failureCode(e) }));
  process.exitCode = 1;
} finally {
  if (key) key.fill(0);
  if (conn) await conn.end().catch(() => {});
}
