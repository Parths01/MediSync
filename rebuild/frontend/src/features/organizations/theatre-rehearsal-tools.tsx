import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./hospital-administration-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Page<T> = { items: T[]; nextAfterId: number | null; synthetic: true };
type Theatre = { id: number; theatreCode: string };
type Reservation = {
  id: number;
  theatreId: number;
  theatreCode: string;
  rehearsalDate: string;
  startsAt: string;
  endsAt: string;
  purpose: string;
  status: "RESERVED" | "CANCELLED";
};
type Org = { id: number; name: string };
const labels: Record<string, string> = {
  ROOM_LAYOUT: "Room layout",
  ACCESS_WALKTHROUGH: "Access walkthrough",
  INVENTORY_CHECK: "Inventory check",
};
const prefix = "/demo-theatre-rehearsal";
const today = (n = 0) =>
  new Date(Date.now() + 19_800_000 + n * 86_400_000).toISOString().slice(0, 10);
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Rehearsal request unavailable.";
const quarterHours = Array.from(
  { length: 96 },
  (_, i) =>
    `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`,
);
function Times({
  name,
  label,
  defaultValue,
}: {
  name: string;
  label: string;
  defaultValue: string;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={defaultValue}>
        {quarterHours.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
    </label>
  );
}
export function TheatreRehearsalTools({ api }: { api: Api }) {
  const [orgs, setOrgs] = useState<Org[]>([]),
    [org, setOrg] = useState("");
  const [theatres, setTheatres] = useState<Page<Theatre> | null>(null),
    [reservations, setReservations] = useState<Page<Reservation> | null>(null);
  const [status, setStatus] = useState(""),
    [date, setDate] = useState("");
  const [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [theatreAfter, setTheatreAfter] = useState(0),
    [scheduleAfter, setScheduleAfter] = useState(0);
  const run = useRef(0);
  useEffect(() => {
    let alive = true;
    api<Org[]>("/demo-hospital-admin/organizations")
      .then((result) => {
        if (alive) {
          setOrgs(result);
          setOrg(result[0] ? String(result[0].id) : "");
        }
      })
      .catch((e) => {
        if (alive) setError(errorText(e));
      });
    return () => {
      alive = false;
    };
  }, [api]);
  const load = useCallback(async () => {
    if (!org) return;
    const epoch = ++run.current;
    setLoading(true);
    setTheatres(null);
    setReservations(null);
    setError("");
    const t = new URLSearchParams({ limit: "25" }),
      s = new URLSearchParams({ limit: "25" });
    if (theatreAfter) t.set("afterId", String(theatreAfter));
    if (scheduleAfter) s.set("afterId", String(scheduleAfter));
    if (status) s.set("status", status);
    if (date) s.set("rehearsalDate", date);
    try {
      const [r1, r2] = await Promise.all([
        api<Page<Theatre>>(prefix + "/" + org + "/theatres?" + t),
        api<Page<Reservation>>(prefix + "/" + org + "/schedules?" + s),
      ]);
      if (epoch === run.current) {
        setTheatres(r1);
        setReservations(r2);
      }
    } catch (e) {
      if (epoch === run.current) setError(errorText(e));
    } finally {
      if (epoch === run.current) setLoading(false);
    }
  }, [api, org, theatreAfter, scheduleAfter, status, date]);
  useEffect(() => {
    void load();
    return () => {
      run.current++;
    };
  }, [load]);
  async function update(
    path: string,
    method: string,
    body: unknown,
    message: string,
  ) {
    if (!org || busy || loading) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await api(prefix + "/" + org + path, method, body);
      await load();
      setNotice(message);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void update(
      "/theatres",
      "POST",
      { theatreCode: f.get("theatreCode"), confirmFictional: f.has("confirm") },
      "Fictional theatre recorded.",
    );
  }
  function reserve(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void update(
      "/schedules",
      "POST",
      {
        theatreId: Number(f.get("theatreId")),
        rehearsalDate: f.get("rehearsalDate"),
        startsAt: f.get("startsAt"),
        endsAt: f.get("endsAt"),
        purpose: f.get("purpose"),
        confirmFictional: f.has("confirm"),
      },
      "Fictional rehearsal reserved.",
    );
  }
  const disabled = busy || loading;
  return (
    <section
      className="panel ha-panel"
      aria-labelledby="theatre-rehearsal-title"
    >
      <div className="ha-heading">
        <div>
          <span className="kicker">Synthetic facility exercise</span>
          <h2 id="theatre-rehearsal-title">Fictional theatre rehearsal</h2>
        </div>
        <button
          className="button outline"
          disabled={disabled || !org}
          onClick={() => void load()}
        >
          Refresh rehearsals
        </button>
      </div>
      <p>
        Reserved time belongs to a fictional room for nonclinical space, access,
        and inventory exercises only. This does not schedule surgery,
        procedures, actual staff or patients, and does not establish readiness
        or safety.
      </p>
      {error && (
        <p className="ha-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="ha-success" role="status">
          {notice}
        </p>
      )}
      <label>
        Rehearsal training organization
        <select
          value={org}
          disabled={disabled}
          onChange={(e) => {
            setOrg(e.target.value);
            setTheatreAfter(0);
            setScheduleAfter(0);
            setNotice("");
          }}
        >
          <option value="">Choose training organization</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      {org && (
        <>
          <form
            className="ha-form"
            aria-label="Add fictional theatre"
            onSubmit={create}
          >
            <label>
              Fictional theatre code
              <input
                name="theatreCode"
                pattern="T[0-9]{2,8}"
                placeholder="T01"
                maxLength={9}
                required
                disabled={disabled}
              />
            </label>
            <label className="ha-check">
              <input
                type="checkbox"
                name="confirm"
                required
                disabled={disabled}
              />
              I confirm this resource is fictional.
            </label>
            <button className="button primary" disabled={disabled}>
              Add fictional theatre
            </button>
          </form>
          {loading && <p role="status">Loading scoped rehearsals…</p>}
          {theatres && (
            <section className="ha-section">
              <h3>Fictional rehearsal rooms</h3>
              <div className="ha-list">
                {theatres.items.map((t) => (
                  <article className="ha-row" key={t.id}>
                    Theatre {t.theatreCode}
                  </article>
                ))}
              </div>
              {!theatres.items.length && (
                <p>No fictional rooms on this page.</p>
              )}
              <div className="ha-actions">
                <button
                  className="button outline"
                  disabled={disabled || !theatreAfter}
                  onClick={() => setTheatreAfter(0)}
                >
                  First room page
                </button>
                <button
                  className="button outline"
                  disabled={disabled || theatres.nextAfterId === null}
                  onClick={() => setTheatreAfter(theatres.nextAfterId!)}
                >
                  Next room page
                </button>
              </div>
              <form
                className="ha-form"
                aria-label="Reserve fictional rehearsal"
                onSubmit={reserve}
              >
                <label>
                  Rehearsal theatre
                  <select name="theatreId" required disabled={disabled}>
                    <option value="">Choose room</option>
                    {theatres.items.map((t) => (
                      <option value={t.id} key={t.id}>
                        Theatre {t.theatreCode}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Rehearsal date (IST)
                  <input
                    name="rehearsalDate"
                    type="date"
                    min={today()}
                    max={today(90)}
                    required
                    disabled={disabled}
                  />
                </label>
                <Times
                  name="startsAt"
                  label="Rehearsal start (IST)"
                  defaultValue="09:00"
                />
                <Times
                  name="endsAt"
                  label="Rehearsal end (IST)"
                  defaultValue="10:00"
                />
                <label>
                  Rehearsal purpose
                  <select name="purpose" disabled={disabled}>
                    {Object.entries(labels).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ha-check">
                  <input
                    type="checkbox"
                    name="confirm"
                    required
                    disabled={disabled}
                  />
                  I confirm this is fictional, not a clinical booking.
                </label>
                <button
                  className="button primary"
                  disabled={disabled || !theatres.items.length}
                >
                  Reserve rehearsal only
                </button>
              </form>
            </section>
          )}
          <section className="ha-section">
            <h3>Rehearsal reservations</h3>
            <div className="ha-form">
              <label>
                Rehearsal status
                <select
                  value={status}
                  disabled={disabled}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setScheduleAfter(0);
                  }}
                >
                  <option value="">All</option>
                  <option value="RESERVED">Reserved</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </label>
              <label>
                Filter rehearsal date
                <input
                  type="date"
                  value={date}
                  disabled={disabled}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setScheduleAfter(0);
                  }}
                />
              </label>
            </div>
            {reservations && (
              <>
                <div className="ha-list">
                  {reservations.items.map((r) => (
                    <article className="ha-row" key={r.id}>
                      <h4>Theatre {r.theatreCode}</h4>
                      <p>
                        {r.rehearsalDate} · {r.startsAt}–{r.endsAt} IST
                      </p>
                      <p>
                        {labels[r.purpose]} ·{" "}
                        {r.status === "RESERVED" ? "Reserved" : "Cancelled"}
                      </p>
                      {r.status === "RESERVED" && (
                        <button
                          className="button outline"
                          disabled={disabled}
                          onClick={() =>
                            void update(
                              "/schedules/" + r.id + "/cancel",
                              "PATCH",
                              { confirmCancellation: true },
                              "Fictional rehearsal cancelled.",
                            )
                          }
                        >
                          Cancel rehearsal
                        </button>
                      )}
                    </article>
                  ))}
                </div>
                {!reservations.items.length && (
                  <p>No reservations match this page.</p>
                )}
                <div className="ha-actions">
                  <button
                    className="button outline"
                    disabled={disabled || !scheduleAfter}
                    onClick={() => setScheduleAfter(0)}
                  >
                    First reservation page
                  </button>
                  <button
                    className="button outline"
                    disabled={disabled || reservations.nextAfterId === null}
                    onClick={() => setScheduleAfter(reservations.nextAfterId!)}
                  >
                    Next reservation page
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}
