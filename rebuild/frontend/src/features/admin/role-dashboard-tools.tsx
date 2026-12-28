import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { roleInboxText } from "../../i18n/role-inbox-locale";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarClock, Bell, Activity } from "lucide-react";
import "./role-dashboard-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Role =
  | "patient"
  | "doctor"
  | "hospital_admin"
  | "receptionist"
  | "pharmacist"
  | "lab_technician"
  | "ambulance_operator"
  | "insurance_manager"
  | "support_executive"
  | "super_admin";
type Metric = {
  key: string;
  label: string;
  value: number | null;
  href: string;
  scope: "own" | "organization" | "synthetic_admin" | "consented_queue";
};
type Dashboard = {
  role: Role;
  metrics: Metric[];
  activity: { action: string; resourceType: string; createdAt: string }[];
  nextAppointment: {
    appointmentId: number;
    startsAt: string;
    doctorName: string;
    status: string;
  } | null;
  unreadCount: number;
  notice: string;
};
const titles: Record<Role, string> = {
  patient: "Patient workspace overview",
  doctor: "Provider workspace overview",
  hospital_admin: "Hospital administration overview",
  receptionist: "Reception and scheduling overview",
  pharmacist: "Pharmacy training overview",
  lab_technician: "Laboratory training overview",
  ambulance_operator: "Emergency training overview",
  insurance_manager: "Insurance request overview",
  support_executive: "Support workflow overview",
  super_admin: "Synthetic platform administration overview",
};
const base = [
  "notifications",
  "support",
  "account",
  "security",
  "integrations",
];
const routes: Record<Role, string[]> = {
  patient: [
    ...base,
    "appointments",
    "waitlist",
    "queue",
    "doctors",
    "favorites",
    "health",
    "trends",
    "reminders",
    "records",
    "consents",
    "orders",
    "lab-bookings",
    "insurance",
    "organizations",
    "family",
    "passport",
    "intake",
    "reviews",
    "emergency-training",
    "profile",
  ],
  doctor: [
    ...base,
    "appointments",
    "waitlist",
    "queue",
    "availability",
    "leave",
    "provider-records",
    "provider-reviews",
  ],
  hospital_admin: [...base, "intake", "waitlist", "queue"],
  receptionist: [...base, "intake", "waitlist", "queue"],
  pharmacist: [...base, "orders"],
  lab_technician: [...base, "lab-bookings"],
  ambulance_operator: [...base, "emergency-training"],
  insurance_manager: [...base, "insurance"],
  support_executive: [...base, "support-queue"],
  super_admin: [
    ...base,
    "audit",
    "organizations",
    "admin-articles",
    "admin-reviews",
  ],
};
const human = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const time = (s: string, language: Parameters<typeof dateLocale>[0]) =>
  new Date(s).toLocaleString(dateLocale(language), {
    timeZone: "Asia/Kolkata",
  });
function allowed(role: Role, href: string) {
  return routes[role]?.some((path) => href === "/dashboard/" + path);
}
const scopeLabel = {
  own: "Own account",
  organization: "Scoped organization",
  synthetic_admin: "Synthetic administration",
  consented_queue: "Consented support queue",
};
export function RoleDashboardTools({ api }: { api: Api }) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => roleInboxText(language, key, baseT);
  const [data, setData] = useState<Dashboard | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setData(null);
    setError("");
    try {
      const next = await api<Dashboard>("/demo-role-dashboard");
      if (n === seq.current && titles[next.role]) setData(next);
    } catch (e) {
      if (n === seq.current)
        setError(
          e instanceof Error ? e.message : "Unable to load role overview.",
        );
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  return (
    <section
      className="panel rd-bento"
      aria-labelledby="rd-role-title"
      aria-busy={loading}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <div className="rd-bento-header">
        <div>
          <span className="kicker">{t("Authorized synthetic workspace")}</span>
          <h2 id="rd-role-title">
            {t(data ? titles[data.role] : "Role-specific workspace overview")}
          </h2>
        </div>
        <button
          className="button outline"
          disabled={loading}
          onClick={() => void reload()}
        >
          {t("Refresh role overview")}
        </button>
      </div>
      <p>
        {t(
          "Actual authorized fictional workspace counts. No clinical assessment, diagnosis, treatment, real service availability, staffing assurance, or inferred health status.",
        )}
      </p>
      {error && (
        <p role="alert" className="rd-bento-error">
          {t(error)}
        </p>
      )}
      {loading ? (
        <p role="status">{t("Loading scoped role overview…")}</p>
      ) : !data ? (
        <p>{t("No role overview is available.")}</p>
      ) : (
        <>
          <p>{t(data.notice)}</p>
          <div className="rd-bento-hero">
            <div>
              <span className="kicker">
                <CalendarClock size={17} aria-hidden="true" />{" "}
                {t("Next scheduled demo appointment")}
              </span>
              {data.nextAppointment ? (
                <>
                  <strong>{data.nextAppointment.doctorName}</strong>
                  <p>
                    {time(data.nextAppointment.startsAt, language)} IST ·{" "}
                    {t(human(data.nextAppointment.status))}
                  </p>
                  {allowed(data.role, "/dashboard/appointments") && (
                    <Link
                      to="/dashboard/appointments"
                      className="button outline"
                    >
                      {t("View appointments")}
                    </Link>
                  )}
                </>
              ) : (
                <p>
                  {t(
                    "No upcoming appointment metadata in this authorized overview.",
                  )}
                </p>
              )}
            </div>
            <div>
              <span className="kicker">
                <Bell size={17} aria-hidden="true" /> {t("Own unread updates")}
              </span>
              <strong>
                {language === "en"
                  ? data.unreadCount
                  : new Intl.NumberFormat(dateLocale(language)).format(
                      data.unreadCount,
                    )}
              </strong>
              <Link to="/dashboard/notifications" className="button outline">
                {t("View own notifications")}
              </Link>
            </div>
          </div>
          <div className="rd-bento-grid">
            {data.metrics.map((metric) => (
              <article
                className="rd-bento-card"
                key={metric.key}
                aria-label={
                  language === "en"
                    ? "Role metric " + metric.key
                    : t("Role metric") + " " + t(metric.label)
                }
              >
                <dl>
                  <dt>{t(metric.label)}</dt>
                  <dd>
                    {metric.value === null
                      ? t("Unavailable")
                      : language === "en"
                        ? metric.value
                        : new Intl.NumberFormat(dateLocale(language)).format(
                            metric.value,
                          )}
                  </dd>
                </dl>
                <small>{t(scopeLabel[metric.scope])}</small>
                {allowed(data.role, metric.href) && (
                  <Link
                    to={metric.href}
                    aria-label={t("Open") + " " + t(metric.label)}
                  >
                    {t(metric.label)}
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                )}
              </article>
            ))}
          </div>
          {!data.metrics.length && (
            <p>{t("No scoped metrics are available.")}</p>
          )}
          <section
            className="rd-bento-activity"
            aria-label={t("Own recent account activity")}
          >
            <h3>
              <Activity size={17} aria-hidden="true" />{" "}
              {t("Own recent activity")}
            </h3>
            <p>
              {t(
                "Only actions associated with this synthetic account. No resource IDs, content, health values or other actor details.",
              )}
            </p>
            {data.activity.length ? (
              <ol>
                {data.activity.map((a, i) => (
                  <li key={a.createdAt + ":" + i}>
                    <span>
                      {t(human(a.action))} · {t(human(a.resourceType))}
                    </span>
                    <small>{time(a.createdAt, language)} IST</small>
                  </li>
                ))}
              </ol>
            ) : (
              <p>{t("No recent account activity recorded.")}</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
