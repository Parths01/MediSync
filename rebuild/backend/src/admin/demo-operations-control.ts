import { runAutomaticEventBatch } from "../messaging/demo-event-delivery.js";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import {
  readLocalControls,
  runTrackedLocalJob,
  runSelect,
  runView,
  noEffects,
  type LocalJob,
  type JobRun,
} from "../jobs/demo-local-job-controls.js";
import { deliverDueReminders } from "../messaging/inapp-delivery.js";
import { publishDueArticles } from "../content/editorial-extended.js";
import { lstat, readdir, realpath, open } from "node:fs/promises";
import { constants } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

export const demoOperationsControl = Router();
demoOperationsControl.use(requireAuth);
const jobs = z.enum([
  "reminder_delivery",
  "article_publication",
  "event_delivery",
]);
const controls = z
  .object({
    expectedRevision: z.number().int().min(0).max(2147483646),
    maintenancePaused: z.boolean(),
    reminderChecksEnabled: z.boolean(),
    articlePublicationEnabled: z.boolean(),
  })
  .strict();
const confirmation = z.object({ confirmedLocalDemo: z.literal(true) }).strict();
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic local administrative workspace only");
}
async function active(tx: Sql, u: User, write = false) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE AND role='super_admin'" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id],
      )
    ).length
  )
    fail(403, "Active synthetic administrator required");
}
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const backupNotice =
  "Operator-local rehearsal evidence only; no server certification, real deployment or production backup.";
const receiptShape = z
  .object({
    version: z.literal("medisync-demo-backup-verification/1"),
    sourcePort: z.number().int().min(1024).max(65535),
    sourceContainer: z.string().regex(/^medisync-sample-[a-f0-9]{12}$/),
    verifiedAt: z.iso.datetime({ offset: false }),
    tableCount: z.number().int().min(1).max(500),
    rowCount: z.number().int().min(1).max(20000),
    exactRestore: z.literal(true),
    tamperRejected: z.literal(true),
    rollbackVerified: z.literal(true),
    repeatRefused: z.literal(true),
  })
  .strict();
const none = () => ({
  status: "NOT_RECORDED" as const,
  verifiedAt: null,
  tableCount: null,
  rowCount: null,
  notice: backupNotice,
});
const localSample = fileURLToPath(
  new URL("../../../.sample-local/", import.meta.url),
).replace(/\/$/, "");
async function privateDirectory(path: string) {
  const s = await lstat(path);
  return (
    s.isDirectory() &&
    !s.isSymbolicLink() &&
    (s.mode & 0o077) === 0 &&
    s.uid === process.getuid?.() &&
    (await realpath(path)) === path
  );
}
async function privateText(path: string, max: number) {
  const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const s = await f.stat();
    if (
      !s.isFile() ||
      (s.mode & 0o077) !== 0 ||
      s.uid !== process.getuid?.() ||
      s.size < 1 ||
      s.size > max
    )
      throw Error("Private local receipt unavailable");
    const b = Buffer.alloc(max + 1);
    const { bytesRead } = await f.read(b, 0, b.length, 0);
    if (bytesRead > max || bytesRead !== s.size)
      throw Error("Private local receipt unavailable");
    return new TextDecoder("utf-8", { fatal: true }).decode(
      b.subarray(0, bytesRead),
    );
  } finally {
    await f.close();
  }
}
async function backupEvidence() {
  // Never read arbitrary paths, archive keys, credentials, or remote storage.
  // This file can only be evidence from the matching generated local sample.
  if (
    config.NODE_ENV !== "development" ||
    config.DB_NAME !== "medisync_rebuild" ||
    config.DB_USER !== "medisync_sample" ||
    config.DB_HOST !== "localhost" ||
    config.BIND_HOST !== "127.0.0.1"
  )
    return none();
  try {
    const dir = join(localSample, "backup-receipts");
    if (
      !(await privateDirectory(localSample)) ||
      !(await privateDirectory(dir))
    )
      return none();
    const container = (
      await privateText(join(localSample, "container-name"), 100)
    ).trim();
    if (!/^medisync-sample-[a-f0-9]{12}$/.test(container)) return none();
    const names = await readdir(dir);
    if (names.length > 500) return none();
    const last = names
      .filter((n) => /^receipt-[0-9]{8}T[0-9]{9}Z-[a-f0-9]{12}\.json$/.test(n))
      .sort()
      .at(-1);
    if (!last) return none();
    const evidence = receiptShape.parse(
      JSON.parse(await privateText(join(dir, last), 2048)),
    );
    if (
      evidence.sourcePort !== config.DB_PORT ||
      evidence.sourceContainer !== container ||
      Date.parse(evidence.verifiedAt) > Date.now() + 60000
    )
      return none();
    return {
      status: "VERIFIED_REHEARSAL" as const,
      verifiedAt: evidence.verifiedAt,
      tableCount: evidence.tableCount,
      rowCount: evidence.rowCount,
      notice: backupNotice,
    };
  } catch {
    return none();
  }
}
let manualCursor = 0;
async function manualWork(job: LocalJob) {
  if (job === "event_delivery") return runAutomaticEventBatch();
  if (job === "article_publication") {
    const x = await publishDueArticles();
    return {
      ...noEffects(),
      ...x,
    };
  }
  const batch = await transaction((tx) =>
    rows<{ id: number }>(
      tx,
      "SELECT u.id FROM users u JOIN demo_notification_delivery_preferences p ON p.user_id=u.id WHERE u.id>? AND u.role='patient' AND u.is_demo=TRUE AND u.is_active=TRUE AND p.reminder_delivery=TRUE ORDER BY u.id LIMIT 100",
      [manualCursor],
    ),
  );
  let createdCount = 0;
  for (const u of batch) {
    createdCount += await deliverDueReminders(Number(u.id));
    manualCursor = Number(u.id);
  }
  if (batch.length < 100) manualCursor = 0;
  return { ...noEffects(), processedCount: batch.length, createdCount };
}
demoOperationsControl.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  z.object({}).strict().parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const c = await readLocalControls(tx);
    const recentRuns = (
      await rows<JobRun>(tx, runSelect + " ORDER BY id DESC LIMIT 100")
    ).map(runView);
    const [i] = await rows<{ receiptCount: number; mappingCount: number }>(
      tx,
      "SELECT (SELECT COUNT(*) FROM demo_dataset_imports) AS receiptCount,(SELECT COUNT(*) FROM demo_dataset_entities) AS mappingCount",
    );
    const latest = await rows<{
      datasetId: string;
      rowCount: number;
      mappedCount: number;
      createdAt: string;
    }>(
      tx,
      `SELECT d.dataset_id AS datasetId,d.row_count AS rowCount,(SELECT COUNT(*) FROM demo_dataset_entities e WHERE e.dataset_id=d.dataset_id) AS mappedCount,${stamp("d.created_at")} AS createdAt FROM demo_dataset_imports d ORDER BY d.created_at DESC,d.dataset_id LIMIT 50`,
    );
    return {
      controls: c,
      jobs: [
        {
          job: "reminder_delivery",
          manualEnabled: !c.maintenancePaused && c.reminderChecksEnabled,
          automaticEnabled:
            !c.maintenancePaused &&
            c.reminderChecksEnabled &&
            (config.ENABLE_DEMO_QUEUE ||
              (config.NODE_ENV === "development" &&
                config.ENABLE_DEMO_LOCAL_REMINDER_DELIVERY)),
        },
        {
          job: "article_publication",
          manualEnabled: !c.maintenancePaused && c.articlePublicationEnabled,
          automaticEnabled:
            !c.maintenancePaused &&
            c.articlePublicationEnabled &&
            (config.ENABLE_DEMO_QUEUE ||
              (config.NODE_ENV === "development" &&
                config.ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION)),
        },
        {
          job: "event_delivery",
          manualEnabled: !c.maintenancePaused && config.ENABLE_DEMO_QUEUE,
          automaticEnabled: !c.maintenancePaused && config.ENABLE_DEMO_QUEUE,
        },
      ],
      recentRuns,
      imports: {
        receiptCount: Number(i?.receiptCount ?? 0),
        mappingCount: Number(i?.mappingCount ?? 0),
        latest: latest.map((d) => ({
          ...d,
          rowCount: Number(d.rowCount),
          mappedCount: Number(d.mappedCount),
        })),
      },
    };
  });
  send(res, { ...data, backup: await backupEvidence() });
});
demoOperationsControl.patch("/controls", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const b = controls.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const previous = await readLocalControls(tx, "write");
    if (previous.revision !== b.expectedRevision)
      fail(409, "Local job controls changed; refresh first");
    const next = previous.revision + 1;
    if (previous.revision === 0)
      await execute(
        tx,
        "INSERT INTO demo_local_job_controls(id,revision,maintenance_paused,reminder_checks_enabled,article_publication_enabled,updated_at) VALUES(1,?,?,?,?,UTC_TIMESTAMP())",
        [
          next,
          b.maintenancePaused,
          b.reminderChecksEnabled,
          b.articlePublicationEnabled,
        ],
      );
    else {
      const r = await execute(
        tx,
        "UPDATE demo_local_job_controls SET revision=?,maintenance_paused=?,reminder_checks_enabled=?,article_publication_enabled=?,updated_at=UTC_TIMESTAMP() WHERE id=1 AND revision=?",
        [
          next,
          b.maintenancePaused,
          b.reminderChecksEnabled,
          b.articlePublicationEnabled,
          b.expectedRevision,
        ],
      );
      if (r.affectedRows !== 1)
        fail(409, "Local job controls changed; refresh first");
    }
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'update','demo_local_job_controls','1')",
      [u.id],
    );
    return readLocalControls(tx);
  });
  send(
    res,
    data,
    "Local synthetic job controls updated; application and production features unaffected",
  );
});
demoOperationsControl.post("/jobs/:job/run", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const job = jobs.parse(req.params.job);
  confirmation.parse(req.body);
  const result = await runTrackedLocalJob(
    job,
    "MANUAL",
    () => manualWork(job),
    u.id,
  );
  send(res, result, "Bounded local synthetic job result; no external actions");
});
