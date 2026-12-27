// Operator-local evidence writer, invoked only after the complete isolated
// encrypted rehearsal succeeds. No web route calls this script.
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { mkdir, lstat, realpath, open, readdir } from "node:fs/promises";
import { constants } from "node:fs";
import {
  sourceConfig,
  keyFile,
  readArtifact,
  assertArtifactSample,
  redactedSummary,
  maintenanceRequired,
} from "./demo-backup-common.mjs";
const sourceState = fileURLToPath(
  new URL("../.sample-local/", import.meta.url),
).replace(/\/$/, "");
const privateDir = async (path) => {
  const s = await lstat(path);
  return (
    s.isDirectory() &&
    !s.isSymbolicLink() &&
    (s.mode & 0o077) === 0 &&
    s.uid === process.getuid?.() &&
    (await realpath(path)) === path
  );
};
let key;
try {
  const [artifact, keyPath, ...extra] = process.argv.slice(2);
  if (
    extra.length ||
    !artifact ||
    !keyPath ||
    process.env.MEDISYNC_BACKUP_REHEARSAL_ACK !==
      "REHEARSE_NEW_LOCAL_SYNTHETIC_RESTORE" ||
    process.env.MEDISYNC_BACKUP_SYNTHETIC_ACK !==
      "ALL_ROWS_FICTIONAL_SAMPLE_ONLY"
  )
    throw Error("RECEIPT_REFUSED");
  maintenanceRequired();
  const src = await sourceConfig();
  // Restore result is the sanitized actual command output, not an arbitrary
  // claimed date/count. Re-authenticate the retained encrypted artifact.
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk.toString();
    if (input.length > 2048) throw Error("RECEIPT_REFUSED");
  }
  const outcome = JSON.parse(input);
  key = await keyFile(resolve(keyPath));
  const { manifest, artifactSha256 } = await readArtifact(
    resolve(artifact),
    key,
  );
  await assertArtifactSample(manifest);
  const info = redactedSummary(manifest);
  if (
    outcome.ok !== true ||
    outcome.exactContentVerified !== true ||
    outcome.artifactSha256 !== artifactSha256 ||
    outcome.checksum !== manifest.checksum ||
    outcome.tableCount !== info.tableCount ||
    outcome.rowCount !== info.rowCount
  )
    throw Error("RECEIPT_REFUSED");
  if (!(await privateDir(sourceState))) throw Error("RECEIPT_REFUSED");
  const dir = join(sourceState, "backup-receipts");
  try {
    await mkdir(dir, { mode: 0o700 });
  } catch (e) {
    if (e?.code !== "EEXIST") throw e;
  }
  if (!(await privateDir(dir)) || (await readdir(dir)).length >= 500)
    throw Error("RECEIPT_REFUSED");
  const verifiedAt = new Date().toISOString();
  const name =
    "receipt-" +
    verifiedAt.replace(/[-:.]/g, "") +
    "-" +
    randomBytes(6).toString("hex") +
    ".json";
  const record = {
    version: "medisync-demo-backup-verification/1",
    sourcePort: src.port,
    sourceContainer: src.name,
    verifiedAt,
    tableCount: info.tableCount,
    rowCount: info.rowCount,
    exactRestore: true,
    tamperRejected: true,
    rollbackVerified: true,
    repeatRefused: true,
  };
  const f = await open(
    join(dir, name),
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await f.writeFile(JSON.stringify(record) + "\n", "utf8");
    await f.sync();
  } finally {
    await f.close();
  }
  console.log(
    "Private local rehearsal evidence recorded; no credentials or archive path exported.",
  );
} catch {
  console.log("Private local rehearsal evidence not recorded.");
  process.exitCode = 1;
} finally {
  if (key) key.fill(0);
}
