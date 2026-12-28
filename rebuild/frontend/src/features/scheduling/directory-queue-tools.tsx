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
  consultationType?: string | null;
  maxFeePaise?: number | null;
  language?: string | null;
  accessibility?: string | null;
  qualification?: string | null;
  reviewedProfile?: boolean | null;
  minRating?: number | null;
};
type Match = {
  id: number;
  name: string;
  specialty: string;
  city: string;
  nextSlotStartsAt: string | null;
  reasons: string[];
  consultationFeePaise?: number | null;
  consultationTypes?: string[];
  languages?: string[];
  accessibility?: string[];
  qualifications?: string[];
  profileReviewStatus?: string;
  reviewCount?: number;
  averageRating?: number | null;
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
    [consultationType, setConsultationType] = useState(""),
    [maxFee, setMaxFee] = useState(""),
    [language, setLanguage] = useState(""),
    [accessibility, setAccessibility] = useState(""),
    [qualification, setQualification] = useState(""),
    [reviewed, setReviewed] = useState(false),
    [minRating, setMinRating] = useState(""),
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
    if (consultationType) params.set("consultationType", consultationType);
    if (maxFee) params.set("maxFeePaise", String(Number(maxFee)));
    if (language) params.set("language", language);
    if (accessibility) params.set("accessibility", accessibility);
    if (qualification) params.set("qualification", qualification);
    if (reviewed) params.set("reviewedProfile", "true");
    if (minRating) params.set("minRating", minRating);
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
        Choose explicit directory criteria yourself. This only matches the demo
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
          <label>
            Match training consultation type
            <select
              aria-label="Match training consultation type"
              value={consultationType}
              onChange={(e) => {
                clear();
                setConsultationType(e.target.value);
              }}
            >
              <option value="">Any recorded type</option>
              <option value="in_person">In-person exercise</option>
              <option value="online">Online workflow exercise</option>
            </select>
          </label>
          <label>
            Maximum illustrative fee (paise)
            <input
              aria-label="Maximum illustrative fee (paise)"
              type="number"
              min={0}
              max={100000}
              step={1}
              value={maxFee}
              onChange={(e) => {
                clear();
                setMaxFee(e.target.value);
              }}
            />
          </label>
          <label>
            Match recorded language
            <select
              aria-label="Match recorded language"
              value={language}
              onChange={(e) => {
                clear();
                setLanguage(e.target.value);
              }}
            >
              <option value="">Any recorded language</option>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="mr">Marathi</option>
              <option value="gu">Gujarati</option>
            </select>
          </label>
          <label>
            Match fictional accessibility label
            <select
              aria-label="Match fictional accessibility label"
              value={accessibility}
              onChange={(e) => {
                clear();
                setAccessibility(e.target.value);
              }}
            >
              <option value="">Any recorded label</option>
              <option value="step_free">Step-free training flag</option>
              <option value="speech_text">Speech/text training flag</option>
              <option value="hearing_support">
                Hearing support training flag
              </option>
            </select>
          </label>
          <label>
            Match fictional qualification label
            <select
              aria-label="Match fictional qualification label"
              value={qualification}
              onChange={(e) => {
                clear();
                setQualification(e.target.value);
              }}
            >
              <option value="">Any recorded training label</option>
              <option value="foundation_training">Foundation training</option>
              <option value="advanced_training">Advanced training</option>
              <option value="workflow_training">Workflow training</option>
            </select>
          </label>
          <label>
            Minimum published demo feedback rating
            <select
              aria-label="Minimum published demo feedback rating"
              value={minRating}
              onChange={(e) => {
                clear();
                setMinRating(e.target.value);
              }}
            >
              <option value="">Any rating or no feedback</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => {
                clear();
                setReviewed(e.target.checked);
              }}
              style={{ width: "auto" }}
            />
            Only reviewed fictional profiles (not credential verification)
          </label>
          <button
            className="button primary"
            disabled={
              loading ||
              (!specialty &&
                !city &&
                !date &&
                !consultationType &&
                !maxFee &&
                !language &&
                !accessibility &&
                !qualification &&
                !reviewed &&
                !minRating)
            }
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
          <p>
            Additional selected criteria:{" "}
            {[
              result.criteria.consultationType,
              result.criteria.maxFeePaise != null
                ? "Fee ≤ " + result.criteria.maxFeePaise + " illustrative paise"
                : null,
              result.criteria.language,
              result.criteria.accessibility,
              result.criteria.qualification,
              result.criteria.reviewedProfile
                ? "Reviewed fictional profiles"
                : null,
              result.criteria.minRating != null
                ? "Minimum published rating " + result.criteria.minRating
                : null,
            ]
              .filter(Boolean)
              .map((v) => String(v).replaceAll("_", " "))
              .join(" · ") || "None"}
            .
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
                {m.consultationFeePaise != null && (
                  <p>
                    Illustrative fee:{" "}
                    {new Intl.NumberFormat("en-IN", {
                      style: "currency",
                      currency: "INR",
                    }).format(m.consultationFeePaise / 100)}
                  </p>
                )}
                {m.profileReviewStatus && (
                  <p>
                    Fictional profile review:{" "}
                    {m.profileReviewStatus.toLowerCase().replaceAll("_", " ")}{" "}
                    (not real credential verification)
                  </p>
                )}
                {m.consultationTypes?.length ? (
                  <p>
                    Recorded exercise types:{" "}
                    {m.consultationTypes.join(", ").replaceAll("_", " ")}
                  </p>
                ) : null}
                {m.languages?.length ? (
                  <p>Recorded languages: {m.languages.join(", ")}</p>
                ) : null}
                {m.accessibility?.length ? (
                  <p>
                    Fictional accessibility labels:{" "}
                    {m.accessibility.join(", ").replaceAll("_", " ")}
                  </p>
                ) : null}
                {m.qualifications?.length ? (
                  <p>
                    Fictional qualification labels:{" "}
                    {m.qualifications.join(", ").replaceAll("_", " ")}
                  </p>
                ) : null}
                {m.reviewCount !== undefined && (
                  <p>
                    Published synthetic feedback: {m.reviewCount} ·{" "}
                    {m.averageRating === null || m.averageRating === undefined
                      ? "No published average"
                      : m.averageRating + " average rating"}
                  </p>
                )}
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
