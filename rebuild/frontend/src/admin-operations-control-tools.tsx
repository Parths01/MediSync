import React, { useCallback, useEffect, useRef, useState } from "react";
import "./admin-operations-control-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Controls = {
  revision: number;
  maintenancePaused: boolean;
  reminderChecksEnabled: boolean;
  articlePublicationEnabled: boolean;
  updatedAt: string | null;
};
type JobName = "reminder_delivery" | "article_publication" | "event_delivery";
type Job = { job: JobName; manualEnabled: boolean; automaticEnabled: boolean };
type Run = {
  id: number;
  job: JobName;
  trigger: "MANUAL" | "SCHEDULED";
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "BLOCKED";
  startedAt: string;
  finishedAt: string | null;
  processedCount: number | null;
  createdCount: number | null;
  publishedCount: number | null;
  cancelledCount: number | null;
};
type Data = {
  controls: Controls;
  jobs: Job[];
  recentRuns: Run[];
  imports: {
    receiptCount: number;
    mappingCount: number;
    latest: {
      datasetId: string;
      rowCount: number;
      mappedCount: number;
      createdAt: string;
    }[];
  };
  backup: {
    status: "NOT_RECORDED" | "VERIFIED_REHEARSAL";
    verifiedAt: string | null;
    tableCount: number | null;
    rowCount: number | null;
  };
};
const root = "/admin/operations-control";
const jobNames: Record<JobName, string> = {
  reminder_delivery: "Local reminder delivery checks",
  article_publication: "Local reviewed article publication",
  event_delivery: "Local fictional event delivery",
};
const time = (s: string) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const count = (v: number | null | undefined) =>
  v == null ? "Unavailable" : String(v);
function JobControl({
  job,
  busy,
  onRun,
}: {
  job: Job;
  busy: boolean;
  onRun: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <article className="oc-card" aria-label={"Demo maintenance job " + job.job}>
      <h4>{jobNames[job.job]}</h4>
      <p>
        Manual execution:{" "}
        {job.manualEnabled ? "Enabled" : "Blocked by local demo controls"}
      </p>
      <p>
        Scheduled execution configured:{" "}
        {job.automaticEnabled ? "Enabled" : "Disabled"} (not a worker-health
        check)
      </p>
      <form
        className="oc-form"
        aria-label={"Run " + jobNames[job.job]}
        onSubmit={(e) => {
          e.preventDefault();
          if (confirmed && job.manualEnabled) {
            setConfirmed(false);
            onRun();
          }
        }}
      >
        <label className="oc-check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            disabled={busy || !job.manualEnabled}
          />
          I confirm this local fictional job run only.
        </label>
        <button
          className="button primary"
          disabled={busy || !job.manualEnabled || !confirmed}
        >
          Run local demo job
        </button>
      </form>
    </article>
  );
}
export function AdminOperationsControlTools({ api }: { api: Api }) {
  const [data, setData] = useState<Data | null>(null),
    [draft, setDraft] = useState<Controls | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const seq = useRef(0);
  const load = useCallback(async () => {
    const attempt = ++seq.current;
    setLoading(true);
    setError("");
    setData(null);
    setDraft(null);
    try {
      const result = await api<Data>(root);
      if (seq.current === attempt) {
        setData(result);
        setDraft(result.controls);
      }
    } catch (e) {
      if (seq.current === attempt)
        setError(
          e instanceof Error
            ? e.message
            : "Unable to load synthetic operations control.",
        );
    } finally {
      if (seq.current === attempt) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(root + "/controls", "PATCH", {
        expectedRevision: draft.revision,
        maintenancePaused: draft.maintenancePaused,
        reminderChecksEnabled: draft.reminderChecksEnabled,
        articlePublicationEnabled: draft.articlePublicationEnabled,
      });
      await load();
      setSuccess("Local demo controls saved.");
    } catch (e) {
      setError(
        (e instanceof Error
          ? e.message
          : "Unable to save local demo controls.") +
          " Refresh the control revision before retrying if changes conflict.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function run(job: JobName) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await api<Run>(root + "/jobs/" + job + "/run", "POST", {
        confirmedLocalDemo: true,
      });
      await load();
      setSuccess("Local demo job run receipt: " + title(result.status) + ".");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to request local demo job; refresh receipt history.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel oc-panel" aria-labelledby="oc-title">
      <div className="oc-heading">
        <div>
          <span className="kicker">Synthetic operational controls</span>
          <h2 id="oc-title">Local demo operations control</h2>
        </div>
        <button
          className="button outline"
          disabled={busy || loading}
          onClick={() => void load()}
        >
          Refresh operations control
        </button>
      </div>
      <p>
        Controls apply only to bounded local demo jobs: opted-in reminder
        delivery checks, reviewed due help-article publication and opted-in
        local event delivery. They do not place the website into maintenance
        mode, change production service, send external messages, run live
        backups or affect real healthcare. Saved receipt counts represent only
        actual synthetic job results.
      </p>
      {error && (
        <p role="alert" className="oc-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="oc-success">
          {success}
        </p>
      )}
      {loading ? (
        <p role="status">Loading synthetic operations control…</p>
      ) : !data || !draft ? (
        <p>No operations control data available.</p>
      ) : (
        <>
          <section className="oc-section" aria-label="Local demo job controls">
            <h3>Saved local policy</h3>
            <p>
              Revision {data.controls.revision}
              {data.controls.updatedAt
                ? " · updated " + time(data.controls.updatedAt) + " IST"
                : " · default control state"}
            </p>
            <p>
              {data.controls.maintenancePaused
                ? "Local demo jobs are paused."
                : "Local maintenance pause is off."}
            </p>
            <form
              className="oc-form"
              aria-label="Edit local demo job controls"
              onSubmit={save}
            >
              <label className="oc-check">
                <input
                  type="checkbox"
                  checked={draft.maintenancePaused}
                  onChange={(e) =>
                    setDraft({ ...draft, maintenancePaused: e.target.checked })
                  }
                  disabled={busy}
                />
                Pause all local demo jobs (maintenance)
              </label>
              <label className="oc-check">
                <input
                  type="checkbox"
                  checked={draft.reminderChecksEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      reminderChecksEnabled: e.target.checked,
                    })
                  }
                  disabled={busy}
                />
                Enable local reminder checks
              </label>
              <label className="oc-check">
                <input
                  type="checkbox"
                  checked={draft.articlePublicationEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      articlePublicationEnabled: e.target.checked,
                    })
                  }
                  disabled={busy}
                />
                Enable local article publication
              </label>
              <button className="button primary" disabled={busy}>
                Save local demo controls
              </button>
            </form>
          </section>
          <section
            className="oc-section"
            aria-label="Bounded local job execution"
          >
            <h3>Run bounded local jobs</h3>
            <p>
              Only enabled jobs can be requested here. A run receipt records the
              actual outcome; a blocked or failed job is never reported as
              success.
            </p>
            <div className="oc-grid">
              {data.jobs.map((job) => (
                <JobControl
                  key={job.job}
                  job={job}
                  busy={busy}
                  onRun={() => void run(job.job)}
                />
              ))}
            </div>
          </section>
          <section
            className="oc-section"
            aria-label="Actual local job receipts"
          >
            <h3>Recorded job receipts</h3>
            {data.recentRuns.length ? (
              <div className="oc-grid">
                {data.recentRuns.map((r) => (
                  <article
                    key={r.id}
                    className="oc-card"
                    aria-label={"Local job receipt " + r.id}
                  >
                    <h4>{jobNames[r.job]}</h4>
                    <p>
                      {title(r.trigger)} · {title(r.status)}
                    </p>
                    <small>
                      Started {time(r.startedAt)} IST
                      {r.finishedAt
                        ? " · finished " + time(r.finishedAt) + " IST"
                        : ""}
                    </small>
                    <dl>
                      <dt>Processed</dt>
                      <dd>{count(r.processedCount)}</dd>
                      <dt>Created</dt>
                      <dd>{count(r.createdCount)}</dd>
                      <dt>Published</dt>
                      <dd>{count(r.publishedCount)}</dd>
                      <dt>Cancelled</dt>
                      <dd>{count(r.cancelledCount)}</dd>
                    </dl>
                  </article>
                ))}
              </div>
            ) : (
              <p>No actual local job receipts recorded yet.</p>
            )}
          </section>
          <section
            className="oc-section"
            aria-label="Actual synthetic import receipts"
          >
            <h3>Synthetic import receipt totals</h3>
            <dl className="oc-grid">
              <div>
                <dt>Import receipts</dt>
                <dd>{data.imports.receiptCount}</dd>
              </div>
              <div>
                <dt>Identity mappings (count only)</dt>
                <dd>{data.imports.mappingCount}</dd>
              </div>
            </dl>
            {data.imports.latest.length ? (
              <div className="oc-grid">
                {data.imports.latest.map((r) => (
                  <article
                    className="oc-card"
                    key={r.datasetId + ":" + r.createdAt}
                  >
                    <h4>{r.datasetId}</h4>
                    <p>
                      {r.rowCount} rows · {r.mappedCount} mapped
                    </p>
                    <small>{time(r.createdAt)} IST</small>
                  </article>
                ))}
              </div>
            ) : (
              <p>No synthetic import receipts recorded.</p>
            )}
          </section>
          <section
            className="oc-section"
            aria-label="Local backup rehearsal evidence"
          >
            <h3>Local backup rehearsal evidence</h3>
            <p>
              This is read-only recorded evidence of a verified local synthetic
              rehearsal. No website action is provided to create, restore,
              download or access a live backup.
            </p>
            {data.backup.status === "VERIFIED_REHEARSAL" ? (
              <div className="oc-card">
                <strong>Verified local rehearsal</strong>
                <p>
                  {data.backup.verifiedAt
                    ? time(data.backup.verifiedAt) + " IST"
                    : "Verification date unavailable"}
                </p>
                <dl>
                  <dt>Rehearsed table count</dt>
                  <dd>{count(data.backup.tableCount)}</dd>
                  <dt>Rehearsed row count</dt>
                  <dd>{count(data.backup.rowCount)}</dd>
                </dl>
              </div>
            ) : (
              <p>No verified local rehearsal receipt recorded.</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
