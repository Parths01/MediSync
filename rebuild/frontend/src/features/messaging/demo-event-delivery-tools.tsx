import { useCallback, useEffect, useRef, useState } from "react";
import "./demo-event-delivery-tools.css";
import {
  EventHistoryBrowser,
  EventBreakdownTools,
} from "./event-history-tools";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type EventItem = {
  id: number;
  event: string;
  status: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
};
type Delivery = {
  enabled: boolean;
  automatic: boolean;
  automaticAvailable: boolean;
  items: EventItem[];
  availableEvents: string[];
};
type Check = {
  checked: number;
  delivered: number;
  retry: number;
  failed: number;
};
type Status = {
  statuses: { status: string; count: number }[];
  automatic: boolean;
  notice: string;
};
const path = "/demo-event-delivery";
const names: Record<string, string> = {
  ACCOUNT_VERIFIED: "Synthetic account verification",
  ACCOUNT_RECOVERY: "Synthetic account recovery",
  INVOICE_CREATED: "Fictional invoice exercise creation",
  PAYMENT_EXERCISE: "Fictional payment exercise update",
  REFUND_EXERCISE: "Fictional refund exercise update",
  CLAIM_CREATED: "Fictional insurance scenario creation",
  CLAIM_STATUS: "Fictional insurance scenario update",
  HOSPITAL_JOURNEY: "Fictional hospital workflow update",
  EMERGENCY_EXERCISE: "Fictional emergency exercise update",
  WAITLIST_STATUS: "Fictional waitlist update",
  QUEUE_STATUS: "Fictional queue update",
  PASSWORD_CHANGED: "Synthetic password change",
  APPOINTMENT_CONFIRMED: "Fictional appointment confirmation",
  APPOINTMENT_RESCHEDULED: "Fictional appointment time update",
  APPOINTMENT_CANCELLED: "Fictional appointment cancellation",
  APPOINTMENT_REMINDER: "Fictional appointment reminder",
  PROVIDER_AVAILABILITY_CHANGED:
    "Saved fictional provider available-time alert",
  PRESCRIPTION_SHARED: "Fictional educational prescription draft shared",
  LAB_REPORT_SHARED: "Fictional laboratory metadata shared",
  PHARMACY_REQUEST_UPDATED: "Fictional pharmacy request update",
  NEW_MESSAGE: "Synthetic private conversation update",
  SECURITY_ALERT: "Synthetic account security panel update",
  SUPPORT_TICKET_UPDATED: "Synthetic support ticket update",
};
const human = (value: string) =>
  value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const label = (value: string) => names[value] || human(value);
const time = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const asError = (e: unknown) =>
  e instanceof Error
    ? e.message
    : "Request failed. Please refresh and try again.";
function usePrivateLoad<T>(api: Api, endpoint: string) {
  const [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const result = await api<T>(endpoint);
      if (n === seq.current) setData(result);
    } catch (e) {
      if (n === seq.current) {
        setData(null);
        setError(asError(e));
      }
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [api, endpoint]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  return { data, setData, loading, error, reload };
}
export function DemoEventDeliveryTools({
  api,
  onChanged,
}: {
  api: Api;
  onChanged?: () => void | Promise<void>;
}) {
  const q = usePrivateLoad<Delivery>(api, path),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<Check | null>(null),
    [success, setSuccess] = useState("");
  async function preference(enabled: boolean, automatic?: boolean) {
    setBusy(true);
    setError("");
    setSuccess("");
    setResult(null);
    setConfirmed(false);
    try {
      const updated = await api<Delivery>(path + "/preference", "PATCH", {
        enabled,
        ...(automatic === undefined ? {} : { automatic }),
      });
      q.setData(updated);
      setSuccess(
        automatic !== undefined
          ? updated.automatic
            ? "Automatic local delivery opted in."
            : "Automatic local delivery opted out."
          : updated.enabled
            ? "Local fictional event delivery is on."
            : "Local fictional event delivery is off; pending or retrying events were cancelled.",
      );
    } catch (e) {
      setError(asError(e));
      await q.reload();
    } finally {
      setBusy(false);
    }
  }
  async function check() {
    if (!confirmed || !q.data?.enabled) return;
    setBusy(true);
    setError("");
    setSuccess("");
    setResult(null);
    setConfirmed(false);
    try {
      const checked = await api<Check>(path + "/check", "POST", {
        confirmedLocalDemo: true,
      });
      setResult(checked);
      await q.reload();
      if (checked.delivered > 0 && onChanged)
        await Promise.resolve(onChanged()).catch(() => {});
    } catch (e) {
      setError(asError(e));
      await q.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel ed-panel" aria-labelledby="ed-title">
      <div className="ed-head">
        <div>
          <span className="kicker">Private training inbox</span>
          <h2 id="ed-title">Local fictional event delivery</h2>
        </div>
        <button
          type="button"
          className="button outline"
          disabled={busy || q.loading}
          onClick={() => void q.reload()}
        >
          Refresh local delivery history
        </button>
      </div>
      <p>
        Opt in to create a local event from supported fictional account or
        workflow changes made after opting in. Manual checks are available;
        automatic processing additionally requires explicit opt-in, configured
        queue and a running worker. Quiet hours (IST), maintenance pause,
        eligibility and bounded retries apply. No email, SMS, push, external
        transport, real care or payment.
      </p>
      {q.loading && <p role="status">Loading local event delivery…</p>}
      {q.error && <p role="alert">{q.error}</p>}
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
      {q.data && (
        <>
          <p>
            <strong>
              {q.data.enabled
                ? "Local delivery enabled"
                : "Local delivery disabled"}
            </strong>
          </p>
          <button
            type="button"
            className={q.data.enabled ? "button outline" : "button primary"}
            disabled={busy || q.loading}
            onClick={() => void preference(!q.data!.enabled)}
          >
            {q.data.enabled
              ? "Turn off local event delivery"
              : "Turn on local event delivery"}
          </button>
          <p>
            Turning off cancels pending and retrying events; delivered inbox
            entries remain. Turning on does not replay earlier changes.
          </p>
          <label className="ed-check">
            <input
              type="checkbox"
              checked={q.data.automatic}
              disabled={
                busy ||
                q.loading ||
                !q.data.enabled ||
                (!q.data.automaticAvailable && !q.data.automatic)
              }
              onChange={(e) => void preference(true, e.target.checked)}
            />
            Opt in to automatic local fictional event delivery
          </label>
          <p>
            {q.data.automaticAvailable
              ? "Local queue configured; actual processing requires a running worker."
              : "Automatic local delivery is unavailable because the local queue is not configured."}{" "}
            {q.data.automatic
              ? "Automatic consent is on."
              : "Automatic consent is off."}
          </p>
          <details>
            <summary>Supported fictional events</summary>
            <ul>
              {q.data.availableEvents.map((event) => (
                <li key={event}>{label(event)}</li>
              ))}
            </ul>
          </details>
          {q.data.enabled && (
            <form
              aria-label="Run local fictional event check"
              className="ed-form"
              onSubmit={(e) => {
                e.preventDefault();
                void check();
              }}
            >
              <label className="ed-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy || q.loading}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I confirm this manual check delivers fictional events to my
                local inbox only.
              </label>
              <button
                className="button primary"
                disabled={!confirmed || busy || q.loading}
              >
                Check local fictional events
              </button>
            </form>
          )}
          {result && (
            <div role="status">
              <p>
                Manual check complete. Zero deliveries can mean no eligible
                events, quiet hours, a maintenance pause or a retry not yet due.
              </p>
              <dl className="ed-metrics">
                {(
                  [
                    ["Checked", result.checked],
                    ["Delivered", result.delivered],
                    ["Retry", result.retry],
                    ["Failed", result.failed],
                  ] as const
                ).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <h3>Recent own event history</h3>
          <EventHistoryBrowser
            api={api}
            events={q.data.availableEvents}
            onRefreshKey={q.data}
          />

          {q.data.items.length === 0 ? (
            <p>No recorded local events.</p>
          ) : (
            <div className="ed-list">
              {q.data.items.map((item) => (
                <article
                  key={item.id}
                  aria-label={"Local fictional event " + item.id}
                  className="ed-row"
                >
                  <h4>{label(item.event)}</h4>
                  <p>
                    <strong>{human(item.status)}</strong> · {item.attempts}{" "}
                    attempt{item.attempts === 1 ? "" : "s"}
                  </p>
                  <small>
                    Created: {time(item.createdAt)} IST
                    <br />
                    Updated: {time(item.updatedAt)} IST
                  </small>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function DemoEventStatusTools({ api }: { api: Api }) {
  const q = usePrivateLoad<Status>(api, "/admin/demo-event-status");
  return (
    <section className="panel ed-panel" aria-labelledby="ed-admin-title">
      <div className="ed-head">
        <div>
          <span className="kicker">Redacted synthetic operations</span>
          <h2 id="ed-admin-title">Local event delivery status</h2>
        </div>
        <button
          type="button"
          className="button outline"
          disabled={q.loading}
          onClick={() => void q.reload()}
        >
          Refresh event totals
        </button>
      </div>
      <p>
        Aggregate statuses only. No account identities, message content,
        external transport or live delivery claims. Queue configuration does not
        establish worker health.
      </p>
      {q.loading && <p role="status">Loading event status…</p>}
      <EventBreakdownTools api={api} />

      {q.error && <p role="alert">{q.error}</p>}
      {q.data && (
        <>
          <p>{q.data.notice}</p>
          <p>
            {q.data.automatic
              ? "Local queue configured (worker health not verified)."
              : "Local queue not configured."}
          </p>
          {q.data.statuses.length === 0 ? (
            <p>No recorded local events.</p>
          ) : (
            <dl className="ed-metrics">
              {q.data.statuses.map((s) => (
                <div key={s.status}>
                  <dt>{human(s.status)}</dt>
                  <dd>{s.count}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </section>
  );
}
