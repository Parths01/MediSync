import { useEffect, useRef, useState } from "react";
import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { operationText } from "../../i18n/operation-locale";
import { workloadText } from "../../i18n/workload-locale";
import "../patients/owner-list-explorer.css";

type Api = <T>(
  path: string,
  method?: string,
  data?: unknown,
  signal?: AbortSignal,
) => Promise<T>;
const serviceStates = ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"];
const domains = {
  appointment: {
    path: "/appointments/page",
    label: "Appointment list",
    statuses: [
      "PENDING",
      "CONFIRMED",
      "CHECKED_IN",
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
      "NO_SHOW",
    ],
  },
  record: {
    path: "/medical-records/page",
    label: "Private record metadata",
    statuses: [
      "patient_note",
      "consultation",
      "laboratory",
      "imaging",
      "vaccination",
      "allergy",
      "other",
    ],
  },
  consent: {
    path: "/consents/page",
    label: "Own consent history",
    statuses: ["ACTIVE", "EXPIRED", "REVOKED"],
  },
  reminder: {
    path: "/reminders/page",
    label: "Reminder list",
    statuses: ["ENABLED", "DISABLED"],
  },
  measurement: {
    path: "/health-tracking/page",
    label: "Measurement metadata",
    statuses: ["RECORDED"],
  },
  waitlist: {
    path: "/appointment-waitlist/page",
    label: "Appointment waitlist",
    statuses: ["WAITING", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  orders: {
    path: "/orders/page",
    label: "Pharmacy request list",
    statuses: serviceStates,
  },
  lab: {
    path: "/lab-bookings/page",
    label: "Laboratory request list",
    statuses: serviceStates,
  },
  insurance: {
    path: "/insurance/page",
    label: "Insurance request list",
    statuses: serviceStates,
  },
  accounts: {
    path: "/admin/demo-oversight/accounts/page",
    label: "Synthetic account oversight",
    statuses: ["ACTIVE", "INACTIVE"],
  },
  organizations: {
    path: "/admin/demo-oversight/organizations/page",
    label: "Synthetic organization oversight",
    statuses: ["NOT_REVIEWED", "REVIEWED", "NEEDS_CHANGES"],
  },
  sources: {
    path: "/data-imports/sources",
    label: "Synthetic source provenance",
    statuses: ["LOCAL_FICTIONAL_GENERATOR"],
  },
} as const;
type Kind = keyof typeof domains;
const choices: Record<string, Kind[]> = {
  patient: [
    "appointment",
    "record",
    "consent",
    "reminder",
    "measurement",
    "waitlist",
    "orders",
    "lab",
    "insurance",
  ],
  doctor: ["appointment", "waitlist"],
  hospital_admin: ["waitlist"],
  receptionist: ["waitlist"],
  pharmacist: ["orders"],
  lab_technician: ["lab"],
  insurance_manager: ["insurance"],
  super_admin: ["accounts", "organizations", "sources"],
};
type Row = {
  id: string | number;
  title: string;
  status: string;
  observedAt: string;
};
type Result = {
  items: Row[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
  simulationOnly: true;
};
export function CanonicalWorkloadTools({
  api,
  role,
}: {
  api: Api;
  role: string;
}) {
  const { t: baseT, language } = useLocale();
  const t = (key: string) =>
    workloadText(language, key, (s) => operationText(language, s, baseT));
  const kinds = choices[role] ?? [];
  const [kind, setKind] = useState<Kind>(kinds[0] ?? "appointment"),
    [q, setQ] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("recent"),
    [limit, setLimit] = useState("10"),
    [result, setResult] = useState<Result | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const seq = useRef(0),
    pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      seq.current++;
      pending.current?.abort();
    },
    [],
  );
  const reset = (fn: () => void) => {
    seq.current++;
    pending.current?.abort();
    setBusy(false);
    setResult(null);
    setError("");
    fn();
  };
  async function load(page = 1) {
    pending.current?.abort();
    const c = new AbortController();
    pending.current = c;
    const n = ++seq.current;
    setBusy(true);
    setError("");
    setResult(null);
    const p = new URLSearchParams({ page: String(page), limit, status, sort });
    if (q.trim()) p.set("q", q.trim());
    try {
      const x = await api<Result>(
        domains[kind].path + "?" + p,
        "GET",
        undefined,
        c.signal,
      );
      if (
        x.simulationOnly !== true ||
        !Array.isArray(x.items) ||
        x.items.length > Number(limit) ||
        x.meta?.page !== page ||
        x.meta?.limit !== Number(limit) ||
        !Number.isSafeInteger(x.meta?.total) ||
        x.meta.total < 0 ||
        typeof x.meta.hasMore !== "boolean" ||
        x.items.some(
          (i) =>
            !(typeof i.id === "string" || typeof i.id === "number") ||
            typeof i.title !== "string" ||
            typeof i.status !== "string" ||
            typeof i.observedAt !== "string",
        )
      )
        throw Error("Invalid scoped response");
      if (n === seq.current) setResult(x);
    } catch {
      if (n === seq.current) setError("Workload list unavailable.");
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  if (!kinds.length) return null;
  return (
    <section
      className="panel ole-panel"
      aria-label={t("Canonical workload lists")}
      aria-busy={busy}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <h2>{t("Canonical workload lists")}</h2>
      <p>
        {t(
          "Read-only fictional metadata, scoped to your current workspace. No real clinical or financial action.",
        )}
      </p>
      <form
        className="ole-form"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label>
          {t("Workload type")}
          <select
            value={kind}
            onChange={(e) =>
              reset(() => {
                setKind(e.target.value as Kind);
                setStatus("all");
                setQ("");
              })
            }
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {t(domains[k].label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Workload search")}
          <input
            type="search"
            maxLength={100}
            value={q}
            onChange={(e) => reset(() => setQ(e.target.value))}
          />
        </label>
        <label>
          {t("Workload status")}
          <select
            value={status}
            onChange={(e) => reset(() => setStatus(e.target.value))}
          >
            <option value="all">{t("All statuses")}</option>
            {domains[kind].statuses.map((s) => (
              <option key={s} value={s}>
                {t(s.replaceAll("_", " "))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Workload sort")}
          <select
            value={sort}
            onChange={(e) => reset(() => setSort(e.target.value))}
          >
            <option value="recent">{t("Newest first")}</option>
            <option value="oldest">{t("Oldest first")}</option>
            <option value="title">{t("Title")}</option>
          </select>
        </label>
        <label>
          {t("Workload page size")}
          <select
            value={limit}
            onChange={(e) => reset(() => setLimit(e.target.value))}
          >
            {["5", "10", "20"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button className="button primary" disabled={busy}>
          {busy ? t("Loading…") : t("Load workload list")}
        </button>
        {busy && (
          <button
            type="button"
            className="button secondary"
            onClick={() => reset(() => {})}
          >
            {t("Cancel list request")}
          </button>
        )}
      </form>
      {error && <p role="alert">{t(error)}</p>}
      {result && (
        <>
          <p role="status">
            {result.meta.total} {t("matching metadata records · Page")}{" "}
            {result.meta.page}
          </p>
          {result.items.length === 0 ? (
            <p>{t("No matching own records.")}</p>
          ) : (
            <div
              className="ole-results"
              role="list"
              aria-label={t("Workload results")}
            >
              {result.items.map((row) => (
                <article key={row.id} role="listitem">
                  <strong>{row.title}</strong>
                  <span>{t(row.status.replaceAll("_", " "))}</span>
                  <small>
                    {new Date(row.observedAt).toLocaleString(
                      dateLocale(language),
                      { timeZone: "Asia/Kolkata" },
                    )}
                  </small>
                </article>
              ))}
            </div>
          )}
          <div className="ole-actions">
            <button
              type="button"
              className="button secondary"
              disabled={result.meta.page <= 1}
              onClick={() => void load(result.meta.page - 1)}
            >
              {t("Previous page")}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={!result.meta.hasMore || result.meta.page >= 100}
              onClick={() => void load(result.meta.page + 1)}
            >
              {t("Next page")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
