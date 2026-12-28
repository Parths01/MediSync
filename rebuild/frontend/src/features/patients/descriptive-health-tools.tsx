import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./descriptive-health-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Metric = {
  metric: string;
  unit: string;
  label: string;
  source: "patient_entered" | "local_synthetic_records";
  extra: boolean;
  private: boolean;
};
type Options = { metrics: Metric[]; cycleEnabled: boolean };
type Point = { date: string; value: number; count: number };
type Series = {
  metric: string;
  unit: string;
  source: Metric["source"];
  from: string;
  to: string;
  comparisonFrom: string;
  comparisonTo: string;
  points: Point[];
  previousPoints: Point[];
  currentAverage: number | null;
  previousAverage: number | null;
  change: number | null;
  notice: string;
};
type Range = "day" | "week" | "month" | "year" | "custom";
type Mode = "line" | "bar" | "area";
type Goal = {
  id: number;
  metric: string;
  unit: string;
  target: number;
  direction: "at_least" | "at_most";
  startDate: string;
  endDate: string;
  status: "ACTIVE" | "ARCHIVED";
  latestValue: number | null;
  reached: boolean | null;
};
type Rem = {
  id: number;
  metric: string;
  reminderTime: string;
  startDate: string;
  endDate: string;
  enabled: boolean;
  todayStatus: "UPCOMING" | "DUE" | "NOTIFIED" | "MARKED" | "DISABLED";
};
const prefix = "/demo-descriptive-health";
const date = (n = 0) =>
  new Date(Date.now() + (n * 1440 + 330) * 60000).toISOString().slice(0, 10);
const time = () =>
  new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16);
const stamp = (local: string) =>
  local + (local.length === 16 ? ":00" : "") + "+05:30";
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Training records unavailable.";
const human = (s: string) => s.toLowerCase().replaceAll("_", " ");
const value = (v: number | null, unit: string) =>
  v === null ? "No observations" : String(v) + " " + unit;
function useQuery<T>(api: Api, path: string | null, refreshKey?: number) {
  const seq = useRef(0),
    [state, setState] = useState<{
      path: string | null;
      data: T | null;
      loading: boolean;
      error: string;
    }>({ path: null, data: null, loading: false, error: "" });
  const reload = useCallback(async () => {
    const n = ++seq.current;
    if (!path) {
      setState({ path, data: null, loading: false, error: "" });
      return;
    }
    setState({ path, data: null, loading: true, error: "" });
    try {
      const data = await api<T>(path);
      if (n === seq.current)
        setState({ path, data, loading: false, error: "" });
    } catch (e) {
      if (n === seq.current)
        setState({ path, data: null, loading: false, error: err(e) });
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload, refreshKey]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, error: "", loading: Boolean(path) }),
    reload,
  };
}
function MetricSelect({
  metrics,
  label,
  selected,
  onChange,
  disabled,
}: {
  metrics: Metric[];
  label: string;
  selected: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        required
        disabled={disabled}
        value={selected}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose fictional metric</option>
        {metrics.map((m) => (
          <option key={m.metric} value={m.metric}>
            {m.label} ({m.unit})
          </option>
        ))}
      </select>
    </label>
  );
}
function Feedback({
  loading,
  error,
  success,
}: {
  loading: boolean;
  error?: string;
  success?: string;
}) {
  return (
    <>
      {loading && <p role="status">Loading descriptive training data…</p>}
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
    </>
  );
}
function Chart({
  points,
  from,
  to,
  mode,
  unit,
  top,
  label,
}: {
  points: Point[];
  from: string;
  to: string;
  mode: Mode;
  unit: string;
  top: number;
  label: string;
}) {
  const w = 600,
    h = 215,
    left = 47,
    right = 16,
    baseline = 172,
    plot = baseline - 18,
    day = 86400000,
    start = Date.parse(from),
    days = Math.max(1, Math.round((Date.parse(to) - start) / day) + 1);
  const dx = (w - left - right) / days,
    x = (d: string) =>
      left + (Math.round((Date.parse(d) - start) / day) + 0.5) * dx,
    y = (v: number) => baseline - (v / top) * plot;
  const sorted = points.slice().sort((a, b) => a.date.localeCompare(b.date));
  const groups: Point[][] = [];
  for (const p of sorted) {
    const last = groups.at(-1);
    if (last && Date.parse(p.date) - Date.parse(last.at(-1)!.date) === day)
      last.push(p);
    else groups.push([p]);
  }
  if (!points.length)
    return (
      <p className="health-no-observations">
        {label}: no observations for this period.
      </p>
    );
  return (
    <figure className="descriptive-chart">
      <figcaption>
        {label} · {mode} chart · {unit}
      </figcaption>
      <svg
        role="img"
        aria-label={
          label +
          " " +
          mode +
          " chart of recorded fictional values. Exact values in the table."
        }
        viewBox={`0 0 ${w} ${h}`}
      >
        <path
          d={`M${left} 18 V${baseline} H${w - right}`}
          fill="none"
          stroke="currentColor"
          opacity=".7"
        />
        {[0, 0.5, 1].map((n) => (
          <g key={n}>
            <text
              x={left - 6}
              y={y(top * n) + 4}
              textAnchor="end"
              fontSize="11"
              fill="currentColor"
            >
              {Number((top * n).toFixed(2))}
            </text>
            <path
              d={`M${left} ${y(top * n)} H${w - right}`}
              stroke="currentColor"
              opacity=".17"
            />
          </g>
        ))}
        {mode === "bar"
          ? sorted.map((p) => (
              <rect
                key={p.date}
                x={x(p.date) - Math.min(14, dx * 0.7) / 2}
                y={y(p.value)}
                width={Math.min(14, dx * 0.7)}
                height={Math.max(0, baseline - y(p.value))}
                fill="var(--descriptive-chart-accent,#0f766e)"
              />
            ))
          : groups.map((g, i) => {
              const d = g
                .map((p, j) => (j ? "L" : "M") + x(p.date) + " " + y(p.value))
                .join(" ");
              return (
                <g key={i}>
                  {mode === "area" && g.length > 1 && (
                    <path
                      d={
                        d +
                        " L" +
                        x(g.at(-1)!.date) +
                        " " +
                        baseline +
                        " L" +
                        x(g[0].date) +
                        " " +
                        baseline +
                        " Z"
                      }
                      fill="var(--descriptive-chart-accent,#0f766e)"
                      opacity=".18"
                    />
                  )}
                  {g.length > 1 && (
                    <path
                      d={d}
                      stroke="var(--descriptive-chart-accent,#0f766e)"
                      strokeWidth="2.5"
                      fill="none"
                    />
                  )}
                </g>
              );
            })}
        {sorted.map((p) => (
          <circle
            key={p.date}
            cx={x(p.date)}
            cy={y(p.value)}
            r="3"
            fill="var(--descriptive-chart-accent,#0f766e)"
          >
            <title>
              {p.date}: {p.value} {unit}, {p.count} observation(s)
            </title>
          </circle>
        ))}
        <text x={left} y="196" fontSize="11" fill="currentColor">
          {from}
        </text>
        <text
          x={w - right}
          y="196"
          textAnchor="end"
          fontSize="11"
          fill="currentColor"
        >
          {to}
        </text>
      </svg>
    </figure>
  );
}
function SeriesView({ series, mode }: { series: Series; mode: Mode }) {
  const base = Math.max(
      1,
      ...series.points.map((p) => p.value),
      ...series.previousPoints.map((p) => p.value),
    ),
    isTotal = series.metric === "vaccination_history",
    stat = isTotal ? "period total" : "recorded average";
  return (
    <section
      className="descriptive-comparison"
      aria-label="Descriptive period comparison"
    >
      <p>
        Source: {human(series.source)} · {series.unit}. Missing dates are not
        zero and gaps are not connected.
      </p>
      <dl className="descriptive-stat">
        <div>
          <dt>
            Current {stat} ({series.from}–{series.to})
          </dt>
          <dd>{value(series.currentAverage, series.unit)}</dd>
        </div>
        <div>
          <dt>
            Previous {stat} ({series.comparisonFrom}–{series.comparisonTo})
          </dt>
          <dd>{value(series.previousAverage, series.unit)}</dd>
        </div>
        <div>
          <dt>Recorded difference</dt>
          <dd>{value(series.change, series.unit)}</dd>
        </div>
      </dl>
      <div className="descriptive-chart-grid">
        <Chart
          points={series.points}
          from={series.from}
          to={series.to}
          mode={mode}
          unit={series.unit}
          top={base}
          label="Current period"
        />
        <Chart
          points={series.previousPoints}
          from={series.comparisonFrom}
          to={series.comparisonTo}
          mode={mode}
          unit={series.unit}
          top={base}
          label="Previous period"
        />
      </div>
      <p>{series.notice}</p>
      <div className="descriptive-table-wrap">
        <table>
          <caption>Recorded daily data for both periods</caption>
          <thead>
            <tr>
              <th scope="col">Period</th>
              <th scope="col">IST date</th>
              <th scope="col">Recorded value ({series.unit})</th>
              <th scope="col">Observation count</th>
            </tr>
          </thead>
          <tbody>
            {[
              ...series.points.map((p) => ({ ...p, period: "Current" })),
              ...series.previousPoints.map((p) => ({
                ...p,
                period: "Previous",
              })),
            ].map((p) => (
              <tr key={p.period + "-" + p.date}>
                <th scope="row">{p.period}</th>
                <td>{p.date}</td>
                <td>{p.value}</td>
                <td>{p.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!series.points.length && !series.previousPoints.length && (
        <p>No recorded observations in either period.</p>
      )}
    </section>
  );
}
function PeriodFields({
  start,
  end,
  setStart,
  setEnd,
  label,
}: {
  start: string;
  end: string;
  setStart: (v: string) => void;
  setEnd: (v: string) => void;
  label: string;
}) {
  return (
    <>
      <label>
        {label} start date (IST)
        <input
          aria-label={label + " start date (IST)"}
          required
          type="date"
          min={date(-365)}
          max={date(365)}
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <label>
        {label} end date (IST)
        <input
          aria-label={label + " end date (IST)"}
          required
          type="date"
          min={start}
          max={date(365)}
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </label>
    </>
  );
}
export function DescriptiveHealthTools({
  api,
  onChanged,
}: {
  api: Api;
  onChanged?: () => void | Promise<void>;
}) {
  const [refresh, setRefresh] = useState(0),
    options = useQuery<Options>(api, prefix + "/options", refresh);
  const [metric, setMetric] = useState("weight"),
    [range, setRange] = useState<Range>("week"),
    [from, setFrom] = useState(date(-6)),
    [to, setTo] = useState(date()),
    [mode, setMode] = useState<Mode>("line"),
    [applied, setApplied] = useState({
      metric: "weight",
      range: "week" as Range,
      from: date(-6),
      to: date(),
    });
  const cycle = Boolean(options.data?.cycleEnabled),
    metrics = (options.data?.metrics ?? []).filter((m) => !m.private || cycle),
    extras = metrics.filter((m) => m.extra),
    privateMetric = applied.metric === "cycle_day";
  const params = new URLSearchParams({
    metric: applied.metric,
    range: applied.range,
    ...(applied.range === "custom"
      ? { from: applied.from, to: applied.to }
      : {}),
  });
  const series = useQuery<Series>(
      api,
      options.data && (!privateMetric || cycle)
        ? prefix + "/series?" + params
        : null,
      refresh,
    ),
    goals = useQuery<Goal[]>(api, prefix + "/goals", refresh),
    reminders = useQuery<Rem[]>(api, prefix + "/reminders", refresh);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function action(
    fn: () => Promise<unknown>,
    notice: string | ((result: unknown) => string),
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await fn();
      setSuccess(typeof notice === "function" ? notice(result) : notice);
      setRefresh((n) => n + 1);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  const [extra, setExtra] = useState(""),
    [extraValue, setExtraValue] = useState(""),
    [at, setAt] = useState(time()),
    [extraConfirm, setExtraConfirm] = useState(false),
    [privateConfirm, setPrivateConfirm] = useState(false),
    [optInConfirm, setOptInConfirm] = useState(false);
  const [sys, setSys] = useState(""),
    [dia, setDia] = useState(""),
    [bpAt, setBpAt] = useState(time()),
    [bpConfirm, setBpConfirm] = useState(false);
  const [goalId, setGoalId] = useState<number | null>(null),
    [goalMetric, setGoalMetric] = useState(""),
    [target, setTarget] = useState(""),
    [direction, setDirection] = useState<Goal["direction"]>("at_least"),
    [goalStart, setGoalStart] = useState(date()),
    [goalEnd, setGoalEnd] = useState(date(30)),
    [goalConfirm, setGoalConfirm] = useState(false);
  const [remId, setRemId] = useState<number | null>(null),
    [remMetric, setRemMetric] = useState(""),
    [remTime, setRemTime] = useState(""),
    [remStart, setRemStart] = useState(date()),
    [remEnd, setRemEnd] = useState(date(30)),
    [remEnabled, setRemEnabled] = useState(true),
    [remConfirm, setRemConfirm] = useState(false);
  const byMetric = (id: string) =>
    metrics.find((m) => m.metric === id)?.label ?? human(id);
  function resetGoal() {
    setGoalId(null);
    setGoalMetric("");
    setTarget("");
    setGoalConfirm(false);
  }
  function resetRem() {
    setRemId(null);
    setRemMetric("");
    setRemTime("");
    setRemEnabled(true);
    setRemConfirm(false);
  }
  function toggleCycle() {
    if (!optInConfirm) return;
    void action(async () => {
      await api(prefix + "/preferences", "PATCH", {
        cycleEnabled: !cycle,
        confirmFictional: true,
      });
      if (cycle) {
        if (extra === "cycle_day") {
          setExtra("");
          setExtraValue("");
        }
        if (metric === "cycle_day") setMetric("weight");
        if (applied.metric === "cycle_day")
          setApplied({
            metric: "weight",
            range: "week",
            from: date(-6),
            to: date(),
          });
        if (goalMetric === "cycle_day") resetGoal();
        if (remMetric === "cycle_day") resetRem();
      }
      setOptInConfirm(false);
      setPrivateConfirm(false);
    }, "Private fictional marker preference updated.");
  }
  function saveExtra(e: FormEvent) {
    e.preventDefault();
    if (!extraConfirm || !extra || (extra === "cycle_day" && !privateConfirm))
      return;
    void action(async () => {
      await api(prefix + "/measurements", "POST", {
        metric: extra,
        value: Number(extraValue),
        measuredAt: stamp(at),
        confirmFictional: true,
        ...(extra === "cycle_day" ? { confirmPrivate: true } : {}),
      });
      setExtraValue("");
      setExtraConfirm(false);
      setPrivateConfirm(false);
    }, "Fictional recorded measurement saved.");
  }
  function saveBP(e: FormEvent) {
    e.preventDefault();
    if (!bpConfirm) return;
    void action(async () => {
      await api(prefix + "/blood-pressure", "POST", {
        systolic: Number(sys),
        diastolic: Number(dia),
        measuredAt: stamp(bpAt),
        confirmFictional: true,
      });
      setSys("");
      setDia("");
      setBpConfirm(false);
      try {
        await onChanged?.();
      } catch {
        /* confirmed record remains saved; original panel may refresh */
      }
    }, "Paired fictional blood-pressure components recorded; not interpreted.");
  }
  function saveGoal(e: FormEvent) {
    e.preventDefault();
    if (!goalConfirm || !goalMetric) return;
    void action(async () => {
      await api(
        prefix + "/goals" + (goalId !== null ? "/" + goalId : ""),
        goalId !== null ? "PATCH" : "POST",
        {
          metric: goalMetric,
          target: Number(target),
          direction,
          startDate: goalStart,
          endDate: goalEnd,
          confirmFictional: true,
        },
      );
      resetGoal();
    }, "User-defined fictional target saved. No recommended target.");
  }
  function saveRem(e: FormEvent) {
    e.preventDefault();
    if (!remConfirm || !remMetric) return;
    void action(async () => {
      await api(
        prefix + "/reminders" + (remId !== null ? "/" + remId : ""),
        remId !== null ? "PATCH" : "POST",
        {
          metric: remMetric,
          reminderTime: remTime,
          startDate: remStart,
          endDate: remEnd,
          enabled: remEnabled,
          confirmFictional: true,
        },
      );
      resetRem();
    }, "Local fictional measurement reminder saved.");
  }
  return (
    <section className="panel descriptive-health">
      <span className="kicker">Private synthetic owner workspace</span>
      <h2>Descriptive health tracking and period comparison</h2>
      <p>
        Enter fictional exercise data only. No medical diagnosis, clinical
        interpretation, treatment, recommended goal, real menstrual/reproductive
        data or real measurement reminders. Values describe recorded synthetic
        observations only.
      </p>
      <Feedback
        loading={
          options.loading ||
          series.loading ||
          goals.loading ||
          reminders.loading
        }
        error={
          error ||
          options.error ||
          series.error ||
          goals.error ||
          reminders.error
        }
        success={success}
      />
      {options.data && (
        <>
          <h3>Recorded values compared over time</h3>
          <form
            className="descriptive-form"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied({ metric, range, from, to });
              setRefresh((n) => n + 1);
            }}
          >
            <MetricSelect
              metrics={metrics}
              label="Comparison metric"
              selected={metric}
              onChange={setMetric}
            />
            <label>
              Comparison range
              <select
                aria-label="Comparison range"
                value={range}
                onChange={(e) => setRange(e.target.value as Range)}
              >
                {["day", "week", "month", "year", "custom"].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            {range === "custom" && (
              <>
                <label>
                  Comparison from date (IST)
                  <input
                    type="date"
                    required
                    max={to}
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Comparison through date (IST)
                  <input
                    type="date"
                    required
                    min={from}
                    max={date()}
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
              </>
            )}
            <button className="button primary" disabled={busy || !metric}>
              Compare recorded periods
            </button>
          </form>
          <label className="descriptive-chart-select">
            Chart mode
            <select
              aria-label="Chart mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              <option value="line">Line</option>
              <option value="bar">Bar</option>
              <option value="area">Area</option>
            </select>
          </label>
          {series.data && (!privateMetric || cycle) && (
            <SeriesView series={series.data} mode={mode} />
          )}
          <h3>Private fictional marker preference</h3>
          <p>
            The optional marker represents a fictional day number, never real
            reproductive information. It is disabled by default. Disable to hide
            its series and stop its reminders. Existing records remain in owner
            export; disabling is not deletion.
          </p>
          <label className="check-row">
            <input
              type="checkbox"
              checked={optInConfirm}
              onChange={(e) => setOptInConfirm(e.target.checked)}
            />
            I confirm the private marker preference change is for fictional data
            only.
          </label>
          <button
            type="button"
            className="button outline"
            disabled={busy || !optInConfirm}
            onClick={toggleCycle}
          >
            {cycle
              ? "Disable private fictional marker"
              : "Enable private fictional marker"}
          </button>
          <h3>Additional fictional measurement entry</h3>
          <form className="descriptive-form" onSubmit={saveExtra}>
            <MetricSelect
              metrics={extras}
              label="Extra fictional metric"
              selected={extra}
              onChange={(v) => {
                setExtra(v);
                setExtraConfirm(false);
                setPrivateConfirm(false);
                setExtraValue("");
              }}
            />
            <label>
              Extra recorded value (
              {extras.find((m) => m.metric === extra)?.unit ?? "select metric"})
              <input
                aria-label="Extra recorded value"
                type="number"
                required
                step="any"
                value={extraValue}
                onChange={(e) => setExtraValue(e.target.value)}
              />
            </label>
            <label>
              Extra recorded time (IST)
              <input
                aria-label="Extra recorded time (IST)"
                type="datetime-local"
                required
                max={time()}
                value={at}
                onChange={(e) => setAt(e.target.value)}
              />
            </label>
            <label className="check-row descriptive-confirm">
              <input
                type="checkbox"
                checked={extraConfirm}
                onChange={(e) => setExtraConfirm(e.target.checked)}
              />
              I confirm the additional measurement is fictional.
            </label>
            {extra === "cycle_day" && (
              <label className="check-row descriptive-confirm">
                <input
                  type="checkbox"
                  checked={privateConfirm}
                  onChange={(e) => setPrivateConfirm(e.target.checked)}
                />
                I explicitly confirm this private marker is fictional, not
                reproductive data.
              </label>
            )}
            <button
              className="button primary"
              disabled={
                busy ||
                !extra ||
                !extraConfirm ||
                (extra === "cycle_day" && !privateConfirm)
              }
            >
              Save additional fictional measurement
            </button>
          </form>
          <h3>Paired fictional blood-pressure components</h3>
          <form className="descriptive-form" onSubmit={saveBP}>
            <label>
              Fictional systolic component (mmHg)
              <input
                type="number"
                step="any"
                required
                value={sys}
                onChange={(e) => setSys(e.target.value)}
              />
            </label>
            <label>
              Fictional diastolic component (mmHg)
              <input
                type="number"
                step="any"
                required
                value={dia}
                onChange={(e) => setDia(e.target.value)}
              />
            </label>
            <label>
              Paired recorded time (IST)
              <input
                type="datetime-local"
                required
                max={time()}
                value={bpAt}
                onChange={(e) => setBpAt(e.target.value)}
              />
            </label>
            <label className="check-row descriptive-confirm">
              <input
                type="checkbox"
                checked={bpConfirm}
                onChange={(e) => setBpConfirm(e.target.checked)}
              />
              I confirm these paired components are fictional, not actual
              readings.
            </label>
            <button className="button primary" disabled={busy || !bpConfirm}>
              Save paired fictional components
            </button>
          </form>
          <h3>User-defined fictional targets</h3>
          <p>
            Set an arbitrary fictional tracking target yourself. A comparison is
            arithmetic only, not a medical goal, recommendation or healthy
            range.
          </p>
          <form className="descriptive-form" onSubmit={saveGoal}>
            <MetricSelect
              metrics={metrics}
              label="Target metric"
              selected={goalMetric}
              disabled={goalId !== null}
              onChange={(v) => {
                setGoalMetric(v);
                setTarget("");
                setGoalConfirm(false);
              }}
            />
            <label>
              User-defined fictional target
              <input
                aria-label="User-defined fictional target"
                type="number"
                required
                step="any"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <label>
              Target comparison
              <select
                aria-label="Target comparison"
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value as Goal["direction"])
                }
              >
                <option value="at_least">At least</option>
                <option value="at_most">At most</option>
              </select>
            </label>
            <PeriodFields
              label="Target"
              start={goalStart}
              end={goalEnd}
              setStart={setGoalStart}
              setEnd={setGoalEnd}
            />
            <label className="check-row descriptive-confirm">
              <input
                type="checkbox"
                checked={goalConfirm}
                onChange={(e) => setGoalConfirm(e.target.checked)}
              />
              I define this as an arbitrary fictional target, not medical
              advice.
            </label>
            <button
              className="button primary"
              disabled={busy || !goalConfirm || !goalMetric}
            >
              {goalId !== null
                ? "Update fictional target"
                : "Create fictional target"}
            </button>
            {goalId !== null && (
              <button
                type="button"
                className="button outline"
                onClick={resetGoal}
              >
                Cancel target edit
              </button>
            )}
          </form>
          <div className="descriptive-list">
            {goals.data
              ?.filter((g) => g.metric !== "cycle_day" || cycle)
              .map((g) => (
                <article key={g.id} data-testid={"descriptive-goal-" + g.id}>
                  <h4>{byMetric(g.metric)}</h4>
                  <p>
                    {human(g.direction)} {g.target} {g.unit} · {human(g.status)}
                  </p>
                  <p>
                    {g.startDate}–{g.endDate} IST
                  </p>
                  <p>
                    {g.metric === "vaccination_history"
                      ? "Recorded period total"
                      : g.metric === "medication_adherence"
                        ? "Recorded weighted period percentage"
                        : "Latest recorded daily aggregate"}
                    : {value(g.latestValue, g.unit)} ·{" "}
                    {g.reached === null
                      ? "No observation to compare"
                      : g.reached
                        ? "User-defined criterion met"
                        : "User-defined criterion not met"}
                  </p>
                  {g.status === "ACTIVE" && (
                    <div className="descriptive-actions">
                      <button
                        type="button"
                        className="button outline"
                        disabled={busy}
                        onClick={() => {
                          setGoalId(g.id);
                          setGoalMetric(g.metric);
                          setTarget(String(g.target));
                          setDirection(g.direction);
                          setGoalStart(g.startDate);
                          setGoalEnd(g.endDate);
                          setGoalConfirm(false);
                        }}
                      >
                        Edit fictional target
                      </button>
                      <button
                        type="button"
                        className="button outline"
                        disabled={busy}
                        onClick={() =>
                          void action(
                            () => api(prefix + "/goals/" + g.id, "DELETE"),
                            "Fictional target archived.",
                          )
                        }
                      >
                        Archive fictional target
                      </button>
                    </div>
                  )}
                </article>
              ))}
          </div>
          {goals.data?.length === 0 && (
            <p>No user-defined fictional targets.</p>
          )}
          <h3>Local fictional measurement reminders</h3>
          <p>
            Reminders are local in-app practice notices only; no SMS, email,
            push, clinical timing instructions or automated delivery. Check due
            notices explicitly.
          </p>
          <form className="descriptive-form" onSubmit={saveRem}>
            <MetricSelect
              metrics={metrics}
              label="Measurement reminder metric"
              selected={remMetric}
              disabled={remId !== null}
              onChange={setRemMetric}
            />
            <label>
              Measurement reminder time (IST)
              <input
                type="time"
                required
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
              />
            </label>
            <PeriodFields
              label="Reminder"
              start={remStart}
              end={remEnd}
              setStart={setRemStart}
              setEnd={setRemEnd}
            />
            <label className="check-row">
              <input
                type="checkbox"
                checked={remEnabled}
                onChange={(e) => setRemEnabled(e.target.checked)}
              />
              Enable local training reminder
            </label>
            <label className="check-row descriptive-confirm">
              <input
                type="checkbox"
                checked={remConfirm}
                onChange={(e) => setRemConfirm(e.target.checked)}
              />
              I confirm this reminder is a fictional exercise.
            </label>
            <button
              className="button primary"
              disabled={busy || !remConfirm || !remMetric}
            >
              {remId !== null
                ? "Update fictional measurement reminder"
                : "Create fictional measurement reminder"}
            </button>
            {remId !== null && (
              <button
                type="button"
                className="button outline"
                onClick={resetRem}
              >
                Cancel reminder edit
              </button>
            )}
          </form>
          <button
            type="button"
            className="button outline"
            disabled={busy}
            onClick={() =>
              void action(
                () =>
                  api<{ delivered: number }>(
                    prefix + "/reminders/check",
                    "POST",
                    { confirmFictional: true },
                  ),
                (result) =>
                  String((result as { delivered: number }).delivered) +
                  " local training notices created. No external delivery.",
              )
            }
          >
            Check due fictional measurement notices
          </button>
          <div className="descriptive-list">
            {reminders.data
              ?.filter((r) => r.metric !== "cycle_day" || cycle)
              .map((r) => (
                <article
                  key={r.id}
                  data-testid={"descriptive-reminder-" + r.id}
                >
                  <h4>{byMetric(r.metric)}</h4>
                  <p>
                    {r.reminderTime} IST · {r.startDate}–{r.endDate}
                  </p>
                  <p data-testid="measurement-reminder-status">
                    Today: {human(r.todayStatus)}
                  </p>
                  <div className="descriptive-actions">
                    <button
                      type="button"
                      className="button outline"
                      disabled={busy}
                      onClick={() => {
                        setRemId(r.id);
                        setRemMetric(r.metric);
                        setRemTime(r.reminderTime);
                        setRemStart(r.startDate);
                        setRemEnd(r.endDate);
                        setRemEnabled(r.enabled);
                        setRemConfirm(false);
                      }}
                    >
                      Edit fictional measurement reminder
                    </button>
                    {["DUE", "NOTIFIED"].includes(r.todayStatus) && (
                      <button
                        type="button"
                        className="button outline"
                        disabled={busy}
                        onClick={() =>
                          void action(
                            () =>
                              api(
                                prefix + "/reminders/" + r.id + "/mark",
                                "POST",
                                { confirmFictional: true },
                              ),
                            "Fictional reminder occurrence marked.",
                          )
                        }
                      >
                        Mark fictional occurrence
                      </button>
                    )}
                  </div>
                </article>
              ))}
          </div>
          {reminders.data?.length === 0 && (
            <p>No local fictional measurement reminders.</p>
          )}
        </>
      )}
    </section>
  );
}
