#!/usr/bin/env node
// Explicit, local demo-only encrypted logical backup; no plaintext output.
import { resolve } from "node:path";
import {
  sourceConfig,
  connectSample,
  snapshot,
  keyFile,
  encryptManifest,
  writeArtifact,
  redactedSummary,
  failureCode,
  maintenanceRequired,
  gate,
} from "./demo-backup-common.mjs";
import { createHash } from "node:crypto";

let conn, key;
try {
  gate(
    process.argv.length === 4,
    "BACKUP_REQUIRES_PRIVATE_ARTIFACT_AND_KEY_PATHS",
  );
  maintenanceRequired();
  gate(
    process.env.MEDISYNC_BACKUP_ACK === "BACKUP_LOCAL_SYNTHETIC_SAMPLE_ONLY" &&
      process.env.MEDISYNC_BACKUP_SYNTHETIC_ACK ===
        "ALL_ROWS_FICTIONAL_SAMPLE_ONLY",
    "SYNTHETIC_BACKUP_ACK_REQUIRED",
  );
  gate(
    process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
    "UNVERIFIED_TLS_REFUSED",
  );
  key = await keyFile(resolve(process.argv[3]));
  conn = await connectSample(await sourceConfig(), "source");
  const data = await snapshot(conn);
  const artifact = encryptManifest(data, key);
  await writeArtifact(resolve(process.argv[2]), artifact);
  console.log(
    JSON.stringify({
      ok: true,
      ...redactedSummary(data),
      artifactSha256: createHash("sha256").update(artifact).digest("hex"),
    }),
  );
} catch (e) {
  console.log(JSON.stringify({ ok: false, code: failureCode(e) }));
  process.exitCode = 1;
} finally {
  if (key) key.fill(0);
  if (conn) await conn.end().catch(() => {});
}
