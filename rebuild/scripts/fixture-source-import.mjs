// Operator-run bridge from a loopback fictional fixture to the existing
// validated transactional importer. Defaults to offline validation after fetch.
import { constants } from "node:fs";
import { lstat, realpath, open } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { refreshFixtureSource } from "./fixture-source-refresh.mjs";
import { parseDatasetJson } from "./dataset-schema.mjs";
import { validateExpanded } from "./expanded-dataset.mjs";
const LIMIT = 5 * 1024 * 1024;
function checkAuthorization(apply) {
  const env = process.env;
  if (
    !["development", "test"].includes(env.NODE_ENV) ||
    env.ENABLE_DEMO_DATA !== "true" ||
    env.DEMO_SOURCE_REFRESH_ACK !== "LOCAL_SYNTHETIC_SOURCE_ONLY" ||
    env.DEMO_SOURCE_IMPORT_ACK !== "VALIDATE_LOCAL_SYNTHETIC_SNAPSHOT"
  )
    throw Error("SOURCE_IMPORT_ACK_REQUIRED");
  if (
    apply &&
    (env.NODE_ENV !== "test" ||
      env.DB_NAME !== "medisync_rebuild_test" ||
      env.DB_HOST !== "localhost" ||
      env.DEMO_DATASET_APPLY_ACK !== "IMPORT_SYNTHETIC_DEMO_DATASET" ||
      env.DEMO_DATASET_MAINTENANCE_ACK !== "API_STOPPED_EXCLUSIVE_MAINTENANCE")
  )
    throw Error("DISPOSABLE_TEST_IMPORT_ACK_REQUIRED");
}
async function privateDirectory(directory) {
  const path = resolve(directory);
  const stat = await lstat(path);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (stat.mode & 0o077) !== 0 ||
    (await realpath(path)) !== path ||
    (typeof process.getuid === "function" && stat.uid !== process.getuid())
  )
    throw Error("PRIVATE_SOURCE_IMPORT_DIRECTORY_REQUIRED");
  return path;
}
async function readSnapshot(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 2 || stat.size > LIMIT)
      throw Error("SOURCE_SNAPSHOT_SIZE");
    // Bound bytes even if a local file grows after stat.
    const buffer = Buffer.alloc(LIMIT + 1);
    let total = 0;
    while (total < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        total,
        buffer.length - total,
        total,
      );
      if (!bytesRead) break;
      total += bytesRead;
    }
    if (total > LIMIT) throw Error("SOURCE_SNAPSHOT_SIZE");
    return parseDatasetJson(
      buffer.subarray(0, total).toString("utf8"),
      (x) => x,
    );
  } finally {
    await file.close();
  }
}
export async function refreshAndImportFixture(config) {
  const apply = config.apply === true;
  checkAuthorization(apply);
  const directory = await privateDirectory(config.directory);
  const snapshot = "source-import-" + randomBytes(16).toString("hex") + ".json";
  const path = join(directory, snapshot);
  const refreshed = await refreshFixtureSource(
    config.port,
    config.referenceDate,
    path,
  );
  const validated = validateExpanded(await readSnapshot(path));
  if (
    !validated.ok ||
    validated.manifest.source.referenceDate !== config.referenceDate ||
    validated.checksum !== refreshed.checksum ||
    validated.baseRows !== refreshed.baseRows ||
    validated.extraRows !== refreshed.extraRows
  )
    throw Error("SOURCE_IMPORT_LINK_MISMATCH");
  const proof = {
    source: refreshed.source,
    referenceDate: config.referenceDate,
    checksum: validated.checksum,
    snapshot,
    attempts: refreshed.attempts,
    totalRows: validated.baseRows + validated.extraRows,
  };
  if (!apply) return { ...proof, status: "validated_snapshot" };
  // The importer itself enforces TLS, exclusive maintenance, no mixed data,
  // and checks every persisted receipt/map on idempotent replay. No retry
  // here: only the HTTP refresh is retried; a DB failure is never masked.
  checkAuthorization(true);
  const { importDemoDataset } = await import("./import-demo-dataset.mjs");
  const result = await importDemoDataset(
    validated.manifest.base,
    validated.manifest,
  );
  if (
    !["imported", "already_imported"].includes(result.status) ||
    result.checksum !== proof.checksum ||
    result.totalRows !== proof.totalRows
  )
    throw Error("SOURCE_IMPORT_RECEIPT_MISMATCH");
  return { ...proof, status: result.status };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    if (
      ![3, 4].includes(args.length) ||
      (args.length === 4 && args[3] !== "--apply")
    )
      throw Error("USAGE");
    console.log(
      JSON.stringify(
        await refreshAndImportFixture({
          port: Number(args[0]),
          referenceDate: args[1],
          directory: args[2],
          apply: args[3] === "--apply",
        }),
      ),
    );
  } catch {
    console.error(
      JSON.stringify({
        ok: false,
        code: "LOCAL_FIXTURE_SOURCE_IMPORT_FAILED",
        notice:
          "No raw source, paths, credentials or database errors recorded. Verify isolated test receipts before retry.",
      }),
    );
    process.exitCode = 1;
  }
}
