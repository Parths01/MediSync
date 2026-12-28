import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { hospitalAdminText } from "../../i18n/hospital-admin-locale";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./hospital-administration-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Org = { id: number; name: string };
type Branch = {
  id: number;
  label: string;
  city: string;
  status: string;
  activeStaffCount: number;
  departmentCount: number;
  roomCount: number;
};
type Department = {
  id: number;
  branchId: number;
  label: string;
  type: string;
  status: string;
  activeStaffCount: number;
};
type Hours = {
  day: number;
  closed: boolean;
  opensAt: string | null;
  closesAt: string | null;
};
type Settings = {
  appointmentsOpen: boolean;
  trainingIntakeOpen: boolean;
  staffSchedulingOpen: boolean;
};
type Equipment = { id: number; label: string; status: string };
type Maintenance = {
  id: number;
  equipmentId: number;
  plannedDate: string;
  status: "PLANNED" | "COMPLETED" | "CANCELLED";
};
type Room = { id: number; branchId: number; label: string; status: string };
type Session = {
  id: number;
  roomId: number;
  date: string;
  startsAt: string;
  endsAt: string;
  status: "PLANNED" | "COMPLETED" | "CANCELLED";
};
type Staff = { id: number; displayName: string; role: string };
type Assignment = {
  staffId: number;
  branchId: number;
  departmentId: number;
  status: "ACTIVE" | "RELEASED";
};
type Data = {
  staff: Staff[];
  staffAssignments: Assignment[];
  branches: Branch[];
  departments: Department[];
  hours: Hours[];
  settings: Settings;
  equipment: Equipment[];
  maintenance: Maintenance[];
  rooms: Room[];
  roomSessions: Session[];
  summary: {
    staffCount: number;
    activeShiftCount: number;
    availableBeds: number;
    reservedBeds: number;
    maintenancePending: number;
    plannedRoomSessions: number;
  };
};
const prefix = "/demo-hospital-admin";
const cities = [
  "Pune",
  "Mumbai",
  "Bengaluru",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Kolkata",
  "Jaipur",
  "Nagpur",
  "Ahmedabad",
];
const weekday = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const departmentTypes = {
  administration: "Administration",
  outpatient_training: "Outpatient training",
  lab_training: "Lab training",
  facility: "Facility",
};
const settingsLabels = {
  appointmentsOpen: "Training appointment flag",
  trainingIntakeOpen: "Training intake flag",
  staffSchedulingOpen: "Training staff scheduling flag",
};
const today = (offset = 0) =>
  new Date(Date.now() + 19800000 + 86400000 * offset)
    .toISOString()
    .slice(0, 10);
const labelOf = (
  items: { id: number; label: string }[],
  id: number,
  t: (key: string) => string,
) =>
  items.find((x) => String(x.id) === String(id))?.label ||
  t("Training reference") + " " + id;
const sessionEnded = (r: Session) =>
  Date.parse(r.date + "T" + r.endsAt + ":00+05:30") <= Date.now();
const human = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const err = (e: unknown) =>
  e instanceof Error
    ? e.message
    : "Unable to complete training administration request.";
function Select({
  name,
  label,
  items,
  disabled = false,
}: {
  name: string;
  label: string;
  items: { id: number; label: string }[];
  disabled?: boolean;
}) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => hospitalAdminText(language, key, baseT);
  return (
    <label>
      {t(label)}
      <select name={name} aria-label={t(label)} required disabled={disabled}>
        <option value="">{t("Choose")}</option>
        {items.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </select>
    </label>
  );
}
function DayHours({
  entry,
  busy,
  onSave,
}: {
  entry: Hours;
  busy: boolean;
  onSave: (entry: Hours) => void;
}) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => hospitalAdminText(language, key, baseT);
  const [closed, setClosed] = useState(entry.closed),
    [opens, setOpens] = useState(entry.opensAt || "09:00"),
    [closes, setCloses] = useState(entry.closesAt || "17:00");
  useEffect(() => {
    setClosed(entry.closed);
    setOpens(entry.opensAt || "09:00");
    setCloses(entry.closesAt || "17:00");
  }, [entry.closed, entry.opensAt, entry.closesAt]);
  return (
    <form
      className="ha-row"
      aria-label={t(weekday[entry.day]!) + " " + t("training hours")}
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          day: entry.day,
          closed,
          opensAt: closed ? null : opens,
          closesAt: closed ? null : closes,
        });
      }}
    >
      <h4>{t(weekday[entry.day]!)}</h4>
      <p>
        {entry.closed ? t("Closed") : `${entry.opensAt}–${entry.closesAt} IST`}
      </p>
      <label className="ha-check">
        <input
          type="checkbox"
          checked={closed}
          onChange={(e) => setClosed(e.target.checked)}
          disabled={busy}
        />
        {t("Closed (training)")}
      </label>
      {!closed && (
        <>
          <label>
            {t("Opens (IST)")}
            <input
              type="time"
              required
              value={opens}
              onChange={(e) => setOpens(e.target.value)}
              disabled={busy}
            />
          </label>
          <label>
            {t("Closes (IST)")}
            <input
              type="time"
              required
              value={closes}
              onChange={(e) => setCloses(e.target.value)}
              disabled={busy}
            />
          </label>
        </>
      )}
      <button
        className="button outline"
        disabled={busy || (!closed && (!opens || !closes || opens >= closes))}
      >
        {t("Save training hours")}
      </button>
    </form>
  );
}
export function HospitalAdministrationTools({ api }: { api: Api }) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => hospitalAdminText(language, key, baseT);
  const [orgs, setOrgs] = useState<Org[]>([]),
    [org, setOrg] = useState(""),
    [data, setData] = useState<Data | null>(null),
    [orgLoading, setOrgLoading] = useState(true),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [staffBranch, setStaffBranch] = useState(""),
    [staffDepartment, setStaffDepartment] = useState(""),
    [staffId, setStaffId] = useState("");
  const seq = useRef(0);
  const loadOrganizations = useCallback(async () => {
    setOrgLoading(true);
    setError("");
    try {
      const rows = await api<Org[]>(prefix + "/organizations");
      setOrgs(rows);
      setOrg((old) =>
        rows.some((r) => String(r.id) === old)
          ? old
          : rows.length
            ? String(rows[0].id)
            : "",
      );
    } catch (e) {
      setError(err(e));
    } finally {
      setOrgLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void loadOrganizations();
  }, [loadOrganizations]);
  const load = useCallback(async () => {
    const run = ++seq.current;
    setData(null);
    setSettings(null);
    setError("");
    if (!org) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = await api<Data>(prefix + "/" + org);
      if (seq.current === run) {
        setData(result);
        setSettings(result.settings);
      }
    } catch (e) {
      if (seq.current === run) setError(err(e));
    } finally {
      if (seq.current === run) setLoading(false);
    }
  }, [api, org]);
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  async function update(
    path: string,
    method: string,
    payload: unknown,
    done: string,
  ) {
    if (!org || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(prefix + "/" + org + path, method, payload);
      await load();
      setSuccess(done);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(
    e: FormEvent<HTMLFormElement>,
    path: string,
    make: (f: FormData) => unknown,
    done: string,
  ) {
    e.preventDefault();
    const form = e.currentTarget;
    void update(path, "POST", make(new FormData(form)), done);
  }
  const active = (items: { id: number; label: string; status: string }[]) =>
    items.filter((x) => x.status === "ACTIVE");
  return (
    <section
      className="panel ha-panel"
      aria-labelledby="ha-title"
      aria-busy={busy || loading || orgLoading}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <div className="ha-heading">
        <div>
          <span className="kicker">{t("Synthetic administration only")}</span>
          <h2 id="ha-title">{t("Training hospital administration")}</h2>
        </div>
        <button
          className="button outline"
          disabled={loading || busy || orgLoading}
          onClick={() => void (org ? load() : loadOrganizations())}
        >
          {t("Refresh training administration")}
        </button>
      </div>
      <p>
        {t(
          "Administrative simulation for scoped fictional organizations. No actual hospital branch, operating room, medical procedure, equipment readiness, emergency service, real patient or staff management. Flags and counts are illustrative, not real availability.",
        )}
      </p>
      {error && (
        <p role="alert" className="ha-error">
          {t(error)}
        </p>
      )}
      {success && (
        <p role="status" className="ha-success">
          {t(success)}
        </p>
      )}
      {orgLoading ? (
        <p role="status">{t("Loading scoped organizations…")}</p>
      ) : (
        <label>
          {t("Administration organization")}
          <select
            aria-label={t("Administration organization")}
            value={org}
            onChange={(e) => {
              setOrg(e.target.value);
              setSuccess("");
              setStaffBranch("");
              setStaffDepartment("");
              setStaffId("");
            }}
            disabled={busy || loading}
          >
            <option value="">{t("Choose training organization")}</option>
            {orgs.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {loading ? (
        <p role="status">{t("Loading administration…")}</p>
      ) : !data ? (
        <p>{t("No organization administration data available.")}</p>
      ) : (
        <>
          <section
            className="ha-section"
            aria-label={t("Training operational summary")}
          >
            <h3>{t("Scoped operational summary")}</h3>
            <dl className="ha-stats">
              {Object.entries({
                "Synthetic staff": data.summary.staffCount,
                "Active training shifts": data.summary.activeShiftCount,
                "Illustrative available beds": data.summary.availableBeds,
                "Illustrative reserved beds": data.summary.reservedBeds,
                "Planned maintenance logs": data.summary.maintenancePending,
                "Planned room sessions": data.summary.plannedRoomSessions,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>
                    {language === "en"
                      ? v
                      : new Intl.NumberFormat(dateLocale(language)).format(v)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section
            className="ha-section"
            aria-label={t("Training branch catalog")}
          >
            <h3>{t("Fictional branch catalog")}</h3>
            <form
              className="ha-form"
              aria-label={t("Create training branch")}
              onSubmit={(e) =>
                submit(
                  e,
                  "/branches",
                  (f) => ({ label: f.get("label"), city: f.get("city") }),
                  "Training branch recorded.",
                )
              }
            >
              <label>
                {t("Branch label")}
                <input
                  name="label"
                  required
                  maxLength={80}
                  placeholder={t("Demo Branch Example")}
                />
              </label>
              <label>
                {t("Branch city")}
                <select aria-label={t("Branch city")} name="city" required>
                  {cities.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <button className="button primary" disabled={busy}>
                {t("Record training branch")}
              </button>
            </form>
            <div className="ha-list">
              {data.branches.map((b) => (
                <article
                  className="ha-row"
                  key={b.id}
                  aria-label={t("Training branch") + " " + b.id}
                >
                  <h4>{b.label}</h4>
                  <p>
                    {b.city} · {t(human(b.status))}
                  </p>
                  <p>
                    {b.activeStaffCount} {t("assigned fictional staff ·")}{" "}
                    {b.departmentCount} {t("departments ·")} {b.roomCount}{" "}
                    {t("rooms")}
                  </p>
                  {b.status === "ACTIVE" && (
                    <button
                      className="button outline"
                      disabled={
                        busy ||
                        b.activeStaffCount > 0 ||
                        b.departmentCount > 0 ||
                        b.roomCount > 0
                      }
                      onClick={() =>
                        void update(
                          "/branches/" + b.id + "/archive",
                          "PATCH",
                          { confirmArchive: true },
                          "Training branch archived.",
                        )
                      }
                    >
                      {t("Archive empty branch")}
                    </button>
                  )}
                </article>
              ))}
            </div>
            {!data.branches.length && <p>{t("No training branches yet.")}</p>}
          </section>
          <section
            className="ha-section"
            aria-label={t("Training department catalog")}
          >
            <h3>{t("Fictional department catalog")}</h3>
            <form
              className="ha-form"
              aria-label={t("Create training department")}
              onSubmit={(e) =>
                submit(
                  e,
                  "/departments",
                  (f) => ({
                    branchId: Number(f.get("branchId")),
                    label: f.get("label"),
                    type: f.get("type"),
                  }),
                  "Training department recorded.",
                )
              }
            >
              <Select
                name="branchId"
                label={t("Department branch")}
                items={active(data.branches)}
              />
              <label>
                {t("Department label")}
                <input
                  name="label"
                  required
                  maxLength={80}
                  placeholder={t("Demo Department Example")}
                />
              </label>
              <label>
                {t("Department type")}
                <select aria-label={t("Department type")} name="type">
                  {Object.entries(departmentTypes).map(([v, k]) => (
                    <option key={v} value={v}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="button primary"
                disabled={busy || active(data.branches).length === 0}
              >
                {t("Record training department")}
              </button>
            </form>
            <div className="ha-list">
              {data.departments.map((d) => (
                <article
                  className="ha-row"
                  key={d.id}
                  aria-label={t("Training department") + " " + d.id}
                >
                  <h4>{d.label}</h4>
                  <p>
                    {labelOf(data.branches, d.branchId, t)} · {t(human(d.type))}{" "}
                    · {t(human(d.status))}
                  </p>
                  <p>
                    {d.activeStaffCount} {t("assigned fictional staff")}
                  </p>
                  {d.status === "ACTIVE" && (
                    <button
                      className="button outline"
                      disabled={busy || d.activeStaffCount > 0}
                      onClick={() =>
                        void update(
                          "/departments/" + d.id + "/archive",
                          "PATCH",
                          { confirmArchive: true },
                          "Training department archived.",
                        )
                      }
                    >
                      {t("Archive empty department")}
                    </button>
                  )}
                </article>
              ))}
            </div>
            {!data.departments.length && (
              <p>{t("No training departments yet.")}</p>
            )}
          </section>
          <section
            className="ha-section"
            aria-label={t("Training workforce assignment")}
          >
            <h3>{t("Fictional branch workforce")}</h3>
            <p>
              {t(
                "Administrative association of existing scoped synthetic accounts only. Not employment, actual staffing levels, qualifications or care readiness.",
              )}
            </p>
            <form
              className="ha-form"
              aria-label={t("Assign fictional staff")}
              onSubmit={(e) => {
                e.preventDefault();
                void update(
                  "/staff-assignments/" + staffId,
                  "PATCH",
                  {
                    branchId: Number(staffBranch),
                    departmentId: Number(staffDepartment),
                  },
                  "Training staff assignment saved.",
                );
              }}
            >
              <label>
                {t("Assignment training staff")}
                <select
                  aria-label={t("Assignment training staff")}
                  required
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  disabled={busy}
                >
                  <option value="">{t("Choose staff")}</option>
                  {data.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName} · {t(human(s.role))}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Assignment branch")}
                <select
                  aria-label={t("Assignment branch")}
                  required
                  value={staffBranch}
                  onChange={(e) => {
                    setStaffBranch(e.target.value);
                    setStaffDepartment("");
                  }}
                  disabled={busy}
                >
                  <option value="">{t("Choose branch")}</option>
                  {active(data.branches).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Assignment department")}
                <select
                  aria-label={t("Assignment department")}
                  required
                  value={staffDepartment}
                  onChange={(e) => setStaffDepartment(e.target.value)}
                  disabled={busy}
                >
                  <option value="">{t("Choose department")}</option>
                  {active(data.departments)
                    .filter(
                      (d) =>
                        String(
                          data.departments.find((x) => x.id === d.id)?.branchId,
                        ) === staffBranch,
                    )
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                </select>
              </label>
              <button
                className="button primary"
                disabled={busy || !staffId || !staffBranch || !staffDepartment}
              >
                {t("Save training staff assignment")}
              </button>
            </form>
            <div className="ha-list">
              {data.staffAssignments.map((a) => (
                <article
                  className="ha-row"
                  key={a.staffId}
                  aria-label={t("Training staff assignment") + " " + a.staffId}
                >
                  <h4>
                    {data.staff.find((s) => String(s.id) === String(a.staffId))
                      ?.displayName || "Fictional staff reference"}
                  </h4>
                  <p>
                    {labelOf(data.branches, a.branchId, t)} ·{" "}
                    {labelOf(data.departments, a.departmentId, t)} ·{" "}
                    {t(human(a.status))}
                  </p>
                  {a.status === "ACTIVE" && (
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() =>
                        void update(
                          "/staff-assignments/" + a.staffId,
                          "DELETE",
                          undefined,
                          "Training staff assignment released.",
                        )
                      }
                    >
                      {t("Release training staff")}
                    </button>
                  )}
                </article>
              ))}
            </div>
            {!data.staffAssignments.length && (
              <p>{t("No fictional staff assignments yet.")}</p>
            )}
          </section>
          <section
            className="ha-section"
            aria-label={t("Training hours and service flags")}
          >
            <h3>{t("Illustrative hours and fixed service flags")}</h3>
            <p>
              {t(
                "Hours are synthetic schedule metadata. Flags control creation of corresponding new local demo workflows only; existing records remain unchanged. Neither represents real service or staff attendance.",
              )}
            </p>
            <div className="ha-list">
              {weekday.map((_, day) => (
                <DayHours
                  key={day}
                  entry={
                    data.hours.find((h) => h.day === day) || {
                      day,
                      closed: true,
                      opensAt: null,
                      closesAt: null,
                    }
                  }
                  busy={busy}
                  onSave={(entry) =>
                    void update(
                      "/hours",
                      "PATCH",
                      entry,
                      "Training hours saved.",
                    )
                  }
                />
              ))}
            </div>
            {settings && (
              <form
                className="ha-form"
                aria-label={t("Training configuration flags")}
                onSubmit={(e) => {
                  e.preventDefault();
                  void update(
                    "/settings",
                    "PATCH",
                    settings,
                    "Training flags saved.",
                  );
                }}
              >
                {Object.entries(settingsLabels).map(([k, l]) => (
                  <label className="ha-check" key={k}>
                    <input
                      type="checkbox"
                      checked={settings[k as keyof Settings]}
                      onChange={(e) =>
                        setSettings({ ...settings, [k]: e.target.checked })
                      }
                      disabled={busy}
                    />
                    {t(l)}
                  </label>
                ))}
                <button className="button primary" disabled={busy}>
                  {t("Save training flags")}
                </button>
              </form>
            )}
          </section>
          <section
            className="ha-section"
            aria-label={t("Training maintenance logs")}
          >
            <h3>{t("Fictional maintenance logs")}</h3>
            <p>
              {t(
                "Administrative scheduling record only; completion does not certify any actual equipment or safety.",
              )}
            </p>
            <form
              className="ha-form"
              aria-label={t("Plan training maintenance")}
              onSubmit={(e) =>
                submit(
                  e,
                  "/maintenance",
                  (f) => ({
                    equipmentId: Number(f.get("equipmentId")),
                    plannedDate: f.get("plannedDate"),
                  }),
                  "Training maintenance planned.",
                )
              }
            >
              <Select
                name="equipmentId"
                label={t("Maintenance training equipment")}
                items={data.equipment.filter((x) => x.status !== "RETIRED")}
              />
              <label>
                {t("Maintenance date (IST)")}
                <input
                  name="plannedDate"
                  type="date"
                  required
                  min={today()}
                  max={today(90)}
                />
              </label>
              <button
                className="button primary"
                disabled={
                  busy || data.equipment.every((x) => x.status === "RETIRED")
                }
              >
                {t("Plan training maintenance")}
              </button>
            </form>
            <div className="ha-list">
              {data.maintenance.map((m) => (
                <article
                  className="ha-row"
                  key={m.id}
                  aria-label={t("Training maintenance") + " " + m.id}
                >
                  <h4>{labelOf(data.equipment, m.equipmentId, t)}</h4>
                  <p>
                    {language === "en"
                      ? m.plannedDate
                      : new Intl.DateTimeFormat(dateLocale(language), {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        }).format(new Date(m.plannedDate + "T00:00:00Z"))}{" "}
                    · {t(human(m.status))}
                  </p>
                  {m.status === "PLANNED" && (
                    <div className="ha-actions">
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() =>
                          void update(
                            "/maintenance/" + m.id,
                            "PATCH",
                            { status: "COMPLETED" },
                            "Training maintenance marked complete.",
                          )
                        }
                      >
                        {t("Complete log")}
                      </button>
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() =>
                          void update(
                            "/maintenance/" + m.id,
                            "PATCH",
                            { status: "CANCELLED" },
                            "Training maintenance cancelled.",
                          )
                        }
                      >
                        {t("Cancel log")}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            {!data.maintenance.length && <p>{t("No maintenance logs yet.")}</p>}
          </section>
          <section
            className="ha-section"
            aria-label={t("Training room schedule")}
          >
            <h3>{t("Fictional room schedule")}</h3>
            <p>
              {t(
                "Practice room and time-slot metadata only. No procedure, theatre readiness, patient, booking of actual care, clinical equipment or safety status.",
              )}
            </p>
            <form
              className="ha-form"
              aria-label={t("Create training room")}
              onSubmit={(e) =>
                submit(
                  e,
                  "/rooms",
                  (f) => ({
                    branchId: Number(f.get("branchId")),
                    label: f.get("label"),
                  }),
                  "Training room recorded.",
                )
              }
            >
              <Select
                name="branchId"
                label={t("Room branch")}
                items={active(data.branches)}
              />
              <label>
                {t("Room label")}
                <input
                  name="label"
                  maxLength={80}
                  required
                  placeholder={t("Demo Room Example")}
                />
              </label>
              <button
                className="button primary"
                disabled={busy || active(data.branches).length === 0}
              >
                {t("Record training room")}
              </button>
            </form>
            <div className="ha-list">
              {data.rooms.map((r) => (
                <article
                  className="ha-row"
                  aria-label={t("Training room") + " " + r.id}
                  key={r.id}
                >
                  <h4>{r.label}</h4>
                  <p>
                    {labelOf(data.branches, r.branchId, t)} ·{" "}
                    {t(human(r.status))}
                  </p>
                  {r.status === "ACTIVE" && (
                    <button
                      className="button outline"
                      disabled={
                        busy ||
                        data.roomSessions.some(
                          (s) =>
                            String(s.roomId) === String(r.id) &&
                            s.status === "PLANNED",
                        )
                      }
                      onClick={() =>
                        void update(
                          "/rooms/" + r.id + "/archive",
                          "PATCH",
                          { confirmArchive: true },
                          "Training room archived.",
                        )
                      }
                    >
                      {t("Archive empty room")}
                    </button>
                  )}
                </article>
              ))}
            </div>
            <form
              className="ha-form"
              aria-label={t("Plan training room session")}
              onSubmit={(e) =>
                submit(
                  e,
                  "/room-sessions",
                  (f) => ({
                    roomId: Number(f.get("roomId")),
                    date: f.get("date"),
                    startsAt: f.get("startsAt"),
                    endsAt: f.get("endsAt"),
                  }),
                  "Training room session planned.",
                )
              }
            >
              <Select
                name="roomId"
                label={t("Session training room")}
                items={active(data.rooms)}
              />
              <label>
                {t("Room session date (IST)")}
                <input
                  name="date"
                  type="date"
                  required
                  min={today()}
                  max={today(90)}
                />
              </label>
              <label>
                {t("Session start (IST)")}
                <input
                  name="startsAt"
                  type="time"
                  required
                  defaultValue="09:00"
                />
              </label>
              <label>
                {t("Session end (IST)")}
                <input
                  name="endsAt"
                  type="time"
                  required
                  defaultValue="10:00"
                />
              </label>
              <button
                className="button primary"
                disabled={busy || active(data.rooms).length === 0}
              >
                {t("Plan training room session")}
              </button>
            </form>
            <div className="ha-list">
              {data.roomSessions.map((r) => (
                <article
                  className="ha-row"
                  key={r.id}
                  aria-label={t("Training room session") + " " + r.id}
                >
                  <h4>{labelOf(data.rooms, r.roomId, t)}</h4>
                  <p>
                    {language === "en"
                      ? r.date
                      : new Intl.DateTimeFormat(dateLocale(language), {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        }).format(new Date(r.date + "T00:00:00Z"))}{" "}
                    · {r.startsAt}–{r.endsAt} IST · {t(human(r.status))}
                  </p>
                  {r.status === "PLANNED" && (
                    <div className="ha-actions">
                      <button
                        className="button outline"
                        disabled={busy || !sessionEnded(r)}
                        onClick={() =>
                          void update(
                            "/room-sessions/" + r.id,
                            "PATCH",
                            { status: "COMPLETED" },
                            "Training room session marked complete.",
                          )
                        }
                      >
                        {t("Complete session log")}
                      </button>
                      {!sessionEnded(r) && (
                        <small>
                          {t(
                            "Completion is available after the scheduled end time (IST).",
                          )}
                        </small>
                      )}
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() =>
                          void update(
                            "/room-sessions/" + r.id,
                            "PATCH",
                            { status: "CANCELLED" },
                            "Training room session cancelled.",
                          )
                        }
                      >
                        {t("Cancel room session")}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            {!data.roomSessions.length && (
              <p>{t("No training room sessions yet.")}</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
