import { useEffect, useRef, useState } from "react";
import { useLocale, dateLocale } from "../../i18n/locale-tools";
import "../patients/owner-list-explorer.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Item = {
  id: number;
  event: string;
  status: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  nextAttemptAt: string | null;
};
type History = {
  items: Item[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
  simulationOnly: true;
};
type Group = {
  event: string;
  status: string;
  count: number;
  dueCount: number;
  attempts: number;
};
type Breakdown = {
  from: string;
  to: string;
  timezone: "UTC";
  groups: Group[];
  lastRun: {
    status: string;
    triggerKind: string;
    startedAt: string;
    finishedAt: string | null;
    processedCount: number | null;
    createdCount: number | null;
  } | null;
  automaticConfigured: boolean;
  liveWorkerHealthVerified: false;
  simulationOnly: true;
};
const statuses = [
  "all",
  "PENDING",
  "RETRY",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
];
const translations: Record<string, [string, string, string]> = {
  "Browse full event history": [
    "पूरा इवेंट इतिहास देखें",
    "पूर्ण इव्हेंट इतिहास पाहा",
    "સંપૂર્ણ ઇવેન્ટ ઇતિહાસ જુઓ",
  ],
  "Event type": ["इवेंट प्रकार", "इव्हेंट प्रकार", "ઇવેન્ટ પ્રકાર"],
  "All event types": ["सभी इवेंट प्रकार", "सर्व इव्हेंट प्रकार", "બધા ઇવેન્ટ પ્રકાર"],
  "Load own history": [
    "अपना इतिहास लोड करें",
    "स्वतःचा इतिहास लोड करा",
    "પોતાનો ઇતિહાસ લોડ કરો",
  ],
  "Next retry UTC": [
    "अगला पुनः प्रयास UTC",
    "पुढील पुन्हा प्रयत्न UTC",
    "આગલો ફરી પ્રયાસ UTC",
  ],
  "No matching event receipts.": [
    "कोई मेल खाती इवेंट रसीद नहीं।",
    "जुळणारी इव्हेंट पावती नाही.",
    "મેળ ખાતી ઇવેન્ટ રસીદ નથી.",
  ],
  "Local event breakdown": [
    "स्थानीय इवेंट विश्लेषण",
    "स्थानिक इव्हेंट विश्लेषण",
    "સ્થાનિક ઇવેન્ટ વિશ્લેષણ",
  ],
  "From UTC": ["UTC से", "UTC पासून", "UTC થી"],
  "To UTC": ["UTC तक", "UTC पर्यंत", "UTC સુધી"],
  "Load aggregate evidence": [
    "समेकित प्रमाण लोड करें",
    "एकत्रित पुरावा लोड करा",
    "એકત્રિત પુરાવો લોડ કરો",
  ],
  "Most recent recorded scheduled run": [
    "नवीनतम दर्ज निर्धारित रन",
    "शेवटची नोंदवलेली नियोजित रन",
    "છેલ્લો નોંધાયેલ શેડ્યૂલ રન",
  ],
  "No scheduled run recorded.": [
    "कोई निर्धारित रन दर्ज नहीं।",
    "नियोजित रन नोंदवलेली नाही.",
    "કોઈ શેડ્યૂલ રન નોંધાયેલ નથી.",
  ],
  "Recorded runs are not proof of live worker health.": [
    "दर्ज रन वास्तविक समय वर्कर स्वास्थ्य का प्रमाण नहीं हैं।",
    "नोंदवलेली रन म्हणजे चालू वर्करच्या स्थितीचा पुरावा नाही.",
    "નોંધાયેલ રન જીવંત વર્કરની સ્થિતિનો પુરાવો નથી.",
  ],
  "Due now": ["अभी नियत", "आता देय", "હવે નિયત"],
  Attempts: ["प्रयास", "प्रयत्न", "પ્રયાસ"],
};
function useLabels() {
  const { language, t: base } = useLocale();
  return {
    language,
    t: (s: string) =>
      language === "en"
        ? s
        : (translations[s]?.[
            language === "hi" ? 0 : language === "mr" ? 1 : 2
          ] ?? base(s)),
  };
}
function human(s: string) {
  return s.replaceAll("_", " ");
}
function useLoad<T>(api: Api) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const seq = useRef(0);
  useEffect(
    () => () => {
      seq.current++;
    },
    [],
  );
  function clear() {
    seq.current++;
    setData(null);
    setError("");
    setBusy(false);
  }
  async function load(path: string) {
    const n = ++seq.current;
    setBusy(true);
    setData(null);
    setError("");
    try {
      const result = await api<T>(path);
      if (n === seq.current) setData(result);
    } catch (e) {
      if (n === seq.current)
        setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  return { data, error, busy, load, clear };
}
export function EventHistoryBrowser({
  api,
  events,
  onRefreshKey,
}: {
  api: Api;
  events: string[];
  onRefreshKey?: unknown;
}) {
  const { language, t } = useLabels(),
    q = useLoad<History>(api),
    [event, setEvent] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("recent");
  const fmt = (x: string) =>
    new Intl.DateTimeFormat(dateLocale(language), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(x));
  useEffect(() => {
    q.clear();
  }, [onRefreshKey]); // invalidate private rows after preference or delivery mutations
  const load = (n = 1) => {
    const p = new URLSearchParams({
      page: String(n),
      limit: "20",
      status,
      sort,
    });
    if (event) p.set("event", event);
    void q.load("/demo-event-delivery/history?" + p);
  };
  return (
    <details className="ole-panel">
      <summary>{t("Browse full event history")}</summary>
      <form
        className="ole-form"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <label>
          {t("Event type")}
          <select
            aria-label={t("Event type")}
            value={event}
            onChange={(e) => {
              q.clear();
              setEvent(e.target.value);
            }}
          >
            <option value="">{t("All event types")}</option>
            {events.map((x) => (
              <option key={x} value={x}>
                {t(human(x))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Status")}
          <select
            aria-label={t("Status")}
            value={status}
            onChange={(e) => {
              q.clear();
              setStatus(e.target.value);
            }}
          >
            {statuses.map((x) => (
              <option key={x} value={x}>
                {t(human(x))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Sort")}
          <select
            aria-label={t("Sort")}
            value={sort}
            onChange={(e) => {
              q.clear();
              setSort(e.target.value);
            }}
          >
            <option value="recent">{t("Newest first")}</option>
            <option value="oldest">{t("Oldest first")}</option>
          </select>
        </label>
        <button className="button primary" disabled={q.busy}>
          {t("Load own history")}
        </button>
      </form>
      {q.error && <p role="alert">{q.error}</p>}
      {q.data && (
        <>
          <p role="status">
            {q.data.meta.total} · {t("Page")} {q.data.meta.page}
          </p>
          {q.data.items.length ? (
            <div className="ole-results">
              {q.data.items.map((x) => (
                <article key={x.id}>
                  <strong>{t(human(x.event))}</strong>
                  <span>
                    {t(human(x.status))} · {t("Attempts")}: {x.attempts}
                  </span>
                  <span>{fmt(x.createdAt)} UTC</span>
                  {x.nextAttemptAt && (
                    <span>
                      {t("Next retry UTC")}: {fmt(x.nextAttemptAt)}
                    </span>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p>{t("No matching event receipts.")}</p>
          )}
          <div className="ole-actions">
            <button
              className="button outline"
              disabled={!q.data || q.busy || q.data.meta.page === 1}
              onClick={() => load(q.data!.meta.page - 1)}
            >
              {t("Previous")}
            </button>
            <button
              className="button outline"
              disabled={
                !q.data ||
                q.busy ||
                !q.data.meta.hasMore ||
                q.data.meta.page >= 100
              }
              onClick={() => load(q.data!.meta.page + 1)}
            >
              {t("Next")}
            </button>
          </div>
        </>
      )}
    </details>
  );
}
export function EventBreakdownTools({ api }: { api: Api }) {
  const { language, t } = useLabels(),
    q = useLoad<Breakdown>(api),
    today = new Date().toISOString().slice(0, 10),
    [from, setFrom] = useState(today),
    [to, setTo] = useState(today);
  const fmt = (x: string) =>
    new Intl.DateTimeFormat(dateLocale(language), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(x));
  return (
    <details className="ole-panel">
      <summary>{t("Local event breakdown")}</summary>
      <p>{t("Recorded runs are not proof of live worker health.")}</p>
      <form
        className="ole-form"
        onSubmit={(e) => {
          e.preventDefault();
          void q.load(
            "/admin/demo-event-status/breakdown?" +
              new URLSearchParams({ from, to }),
          );
        }}
      >
        <label>
          {t("From UTC")}
          <input
            type="date"
            required
            value={from}
            onChange={(e) => {
              q.clear();
              setFrom(e.target.value);
            }}
          />
        </label>
        <label>
          {t("To UTC")}
          <input
            type="date"
            required
            value={to}
            onChange={(e) => {
              q.clear();
              setTo(e.target.value);
            }}
          />
        </label>
        <button className="button primary" disabled={q.busy || !from || !to}>
          {t("Load aggregate evidence")}
        </button>
      </form>
      {q.error && <p role="alert">{q.error}</p>}
      {q.data && (
        <>
          <p role="status">
            {q.data.groups.length} {t("Local event breakdown")}
          </p>
          <h3>{t("Most recent recorded scheduled run")}</h3>
          {q.data.lastRun ? (
            <p>
              {t(human(q.data.lastRun.status))} ·{" "}
              {fmt(q.data.lastRun.startedAt)} UTC
            </p>
          ) : (
            <p>{t("No scheduled run recorded.")}</p>
          )}
          <div className="ole-results">
            {q.data.groups.map((g) => (
              <article key={g.event + ":" + g.status}>
                <strong>
                  {t(human(g.event))} · {t(human(g.status))}
                </strong>
                <span>
                  {g.count} · {t("Due now")}: {g.dueCount} · {t("Attempts")}:{" "}
                  {g.attempts}
                </span>
              </article>
            ))}
          </div>
        </>
      )}
    </details>
  );
}
