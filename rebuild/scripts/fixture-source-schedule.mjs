// Opt-in finite scheduler for the already approved loopback-only fictional
// fixture source. Does not import into any database, contact external hosts,
// start automatically with the application or delete operator files.
import { constants } from "node:fs";
import { lstat, realpath, open, link, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { refreshFixtureSource } from "./fixture-source-refresh.mjs";

const ACK = "FINITE_LOCAL_FIXTURE_SCHEDULE";
const MAX_RUNS = 24;
const pause = (ms, signal) => delay(ms, undefined, { signal });
function validateConfig(c, env) {
  if (
    !["development", "test"].includes(env.NODE_ENV) ||
    env.ENABLE_DEMO_DATA !== "true" ||
    env.DEMO_SOURCE_REFRESH_ACK !== "LOCAL_SYNTHETIC_SOURCE_ONLY" ||
    env.DEMO_SOURCE_SCHEDULE_ACK !== ACK
  )
    throw Error("SCHEDULE_ACK_REQUIRED");
  if (
    !Number.isInteger(c.port) ||
    c.port < 1024 ||
    c.port > 65535 ||
    typeof c.referenceDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(c.referenceDate) ||
    !Number.isFinite(Date.parse(c.referenceDate + "T00:00:00Z")) ||
    new Date(c.referenceDate + "T00:00:00Z").toISOString().slice(0, 10) !==
      c.referenceDate ||
    !Number.isInteger(c.intervalMinutes) ||
    c.intervalMinutes < 1 ||
    c.intervalMinutes > 1440 ||
    !Number.isInteger(c.maxRuns) ||
    c.maxRuns < 1 ||
    c.maxRuns > MAX_RUNS ||
    typeof c.directory !== "string" ||
    !c.directory ||
    c.directory.includes("\0")
  )
    throw Error("SCHEDULE_CONFIG");
}
async function privateDirectory(directory) {
  const absolute = resolve(directory);
  const info = await lstat(absolute);
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (info.mode & 0o077) !== 0 ||
    (await realpath(absolute)) !== absolute ||
    (typeof process.getuid === "function" && info.uid !== process.getuid())
  )
    throw Error("PRIVATE_SCHEDULE_DIRECTORY_REQUIRED");
  return absolute;
}
const exclusive =
  constants.O_WRONLY |
  constants.O_CREAT |
  constants.O_EXCL |
  constants.O_NOFOLLOW;
async function atomicReceipt(directory, basename, receipt) {
  const temporary = join(
    directory,
    ".fixture-receipt-" + randomBytes(16).toString("hex"),
  );
  const fd = await open(temporary, exclusive, 0o600);
  try {
    try {
      await fd.writeFile(JSON.stringify(receipt, null, 2) + "\n");
      await fd.sync();
    } finally {
      await fd.close();
    }
    await link(temporary, join(directory, basename));
  } finally {
    await unlink(temporary);
  }
}
export async function runFixtureSchedule(
  config,
  env = process.env,
  options = {},
) {
  validateConfig(config, env);
  if (options.wait && env.NODE_ENV !== "test")
    throw Error("TEST_WAIT_NOT_PERMITTED");
  const wait = options.wait ?? pause;
  const directory = await privateDirectory(config.directory);
  const lock = join(directory, ".medisync-fixture-schedule.lock");
  const fd = await open(lock, exclusive, 0o600);
  const results = [];
  try {
    await fd.close();
    for (let run = 1; run <= config.maxRuns; run++) {
      if (options.signal?.aborted) break;
      // Random leaf names, never interpolate remote source data into paths.
      const token = randomBytes(16).toString("hex");
      const basename = "snapshot-" + token + ".json";
      const startedAt = new Date().toISOString();
      let receipt;
      try {
        const checked = await refreshFixtureSource(
          config.port,
          config.referenceDate,
          join(directory, basename),
          env,
        );
        receipt = { run, startedAt, ...checked, snapshot: basename };
      } catch {
        receipt = {
          run,
          startedAt,
          checkedAt: new Date().toISOString(),
          status: "refresh_failed",
          code: "LOCAL_FIXTURE_REFRESH_FAILED",
        };
      }
      // A private no-clobber receipt for every completed attempt. Store no
      // raw response or path, and never silently replace an existing file.
      await atomicReceipt(directory, "receipt-" + token + ".json", receipt);
      results.push(receipt);
      if (run < config.maxRuns && !options.signal?.aborted) {
        try {
          await wait(config.intervalMinutes * 60_000, options.signal);
        } catch (error) {
          if (!options.signal?.aborted || error?.name !== "AbortError")
            throw error;
          break;
        }
      }
    }
  } finally {
    await unlink(lock);
  }
  return {
    status: options.signal?.aborted ? "stopped" : "schedule_finished",
    completedRuns: results.length,
    succeeded: results.filter((r) => r.status === "validated_snapshot").length,
    failed: results.filter((r) => r.status === "refresh_failed").length,
    receipts: results,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const stop = new AbortController();
  const onSignal = () => stop.abort();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    if (process.argv.length !== 7) throw Error("USAGE");
    const result = await runFixtureSchedule(
      {
        port: Number(process.argv[2]),
        referenceDate: process.argv[3],
        directory: process.argv[4],
        intervalMinutes: Number(process.argv[5]),
        maxRuns: Number(process.argv[6]),
      },
      process.env,
      { signal: stop.signal },
    );
    console.log(
      JSON.stringify({
        status: result.status,
        completedRuns: result.completedRuns,
        succeeded: result.succeeded,
        failed: result.failed,
      }),
    );
    if (result.failed) process.exitCode = 1;
  } catch {
    console.error(
      JSON.stringify({
        ok: false,
        code: "LOCAL_FIXTURE_SCHEDULE_FAILED",
        notice:
          "Private operator-owned directory and explicit opt-in required. No database changes.",
      }),
    );
    process.exitCode = 1;
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
  }
}
