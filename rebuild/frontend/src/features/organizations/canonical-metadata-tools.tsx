import { useEffect, useRef, useState } from "react";
import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { operationText } from "../../i18n/operation-locale";
import "../patients/owner-list-explorer.css";

type Api = <T>(
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<T>;
type Kind =
  | "consultations"
  | "prescriptions"
  | "documents"
  | "messages"
  | "inventory"
  | "cart"
  | "lab-reports"
  | "ambulances"
  | "telemedicine"
  | "support"
  | "staff";
const choices: Record<string, Kind[]> = {
  patient: [
    "consultations",
    "prescriptions",
    "documents",
    "messages",
    "cart",
    "lab-reports",
    "ambulances",
    "telemedicine",
  ],
  pharmacist: ["inventory"],
  lab_technician: ["lab-reports"],
  doctor: ["telemedicine"],
  ambulance_operator: ["ambulances"],
  support_executive: ["support"],
  hospital_admin: ["staff"],
};
const labels: Record<Kind, string> = {
  consultations: "Shared consultation training metadata",
  prescriptions: "Shared fictional draft metadata",
  documents: "Own attachment metadata",
  messages: "Own message metadata",
  inventory: "Fictional inventory",
  cart: "Fictional cart",
  "lab-reports": "Fictional report metadata",
  ambulances: "Fictional ambulance exercise metadata",
  telemedicine: "Online appointment rehearsal metadata",
  support: "Scoped support queue metadata",
  staff: "Scoped hospital staff metadata",
};
type Entry = {
  id: string | number;
  title?: string;
  status?: string;
  createdAt?: string;
  observedAt?: string;
  direction?: string;
  quantity?: number;
  sizeBytes?: number;
  kind?: string;
  scenario?: string;
  assignment?: string;
  role?: string;
  branchLabel?: string | null;
};
type Page = {
  items: Entry[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
  simulationOnly: true;
};
type Organization = { id: number; name: string; type: string };
const statuses: Partial<Record<Kind, string[]>> = {
  inventory: ["UNKNOWN_EXPIRY", "EXPIRED", "IN_STOCK", "OUT_OF_STOCK"],
  cart: ["IN_CART"],
  "lab-reports": ["DRAFT", "SHARED"],
  support: ["OPEN", "IN_PROGRESS", "RESOLVED"],
  staff: ["ACTIVE", "RELEASED", "UNASSIGNED"],
};
export function CanonicalMetadataTools({
  api,
  role,
}: {
  api: Api;
  role: string;
}) {
  const { t: baseT, language } = useLocale();
  const t = (key: string) => operationText(language, key, baseT);
  const kinds = choices[role] ?? [];
  const [kind, setKind] = useState<Kind>(kinds[0] ?? "documents");
  const [orgs, setOrgs] = useState<Organization[]>([]),
    [org, setOrg] = useState("");
  const [sort, setSort] = useState("recent"),
    [status, setStatus] = useState("all"),
    [q, setQ] = useState(""),
    [thread, setThread] = useState("appointment");
  const [page, setPage] = useState<Page | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const ctrl = useRef<AbortController | null>(null),
    seq = useRef(0);
  const needsOrg =
    role === "pharmacist" ||
    role === "lab_technician" ||
    role === "hospital_admin";
  useEffect(
    () => () => {
      seq.current++;
      ctrl.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (!needsOrg) return;
    const signal = new AbortController();
    api<{ organizations: Organization[] }>(
      "/workspace",
      "GET",
      undefined,
      signal.signal,
    )
      .then((x) => {
        if (!signal.signal.aborted) {
          const v = x.organizations.filter(
            (o) =>
              o.type ===
              (role === "pharmacist"
                ? "pharmacy"
                : role === "hospital_admin"
                  ? "hospital"
                  : "laboratory"),
          );
          setOrgs(v);
          setOrg(v[0] ? String(v[0].id) : "");
        }
      })
      .catch(() => {
        if (!signal.signal.aborted) setError("Scoped workspace unavailable.");
      });
    return () => signal.abort();
  }, [api, role, needsOrg]);
  function reset(fn: () => void) {
    seq.current++;
    ctrl.current?.abort();
    setBusy(false);
    setPage(null);
    setError("");
    fn();
  }
  async function load(n = 1) {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    const run = ++seq.current;
    setBusy(true);
    setError("");
    setPage(null);
    const p = new URLSearchParams({ page: String(n), limit: "10", sort });
    if (needsOrg && kind !== "staff") p.set("organizationId", org);
    if (kind === "messages") p.set("kind", thread);
    if (statuses[kind]) {
      p.set("status", status);
      if (q.trim()) p.set("q", q.trim());
    }
    try {
      const result = await api<Page>(
        (kind === "staff"
          ? "/demo-hospital-admin/" + org + "/staff"
          : kind === "support"
            ? "/support-workflow/queue/page"
            : "/" + kind) +
          "?" +
          p,
        "GET",
        undefined,
        c.signal,
      );
      if (run === seq.current) setPage(result);
    } catch (e) {
      if (run === seq.current)
        setError(e instanceof Error ? e.message : "Metadata unavailable.");
    } finally {
      if (run === seq.current) setBusy(false);
    }
  }
  if (!kinds.length) return null;
  return (
    <section
      className="panel ole-panel"
      aria-label={t("Scoped training metadata")}
    >
      <h2>{t("Scoped training metadata")}</h2>
      <p>
        {t(
          "Only fictional records in your own account or assigned organization. No private content, real clinical services or dispensing.",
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
          {t("List")}
          <select
            aria-label={t("List")}
            value={kind}
            onChange={(e) =>
              reset(() => {
                setKind(e.target.value as Kind);
                setStatus("all");
                setQ("");
                setSort("recent");
              })
            }
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {t(labels[k])}
              </option>
            ))}
          </select>
        </label>
        {needsOrg && (
          <label>
            {t("Organization")}
            <select
              value={org}
              onChange={(e) => reset(() => setOrg(e.target.value))}
            >
              <option value="">{t("Choose organization")}</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "messages" && (
          <label>
            {t("Message category")}
            <select
              value={thread}
              onChange={(e) => reset(() => setThread(e.target.value))}
            >
              <option value="appointment">{t("Appointment")}</option>
              <option value="support">{t("Support")}</option>
            </select>
          </label>
        )}
        {statuses[kind] && (
          <>
            <label>
              {t("Literal title search")}
              <input
                maxLength={100}
                type="search"
                value={q}
                onChange={(e) => reset(() => setQ(e.target.value))}
              />
            </label>
            <label>
              {t("Status")}
              <select
                value={status}
                onChange={(e) => reset(() => setStatus(e.target.value))}
              >
                <option value="all">{t("All statuses")}</option>
                {statuses[kind]!.map((s) => (
                  <option key={s} value={s}>
                    {t(s.replaceAll("_", " "))}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          {t("Sort")}
          <select
            value={sort}
            onChange={(e) => reset(() => setSort(e.target.value))}
          >
            <option value="recent">{t("Newest first")}</option>
            <option value="oldest">{t("Oldest first")}</option>
            {statuses[kind] && <option value="title">{t("Title")}</option>}
          </select>
        </label>
        <button
          className="button primary"
          disabled={busy || (needsOrg && !org)}
        >
          {busy ? t("Loading…") : t("Load metadata")}
        </button>
      </form>
      {error && <p role="alert">{t(error)}</p>}
      {page && (
        <>
          <p role="status">
            {page.meta.total} {t("matching metadata records · Page")}{" "}
            {page.meta.page}
          </p>
          {!page.items.length ? (
            <p>{t("No matching own records.")}</p>
          ) : (
            <div className="ole-results">
              {page.items.map((x) => (
                <article key={String(x.id)}>
                  <strong>{x.title ?? t(labels[kind])}</strong>
                  <span>
                    {t("Reference")} {x.id}
                  </span>
                  <span>
                    {x.status
                      ? t(x.status.replaceAll("_", " "))
                      : x.direction
                        ? t(x.direction)
                        : ""}{" "}
                    {x.kind ? t(x.kind) : ""}
                  </span>
                  {x.scenario && (
                    <span>{t(x.scenario.replaceAll("_", " "))}</span>
                  )}
                  {x.assignment && <span>{t(x.assignment)}</span>}
                  {x.role && <span>{t(x.role.replaceAll("_", " "))}</span>}
                  {x.branchLabel && <span>{x.branchLabel}</span>}
                  {x.quantity !== undefined && (
                    <span>
                      {t("Quantity")}: {x.quantity}
                    </span>
                  )}
                  {x.sizeBytes !== undefined && (
                    <span>
                      {t("Size in bytes")}: {x.sizeBytes}
                    </span>
                  )}
                  <span>
                    {x.createdAt || x.observedAt
                      ? new Intl.DateTimeFormat(dateLocale(language), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date((x.createdAt ?? x.observedAt)!))
                      : ""}
                  </span>
                </article>
              ))}
            </div>
          )}
          <div className="ole-actions">
            <button
              className="button outline"
              disabled={busy || page.meta.page === 1}
              onClick={() => void load(page.meta.page - 1)}
            >
              {t("Previous")}
            </button>
            <button
              className="button outline"
              disabled={busy || !page.meta.hasMore || page.meta.page >= 100}
              onClick={() => void load(page.meta.page + 1)}
            >
              {t("Next")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
