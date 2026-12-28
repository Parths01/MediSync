import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Bell } from "lucide-react";
import "../search/global-search-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Prefs = {
  reminderDelivery: boolean;
  quietStart: string | null;
  quietEnd: string | null;
};
type Item = {
  id: number | string;
  title: string;
  body: string;
  category: string;
  readAt: string | null;
  createdAt: string;
};
type Inbox = { items: Item[]; page: number; limit: number; hasMore: boolean };
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Notification request unavailable.";
export function InAppDeliveryTools({
  api,
  patientEnabled,
  refreshKey,
  onChanged,
}: {
  api: Api;
  patientEnabled: boolean;
  refreshKey?: string | number;
  onChanged?: () => void;
}) {
  const [loaded, setLoaded] = useState(false),
    [enabled, setEnabled] = useState(false),
    [start, setStart] = useState(""),
    [end, setEnd] = useState("");
  const [prefsError, setPrefsError] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [dueResult, setDueResult] = useState<number | null>(null),
    [busy, setBusy] = useState(false);
  const [category, setCategory] = useState("all"),
    [page, setPage] = useState(1),
    [limit, setLimit] = useState(25),
    [unread, setUnread] = useState(false);
  const [data, setData] = useState<Inbox | null>(null),
    [loading, setLoading] = useState(false),
    [inboxError, setInboxError] = useState("");
  const inboxSeq = useRef(0),
    prefsSeq = useRef(0);
  const readPrefs = useCallback(async () => {
    const id = ++prefsSeq.current;
    if (!patientEnabled) {
      setLoaded(false);
      return;
    }
    setLoaded(false);
    setPrefsError("");
    try {
      const p = await api<Prefs>("/notifications/delivery-preferences");
      if (id === prefsSeq.current) {
        setEnabled(p.reminderDelivery);
        setStart(p.quietStart || "");
        setEnd(p.quietEnd || "");
        setLoaded(true);
      }
    } catch (e) {
      if (id === prefsSeq.current) setPrefsError(message(e));
    }
  }, [api, patientEnabled]);
  useEffect(() => {
    void readPrefs();
    return () => {
      prefsSeq.current++;
    };
  }, [readPrefs]);
  const reload = useCallback(async () => {
    const id = ++inboxSeq.current;
    setLoading(true);
    setData(null);
    setInboxError("");
    try {
      const params = new URLSearchParams({
        category,
        page: String(page),
        limit: String(limit),
        unreadOnly: String(unread),
      });
      const result = await api<Inbox>("/notifications/inbox?" + params);
      if (id === inboxSeq.current) setData(result);
    } catch (e) {
      if (id === inboxSeq.current) setInboxError(message(e));
    } finally {
      if (id === inboxSeq.current) setLoading(false);
    }
  }, [api, category, page, limit, unread, refreshKey]);
  useEffect(() => {
    void reload();
    return () => {
      inboxSeq.current++;
    };
  }, [reload]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setDueResult(null);
    if (!patientEnabled || !loaded) return;
    if (Boolean(start) !== Boolean(end) || (start && start === end)) {
      setError("Quiet hours need two distinct IST times, or both empty.");
      return;
    }
    setBusy(true);
    try {
      const result = await api<Prefs>(
        "/notifications/delivery-preferences",
        "PATCH",
        {
          reminderDelivery: enabled,
          quietStart: start || null,
          quietEnd: end || null,
        },
      );
      setEnabled(result.reminderDelivery);
      setStart(result.quietStart || "");
      setEnd(result.quietEnd || "");
      setSuccess("In-app delivery preferences saved.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function check() {
    setBusy(true);
    setError("");
    setSuccess("");
    setDueResult(null);
    try {
      const result = await api<{ createdCount: number }>(
        "/notifications/check-reminders",
        "POST",
        {},
      );
      setDueResult(result.createdCount);
      setPage(1);
      await reload();
      onChanged?.();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function read(id?: number | string) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(
        id == null
          ? "/notifications/read-all"
          : "/notifications/" + encodeURIComponent(String(id)) + "/read",
        "PATCH",
      );
      setSuccess(
        id == null ? "All updates marked read." : "Update marked read.",
      );
      await reload();
      onChanged?.();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="inapp-delivery">
      {patientEnabled && (
        <section className="panel">
          <h2>Local reminder delivery</h2>
          <p>
            Optional, in-app demonstration only. No SMS, push, email, WhatsApp
            or medical advice. Quiet hours are interpreted in India Standard
            Time (IST); this does not guarantee reminders or emergency response.
          </p>
          {prefsError ? (
            <>
              <p className="feedback error" role="alert">
                {prefsError}
              </p>
              <button className="button outline" onClick={readPrefs}>
                Retry delivery preferences
              </button>
            </>
          ) : !loaded ? (
            <p role="status">Loading delivery preferences…</p>
          ) : (
            <form className="form" onSubmit={save}>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />{" "}
                Enable optional local reminder delivery
              </label>
              <label>
                Quiet start (IST)
                <input
                  type="time"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                Quiet end (IST)
                <input
                  type="time"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
              <p>Leave both times empty to disable quiet hours.</p>
              <button className="button primary" disabled={busy}>
                Save delivery preferences
              </button>
            </form>
          )}
          <button
            className="button outline spaced-button"
            disabled={busy || !loaded}
            onClick={check}
          >
            Check due in-app reminders
          </button>
          {dueResult !== null && (
            <p role="status" className="feedback success">
              Local check complete: {dueResult} new in-app reminder
              {dueResult === 1 ? "" : "s"}. No external delivery.
            </p>
          )}
        </section>
      )}
      {error && (
        <p className="feedback error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="feedback success" role="status">
          {success}
        </p>
      )}
      <section className="panel">
        <h2>Categorized inbox</h2>
        <p>Only your own demonstration account updates appear here.</p>
        <div className="inapp-delivery-filter">
          <label>
            Inbox category
            <select
              aria-label="Inbox category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All updates</option>
              <option value="general">General</option>
              <option value="reminder">Reminders</option>
            </select>
          </label>
          <label>
            Updates per page
            <select
              aria-label="Updates per page"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
            >
              {[25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={unread}
              onChange={(e) => {
                setUnread(e.target.checked);
                setPage(1);
              }}
            />{" "}
            Unread updates only
          </label>
          <button
            className="button outline"
            disabled={busy || loading}
            onClick={() => read()}
          >
            Mark all inbox updates read
          </button>
        </div>
        {loading ? (
          <p role="status">Loading inbox…</p>
        ) : inboxError ? (
          <>
            <p role="alert" className="feedback error">
              {inboxError}
            </p>
            <button className="button outline" onClick={reload}>
              Retry inbox
            </button>
          </>
        ) : data?.items.length === 0 ? (
          <p>No matching inbox updates.</p>
        ) : (
          (data?.items || []).map((item) => (
            <div className="record-row" key={item.id}>
              <span className="glyph">
                <Bell />
              </span>
              <div className="row-main">
                <strong>{item.title}</strong>
                <p>{item.body}</p>
                <small>
                  {new Date(item.createdAt).toLocaleString()} ·{" "}
                  {item.category === "reminder" ? "Reminder" : "General"}
                </small>
              </div>
              {item.readAt ? (
                <span className="badge">Read</span>
              ) : (
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => read(item.id)}
                >
                  Mark inbox update read
                </button>
              )}
            </div>
          ))
        )}
        {data && (
          <div className="global-search-pagination">
            <button
              className="button outline"
              disabled={page <= 1 || busy}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous inbox page
            </button>
            <span>Page {page}</span>
            <button
              className="button outline"
              disabled={!data.hasMore || page >= 50 || busy}
              onClick={() => setPage((p) => p + 1)}
            >
              Next inbox page
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
