#!/usr/bin/env node
// Local read-only validator. Never opens a database, requests network access,
// logs the selected filename or emits row contents.
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { TextDecoder } from "node:util";
import {
  MAX_FILE_BYTES,
  parseDatasetJson,
  publicReport,
} from "./dataset-schema.mjs";

const args = process.argv.slice(2);
function failure(code) {
  console.log(JSON.stringify({ ok: false, issues: [{ path: "$", code }] }));
  process.exitCode = 2;
}
if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
  console.log(
    "Usage: node scripts/validate-demo-dataset.mjs <synthetic-dataset.json>",
  );
} else if (args.length !== 1 || args[0].startsWith("-")) {
  failure("ONE_LOCAL_FILE_REQUIRED");
} else {
  let fd;
  try {
    fd = await open(args[0], constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const stat = await fd.stat();
    if (!stat.isFile()) {
      failure("REGULAR_FILE_REQUIRED");
    } else if (stat.size > MAX_FILE_BYTES) {
      failure("FILE_SIZE_LIMIT");
    } else {
      // Bounded read even if a different process extends the file.
      const buf = Buffer.alloc(MAX_FILE_BYTES + 1);
      let size = 0;
      while (size < buf.length) {
        const { bytesRead } = await fd.read(buf, size, buf.length - size, null);
        if (!bytesRead) break;
        size += bytesRead;
      }
      if (size > MAX_FILE_BYTES) {
        failure("FILE_SIZE_LIMIT");
      } else {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(
          buf.subarray(0, size),
        );
        const result = parseDatasetJson(text);
        console.log(JSON.stringify(publicReport(result), null, 2));
        if (!result.ok) process.exitCode = 1;
      }
    }
  } catch {
    failure("FILE_UNREADABLE_OR_INVALID_UTF8");
  } finally {
    if (fd) await fd.close();
  }
}
