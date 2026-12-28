import { useEffect, useRef, useState } from "react";
import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { operationText } from "../../i18n/operation-locale";
import "../patients/owner-list-explorer.css";
type Api = <T>(
  path: string,
  method?: string,
  data?: unknown,
  signal?: AbortSignal,
) => Promise<T>;
const domains = {
  queues: {
    title: "Appointment queues",
    status: ["WAITING", "CALLED", "COMPLETED", "CANCELLED"],
  },
  departments: { title: "Departments", status: ["ACTIVE", "ARCHIVED"] },
  invoices: {
    title: "Fictional invoices",
    status: ["PENDING", "SUCCEEDED", "DECLINED", "REFUNDED"],
  },
  refunds: { title: "Fictional refunds", status: ["REFUNDED"] },
  payments: {
    title: "Fictional payments",
    status: ["SIMULATED_SUCCESS", "SIMULATED_DECLINED"],
  },
  "data-imports": { title: "Synthetic import receipts", status: ["IMPORTED"] },
} as const;
type Kind = keyof typeof domains;
type Result = {
  items: {
    id: string | number;
    title: string;
    status: string;
    observedAt: string;
    illustrativeAmountPaise?: number;
    branchLabel?: string;
    rowCount?: number;
  }[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
  simulationOnly: true;
};
export function CanonicalOperationTools({
  api,
  role,
}: {
  api: Api;
  role: string;
}) {
  const { t: baseT, language } = useLocale();
  const t = (key: string) => operationText(language, key, baseT);
  const choices: Kind[] =
    role === "patient"
      ? ["queues", "invoices", "refunds", "payments"]
      : role === "hospital_admin"
        ? ["departments", "queues"]
        : role === "super_admin"
          ? ["data-imports"]
          : ["queues"];
  const [kind, setKind] = useState<Kind>(choices[0]!);
  const [orgs, setOrgs] = useState<{ id: number; name: string }[]>([]);
  const [org, setOrg] = useState("");
  const [q, setQ] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("recent");
  const [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const seq = useRef(0),
    pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      seq.current++;
      pending.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (role !== "hospital_admin") return;
    let alive = true;
    api<{ id: number; name: string }[]>("/demo-hospital-admin/organizations")
      .then((list) => {
        if (alive) {
          setOrgs(list);
          setOrg(list[0] ? String(list[0].id) : "");
        }
      })
      .catch(() => {
        if (alive) setError("Scoped hospital list unavailable.");
      });
    return () => {
      alive = false;
    };
  }, [api, role]);
  function change(fn: () => void) {
    seq.current++;
    pending.current?.abort();
    setResult(null);
    setError("");
    setBusy(false);
    fn();
  }
  async function load(page = 1) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const run = ++seq.current;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const args = new URLSearchParams({
        page: String(page),
        limit: "10",
        sort,
        status,
      });
      if (q.trim()) args.set("q", q.trim());
      if (kind === "departments") {
        if (!org) throw Error("Select your hospital first.");
        args.set("hospitalId", org);
      }
      const next = await api<Result>(
        "/" + kind + "?" + args,
        "GET",
        undefined,
        controller.signal,
      );
      if (run === seq.current) setResult(next);
    } catch (e) {
      if (run === seq.current)
        setError(
          e instanceof Error ? e.message : "Scoped operations unavailable.",
        );
    } finally {
      if (run === seq.current) setBusy(false);
    }
  }
  return (
    <section
      className="panel ole-panel"
      aria-label={t("Scoped operation lists")}
      aria-busy={busy}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <h2>{t("Scoped operation lists")}</h2>
      <p>
        {t(
          "Fictional training metadata only. No actual payment, clinical service or private records.",
        )}
      </p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label>
          {t("List")}
          <select
            aria-label={t("List")}
            value={kind}
            onChange={(e) =>
              change(() => {
                setKind(e.target.value as Kind);
                setStatus("all");
                setQ("");
              })
            }
          >
            {choices.map((k) => (
              <option value={k} key={k}>
                {t(domains[k].title)}
              </option>
            ))}
          </select>
        </label>
        {kind === "departments" && (
          <label>
            {t("Hospital")}
            <select
              value={org}
              onChange={(e) => change(() => setOrg(e.target.value))}
            >
              <option value="">{t("Choose hospital")}</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Literal title search")}
          <input
            type="search"
            maxLength={100}
            value={q}
            onChange={(e) => change(() => setQ(e.target.value))}
          />
        </label>
        <label>
          {t("Status")}
          <select
            value={status}
            onChange={(e) => change(() => setStatus(e.target.value))}
          >
            <option value="all">{t("All statuses")}</option>
            {domains[kind].status.map((s) => (
              <option key={s} value={s}>
                {t(s.replaceAll("_", " "))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Sort")}
          <select
            value={sort}
            onChange={(e) => change(() => setSort(e.target.value))}
          >
            <option value="recent">{t("Newest first")}</option>
            <option value="oldest">{t("Oldest first")}</option>
            <option value="title">{t("Title")}</option>
          </select>
        </label>
        <button
          className="button primary"
          disabled={busy || (kind === "departments" && !org)}
        >
          {busy ? t("Loading…") : t("Load scoped list")}
        </button>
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
            <div className="ole-results">
              {result.items.map((x) => (
                <article key={String(x.id)}>
                  <strong>{x.title}</strong>
                  <span>
                    {t(x.status.replaceAll("_", " "))} ·{" "}
                    {new Intl.DateTimeFormat(dateLocale(language), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Asia/Kolkata",
                    }).format(new Date(x.observedAt))}{" "}
                    IST
                  </span>
                  {x.illustrativeAmountPaise !== undefined && (
                    <small>
                      {t("Illustrative INR")}{" "}
                      {new Intl.NumberFormat(dateLocale(language), {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      }).format(x.illustrativeAmountPaise / 100)}
                    </small>
                  )}
                  {x.branchLabel && <small>{x.branchLabel}</small>}
                  {x.rowCount !== undefined && (
                    <small>
                      {x.rowCount} {t("rows")}
                    </small>
                  )}
                </article>
              ))}
            </div>
          )}
          <div className="ole-actions">
            <button
              type="button"
              className="button outline"
              disabled={result.meta.page <= 1}
              onClick={() => void load(result.meta.page - 1)}
            >
              {t("Previous page")}
            </button>
            <button
              type="button"
              className="button outline"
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
