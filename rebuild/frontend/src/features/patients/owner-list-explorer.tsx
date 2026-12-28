import { useEffect, useRef, useState } from "react";
import "./owner-list-explorer.css";
import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { OwnerListViewport } from "./owner-list-viewport";
type Api = <T>(
  path: string,
  method?: string,
  data?: unknown,
  signal?: AbortSignal,
) => Promise<T>;
const kinds = {
  appointments: "Appointments",
  records: "Personal records",
  notifications: "Notifications",
  reminders: "Reminder schedules",
  support: "Support requests",
  invoices: "Fictional invoice exercises",
  pharmacy: "Pharmacy requests",
  laboratory: "Laboratory requests",
  insurance: "Insurance requests",
  intake: "Hospital intake",
  journey: "Hospital journeys",
  vaccinations: "Fictional vaccination plans",
  policies: "Fictional policy tracking",
  claims: "Fictional claim exercises",
  healthgoals: "Fictional health goals",
  descriptivegoals: "Fictional descriptive goals",
  measurementreminders: "Fictional measurement reminders",
  measurements: "Fictional patient-entered measurements",
  familyprofiles: "Fictional family profiles",
  familymarkers: "Fictional family schedule markers",
  passportshares: "Fictional passport sharing records",
  pharmacycheckouts: "Fictional pharmacy checkouts",
} as const;
type Kind = keyof typeof kinds;
type Result = {
  kind: Kind;
  items: {
    id: number | string;
    title: string;
    status: string;
    observedAt: string;
  }[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
  statuses: string[];
  notice: string;
};
export function OwnerListExplorer({ api }: { api: Api }) {
  const { t, language } = useLocale();
  const [kind, setKind] = useState<Kind>("records"),
    [q, setQ] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("recent"),
    [limit, setLimit] = useState("10"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [result, setResult] = useState<Result | null>(null),
    [fullPage, setFullPage] = useState(false),
    [statuses, setStatuses] = useState<string[]>(["all"]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const seq = useRef(0);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      seq.current++;
      pending.current?.abort();
    },
    [],
  );
  const change = (action: () => void) => {
    seq.current++;
    pending.current?.abort();
    setBusy(false);
    setResult(null);
    setError("");
    action();
  };
  async function load(page = 1) {
    const n = ++seq.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const p = new URLSearchParams({
        kind,
        status,
        sort,
        page: String(page),
        limit,
      });
      if (q.trim()) p.set("q", q.trim());
      if (from || to) {
        if (!from || !to) throw Error("Choose both date bounds or neither.");
        p.set("from", from);
        p.set("to", to);
      }
      const r = await api<Result>(
        "/demo-owner-lists?" + p,
        "GET",
        undefined,
        controller.signal,
      );
      if (n === seq.current && r.kind === kind) {
        setResult(r);
        setStatuses(r.statuses);
      }
    } catch (e) {
      if (n === seq.current)
        setError(
          e instanceof Error ? t(e.message) : t("Private list unavailable."),
        );
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  return (
    <section
      className="panel ole-panel"
      aria-label={t("Private fictional list explorer")}
    >
      <h2>{t("Browse your own records and workflows")}</h2>
      <p>
        {t(
          "Choose a bounded private list. Only titles and status metadata are shown; no clinical content, message body or actual charge.",
        )}
      </p>
      <form
        className="ole-form"
        aria-label={t("Own list filters")}
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label>
          {t("List")}
          <select
            aria-label={t("Private list")}
            value={kind}
            onChange={(e) =>
              change(() => {
                setKind(e.target.value as Kind);
                setStatus("all");
                setStatuses(["all"]);
                setQ("");
              })
            }
          >
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Literal title search")}
          <input
            type="search"
            value={q}
            maxLength={100}
            onChange={(e) => change(() => setQ(e.target.value))}
          />
        </label>
        <label>
          {t("Status")}
          <select
            aria-label={t("Private list status")}
            value={status}
            onChange={(e) => change(() => setStatus(e.target.value))}
          >
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? t("All statuses") : t(s.replaceAll("_", " "))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Sort")}
          <select
            aria-label={t("Private list sort")}
            value={sort}
            onChange={(e) => change(() => setSort(e.target.value))}
          >
            <option value="recent">{t("Newest first")}</option>
            <option value="oldest">{t("Oldest first")}</option>
            <option value="title">{t("Title")}</option>
          </select>
        </label>
        <label>
          {t("From (IST)")}
          <input
            aria-label={t("Private list from date")}
            type="date"
            value={from}
            onChange={(e) => change(() => setFrom(e.target.value))}
          />
        </label>
        <label>
          {t("To (IST)")}
          <input
            aria-label={t("Private list to date")}
            type="date"
            value={to}
            onChange={(e) => change(() => setTo(e.target.value))}
          />
        </label>
        <label>
          {t("Page size")}
          <select
            aria-label={t("Private list page size")}
            value={limit}
            onChange={(e) => change(() => setLimit(e.target.value))}
          >
            <option value="10">{t("10 records")}</option>
            <option value="20">{t("20 records")}</option>
            <option value="50">{t("50 records")}</option>
          </select>
        </label>
        <button className="button primary" disabled={busy}>
          {busy ? t("Loading…") : t("Load private list")}
        </button>
        {busy && (
          <button
            type="button"
            className="button outline"
            onClick={() => change(() => {})}
          >
            {t("Cancel list request")}
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p role="status">
            {result.meta.total} {t("matching metadata records · Page")}{" "}
            {result.meta.page}
          </p>
          {result.items.length ? (
            <OwnerListViewport
              items={result.items}
              language={language}
              fullPage={fullPage}
              onFullPageChange={setFullPage}
              renderRow={(x) => (
                <article>
                  <strong>
                    {[
                      "healthgoals",
                      "descriptivegoals",
                      "measurementreminders",
                      "measurements",
                      "familyprofiles",
                      "familymarkers",
                      "passportshares",
                      "pharmacycheckouts",
                    ].includes(result.kind)
                      ? t(x.title)
                      : x.title}
                  </strong>
                  <span>
                    {t(x.status.replaceAll("_", " "))} ·{" "}
                    {new Intl.DateTimeFormat(dateLocale(language), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Asia/Kolkata",
                    }).format(new Date(x.observedAt))}{" "}
                    IST
                  </span>
                </article>
              )}
            />
          ) : (
            <p>{t("No matching own records.")}</p>
          )}
          {result.meta.hasMore && result.meta.page >= 100 && (
            <p role="status">
              {t(
                "Page limit reached. Narrow the date or title filter to see more records.",
              )}
            </p>
          )}
          <div className="ole-actions">
            <button
              className="button outline"
              disabled={busy || result.meta.page <= 1}
              onClick={() => void load(result.meta.page - 1)}
            >
              {t("Previous private page")}
            </button>
            <button
              className="button outline"
              disabled={busy || !result.meta.hasMore || result.meta.page >= 100}
              onClick={() => void load(result.meta.page + 1)}
            >
              {t("Next private page")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
