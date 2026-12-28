import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CalendarClock,
  HeartPulse,
  ClipboardList,
  Wallet,
  Bell,
  Activity,
} from "lucide-react";
import "./patient-comprehensive-overview.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Measurement = {
  metric: string;
  value: number;
  unit: string;
  measuredAt: string;
};
type Data = {
  profile: {
    completed: number;
    total: number;
    percent: number;
    fields: { key: string; completed: boolean }[];
  };
  appointments: {
    upcomingCount: number;
    next: { appointmentId: number; startsAt: string; status: string } | null;
  };
  prescriptions: { sharedDraftCount: number };
  reports: {
    sharedCount: number;
    recent: { title: string; sharedAt: string | null }[];
  };
  measurements: Measurement[];
  trends: {
    from: string;
    to: string;
    points: { date: string; metric: string; value: number; unit: string }[];
  };
  reminders: {
    from: string;
    to: string;
    timezone: string;
    dueCount: number;
    todayScheduled: number;
    adherenceAvailable: boolean;
    eligibleDue: number | null;
    eligibleTaken: number | null;
    adherencePercentage: number | null;
    basis: string;
  };
  records: { noteCount: number; attachmentCount: number };
  vaccination: {
    plannedCount: number;
    recordedCount: number;
    next: { plannedDate: string; label: string } | null;
  };
  family: { ownedCount: number; delegatedCount: number };
  notifications: { unreadCount: number };
  billing: {
    invoiceCount: number;
    pendingCount: number;
    succeededCount: number;
    declinedCount: number;
    refundedCount: number;
    pendingInvoicePaise: number;
    succeededInvoicePaise: number;
    declinedInvoicePaise: number;
    refundedInvoicePaise: number;
    simulatedSuccessPaise: number;
    simulatedDeclinedPaise: number;
  };
  insurance: {
    trackingCount: number;
    currentCount: number;
    openClaimCount: number;
  };
  favorites: { count: number };
  support: { openCount: number; resolvedCount: number };
  requests: { kind: string; label: string; status: string; count: number }[];
  activity: { action: string; resourceType: string; createdAt: string }[];
  emergency: { exerciseCount: number; readinessSaved: boolean };
  navigationHelp: { savedResponseCount: number };
  notice: string;
};
const human = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const date = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const amount = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    n / 100,
  );
function Card({
  title,
  href,
  children,
  wide = false,
  icon,
}: {
  title: string;
  href?: string;
  children: ReactNode;
  wide?: boolean;
  icon?: ReactNode;
}) {
  return (
    <article
      className={"pco-card" + (wide ? " pco-wide" : "")}
      aria-label={title}
    >
      <h3>
        {icon}
        {title}
      </h3>
      {children}
      {href && (
        <Link to={href}>
          Open {title}
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      )}
    </article>
  );
}
function Facts({ rows }: { rows: [string, string | number][] }) {
  return (
    <dl className="pco-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function PatientComprehensiveOverview({ api }: { api: Api }) {
  const [data, setData] = useState<Data | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++sequence.current;
    setLoading(true);
    setData(null);
    setError("");
    try {
      const actual = await api<Data>("/demo-patient-overview");
      if (seq === sequence.current) setData(actual);
    } catch (e) {
      if (seq === sequence.current)
        setError(
          e instanceof Error
            ? e.message
            : "Could not load own patient overview.",
        );
    } finally {
      if (seq === sequence.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void refresh();
    return () => {
      sequence.current++;
    };
  }, [refresh]);
  return (
    <section className="panel pco-panel" aria-labelledby="pco-title">
      <header className="pco-head">
        <div>
          <span className="kicker">Personal fictional workspace</span>
          <h2 id="pco-title">My complete patient overview</h2>
        </div>
        <button
          className="button outline"
          disabled={loading}
          onClick={() => void refresh()}
        >
          Refresh complete overview
        </button>
      </header>
      {loading && <p role="status">Loading own patient summaries…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !data && !error && <p>No patient summary is available.</p>}
      {data && (
        <>
          <p>{data.notice}</p>
          <div className="pco-grid">
            <Card title="Profile completeness" href="/dashboard/profile">
              <strong className="pco-number">{data.profile.percent}%</strong>
              <progress
                value={data.profile.completed}
                max={data.profile.total}
                aria-label="Completed profile fields"
              />
              <p>
                {data.profile.completed} of {data.profile.total} profile fields
                recorded.
              </p>
              <ul className="pco-list">
                {data.profile.fields.map((f) => (
                  <li key={f.key}>
                    {human(f.key)}: {f.completed ? "Recorded" : "Not recorded"}
                  </li>
                ))}
              </ul>
            </Card>
            <Card
              title="Upcoming appointments"
              href="/dashboard/appointments"
              icon={<CalendarClock size={19} aria-hidden="true" />}
            >
              <Facts
                rows={[
                  ["Upcoming appointments", data.appointments.upcomingCount],
                ]}
              />
              {data.appointments.next ? (
                <p>
                  Next: {date(data.appointments.next.startsAt)} IST ·{" "}
                  {human(data.appointments.next.status)}
                </p>
              ) : (
                <p>No upcoming appointment.</p>
              )}
            </Card>
            <Card title="Educational drafts" href="/dashboard/appointments">
              <Facts
                rows={[
                  [
                    "Shared fictional prescription drafts",
                    data.prescriptions.sharedDraftCount,
                  ],
                ]}
              />
              <p>Not a valid prescription or treatment instruction.</p>
            </Card>
            <Card
              title="Shared laboratory reports"
              href="/dashboard/lab-bookings"
            >
              <Facts rows={[["Shared reports", data.reports.sharedCount]]} />
              {data.reports.recent.length ? (
                <ul className="pco-list">
                  {data.reports.recent.map((r, i) => (
                    <li key={i}>
                      {r.title}
                      {r.sharedAt && <small>{date(r.sharedAt)} IST</small>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No shared fictional report metadata.</p>
              )}
            </Card>
            <Card
              title="Latest recorded measurements"
              href="/dashboard/health"
              wide
              icon={<HeartPulse size={19} aria-hidden="true" />}
            >
              {data.measurements.length ? (
                <ul className="pco-values">
                  {data.measurements.map((m) => (
                    <li key={m.metric + ":" + m.unit}>
                      <strong>{human(m.metric)}</strong>
                      <span>
                        {m.value} {m.unit}
                      </span>
                      <small>{date(m.measuredAt)} IST</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No patient-entered measurements.</p>
              )}
              <p>Recorded values only, no clinical interpretation.</p>
            </Card>
            <Card
              title="Recorded measurement trends"
              href="/dashboard/trends"
              wide
            >
              <p>
                {data.trends.from} to {data.trends.to} (IST). Daily recorded
                averages only; absent days are not estimated.
              </p>
              {data.trends.points.length ? (
                <div className="pco-table">
                  <table>
                    <caption>Seven-day recorded averages</caption>
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Metric</th>
                        <th scope="col">Average</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.trends.points.map((p, i) => (
                        <tr key={i}>
                          <th scope="row">{p.date}</th>
                          <td>{human(p.metric)}</td>
                          <td>
                            {p.value} {p.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No trend measurements recorded in this period.</p>
              )}
            </Card>
            <Card title="Reminder activity" href="/dashboard/reminders">
              <Facts
                rows={[
                  ["Due today", data.reminders.dueCount],
                  ["Scheduled today", data.reminders.todayScheduled],
                  [
                    "Recorded adherence",
                    data.reminders.adherencePercentage === null
                      ? "Unavailable"
                      : data.reminders.adherencePercentage + "%",
                  ],
                  [
                    "Eligible elapsed occurrences",
                    data.reminders.eligibleDue ?? "Unavailable",
                  ],
                  [
                    "Recorded taken",
                    data.reminders.eligibleTaken ?? "Unavailable",
                  ],
                ]}
              />
              <p>
                {data.reminders.from} to {data.reminders.to} (IST).{" "}
                {data.reminders.basis}.
              </p>
              {!data.reminders.adherenceAvailable && (
                <p>
                  Adherence calculation unavailable for this schedule volume.
                </p>
              )}
            </Card>
            <Card
              title="Own records"
              href="/dashboard/records"
              icon={<ClipboardList size={19} aria-hidden="true" />}
            >
              <Facts
                rows={[
                  ["Notes", data.records.noteCount],
                  ["Attachments", data.records.attachmentCount],
                ]}
              />
            </Card>
            <Card
              title="Fictional vaccination planning"
              href="/dashboard/profile"
            >
              <Facts
                rows={[
                  ["Upcoming planned markers", data.vaccination.plannedCount],
                  ["Recorded markers", data.vaccination.recordedCount],
                ]}
              />
              {data.vaccination.next ? (
                <p>
                  Next marker: {human(data.vaccination.next.label)} on{" "}
                  {data.vaccination.next.plannedDate}
                </p>
              ) : (
                <p>No upcoming fictional marker.</p>
              )}
            </Card>
            <Card title="Family scheduling" href="/dashboard/family">
              <Facts
                rows={[
                  ["Own fictional profiles", data.family.ownedCount],
                  ["Current delegated profiles", data.family.delegatedCount],
                ]}
              />
            </Card>
            <Card
              title="Own notifications"
              href="/dashboard/notifications"
              icon={<Bell size={19} aria-hidden="true" />}
            >
              <Facts
                rows={[["Unread updates", data.notifications.unreadCount]]}
              />
            </Card>
            <Card
              title="Fictional billing and insurance"
              href="/dashboard/integrations"
              wide
              icon={<Wallet size={19} aria-hidden="true" />}
            >
              <Facts
                rows={[
                  ["Invoice exercises", data.billing.invoiceCount],
                  ["Pending invoice exercises", data.billing.pendingCount],
                  ["Succeeded invoice exercises", data.billing.succeededCount],
                  ["Declined invoice exercises", data.billing.declinedCount],
                  ["Refunded invoice exercises", data.billing.refundedCount],
                  [
                    "Pending illustrative invoice",
                    amount(data.billing.pendingInvoicePaise),
                  ],
                  [
                    "Succeeded illustrative invoice",
                    amount(data.billing.succeededInvoicePaise),
                  ],
                  [
                    "Declined illustrative invoice",
                    amount(data.billing.declinedInvoicePaise),
                  ],
                  [
                    "Refunded illustrative invoice",
                    amount(data.billing.refundedInvoicePaise),
                  ],
                  [
                    "Simulated successful payment",
                    amount(data.billing.simulatedSuccessPaise),
                  ],
                  [
                    "Simulated declined payment",
                    amount(data.billing.simulatedDeclinedPaise),
                  ],
                  ["Tracked policy exercises", data.insurance.trackingCount],
                  ["Current policy exercises", data.insurance.currentCount],
                  ["Open claim exercises", data.insurance.openClaimCount],
                ]}
              />
              <p>
                Invoice and payment totals overlap; do not add them. No actual
                charge, refund, coverage, tax invoice, or financial service.
              </p>
              <Link to="/dashboard/insurance">Open insurance exercises</Link>
            </Card>
            <Card
              title="Saved providers and platform help"
              href="/dashboard/favorites"
            >
              <Facts
                rows={[
                  ["Saved providers", data.favorites.count],
                  [
                    "Saved platform help responses",
                    data.navigationHelp.savedResponseCount,
                  ],
                ]}
              />
              <Link to="/dashboard/integrations">Open platform help</Link>
            </Card>
            <Card title="Requests and support" href="/dashboard/support" wide>
              <Facts
                rows={[
                  ["Open support tickets", data.support.openCount],
                  ["Resolved support tickets", data.support.resolvedCount],
                ]}
              />
              {data.requests.length ? (
                <ul className="pco-list">
                  {data.requests.map((r) => (
                    <li key={r.kind + ":" + r.status}>
                      {r.label} · {human(r.status)}: {r.count}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No recorded fictional service requests.</p>
              )}
              <div className="pco-links">
                <Link to="/dashboard/orders">Pharmacy</Link>
                <Link to="/dashboard/lab-bookings">Laboratory</Link>
                <Link to="/dashboard/insurance">Insurance</Link>
                <Link to="/dashboard/intake">Hospital intake</Link>
              </div>
            </Card>
            <Card
              title="Readiness and emergency exercises"
              href="/dashboard/emergency-training"
            >
              <Facts
                rows={[
                  ["Fictional exercises", data.emergency.exerciseCount],
                  [
                    "Training readiness card",
                    data.emergency.readinessSaved ? "Saved" : "Not saved",
                  ],
                ]}
              />
              <p>No emergency dispatch or actual assistance.</p>
            </Card>
          </div>
          <section
            className="pco-activity"
            aria-label="Own recent activity from complete overview"
          >
            <h3>
              <Activity size={19} aria-hidden="true" /> Recent account activity
            </h3>
            {data.activity.length ? (
              <ul className="pco-list">
                {data.activity.map((a, i) => (
                  <li key={i}>
                    {human(a.action)} · {human(a.resourceType)}
                    <small>{date(a.createdAt)} IST</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No recent generic activity.</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
