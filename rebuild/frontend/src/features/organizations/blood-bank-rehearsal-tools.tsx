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
type Org = { id: number; name: string };
type Item = {
  id: number;
  organizationId: number;
  scenario: string;
  status: "RECORDED" | "ARCHIVED";
  createdAt: string;
  archivedAt: string | null;
};
type List = {
  items: Item[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
  simulationOnly: true;
  service: "ADMINISTRATIVE_REHEARSAL_ONLY";
};
const scenarioOptions = [
  "CATALOG_LAYOUT",
  "LABEL_FORMAT",
  "PAPERWORK_REVIEW",
] as const;
export function BloodBankRehearsalTools({ api }: { api: Api }) {
  const { language, t: base } = useLocale();
  const t = (x: string) => operationText(language, x, base);
  const [orgs, setOrgs] = useState<Org[]>([]),
    [org, setOrg] = useState(""),
    [scenario, setScenario] = useState<(typeof scenarioOptions)[number]>(
      scenarioOptions[0],
    ),
    [status, setStatus] = useState(""),
    [confirm, setConfirm] = useState(false),
    [archive, setArchive] = useState(false),
    [data, setData] = useState<List | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    let alive = true;
    api<Org[]>("/demo-hospital-admin/organizations")
      .then((v) => {
        if (alive) setOrgs(v);
      })
      .catch(() => {
        if (alive) setError("Scoped hospital list unavailable.");
      });
    return () => {
      alive = false;
      seq.current++;
    };
  }, [api]);
  function reset(fn: () => void) {
    seq.current++;
    setData(null);
    setBusy(false);
    setConfirm(false);
    setArchive(false);
    setNotice("");
    setError("");
    fn();
  }
  async function load(page = 1) {
    const n = ++seq.current;
    setBusy(true);
    setError("");
    const p = new URLSearchParams({
      organizationId: org,
      page: String(page),
      limit: "10",
    });
    if (status) p.set("status", status);
    try {
      const result = await api<List>("/blood-banks?" + p);
      if (n === seq.current) setData(result);
    } catch (e) {
      if (n === seq.current)
        setError(e instanceof Error ? e.message : "Rehearsals unavailable.");
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  async function action(id?: number) {
    if (!org || busy || (id === undefined ? !confirm : !archive)) return;
    const n = ++seq.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (id === undefined)
        await api("/blood-banks", "POST", {
          organizationId: Number(org),
          scenario,
          confirmFictional: true,
        });
      else
        await api("/blood-banks/" + id + "/archive", "PATCH", {
          organizationId: Number(org),
          confirmArchive: true,
        });
      if (n === seq.current) {
        setNotice(
          id === undefined
            ? "Fictional checklist recorded."
            : "Fictional checklist archived.",
        );
        setConfirm(false);
        setArchive(false);
        await load();
      }
    } catch (e) {
      if (n === seq.current)
        setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  return (
    <section
      className="panel ole-panel"
      aria-label={t("Fictional blood-bank administration rehearsal")}
    >
      <h2>{t("Fictional blood-bank administration rehearsal")}</h2>
      <p>
        {t(
          "Practice catalog layout, labeling formats and paperwork only. No blood inventory, compatibility, donations, clinical services or real supplies.",
        )}
      </p>
      <form
        className="ole-form"
        aria-label={t("Record fictional checklist")}
        onSubmit={(e) => {
          e.preventDefault();
          void action();
        }}
      >
        <label>
          {t("Hospital")}
          <select
            aria-label={t("Hospital")}
            value={org}
            disabled={busy}
            required
            onChange={(e) => reset(() => setOrg(e.target.value))}
          >
            <option value="">{t("Choose hospital")}</option>
            {orgs.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Scenario")}
          <select
            aria-label={t("Scenario")}
            value={scenario}
            disabled={busy}
            onChange={(e) => {
              setScenario(e.target.value as typeof scenario);
              setConfirm(false);
            }}
          >
            {scenarioOptions.map((x) => (
              <option key={x} value={x}>
                {t(x.replaceAll("_", " "))}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={confirm}
            disabled={busy}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          {t("I confirm this is a fictional paperwork exercise only.")}
        </label>
        <button className="button primary" disabled={busy || !org || !confirm}>
          {t("Record fictional checklist")}
        </button>
      </form>
      <div className="ole-form">
        <label>
          {t("Status")}
          <select
            aria-label={t("Checklist status")}
            disabled={busy}
            value={status}
            onChange={(e) => reset(() => setStatus(e.target.value))}
          >
            <option value="">{t("All statuses")}</option>
            <option value="RECORDED">{t("RECORDED")}</option>
            <option value="ARCHIVED">{t("ARCHIVED")}</option>
          </select>
        </label>
        <button
          className="button outline"
          disabled={busy || !org}
          onClick={() => void load()}
        >
          {t("Load fictional checklists")}
        </button>
      </div>
      {error && <p role="alert">{t(error)}</p>}
      {notice && <p role="status">{t(notice)}</p>}
      {data && (
        <>
          <p>
            {data.meta.total} · {t("Page")} {data.meta.page}
          </p>
          {!data.items.length ? (
            <p>{t("No matching own records.")}</p>
          ) : (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={archive}
                  disabled={busy}
                  onChange={(e) => setArchive(e.target.checked)}
                />
                {t("I confirm archiving a fictional checklist.")}
              </label>
              <div className="ole-results">
                {data.items.map((x) => (
                  <article
                    key={x.id}
                    data-testid={"fictional-checklist-" + x.id}
                  >
                    <strong>{t(x.scenario.replaceAll("_", " "))}</strong>
                    <span>
                      {t(x.status)} ·{" "}
                      {new Intl.DateTimeFormat(dateLocale(language), {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }).format(new Date(x.createdAt))}
                    </span>
                    {x.status === "RECORDED" && (
                      <button
                        className="button outline"
                        disabled={busy || !archive}
                        onClick={() => void action(x.id)}
                      >
                        {t("Archive fictional checklist")}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
          <div className="ole-actions">
            <button
              className="button outline"
              disabled={busy || data.meta.page === 1}
              onClick={() => void load(data.meta.page - 1)}
            >
              {t("Previous")}
            </button>
            <button
              className="button outline"
              disabled={busy || !data.meta.hasMore || data.meta.page >= 100}
              onClick={() => void load(data.meta.page + 1)}
            >
              {t("Next")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
