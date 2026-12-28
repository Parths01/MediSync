import { config } from "../config/config.js";
import { transaction, rows, execute, pool, type Sql } from "../db/database.js";
import { fail } from "../http/errors.js";

export type LocalJob =
  "reminder_delivery" | "article_publication" | "event_delivery";
export type Trigger = "MANUAL" | "SCHEDULED";
type CountResult = {
  processedCount: number;
  createdCount: number;
  publishedCount: number;
  cancelledCount: number;
};
type RunStatus = "RUNNING" | "SUCCEEDED" | "FAILED" | "BLOCKED";
export type JobRun = {
  id: number;
  job: LocalJob;
  trigger: Trigger;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  processedCount: number | null;
  createdCount: number | null;
  publishedCount: number | null;
  cancelledCount: number | null;
};
type ControlRow = {
  revision: number;
  maintenancePaused: number;
  reminderChecksEnabled: number;
  articlePublicationEnabled: number;
  updatedAt: string;
};
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
export const runSelect = `SELECT id,job,trigger_kind AS \`trigger\`,status,${stamp("started_at")} AS startedAt,${stamp("finished_at")} AS finishedAt,processed_count AS processedCount,created_count AS createdCount,published_count AS publishedCount,cancelled_count AS cancelledCount FROM demo_local_job_runs`;
export function runView(r: JobRun): JobRun {
  return {
    ...r,
    id: Number(r.id),
    processedCount: r.processedCount === null ? null : Number(r.processedCount),
    createdCount: r.createdCount === null ? null : Number(r.createdCount),
    publishedCount: r.publishedCount === null ? null : Number(r.publishedCount),
    cancelledCount: r.cancelledCount === null ? null : Number(r.cancelledCount),
  };
}
export async function readLocalControls(
  tx: Sql,
  lock: "share" | "write" = "share",
) {
  // A missing singleton does not provide a reliable gap lock under READ
  // COMMITTED. A persisted, exact migration-ledger row anchors both flag
  // readers and writers without seeding extra rows into the backup baseline.
  const mode = lock === "write" ? " FOR UPDATE" : " FOR SHARE";
  const anchor = await rows(
    tx,
    "SELECT version FROM schema_migrations WHERE version='039_demo_admin_operations_control.sql'" +
      mode,
  );
  if (anchor.length !== 1) fail(503, "Local job control migration unavailable");
  const [r] = await rows<ControlRow>(
    tx,
    `SELECT revision,maintenance_paused AS maintenancePaused,reminder_checks_enabled AS reminderChecksEnabled,article_publication_enabled AS articlePublicationEnabled,${stamp("updated_at")} AS updatedAt FROM demo_local_job_controls WHERE id=1` +
      mode,
  );
  return r
    ? {
        revision: Number(r.revision),
        maintenancePaused: Boolean(r.maintenancePaused),
        reminderChecksEnabled: Boolean(r.reminderChecksEnabled),
        articlePublicationEnabled: Boolean(r.articlePublicationEnabled),
        updatedAt: r.updatedAt,
      }
    : {
        revision: 0,
        maintenancePaused: false,
        reminderChecksEnabled: true,
        articlePublicationEnabled: true,
        updatedAt: null,
      };
}
export async function localJobAllowed(tx: Sql, job: LocalJob) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
    return false;
  const c = await readLocalControls(tx);
  return (
    !c.maintenancePaused &&
    (job === "reminder_delivery"
      ? c.reminderChecksEnabled
      : job === "article_publication"
        ? c.articlePublicationEnabled
        : config.ENABLE_DEMO_QUEUE)
  );
}
const zeros: CountResult = {
  processedCount: 0,
  createdCount: 0,
  publishedCount: 0,
  cancelledCount: 0,
};
const running = new Set<LocalJob>();
async function runRow(tx: Sql, id: number) {
  const [r] = await rows<JobRun>(tx, runSelect + " WHERE id=?", [id]);
  if (!r) fail(503, "Local job receipt unavailable");
  return runView(r);
}
async function prune(tx: Sql) {
  // Bounded operational telemetry, not patient content or audit history.
  // Retain the 500 newest completed receipts and all currently running rows.
  const [cut] = await rows<{ id: number }>(
    tx,
    "SELECT id FROM demo_local_job_runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1 OFFSET 499",
  );
  if (cut)
    await execute(
      tx,
      "DELETE FROM demo_local_job_runs WHERE finished_at IS NOT NULL AND id<?",
      [cut.id],
    );
}
export async function runTrackedLocalJob(
  job: LocalJob,
  trigger: Trigger,
  work: () => Promise<CountResult>,
  actorId?: number,
): Promise<JobRun> {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
    fail(403, "Synthetic local jobs only");
  let busy = running.has(job);
  const acquiredLocal = !busy;
  if (acquiredLocal) running.add(job);
  let connection: Awaited<ReturnType<typeof pool.getConnection>> | undefined;
  let locked = false,
    lockResultKnown = false;
  const lockName = config.DB_NAME + "_local_" + job;
  try {
    if (config.ENABLE_DEMO_QUEUE && acquiredLocal) {
      connection = await pool.getConnection();
      const [l] = await rows<{ acquired: number | null }>(
        connection,
        "SELECT GET_LOCK(?,0) AS acquired",
        [lockName],
      );
      if (l?.acquired === null || l?.acquired === undefined)
        fail(503, "Local job lock unavailable");
      locked = Number(l.acquired) === 1;
      lockResultKnown = true;
      busy = !locked;
    }
    const started = await transaction(async (tx) => {
      if (
        trigger === "MANUAL" &&
        (actorId === undefined ||
          !(
            await rows(
              tx,
              "SELECT id FROM users WHERE id=? AND role='super_admin' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
              [actorId],
            )
          ).length)
      )
        fail(403, "Active synthetic administrator required");
      const enabled = await localJobAllowed(tx, job);
      const block = busy || !enabled;
      const r = block
        ? await execute(
            tx,
            "INSERT INTO demo_local_job_runs(job,trigger_kind,status,finished_at,processed_count,created_count,published_count,cancelled_count) VALUES(?,?,'BLOCKED',UTC_TIMESTAMP(),0,0,0,0)",
            [job, trigger],
          )
        : await execute(
            tx,
            "INSERT INTO demo_local_job_runs(job,trigger_kind,status) VALUES(?,?,'RUNNING')",
            [job, trigger],
          );
      if (trigger === "MANUAL")
        await execute(
          tx,
          "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'run','demo_local_job',?)",
          [actorId, r.insertId],
        );
      if (block) await prune(tx);
      return runRow(tx, r.insertId);
    });
    if (started.status === "BLOCKED") return started;
    let result: CountResult | null = null;
    try {
      const value = await work();
      if (
        Object.values(value).some(
          (v) => !Number.isSafeInteger(v) || v < 0 || v > 10000,
        )
      )
        throw Error("Local count outside bounds");
      result = value;
    } catch {
      /* A failed job might have committed a subset; never invent zero counts. */
    }
    return transaction(async (tx) => {
      if (result) {
        await execute(
          tx,
          "UPDATE demo_local_job_runs SET status='SUCCEEDED',finished_at=UTC_TIMESTAMP(),processed_count=?,created_count=?,published_count=?,cancelled_count=? WHERE id=? AND status='RUNNING'",
          [
            result.processedCount,
            result.createdCount,
            result.publishedCount,
            result.cancelledCount,
            started.id,
          ],
        );
      } else
        await execute(
          tx,
          "UPDATE demo_local_job_runs SET status='FAILED',finished_at=UTC_TIMESTAMP() WHERE id=? AND status='RUNNING'",
          [started.id],
        );
      const done = await runRow(tx, started.id);
      await prune(tx);
      return done;
    });
  } finally {
    if (connection) {
      try {
        if (!lockResultKnown) connection.destroy();
        else if (locked) {
          const [r] = await rows<{ released: number | null }>(
            connection,
            "SELECT RELEASE_LOCK(?) AS released",
            [lockName],
          );
          if (Number(r?.released) === 1) connection.release();
          else connection.destroy();
        } else connection.release();
      } catch {
        connection.destroy();
      }
    }
    if (acquiredLocal) running.delete(job);
  }
}
export const noEffects = () => ({ ...zeros });
