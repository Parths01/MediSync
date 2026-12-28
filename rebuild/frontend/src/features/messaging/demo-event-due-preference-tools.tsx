import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./demo-event-due-preference-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Preference = {
  appointmentReminders: boolean;
  savedProviders: { doctorId: number; enabled: boolean }[];
  hasMore: boolean;
};
type Favorite = {
  entityType: string;
  entityId: number;
  name: string;
  isDemo: boolean | number;
};
const root = "/demo-event-delivery";
export function DemoEventDuePreferenceTools({ api }: { api: Api }) {
  const [data, setData] = useState<Preference | null>(null),
    [favorites, setFavorites] = useState<Favorite[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const actual = await api<Preference>(root + "/due-preferences");
      if (n !== seq.current) return;
      setData(actual);
      try {
        const names = await api<Favorite[]>("/favorites");
        if (n === seq.current)
          setFavorites(
            names.filter((x) => x.entityType === "doctor" && Boolean(x.isDemo)),
          );
      } catch {
        if (n === seq.current) setFavorites([]);
      }
    } catch (e) {
      if (n === seq.current) {
        setData(null);
        setFavorites([]);
        setError(
          e instanceof Error
            ? e.message
            : "Unable to read local due-event preferences.",
        );
      }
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
  async function appointment(next: boolean) {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const actual = await api<Preference>(root + "/due-preferences", "PATCH", {
        appointmentReminders: next,
      });
      setData(actual);
      setSuccess(
        actual.appointmentReminders
          ? "Fictional appointment reminder preference enabled."
          : "Fictional appointment reminder preference disabled.",
      );
    } catch (e) {
      await reload();
      setError(e instanceof Error ? e.message : "Unable to save preference.");
    } finally {
      setBusy(false);
    }
  }
  async function provider(doctorId: number, next: boolean) {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const actual = await api<{ doctorId: number; enabled: boolean }>(
        root + "/provider-subscriptions/" + doctorId,
        "PATCH",
        { enabled: next },
      );
      if (actual.doctorId !== doctorId)
        throw Error("Unexpected subscription receipt.");
      await reload();
      setSuccess(
        actual.enabled
          ? "Saved fictional provider alert enabled."
          : "Saved fictional provider alert disabled.",
      );
    } catch (e) {
      await reload();
      setError(
        e instanceof Error
          ? e.message
          : "Unable to save provider subscription.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel edd-panel" aria-labelledby="edd-title">
      <header className="edd-head">
        <div>
          <span className="kicker">Private local event options</span>
          <h2 id="edd-title">Appointment and saved provider alerts</h2>
        </div>
        <button
          className="button outline"
          disabled={loading || busy}
          onClick={() => void reload()}
        >
          Refresh due-event preferences
        </button>
      </header>
      <p>
        Choose these options separately. Actual fictional event generation
        requires overall local event delivery enabled and an owner manual check
        or an opted-in configured automatic worker. Quiet hours and maintenance
        controls still apply. No external notification, broadcast, actual
        healthcare, appointment reservation, or clinical advice.
      </p>
      {loading && <p role="status">Loading due-event preferences…</p>}
      {busy && <p role="status">Saving local consent preference…</p>}
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
      {data && (
        <>
          <label className="edd-check">
            <input
              type="checkbox"
              checked={data.appointmentReminders}
              disabled={busy || loading}
              onChange={(e) => void appointment(e.target.checked)}
            />
            Opt in to fictional appointment reminders
          </label>
          <p>
            Current confirmed upcoming appointments may generate an own-inbox
            reminder within 24 hours. Disabling cancels pending reminders, not
            prior delivered messages.
          </p>
          <h3>Saved fictional providers</h3>
          <p>
            Choose only current saved providers (up to 20 subscriptions). On a
            check, an eligible free time within the next seven days may create a
            generic local alert. Removing a favorite or disabling its alert
            stops future pending alerts; it does not book a time.
          </p>
          <Link to="/dashboard/favorites">Manage saved providers</Link>
          {data.savedProviders.length ? (
            <div className="edd-list">
              {data.savedProviders.map((row) => {
                const name = favorites.find(
                  (f) => Number(f.entityId) === row.doctorId,
                )?.name;
                return (
                  <article
                    className="edd-row"
                    key={row.doctorId}
                    aria-label={"Saved provider " + row.doctorId}
                  >
                    <h4>
                      {name || "Fictional provider reference " + row.doctorId}
                    </h4>
                    <small>Provider reference {row.doctorId}</small>
                    <label className="edd-check">
                      <input
                        type="checkbox"
                        aria-label={
                          "Opt in to saved provider alert " + row.doctorId
                        }
                        checked={row.enabled}
                        disabled={busy || loading}
                        onChange={(e) =>
                          void provider(row.doctorId, e.target.checked)
                        }
                      />
                      Opt in to available-time alerts
                    </label>
                  </article>
                );
              })}
            </div>
          ) : (
            <p>
              No current saved fictional providers. Save a provider before
              subscribing.
            </p>
          )}
          {data.hasMore && (
            <p>
              Showing the first 100 saved providers. Manage favorites to change
              this list.
            </p>
          )}
        </>
      )}
    </section>
  );
}
