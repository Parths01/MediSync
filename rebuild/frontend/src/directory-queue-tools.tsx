import { useEffect, useRef, useState, type FormEvent } from "react";
import "./directory-queue-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Provider = {
  id: number;
  displayName: string;
  specialty: string;
  city: string;
  isDemo: boolean;
};
type Filters = {
  specialty: string | null;
  city: string | null;
  date: string | null;
};
type Match = {
  id: number;
  name: string;
  specialty: string;
  city: string;
  nextSlotStartsAt: string | null;
  reasons: string[];
};
type DirectoryResult = { criteria: Filters; matches: Match[]; notice: string };
type QueueEstimate = {
  queueId: number;
  appointmentId: number;
  status: string;
  ahead: number | null;
  estimateMinutes: number | null;
  baselineMinutes: 10;
  notice: string;
};
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Training data unavailable.";
const ist = (s: string) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(s));
const dateIST = (offset = 0) =>
  new Date(Date.now() + (offset * 24 * 60 + 330) * 60000)
    .toISOString()
    .slice(0, 10);
function choices(data: Provider[], key: "specialty" | "city") {
  return [
    ...new Set(
      data
        .filter((x) => x.isDemo)
        .map((x) => x[key])
        .filter(Boolean),
    ),
  ].sort();
}
export function DirectoryMatchTools({ api }: { api: Api }) {
  const [providers, setProviders] = useState<Provider[] | null>(null),
    [catalogError, setCatalogError] = useState(""),
    [catalogRetry, setCatalogRetry] = useState(0),
    [specialty, setSpecialty] = useState(""),
    [city, setCity] = useState(""),
    [date, setDate] = useState(""),
    [result, setResult] = useState<DirectoryResult | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    let alive = true;
    setCatalogError("");
    api<Provider[]>("/doctors")
      .then((d) => {
        if (alive) setProviders(d);
      })
      .catch((e) => {
        if (alive) {
          setProviders(null);
          setCatalogError(message(e));
        }
      });
    return () => {
      alive = false;
    };
  }, [api, catalogRetry]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const clear = () => {
    generation.current++;
    setResult(null);
    setError("");
    setLoading(false);
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = ++generation.current;
    setResult(null);
    setError("");
    setLoading(true);
    const params = new URLSearchParams();
    if (specialty) params.set("specialty", specialty);
    if (city) params.set("city", city);
    if (date) params.set("date", date);
    try {
      const data = await api<DirectoryResult>(
        "/demo-directory-match" + (params.size ? "?" + params : ""),
      );
      if (id === generation.current) setResult(data);
    } catch (e) {
      if (id === generation.current) setError(message(e));
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }
  return (
    <section className="panel directory-queue-panel">
      <span className="kicker">Educational directory filter</span>
      <h2>Explain directory matches</h2>
      <p>
        Choose the city, specialty or date yourself. This only matches the demo
        directory against the selected filters, not symptoms or medical needs.
        No clinical recommendation, diagnosis or care suitability assessment is
        provided.
      </p>
      {catalogError && (
        <>
          <p role="alert">{catalogError}</p>
          <button
            type="button"
            className="button outline"
            onClick={() => {
              setCatalogRetry((n) => n + 1);
            }}
          >
            Retry demo catalog
          </button>
        </>
      )}
      {!providers && !catalogError && (
        <p role="status">Loading demo directory filters…</p>
      )}
      {providers && (
        <form className="directory-match-form" onSubmit={submit}>
          <label>
            Match specialty
            <select
              aria-label="Match specialty"
              value={specialty}
              onChange={(e) => {
                clear();
                setSpecialty(e.target.value);
              }}
            >
              <option value="">Any specialty</option>
              {choices(providers, "specialty").map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Match city
            <select
              aria-label="Match city"
              value={city}
              onChange={(e) => {
                clear();
                setCity(e.target.value);
              }}
            >
              <option value="">Any city</option>
              {choices(providers, "city").map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Match date (IST, optional)
            <input
              aria-label="Match date (IST, optional)"
              type="date"
              min={dateIST()}
              max={dateIST(90)}
              value={date}
              onChange={(e) => {
                clear();
                setDate(e.target.value);
              }}
            />
          </label>
          <button
            className="button primary"
            disabled={loading || (!specialty && !city && !date)}
          >
            Show filter matches
          </button>
        </form>
      )}
      {loading && <p role="status">Checking selected filters…</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <div aria-label="Directory filter results" role="region">
          <p role="status">
            {result.matches.length} demo directory{" "}
            {result.matches.length === 1 ? "match" : "matches"} returned.
          </p>
          <p>
            Selected: {result.criteria.specialty ?? "Any specialty"} ·{" "}
            {result.criteria.city ?? "Any city"} ·{" "}
            {result.criteria.date ?? "Any date"}
          </p>
          <p className="small-note">{result.notice}</p>
          {result.matches.length === 0 && (
            <p>No demo directory entries met these filters.</p>
          )}
          <div className="directory-match-list">
            {result.matches.map((m) => (
              <article key={m.id} data-testid={"directory-match-" + m.id}>
                <h3>{m.name}</h3>
                <p>
                  {m.specialty} · {m.city}
                </p>
                <ul>
                  {m.reasons.map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
                <p>
                  {m.nextSlotStartsAt
                    ? "Next matching listed slot: " +
                      ist(m.nextSlotStartsAt) +
                      " IST"
                    : "No matching listed slot returned"}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
export function QueueEstimateTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: string | number;
}) {
  const [rows, setRows] = useState<QueueEstimate[] | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setRows(null);
    setError("");
    api<QueueEstimate[]>("/demo-queue-estimates")
      .then((data) => {
        if (alive) setRows(data);
      })
      .catch((e) => {
        if (alive) setError(message(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [api, refreshKey, retry]);
  return (
    <section className="panel directory-queue-panel">
      <span className="kicker">Administrative simulation only</span>
      <h2>Training queue estimates</h2>
      <p>
        For your own eligible active training queue entries, the estimated time
        is based on earlier active entries for the same provider and IST date,
        with a fixed 10-minute administrative exercise baseline per entry. This
        is not a clinical waiting time, a guarantee or a signal to seek or delay
        care.
      </p>
      <button
        type="button"
        className="button outline"
        disabled={loading}
        onClick={() => setRetry((n) => n + 1)}
      >
        Refresh training estimates
      </button>
      {loading && <p role="status">Loading training queue estimates…</p>}
      {error && <p role="alert">{error}</p>}
      {rows?.length === 0 && <p>No active training queue entries.</p>}
      <div className="directory-match-list">
        {rows?.map((r) => (
          <article
            key={r.queueId}
            data-testid={"training-estimate-" + r.queueId}
          >
            <h3>Training queue {r.queueId}</h3>
            <p>
              Appointment exercise {r.appointmentId} ·{" "}
              {r.status.toLowerCase().replaceAll("_", " ")}
            </p>
            {r.ahead === null || r.estimateMinutes === null ? (
              <p>Training estimate unavailable for this state.</p>
            ) : (
              <>
                <p>
                  {r.ahead} active training{" "}
                  {r.ahead === 1 ? "entry" : "entries"} ahead
                </p>
                <strong>
                  {r.estimateMinutes} min estimated administrative wait
                </strong>
              </>
            )}
            <p>{r.notice}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
