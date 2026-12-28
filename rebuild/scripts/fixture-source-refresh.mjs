// Explicit local synthetic source only. Never accepts a user-supplied host,
// remote endpoint, redirect, credentials, or production data.
import { open, link, unlink } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parseDatasetJson, MAX_FILE_BYTES } from "./dataset-schema.mjs";
import { validateExpanded } from "./expanded-dataset.mjs";
const MAX_ATTEMPTS = 3;
const BOUNDED_BYTES = Math.min(MAX_FILE_BYTES, 5 * 1024 * 1024);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
class Retryable extends Error {}
export async function refreshFixtureSource(
  port,
  expectedDate,
  target,
  env = process.env,
) {
  if (
    !["development", "test"].includes(env.NODE_ENV) ||
    env.ENABLE_DEMO_DATA !== "true" ||
    env.DEMO_SOURCE_REFRESH_ACK !== "LOCAL_SYNTHETIC_SOURCE_ONLY"
  )
    throw Error("LOCAL_SOURCE_ACK_REQUIRED");
  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    typeof expectedDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)
  )
    throw Error("LOCAL_SOURCE_CONFIG");
  const endpoint =
    "http://127.0.0.1:" + port + "/medisync-expanded-fixture.json";
  let manifest,
    validated,
    attempts = 0;
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    attempts = i;
    try {
      const response = await fetch(endpoint, {
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4000),
      });
      if ([429, 502, 503, 504].includes(response.status)) {
        await response.body?.cancel();
        throw new Retryable("TRANSIENT_SOURCE_STATUS");
      }
      if (
        !response.ok ||
        !/^application\/json(?:\s*;|$)/i.test(
          response.headers.get("content-type") || "",
        )
      ) {
        await response.body?.cancel();
        throw Error("SOURCE_RESPONSE");
      }
      const count = Number(response.headers.get("content-length") ?? 0);
      if (count > BOUNDED_BYTES) {
        await response.body?.cancel();
        throw Error("SOURCE_SIZE");
      }
      const reader = response.body?.getReader();
      if (!reader) throw Error("SOURCE_BODY");
      const chunks = [];
      let total = 0;
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          total += next.value.byteLength;
          if (total > BOUNDED_BYTES) throw Error("SOURCE_SIZE");
          chunks.push(Buffer.from(next.value));
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      manifest = parseDatasetJson(
        Buffer.concat(chunks).toString("utf8"),
        (value) => value,
      );
      validated = validateExpanded(manifest);
      if (
        !validated.ok ||
        validated.manifest.source.referenceDate !== expectedDate
      )
        throw Error("SOURCE_VALIDATION");
      break;
    } catch (e) {
      const transient =
        e instanceof Retryable ||
        e?.name === "TimeoutError" ||
        [
          "ECONNREFUSED",
          "ECONNRESET",
          "ETIMEDOUT",
          "UND_ERR_CONNECT_TIMEOUT",
        ].includes(e?.cause?.code);
      if (!transient || i === MAX_ATTEMPTS)
        throw Error("SOURCE_REFRESH_FAILED");
      await sleep(100 * i);
    }
  }
  if (!validated?.ok) throw Error("SOURCE_VALIDATION");
  // Atomic no-clobber snapshot, using the validated normalized manifest only.
  const tmp = join(
    dirname(target),
    ".fixture-refresh-" + randomBytes(16).toString("hex"),
  );
  const f = await open(
    tmp,
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    try {
      await f.writeFile(JSON.stringify(validated.manifest, null, 2) + "\n");
      await f.sync();
    } finally {
      await f.close();
    }
    await link(tmp, target);
  } finally {
    await unlink(tmp);
  }
  return {
    status: "validated_snapshot",
    source: "local_synthetic_fixture_http",
    checkedAt: new Date().toISOString(),
    attempts,
    checksum: validated.checksum,
    baseRows: validated.baseRows,
    extraRows: validated.extraRows,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (process.argv.length !== 5) throw Error("USAGE");
    console.log(
      JSON.stringify(
        await refreshFixtureSource(
          Number(process.argv[2]),
          process.argv[3],
          process.argv[4],
        ),
      ),
    );
  } catch {
    console.error(
      JSON.stringify({
        ok: false,
        code: "LOCAL_FIXTURE_REFRESH_FAILED",
        notice:
          "No path, credentials, raw source or response body recorded. No database import performed.",
      }),
    );
    process.exitCode = 1;
  }
}
