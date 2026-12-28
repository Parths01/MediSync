import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./patient-extended-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type DateRange = { from: string; to: string };
type Direction = "at_least" | "at_most" | "track_only";
const METRICS = {
  weight: ["Weight", "kg", 0.1, 1000],
  heart_rate: ["Heart rate", "bpm", 1, 350],
  blood_glucose: ["Blood glucose", "mg/dL", 1, 2000],
  temperature: ["Temperature", "°C", 20, 50],
  oxygen_saturation: ["Oxygen saturation", "%", 0, 100],
  sleep: ["Sleep", "h", 0, 24],
  water: ["Water", "mL", 0, 30000],
  steps: ["Steps", "steps", 0, 200000],
  systolic_bp: ["Systolic blood pressure", "mmHg", 1, 350],
  diastolic_bp: ["Diastolic blood pressure", "mmHg", 1, 300],
} as const;
type Metric = keyof typeof METRICS;
const metricKeys = Object.keys(METRICS) as Metric[];
const day = 86400000;
const dateIST = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * day).toISOString().slice(0, 10);
const timeIST = (time: string) =>
  new Date(time).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const errText = (error: unknown) =>
  error instanceof Error ? error.message : "Unable to complete this request.";
function datesValid(range: DateRange, maxDays: number) {
  const a = Date.parse(range.from + "T00:00:00+05:30");
  const b = Date.parse(range.to + "T00:00:00+05:30");
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    b >= a &&
    (b - a) / day + 1 <= maxDays &&
    range.to <= dateIST()
  );
}
function queryString(range: DateRange, metric?: Metric | "") {
  const params = new URLSearchParams({ from: range.from, to: range.to });
  if (metric) params.set("metric", metric);
  return "?" + params.toString();
}
function useResource<T>(api: Api, path: string, refreshKey: unknown = 0) {
  const sequence = useRef(0);
  const [state, setState] = useState<{
    path: string;
    data: T | null;
    loading: boolean;
    error: string;
  }>({
    path,
    data: null,
    loading: true,
    error: "",
  });
  const load = useCallback(async () => {
    const run = ++sequence.current;
    setState({ path, data: null, loading: true, error: "" });
    try {
      const data = await api<T>(path);
      if (run === sequence.current)
        setState({ path, data, loading: false, error: "" });
    } catch (error) {
      if (run === sequence.current)
        setState({ path, data: null, loading: false, error: errText(error) });
    }
  }, [api, path]);
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
    };
  }, [load, refreshKey]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, loading: true, error: "" }),
    reload: load,
  };
}
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
      {error && (
        <p className="extended-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="extended-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p className="extended-empty" role="status">
      {label}
    </p>
  );
}
function MetricOptions({ all = false }: { all?: boolean }) {
  return (
    <>
      {all && <option value="">All measurements</option>}
      {metricKeys.map((metric) => (
        <option key={metric} value={metric}>
          {METRICS[metric][0]} ({METRICS[metric][1]})
        </option>
      ))}
    </>
  );
}
type GoalInput = {
  metric: Metric;
  target: number;
  unit: string;
  direction: Direction;
  startDate: string;
  endDate: string;
};
type Goal = GoalInput & {
  id: number | string;
  status: "ACTIVE" | "ARCHIVED";
  latestValue: number | null;
  latestMeasuredAt: string | null;
  targetMet: boolean | null;
};
type GoalDraft = Omit<GoalInput, "target" | "unit"> & { target: string };
const defaultGoal = (): GoalDraft => ({
  metric: "weight",
  direction: "track_only",
  target: "",
  startDate: dateIST(),
  endDate: dateIST(30),
});
const dirLabel: Record<Direction, string> = {
  at_least: "At least",
  at_most: "At most",
  track_only: "Track only",
};
type Measurement = {
  id: number | string;
  metric: Metric;
  value: number;
  unit: string;
  measuredAt: string;
};
type Report = {
  from: string;
  to: string;
  metric: Metric | null;
  timezone: "Asia/Kolkata";
  source: "patient_entered";
  measurements: Measurement[];
};
function Goals({ api, refreshKey }: { api: Api; refreshKey?: unknown }) {
  const goals = useResource<Goal[]>(api, "/health-tracking/goals", refreshKey);
  const [draft, setDraft] = useState<GoalDraft>(defaultGoal);
  const [edit, setEdit] = useState<Goal["id"] | null>(null);
  const [archive, setArchive] = useState<Goal["id"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const unit = METRICS[draft.metric][1];
  const reset = () => {
    setDraft(defaultGoal());
    setEdit(null);
    setArchive(null);
  };
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    const t = Number(draft.target),
      start = Date.parse(draft.startDate + "T00:00:00+05:30"),
      end = Date.parse(draft.endDate + "T00:00:00+05:30");
    if (
      !draft.target.trim() ||
      !Number.isFinite(t) ||
      t < METRICS[draft.metric][2] ||
      t > METRICS[draft.metric][3]
    ) {
      setError("Enter a numeric self-selected target in the listed unit.");
      return;
    }
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end < start ||
      (end - start) / day + 1 > 366
    ) {
      setError("Choose a date range of 1 to 366 calendar days.");
      return;
    }
    const body: GoalInput = { ...draft, target: t, unit };
    setBusy(true);
    try {
      if (edit !== null)
        await api("/health-tracking/goals/" + edit, "PATCH", {
          action: "edit",
          ...body,
        });
      else await api("/health-tracking/goals", "POST", body);
      setSuccess(
        edit === null
          ? "Self-entered tracking goal saved."
          : "Self-entered tracking goal updated.",
      );
      reset();
      await goals.reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function archiveGoal(goal: Goal) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/health-tracking/goals/" + goal.id, "PATCH", {
        action: "archive",
      });
      setSuccess("Goal archived.");
      if (edit === goal.id) reset();
      else setArchive(null);
      await goals.reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="panel extended-panel"
      aria-labelledby="patient-goals-title"
    >
      <div className="extended-heading">
        <div>
          <span className="kicker">Your own tracking preferences</span>
          <h2 id="patient-goals-title">Health tracking goals</h2>
        </div>
        <button
          className="button outline"
          onClick={() => void goals.reload()}
          disabled={busy || goals.loading}
        >
          Refresh goals
        </button>
      </div>
      <p>
        Set a personal target to compare your own synthetic, patient-entered
        measurements over time. MediSync does not suggest targets, healthy
        ranges, or clinical advice.
      </p>
      <Feedback error={error} success={success} />
      <div className="extended-two">
        <form
          className="form extended-form"
          onSubmit={save}
          aria-label={
            edit === null ? "Add tracking goal" : "Edit tracking goal"
          }
        >
          <h3>
            {edit === null
              ? "Add a self-selected goal"
              : "Edit self-selected goal"}
          </h3>
          <label>
            Goal measurement
            <select
              value={draft.metric}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  metric: e.target.value as Metric,
                  target: "",
                })
              }
            >
              <MetricOptions />
            </select>
          </label>
          <label>
            Personal target ({unit})
            <input
              aria-label="Personal target"
              required
              type="number"
              step="any"
              value={draft.target}
              onChange={(e) => setDraft({ ...draft, target: e.target.value })}
            />
            <small>Enter your own number; no target is recommended.</small>
          </label>
          <label>
            Comparison direction
            <select
              value={draft.direction}
              onChange={(e) =>
                setDraft({ ...draft, direction: e.target.value as Direction })
              }
            >
              {Object.entries(dirLabel).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="extended-two">
            <label>
              Goal start date
              <input
                type="date"
                required
                value={draft.startDate}
                onChange={(e) =>
                  setDraft({ ...draft, startDate: e.target.value })
                }
              />
            </label>
            <label>
              Goal end date
              <input
                type="date"
                required
                min={draft.startDate}
                value={draft.endDate}
                onChange={(e) =>
                  setDraft({ ...draft, endDate: e.target.value })
                }
              />
            </label>
          </div>
          <div className="row-actions">
            <button className="button primary" disabled={busy}>
              {busy
                ? "Saving…"
                : edit === null
                  ? "Save tracking goal"
                  : "Update tracking goal"}
            </button>
            {edit !== null && (
              <button
                type="button"
                className="button outline"
                onClick={() => {
                  reset();
                  setError("");
                }}
                disabled={busy}
              >
                Cancel editing
              </button>
            )}
          </div>
        </form>
        <div className="extended-list">
          <h3>Saved tracking goals</h3>
          <Feedback error={goals.error} />
          {goals.loading && <Loading label="Loading your goals…" />}
          {!goals.loading && goals.error && (
            <button
              className="button outline"
              onClick={() => void goals.reload()}
            >
              Retry goals
            </button>
          )}
          {!goals.loading && !goals.error && !goals.data?.length && (
            <p className="extended-empty">
              No goals yet. Save a personal tracking goal to get started.
            </p>
          )}
          {goals.data?.map((goal) => (
            <article
              className="extended-record"
              key={goal.id}
              aria-label={METRICS[goal.metric][0] + " tracking goal"}
            >
              <div className="extended-heading">
                <strong>{METRICS[goal.metric][0]}</strong>
                <span className="badge">
                  {goal.status === "ACTIVE" ? "Active" : "Archived"}
                </span>
              </div>
              <p>
                {dirLabel[goal.direction]} · {goal.target} {goal.unit}
              </p>
              <small>
                {goal.startDate} – {goal.endDate} (IST dates)
              </small>
              <div className="extended-datum">
                {goal.latestValue === null || !goal.latestMeasuredAt ? (
                  <small>
                    No patient-entered measurement in this date range.
                  </small>
                ) : (
                  <>
                    <strong>
                      Latest recorded: {goal.latestValue} {goal.unit}
                    </strong>
                    <small>{timeIST(goal.latestMeasuredAt)} IST</small>
                    {goal.targetMet !== null && (
                      <small>
                        {goal.targetMet
                          ? "Recorded value meets your selected comparison."
                          : "Recorded value does not meet your selected comparison."}{" "}
                        This is numerical only, not medical guidance.
                      </small>
                    )}
                  </>
                )}
              </div>
              {goal.status === "ACTIVE" &&
                (archive === goal.id ? (
                  <div>
                    <p>Archive this goal? It will become read-only.</p>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="button outline"
                        onClick={() => setArchive(null)}
                        disabled={busy}
                      >
                        Keep goal
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        disabled={busy}
                        onClick={() => void archiveGoal(goal)}
                      >
                        Confirm archive goal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="row-actions">
                    <button
                      type="button"
                      className="button outline"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setSuccess("");
                        setArchive(null);
                        setEdit(goal.id);
                        setDraft({
                          metric: goal.metric,
                          target: String(goal.target),
                          direction: goal.direction,
                          startDate: goal.startDate,
                          endDate: goal.endDate,
                        });
                      }}
                    >
                      Edit goal
                    </button>
                    <button
                      type="button"
                      className="button outline"
                      disabled={busy}
                      onClick={() => setArchive(goal.id)}
                    >
                      Archive goal
                    </button>
                  </div>
                ))}
            </article>
          ))}
        </div>
      </div>
      <small>
        All tracking goals and measured values above belong to this synthetic
        demo patient.
      </small>
    </section>
  );
}
function ReportTools({
  api,
  download,
  refreshKey,
}: {
  api: Api;
  download: (path: string, format: "csv" | "pdf") => Promise<void>;
  refreshKey?: unknown;
}) {
  const [draft, setDraft] = useState<DateRange & { metric: Metric | "" }>({
    from: dateIST(-6),
    to: dateIST(),
    metric: "",
  });
  const [query, setQuery] = useState(() =>
    queryString({ from: dateIST(-6), to: dateIST() }),
  );
  const list = useResource<Report>(
    api,
    "/health-tracking/report" + query,
    refreshKey,
  );
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!datesValid(draft, 366)) {
      setError("Choose 1–366 days ending no later than today in IST.");
      return;
    }
    const next = queryString(draft, draft.metric);
    if (query === next) void list.reload();
    else setQuery(next);
  }
  async function exportReport(format: "csv" | "pdf") {
    setError("");
    setSuccess("");
    setDownloading(format);
    try {
      await download("/health-tracking/export." + format + query, format);
      setSuccess(format.toUpperCase() + " download started.");
    } catch (e) {
      setError(errText(e));
    } finally {
      setDownloading(null);
    }
  }
  return (
    <section
      className="panel extended-panel"
      aria-labelledby="patient-report-title"
    >
      <div className="extended-heading">
        <div>
          <span className="kicker">Your entered values</span>
          <h2 id="patient-report-title">Measurement report & exports</h2>
        </div>
      </div>
      <p>
        View or export actual patient-entered demo readings in an inclusive date
        range (India Standard Time). Limited to 366 days and 1,000 measurements;
        not a clinical report.
      </p>
      <form
        className="form extended-filters"
        aria-label="Measurement report filters"
        onSubmit={change}
      >
        <label>
          Report from
          <input
            type="date"
            required
            max={dateIST()}
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label>
          Report to
          <input
            type="date"
            required
            min={draft.from}
            max={dateIST()}
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <label>
          Report measurement
          <select
            value={draft.metric}
            onChange={(e) =>
              setDraft({ ...draft, metric: e.target.value as Metric | "" })
            }
          >
            <MetricOptions all />
          </select>
        </label>
        <button
          className="button primary"
          disabled={list.loading || downloading !== null}
        >
          View measurement report
        </button>
      </form>
      <Feedback error={error || list.error} success={success} />
      {list.loading && <Loading label="Loading measurement report…" />}
      {!list.loading && list.error && (
        <button className="button outline" onClick={() => void list.reload()}>
          Retry measurement report
        </button>
      )}
      {list.data && (
        <>
          <div className="extended-heading">
            <small>
              Showing {list.data.measurements.length} patient-entered
              measurement(s) · {list.data.from} to {list.data.to} IST ·{" "}
              {list.data.metric
                ? METRICS[list.data.metric][0]
                : "All measurements"}
            </small>
            <div className="row-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => void exportReport("csv")}
                disabled={downloading !== null}
              >
                {downloading === "csv" ? "Downloading…" : "Download CSV"}
              </button>
              <button
                type="button"
                className="button outline"
                onClick={() => void exportReport("pdf")}
                disabled={downloading !== null}
              >
                {downloading === "pdf" ? "Downloading…" : "Download PDF"}
              </button>
            </div>
          </div>
          {list.data.measurements.length === 0 ? (
            <p className="extended-empty">
              No patient-entered measurements in these dates. Choose another
              date range or record a synthetic measurement.
            </p>
          ) : (
            <div
              className="table-scroll extended-table"
              role="region"
              aria-label="Measurement report results"
              tabIndex={0}
            >
              <table className="trend-table">
                <caption>
                  Actual patient-entered measurements (IST display)
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Measured at (IST)</th>
                    <th scope="col">Measurement</th>
                    <th scope="col">Value</th>
                    <th scope="col">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.measurements.map((m) => (
                    <tr key={m.id}>
                      <td>{timeIST(m.measuredAt)}</td>
                      <th scope="row">{METRICS[m.metric][0]}</th>
                      <td>{m.value}</td>
                      <td>{m.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <small>
            Downloads reflect the displayed filters; exported timestamps are
            UTC. Store privately.
          </small>
        </>
      )}
    </section>
  );
}
export function HealthExtendedTools({
  api,
  download,
  refreshKey,
}: {
  api: Api;
  download: (path: string, format: "csv" | "pdf") => Promise<void>;
  refreshKey?: unknown;
}) {
  return (
    <div className="patient-extended">
      <Goals api={api} refreshKey={refreshKey} />
      <ReportTools api={api} download={download} refreshKey={refreshKey} />
    </div>
  );
}
type OccurrenceStatus =
  "TAKEN" | "SKIPPED" | "MISSED" | "DUE" | "UPCOMING" | "SNOOZED";
type Occurrence = {
  reminderId: number | string;
  medicineName: string;
  date: string;
  reminderTime: string;
  status: OccurrenceStatus;
  snoozedUntil: string | null;
};
type Reminder = {
  id: number | string;
  medicineName: string;
  reminderTime: string;
  startDate: string;
  endDate: string | null;
  enabled: boolean;
  refillDueDate: string | null;
};
type Adherence = {
  from: string;
  to: string;
  timezone: "Asia/Kolkata";
  summary: Record<OccurrenceStatus | "scheduled", number>;
  occurrences: Occurrence[];
  reminders: Reminder[];
  notice: string;
};
const statusLabels: Record<OccurrenceStatus | "scheduled", string> = {
  scheduled: "Scheduled",
  TAKEN: "Taken",
  SKIPPED: "Skipped",
  MISSED: "Missed (not logged)",
  DUE: "Due",
  UPCOMING: "Upcoming",
  SNOOZED: "Snoozed",
};
const statuses = Object.keys(statusLabels) as (
  OccurrenceStatus | "scheduled"
)[];
function SnoozeControl({
  occurrence,
  busy,
  action,
}: {
  occurrence: Occurrence;
  busy: boolean;
  action: (mins: number) => void;
}) {
  const [minutes, setMinutes] = useState(5);
  const permitted =
    occurrence.status === "DUE" && occurrence.date === dateIST();
  const timeFits =
    new Date(Date.now() + 19800000 + minutes * 60000)
      .toISOString()
      .slice(0, 10) === occurrence.date;
  return permitted ? (
    <div className="extended-snooze">
      <label>
        Snooze for
        <select
          aria-label={"Snooze duration for " + occurrence.medicineName}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
        >
          {[5, 10, 15, 30, 60].map((m) => (
            <option value={m} key={m}>
              {m} minutes
            </option>
          ))}
        </select>
      </label>
      <button
        className="button outline"
        type="button"
        disabled={busy || !timeFits}
        onClick={() => action(minutes)}
      >
        Snooze
      </button>
      {!timeFits && (
        <small>Choose a duration that stays within today in IST.</small>
      )}
    </div>
  ) : null;
}
export function ReminderExtendedTools({
  api,
  refreshKey,
  onChanged,
}: {
  api: Api;
  refreshKey: unknown;
  onChanged?: () => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<DateRange>({
    from: dateIST(-6),
    to: dateIST(),
  });
  const [query, setQuery] = useState(() =>
    queryString({ from: dateIST(-6), to: dateIST() }),
  );
  const list = useResource<Adherence>(
    api,
    "/reminders/adherence" + query,
    refreshKey,
  );
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refillSelection, setRefillSelection] = useState("");
  const [refillDate, setRefillDate] = useState("");
  const [statusFilter, setStatusFilter] = useState<OccurrenceStatus | "">("");
  const selected = list.data?.reminders.find(
    (x) => String(x.id) === refillSelection,
  );
  async function update(
    path: string,
    method: string,
    data: unknown,
    done: string,
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(done);
      await list.reload();
      try {
        await onChanged?.();
      } catch {
        setError("Saved, but the main reminders list could not refresh.");
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setPage(0);
    if (!datesValid(draft, 31)) {
      setError("Choose 1–31 IST calendar days ending no later than today.");
      return;
    }
    const next = queryString(draft);
    if (next === query) void list.reload();
    else setQuery(next);
  }
  const rows =
    list.data?.occurrences.filter(
      (x) => !statusFilter || x.status === statusFilter,
    ) || [];
  const pages = Math.ceil(rows.length / 50),
    safePage = Math.min(page, Math.max(0, pages - 1));
  return (
    <div className="patient-extended">
      <section
        className="panel extended-panel"
        aria-labelledby="adherence-title"
      >
        <div className="extended-heading">
          <div>
            <span className="kicker">Schedule and your logs</span>
            <h2 id="adherence-title">Reminder adherence</h2>
          </div>
          <button
            className="button outline"
            type="button"
            disabled={busy || list.loading}
            onClick={() => void list.reload()}
          >
            Refresh adherence
          </button>
        </div>
        <p>
          Review your synthetic demo schedule and existing logs. A missed entry
          means not logged, not proof a dose was missed. Snooze changes only the
          in-app reminder status; no external notifications or medical advice.
        </p>
        <form
          className="form extended-filters"
          onSubmit={change}
          aria-label="Adherence filters"
        >
          <label>
            Adherence from
            <input
              type="date"
              required
              max={dateIST()}
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label>
            Adherence to
            <input
              type="date"
              required
              min={draft.from}
              max={dateIST()}
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
          <button className="button primary" disabled={busy || list.loading}>
            View adherence
          </button>
        </form>
        <Feedback error={error || list.error} success={success} />
        {list.loading && <Loading label="Loading reminder history…" />}
        {!list.loading && list.error && (
          <button className="button outline" onClick={() => void list.reload()}>
            Retry adherence
          </button>
        )}
        {list.data && (
          <>
            <small>
              Showing {list.data.from} to {list.data.to} (IST dates).
            </small>
            <div
              className="extended-stats"
              aria-label="Adherence status totals"
            >
              {statuses.map((status) => (
                <div key={status}>
                  <strong>{list.data!.summary[status]}</strong>
                  <span>{statusLabels[status]}</span>
                </div>
              ))}
            </div>
            <label className="extended-status-filter">
              Filter occurrences
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as OccurrenceStatus | "");
                  setPage(0);
                }}
              >
                <option value="">All occurrence statuses</option>
                {statuses
                  .filter((s) => s !== "scheduled")
                  .map((s) => (
                    <option value={s} key={s}>
                      {statusLabels[s]}
                    </option>
                  ))}
              </select>
            </label>
            {!rows.length ? (
              <p className="extended-empty">
                No reminder occurrences match these filters.
              </p>
            ) : (
              <div
                className="table-scroll extended-table"
                tabIndex={0}
                role="region"
                aria-label="Reminder occurrence history"
              >
                <table className="trend-table">
                  <caption>
                    Current schedule and patient-entered logs (IST)
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Reminder</th>
                      <th scope="col">Scheduled</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .slice(safePage * 50, safePage * 50 + 50)
                      .map((row) => {
                        const today = row.date === dateIST(),
                          canLog =
                            today &&
                            (row.status === "DUE" || row.status === "SNOOZED");
                        return (
                          <tr key={row.reminderId + ":" + row.date}>
                            <th scope="row">{row.medicineName}</th>
                            <td>
                              {row.date}
                              <br />
                              {row.reminderTime} IST
                            </td>
                            <td>
                              <span className="badge">
                                {statusLabels[row.status]}
                              </span>
                              {row.snoozedUntil && (
                                <small className="extended-snooze-time">
                                  Until {timeIST(row.snoozedUntil)} IST
                                </small>
                              )}
                            </td>
                            <td>
                              {canLog ? (
                                <>
                                  <SnoozeControl
                                    occurrence={row}
                                    busy={busy}
                                    action={(mins) =>
                                      void update(
                                        "/reminders/" +
                                          row.reminderId +
                                          "/snooze",
                                        "POST",
                                        {
                                          date: row.date,
                                          timespanMinutes: mins,
                                        },
                                        "In-app snooze saved; no external alert.",
                                      )
                                    }
                                  />
                                  <div className="row-actions">
                                    <button
                                      type="button"
                                      className="button outline"
                                      disabled={busy}
                                      onClick={() =>
                                        void update(
                                          "/reminders/" +
                                            row.reminderId +
                                            "/log",
                                          "POST",
                                          { date: row.date, status: "taken" },
                                          "Logged as taken.",
                                        )
                                      }
                                    >
                                      Log taken
                                    </button>
                                    <button
                                      type="button"
                                      className="button outline"
                                      disabled={busy}
                                      onClick={() =>
                                        void update(
                                          "/reminders/" +
                                            row.reminderId +
                                            "/log",
                                          "POST",
                                          { date: row.date, status: "skipped" },
                                          "Logged as skipped.",
                                        )
                                      }
                                    >
                                      Log skipped
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <small>No action for this occurrence.</small>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <div className="extended-heading">
                <small>
                  Page {safePage + 1} of {pages}
                </small>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button outline"
                    disabled={safePage === 0}
                    onClick={() => setPage(safePage - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="button outline"
                    disabled={safePage + 1 === pages}
                    onClick={() => setPage(safePage + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            <small>{list.data.notice}</small>
            <div className="extended-refill">
              <h3>Self-entered refill dates</h3>
              <p>
                Track a date you chose. This will not place an order, prescribe
                medicine, or send a notification.
              </p>
              {list.data.reminders.length ? (
                <>
                  <div className="extended-list">
                    {list.data.reminders.map((r) => (
                      <article
                        key={r.id}
                        className="extended-record extended-heading"
                        aria-label={
                          "Refill tracking for " +
                          r.medicineName +
                          " at " +
                          r.reminderTime +
                          " IST"
                        }
                      >
                        <div>
                          <strong>
                            {r.medicineName} · {r.reminderTime} IST
                          </strong>
                          <small className="extended-snooze-time">
                            {r.refillDueDate
                              ? "Refill tracking date: " + r.refillDueDate
                              : "No refill tracking date"}
                          </small>
                        </div>
                      </article>
                    ))}
                  </div>
                  <form
                    className="form extended-filters"
                    aria-label="Manage refill tracking"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (selected && refillDate)
                        void update(
                          "/reminders/" + selected.id + "/refill",
                          "PATCH",
                          { refillDueDate: refillDate },
                          "Refill tracking date saved; no order placed.",
                        );
                    }}
                  >
                    <label>
                      Reminder for refill tracking
                      <select
                        required
                        value={refillSelection}
                        onChange={(e) => {
                          setRefillSelection(e.target.value);
                          setRefillDate(
                            list.data?.reminders.find(
                              (r) => String(r.id) === e.target.value,
                            )?.refillDueDate || "",
                          );
                        }}
                      >
                        <option value="">Choose a reminder</option>
                        {list.data.reminders.map((r) => (
                          <option key={r.id} value={String(r.id)}>
                            {r.medicineName} — {r.reminderTime} IST (#{r.id})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Refill tracking date
                      <input
                        type="date"
                        required
                        value={refillDate}
                        onChange={(e) => setRefillDate(e.target.value)}
                      />
                    </label>
                    <div className="row-actions">
                      <button
                        className="button primary"
                        disabled={!selected || !refillDate || busy}
                      >
                        Save refill date
                      </button>
                      <button
                        type="button"
                        className="button outline"
                        disabled={!selected?.refillDueDate || busy}
                        onClick={() => {
                          if (selected) {
                            setRefillDate("");
                            void update(
                              "/reminders/" + selected.id + "/refill",
                              "PATCH",
                              { refillDueDate: null },
                              "Refill tracking date cleared.",
                            );
                          }
                        }}
                      >
                        Clear refill date
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <p className="extended-empty">
                  No reminders yet. Create a reminder before recording a refill
                  tracking date.
                </p>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
