import { open, link, unlink } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { constants } from "node:fs";
import { expandedDataset, validateExpanded } from "./expanded-dataset.mjs";
import { importDemoDataset } from "./import-demo-dataset.mjs";
import { parseDatasetJson } from "./dataset-schema.mjs";
const args = process.argv.slice(2),
  mode = args[0];
async function input(path) {
  const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await f.stat();
    if (!stat.isFile() || stat.size < 2 || stat.size > 5 * 1024 * 1024)
      throw Error("INPUT_FILE");
    return parseDatasetJson(
      (await f.readFile()).toString("utf8"),
      (data) => data,
    );
  } finally {
    await f.close();
  }
}
try {
  if (mode === "--generate" && args.length === 3) {
    const m = expandedDataset(args[1]),
      validated = validateExpanded(m);
    if (!validated.ok) throw Error("VALIDATION");
    const temp = join(
      dirname(args[2]),
      ".expanded-" + randomBytes(16).toString("hex"),
    );
    const f = await open(
      temp,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    try {
      try {
        await f.writeFile(JSON.stringify(m, null, 2) + "\n");
        await f.sync();
      } finally {
        await f.close();
      }
      await link(temp, args[2]);
    } finally {
      await unlink(temp);
    }
    console.log(
      JSON.stringify({
        status: "generated",
        checksum: validated.checksum,
        baseRows: validated.baseRows,
        extraRows: validated.extraRows,
        counts: validated.counts,
      }),
    );
  } else if ((mode === "--check" || mode === "--apply") && args.length === 2) {
    const data = await input(args[1]),
      r = validateExpanded(data);
    if (!r.ok) throw Error("VALIDATION");
    const out =
      mode === "--apply"
        ? await importDemoDataset(r.manifest.base, r.manifest)
        : {
            status: "validated",
            checksum: r.checksum,
            baseRows: r.baseRows,
            extraRows: r.extraRows,
            counts: r.counts,
          };
    console.log(JSON.stringify(out));
  } else throw Error("USAGE");
} catch {
  console.error(
    JSON.stringify({
      ok: false,
      code: "EXPANDED_FIXTURE_FAILURE",
      notice:
        "No raw input, file path, credentials or DB errors shown. Validate snapshot and isolated maintenance configuration.",
    }),
  );
  process.exitCode = 1;
}
