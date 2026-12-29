import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, LockKeyhole } from "lucide-react";
import { z } from "zod";
import "./production-overview.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
export type ClientView =
  "overview" | "directory" | "bookings" | "review" | "audit" | "account";
const bookingSchema = z.object({
  id: z.string(),
  publicName: z.string().min(1),
  city: z.string().min(1),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  status: z.enum(["BOOKED", "CANCELLED"]),
  providerAvailable: z.boolean(),
});
const providerSchema = z.object({
  id: z.string(),
  publicName: z.string().min(1),
  city: z.string().min(1),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]),
  reviewedAt: z.string().nullable(),
});
const auditSchema = z.object({
  action: z.string().min(1),
  count: z.coerce.number().int().nonnegative(),
});
const bookingsSchema = z.array(bookingSchema).max(100),
  listingsSchema = z.array(providerSchema).max(100),
  auditsSchema = z.array(auditSchema).max(100);
type Booking = z.infer<typeof bookingSchema>;
function useOverview<T>(api: Api, path: string, schema: z.ZodType<T>) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setData(null);
    setError(false);
    void api<unknown>(path)
      .then((value) => {
        const parsed = schema.safeParse(value);
        if (!parsed.success) throw Error("Invalid overview response");
        if (current) setData(parsed.data);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [api, path, schema, retry]);
  return { data, error, retry: () => setRetry((n) => n + 1) };
}
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join("") || "MS";
const date = (v: string | Date, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, opts).format(new Date(v));
const fmtTime = (v: string) => date(v, { hour: "numeric", minute: "2-digit" });
const label = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
function Action({
  children,
  onClick,
  kind = "primary",
}: {
  children: ReactNode;
  onClick: () => void;
  kind?: "primary" | "coral";
}) {
  return (
    <button
      type="button"
      className={"button v2-action " + kind}
      onClick={onClick}
    >
      {children}
      <ArrowRight aria-hidden="true" size={16} />
    </button>
  );
}
function Metric({
  title,
  value,
  detail,
  tone = "white",
}: {
  title: string;
  value: string | number;
  detail: string;
  tone?: "white" | "navy" | "coral";
}) {
  return (
    <article className={"v2-metric v2-card v2-" + tone}>
      <p>{title}</p>
      <strong>
        {typeof value === "number" ? String(value).padStart(2, "0") : value}
      </strong>
      <small>{detail}</small>
    </article>
  );
}
function State({ error, retry }: { error: boolean; retry: () => void }) {
  return error ? (
    <div className="v2-state" role="alert">
      <p>Unable to load this information right now.</p>
      <button className="button outline" onClick={retry}>
        Retry
      </button>
    </div>
  ) : (
    <p role="status">Loading information…</p>
  );
}
function BookingRow({ booking }: { booking: Booking }) {
  return (
    <div className="v2-row">
      <span className="v2-avatar" aria-hidden="true">
        {initials(booking.publicName)}
      </span>
      <div className="v2-row-info">
        <strong>{booking.publicName}</strong>
        <small>
          {date(booking.startsAt, { day: "numeric", month: "short" })} ·{" "}
          {fmtTime(booking.startsAt)} · {booking.city}
        </small>
      </div>
      <span
        className={
          "v2-pill " + (booking.status === "CANCELLED" ? "v2-pending" : "")
        }
      >
        {booking.status === "CANCELLED"
          ? "Cancelled"
          : Date.parse(booking.endsAt) <= Date.now()
            ? "Past booking"
            : booking.providerAvailable
              ? "Booked"
              : "Provider unavailable"}
      </span>
    </div>
  );
}
function Week({ bookings, next }: { bookings: Booking[]; next?: Booking }) {
  const base = new Date(next?.startsAt || Date.now());
  base.setHours(0, 0, 0, 0);
  base.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(base);
    d.setDate(d.getDate() + i);
    return d;
  });
  const countDay = (day: Date) =>
    bookings.filter(
      (b) =>
        b.status === "BOOKED" &&
        new Date(b.startsAt).toDateString() === day.toDateString(),
    ).length;
  const active = new Date(next?.startsAt || Date.now()).toDateString();
  const matching = days.find((d) => d.toDateString() === active);
  const n = matching ? countDay(matching) : 0;
  return (
    <section className="v2-card v2-week">
      <div className="v2-card-heading">
        <h2>Your week</h2>
        <small>{date(base, { month: "long", year: "numeric" })}</small>
      </div>
      <div className="v2-days" aria-label="Appointment overview for the week">
        {days.map((d) => (
          <div
            key={d.toISOString()}
            className={
              "v2-day " + (d.toDateString() === active ? "active" : "")
            }
            aria-label={
              date(d, { weekday: "long", month: "long", day: "numeric" }) +
              `: ${countDay(d)} booked`
            }
          >
            <small>{date(d, { weekday: "short" })}</small>
            <strong>{date(d, { day: "2-digit" })}</strong>
            <span aria-hidden="true">{countDay(d) ? "●" : "·"}</span>
          </div>
        ))}
      </div>
      <div className="v2-week-note">
        <span className="v2-calendar-icon">
          <CalendarDays aria-hidden="true" size={24} />
        </span>
        <div>
          <strong>
            {n
              ? `${n} ${n === 1 ? "booking" : "bookings"} on ${date(matching!, { weekday: "long" })}`
              : "No bookings on this day"}
          </strong>
          <p>View available times in the provider directory.</p>
        </div>
      </div>
    </section>
  );
}
export function ClientOverview({
  name,
  role,
  api,
  navigate,
  help,
}: {
  name: string;
  role: string;
  api: Api;
  navigate: (v: ClientView) => void;
  help?: ReactNode;
}) {
  return role === "super_admin" ? (
    <AdminOverview api={api} navigate={navigate} help={help} />
  ) : (
    <PatientOverview name={name} api={api} navigate={navigate} />
  );
}
function PatientOverview({
  name,
  api,
  navigate,
}: {
  name: string;
  api: Api;
  navigate: (v: ClientView) => void;
}) {
  const bookings = useOverview(api, "/scheduling/me/bookings", bookingsSchema);
  const rows = bookings.data ?? [];
  const now = Date.now();
  const upcoming = rows
    .filter((b) => b.status === "BOOKED" && Date.parse(b.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const past = rows
    .filter((b) => Date.parse(b.endsAt) <= now || b.status === "CANCELLED")
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  const next = upcoming[0];
  const first = name.trim().split(/\s+/)[0];
  return (
    <div className="v2-overview" data-testid="patient-overview">
      <div className="v2-intro">
        <div>
          <p className="v2-eyebrow">Your care space</p>
          <h1>Healthcare, at your pace.</h1>
          <p>Welcome, {first}. Your appointments at a glance.</p>
        </div>
        <Action onClick={() => navigate("directory")}>Find a provider</Action>
      </div>
      <div className="v2-feature-grid">
        <section className="v2-card v2-visit">
          <div className="v2-card-heading">
            <p className="v2-eyebrow">Upcoming visit</p>
            {next && (
              <span className="v2-pill v2-coral">
                {next.providerAvailable ? "Booked" : "Provider unavailable"}
              </span>
            )}
          </div>
          {bookings.data === null ? (
            <State error={bookings.error} retry={bookings.retry} />
          ) : next ? (
            <>
              <div className="v2-visit-details">
                <div className="v2-date">
                  <small>{date(next.startsAt, { month: "short" })}</small>
                  <strong>{date(next.startsAt, { day: "2-digit" })}</strong>
                  <small>{date(next.startsAt, { weekday: "short" })}</small>
                </div>
                <div className="v2-visit-copy">
                  <h2>{next.publicName}</h2>
                  <p>{next.city}</p>
                  <strong>
                    {fmtTime(next.startsAt)} – {fmtTime(next.endsAt)}
                  </strong>
                </div>
              </div>
              <Action kind="coral" onClick={() => navigate("bookings")}>
                View appointment
              </Action>
            </>
          ) : (
            <>
              <h2>No upcoming bookings</h2>
              <p>
                Browse reviewed public listings to select an available time.
              </p>
              <Action kind="coral" onClick={() => navigate("directory")}>
                Browse providers
              </Action>
            </>
          )}
        </section>
        {bookings.data ? (
          <Week bookings={rows} next={next} />
        ) : (
          <section className="v2-card v2-week">
            <h2>Your week</h2>
            <State error={bookings.error} retry={bookings.retry} />
          </section>
        )}
      </div>
      <div className="v2-metrics">
        <Metric
          title="Upcoming"
          value={bookings.data ? upcoming.length : "—"}
          detail={
            next
              ? `Next: ${date(next.startsAt, { month: "short", day: "numeric" })}`
              : "Future bookings"
          }
        />
        <Metric
          title="Booking history"
          value={bookings.data ? past.length : "—"}
          detail="Past and cancelled bookings"
        />
        <Metric
          title="Account"
          value="Verified"
          detail="Provisioned account access"
          tone="coral"
        />
      </div>
      <div className="v2-feature-grid v2-lower">
        <section className="v2-card">
          <div className="v2-card-heading">
            <h2>Recent bookings</h2>
            <button
              className="v2-text-action"
              onClick={() => navigate("bookings")}
            >
              View all <ArrowRight aria-hidden="true" size={15} />
            </button>
          </div>
          {bookings.data === null ? (
            <State error={bookings.error} retry={bookings.retry} />
          ) : past.length ? (
            past.slice(0, 2).map((b) => <BookingRow key={b.id} booking={b} />)
          ) : (
            <p>No recent bookings available.</p>
          )}
          <small>
            Showing up to 100 booking records returned by the service.
          </small>
        </section>
        <section className="v2-card v2-privacy">
          <h2>
            <LockKeyhole aria-hidden="true" size={24} /> Your privacy stays
            yours.
          </h2>
          <p>
            Manage active sessions and password, or export your account
            information.
          </p>
          <Action onClick={() => navigate("account")}>Account security</Action>
        </section>
      </div>
      <p className="v2-scope-note">
        Administrative scheduling only. Bookings do not establish clinical care
        or guarantee treatment.
      </p>
    </div>
  );
}
function AdminOverview({
  api,
  navigate,
  help,
}: {
  api: Api;
  navigate: (v: ClientView) => void;
  help?: ReactNode;
}) {
  const providers = useOverview(
    api,
    "/scheduling/admin/providers",
    listingsSchema,
  );
  const audit = useOverview(
    api,
    "/scheduling/admin/audit-summary",
    auditsSchema,
  );
  const entries = providers.data ?? [];
  const auditRows = audit.data ?? [];
  const booked =
    auditRows.find((a) => a.action === "BOOKING_CREATED")?.count ?? 0;
  const ordered = [...auditRows].sort((a, b) => b.count - a.count).slice(0, 7);
  const max = Math.max(1, ...ordered.map((a) => a.count));
  const reviewed = entries.filter((p) => p.status === "APPROVED").length;
  const pending = entries.filter((p) => p.status === "PENDING").length;
  const queue = [...entries].sort(
    (a, b) => Number(b.status === "PENDING") - Number(a.status === "PENDING"),
  );
  return (
    <div className="v2-overview" data-testid="admin-overview">
      <div className="v2-intro">
        <div>
          <p className="v2-eyebrow">Admin / operations</p>
          <h1>A clearer view of your day.</h1>
          <p>Review provider listings and redacted scheduling activity.</p>
        </div>
        <Action onClick={() => navigate("review")}>Review providers</Action>
      </div>
      <div className="v2-metrics">
        <Metric
          title="Booking events"
          value={audit.data ? booked : "—"}
          detail="Created in the last 30 days"
          tone="navy"
        />
        <Metric
          title="Reviewed listings"
          value={providers.data ? reviewed : "—"}
          detail="Operator-approved listings shown"
        />
        <Metric
          title="Awaiting review"
          value={providers.data ? pending : "—"}
          detail="Pending listings shown"
          tone="coral"
        />
      </div>
      <div className="v2-admin-grid">
        <section className="v2-card v2-chart">
          <div className="v2-card-heading">
            <h2>Appointment activity</h2>
            <span className="v2-pill">Last 30 days</span>
          </div>
          <p>Aggregate audit action counts, not clinical activity.</p>
          {audit.data === null ? (
            <State error={audit.error} retry={audit.retry} />
          ) : ordered.length ? (
            <div
              className="v2-bars"
              role="list"
              aria-label="Scheduling audit action counts"
            >
              {ordered.map((a, i) => (
                <div
                  className="v2-bar-col"
                  role="listitem"
                  key={a.action}
                  title={label(a.action) + ": " + a.count}
                >
                  <span>{a.count}</span>
                  <div className="v2-bar-track">
                    <div
                      className={"v2-bar " + (i === 0 ? "highlight" : "")}
                      style={{
                        height: Math.max(2, (a.count / max) * 100) + "%",
                      }}
                    />
                  </div>
                  <small>{label(a.action)}</small>
                </div>
              ))}
            </div>
          ) : (
            <p>No audit activity recorded.</p>
          )}
        </section>
        <section className="v2-card">
          <div className="v2-card-heading">
            <h2>Provider review queue</h2>
            <button
              className="v2-text-action"
              onClick={() => navigate("review")}
            >
              Open queue <ArrowRight aria-hidden="true" size={15} />
            </button>
          </div>
          {providers.data === null ? (
            <State error={providers.error} retry={providers.retry} />
          ) : queue.length ? (
            queue.slice(0, 3).map((p) => (
              <div className="v2-row" key={p.id}>
                <span className="v2-avatar" aria-hidden="true">
                  {initials(p.publicName)}
                </span>
                <div className="v2-row-info">
                  <strong>{p.publicName}</strong>
                  <small>
                    {p.city} ·{" "}
                    {p.reviewedAt
                      ? "Operator review recorded"
                      : "Awaiting operator review"}
                  </small>
                </div>
                <span
                  className={
                    "v2-pill " + (p.status === "PENDING" ? "v2-pending" : "")
                  }
                >
                  {label(p.status)}
                </span>
              </div>
            ))
          ) : (
            <p>No listings to review.</p>
          )}
          <small>
            Only the latest 100 listings returned by the service are counted.
          </small>
        </section>
      </div>
      <div className="v2-feature-grid v2-lower">
        <section className="v2-card">
          <div className="v2-card-heading">
            <h2>Scheduling activity</h2>
            <button
              className="v2-text-action"
              onClick={() => navigate("audit")}
            >
              View audit <ArrowRight aria-hidden="true" size={15} />
            </button>
          </div>
          {audit.data === null ? (
            <State error={audit.error} retry={audit.retry} />
          ) : auditRows.length ? (
            ordered.slice(0, 2).map((a) => (
              <div className="v2-row" key={a.action}>
                <span className="v2-calendar-icon">
                  <CalendarDays aria-hidden="true" size={21} />
                </span>
                <div className="v2-row-info">
                  <strong>{label(a.action)}</strong>
                  <small>Redacted audit count</small>
                </div>
                <span className="v2-pill">{a.count}</span>
              </div>
            ))
          ) : (
            <p>No scheduling activity recorded.</p>
          )}
        </section>
        {help ?? (
          <section className="v2-card v2-privacy">
            <h2>Platform help unavailable</h2>
            <p>Gemini help is not enabled by the client operator.</p>
          </section>
        )}
      </div>
      <p className="v2-scope-note">
        Administrative scheduling only. No patient identities, clinical records,
        or individual bookings are exposed to administrators here.
      </p>
    </div>
  );
}
