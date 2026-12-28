import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./calendar-checkin-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const DAY = 86400000,
  IST = 19800000;
const istDate = (offset = 0, now = Date.now()) =>
  new Date(now + IST + offset * DAY).toISOString().slice(0, 10);
const timeIST = (timestamp: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
const dateTimeIST = (timestamp: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
const dayLabel = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(date + "T00:00:00Z"));
const statusLabel = (status: string) =>
  status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (x) => x.toUpperCase());
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete this request.";
type DateRange = { from: string; to: string };
const rangeDays = (range: DateRange) =>
  Math.round(
    (Date.parse(range.to + "T00:00:00Z") -
      Date.parse(range.from + "T00:00:00Z")) /
      DAY,
  ) + 1;
const ranges = (range: DateRange) =>
  Array.from({ length: rangeDays(range) }, (_, index) =>
    new Date(Date.parse(range.from + "T00:00:00Z") + index * DAY)
      .toISOString()
      .slice(0, 10),
  );
const query = (range: DateRange) => "?" + new URLSearchParams(range).toString();
type CalendarSlot = {
  id: number | string;
  date: string;
  startsAt: string;
  endsAt: string;
  enabled: boolean;
  appointmentStatus:
    "PENDING" | "CONFIRMED" | "CHECKED_IN" | "IN_PROGRESS" | null;
  consultationType: string | null;
};
type CalendarResult = DateRange & {
  slots: CalendarSlot[];
  leaveDates: string[];
};
function useResource<T>(api: Api, path: string, refreshKey?: unknown) {
  const runId = useRef(0);
  const [state, setState] = useState<{
    path: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ path, data: null, error: "", loading: true });
  const reload = useCallback(async () => {
    const run = ++runId.current;
    setState({ path, data: null, error: "", loading: true });
    try {
      const data = await api<T>(path);
      if (runId.current === run)
        setState({ path, data, error: "", loading: false });
    } catch (error) {
      if (runId.current === run)
        setState({ path, data: null, error: message(error), loading: false });
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      runId.current++;
    };
  }, [reload, refreshKey]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, loading: true, error: "" }),
    reload,
  };
}
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
      {error && (
        <p className="calendar-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="calendar-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
function CalendarSlotRow({
  slot,
  dayLeave,
  busy,
  toggle,
}: {
  slot: CalendarSlot;
  dayLeave: boolean;
  busy: boolean;
  toggle: (slot: CalendarSlot) => void;
}) {
  const blocked =
    Boolean(slot.appointmentStatus) || Date.parse(slot.startsAt) <= Date.now();
  return (
    <article className="calendar-slot" aria-label={"Calendar slot " + slot.id}>
      <strong>
        {timeIST(slot.startsAt)} – {timeIST(slot.endsAt)} IST
      </strong>
      <div className="calendar-badges">
        <span className="badge">{slot.enabled ? "Enabled" : "Disabled"}</span>
        {slot.appointmentStatus && (
          <span className="badge">
            {statusLabel(slot.appointmentStatus)} appointment
          </span>
        )}
        {slot.consultationType && (
          <small>{statusLabel(slot.consultationType)}</small>
        )}
      </div>
      {blocked ? (
        <small>
          {slot.appointmentStatus
            ? "An active appointment reserves this slot."
            : "Past or current slots cannot be changed."}
        </small>
      ) : (
        <button
          type="button"
          className="button outline"
          disabled={busy || (!slot.enabled && dayLeave)}
          onClick={() => toggle(slot)}
        >
          {slot.enabled ? "Disable slot" : "Enable slot"}
        </button>
      )}
      {!slot.enabled && dayLeave && !blocked && (
        <small>Recorded leave prevents enabling this slot.</small>
      )}
    </article>
  );
}
export function ProviderCalendarTools({
  api,
  refreshKey,
  onChanged,
}: {
  api: Api;
  refreshKey?: unknown;
  onChanged?: () => void | Promise<void>;
}) {
  const defaultRange = (): DateRange => ({ from: istDate(), to: istDate(6) });
  const [draft, setDraft] = useState<DateRange>(defaultRange);
  const [filter, setFilter] = useState<DateRange>(defaultRange);
  const list = useResource<CalendarResult>(
    api,
    "/provider-calendar" + query(filter),
    refreshKey,
  );
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busySlot, setBusySlot] = useState<string | null>(null);
  function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    const days = rangeDays(draft);
    if (!Number.isFinite(days) || days < 1 || days > 31) {
      setError("Choose 1–31 inclusive calendar dates.");
      return;
    }
    if (draft.from === filter.from && draft.to === filter.to)
      void list.reload();
    else setFilter({ ...draft });
  }
  async function toggle(slot: CalendarSlot) {
    setBusySlot(String(slot.id));
    setError("");
    setSuccess("");
    try {
      await api(
        "/provider-calendar/slots/" + encodeURIComponent(String(slot.id)),
        "PATCH",
        { enabled: !slot.enabled },
      );
      setSuccess(
        slot.enabled
          ? "Availability slot disabled."
          : "Availability slot enabled.",
      );
      await list.reload();
      try {
        await onChanged?.();
      } catch {
        setError("Saved, but the availability list could not refresh.");
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusySlot(null);
    }
  }
  return (
    <section
      className="panel calendar-tools calendar-panel"
      aria-labelledby="provider-calendar-title"
    >
      <div className="calendar-heading">
        <div>
          <span className="kicker">Synthetic provider schedule</span>
          <h2 id="provider-calendar-title">Availability calendar (IST)</h2>
        </div>
        <button
          className="button outline"
          type="button"
          disabled={list.loading || busySlot !== null}
          onClick={() => void list.reload()}
        >
          Refresh calendar
        </button>
      </div>
      <p>
        Review your own slots, active appointment status and recorded leave.
        Changes affect unreserved future demo availability only; they do not
        cancel appointments or represent real booking capacity.
      </p>
      <form
        className="calendar-filters"
        aria-label="Calendar date range"
        onSubmit={change}
      >
        <label>
          Calendar from
          <input
            type="date"
            required
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label>
          Calendar to
          <input
            type="date"
            required
            min={draft.from}
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <button
          className="button primary"
          disabled={list.loading || busySlot !== null}
        >
          View calendar
        </button>
      </form>
      <Feedback error={error || list.error} success={success} />
      {list.loading && (
        <p className="calendar-empty" role="status">
          Loading availability calendar…
        </p>
      )}
      {!list.loading && list.error && (
        <button
          className="button outline calendar-fit"
          onClick={() => void list.reload()}
        >
          Retry calendar
        </button>
      )}
      {list.data && (
        <>
          <small>
            Showing {list.data.from} – {list.data.to} · All dates and times
            India Standard Time.
          </small>
          <div
            className="calendar-days"
            role="group"
            aria-label="Calendar days"
          >
            {ranges(list.data).map((date) => {
              const slots = list.data!.slots.filter(
                (slot) => slot.date === date,
              );
              const leave = list.data!.leaveDates.includes(date);
              return (
                <section
                  key={date}
                  className="calendar-day"
                  aria-label={"Calendar day " + date}
                >
                  <div className="calendar-heading">
                    <h3>{dayLabel(date)}</h3>
                    <small>{date}</small>
                  </div>
                  {leave && (
                    <span className="badge calendar-leave">Leave recorded</span>
                  )}
                  {slots.length === 0 ? (
                    <p className="calendar-empty">No slots recorded.</p>
                  ) : (
                    slots.map((slot) => (
                      <CalendarSlotRow
                        key={slot.id}
                        slot={slot}
                        dayLeave={leave}
                        busy={busySlot !== null}
                        toggle={(slot) => void toggle(slot)}
                      />
                    ))
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
type Appointment = {
  id: string | number;
  startsAt: string;
  endsAt: string;
  status: string;
};
type CheckInResult = { token: string; expiresAt: string };
function checkinEligible(appointment: Appointment, now: number) {
  const start = Date.parse(appointment.startsAt),
    end = Date.parse(appointment.endsAt);
  return (
    appointment.status === "CONFIRMED" &&
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    istDate(0, start) === istDate(0, now) &&
    now >= start - 30 * 60000 &&
    now < end
  );
}
export function DemoCheckInToken({
  api,
  appointment,
}: {
  api: Api;
  appointment: Appointment;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [token, setToken] = useState("");
  const [qr, setQr] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [now, setNow] = useState(Date.now);
  const sequence = useRef(0);
  const end = expiresAt ? Date.parse(expiresAt) : 0;
  const eligible = checkinEligible(appointment, now);
  const active = end > now;
  const clearSecret = () => {
    sequence.current++;
    setToken("");
    setQr("");
  };
  useEffect(() => {
    const t = window.setInterval(
      () => setNow(Date.now()),
      active ? 1000 : 15000,
    );
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active]);
  useEffect(() => {
    const clearOnLeave = () => {
      sequence.current++;
      setToken("");
      setQr("");
      setBusy(false);
      setConfirmed(false);
    };
    window.addEventListener("pagehide", clearOnLeave);
    return () => window.removeEventListener("pagehide", clearOnLeave);
  }, []);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  useEffect(() => {
    clearSecret();
    setConfirmed(false);
    setExpiresAt("");
    setBusy(false);
    setError("");
    setSuccess("");
  }, [
    appointment.id,
    appointment.status,
    appointment.startsAt,
    appointment.endsAt,
  ]);
  useEffect(() => {
    if (expiresAt && !active) {
      clearSecret();
      setExpiresAt("");
      setConfirmed(false);
      setSuccess("Check-in token expired; its private display was cleared.");
    }
  }, [active, expiresAt]);
  async function generate() {
    if (!confirmed || active || !checkinEligible(appointment, Date.now()))
      return;
    const run = ++sequence.current;
    setBusy(true);
    setError("");
    setSuccess("");
    setQr("");
    setToken("");
    try {
      const data = await api<CheckInResult>(
        "/demo-checkin/appointments/" +
          encodeURIComponent(String(appointment.id)) +
          "/token",
        "POST",
        { confirmedDemo: true },
      );
      if (run !== sequence.current) return;
      if (
        !tokenPattern.test(data.token) ||
        !Number.isFinite(Date.parse(data.expiresAt)) ||
        Date.parse(data.expiresAt) <= Date.now()
      )
        throw Error("No valid check-in token returned.");
      setToken(data.token);
      setExpiresAt(data.expiresAt);
      setNow(Date.now());
      setConfirmed(false);
      try {
        const { toDataURL } = await import("qrcode");
        const image = await toDataURL(data.token, {
          width: 240,
          margin: 4,
          errorCorrectionLevel: "M",
        });
        if (run === sequence.current) setQr(image);
      } catch {
        if (run === sequence.current)
          setError(
            "QR code could not be displayed. Revoke the token if it is not needed.",
          );
      }
    } catch (e) {
      if (run === sequence.current) setError(message(e));
    } finally {
      if (run === sequence.current) setBusy(false);
    }
  }
  async function revoke() {
    clearSecret();
    const run = sequence.current;
    setBusy(true);
    setError("");
    setSuccess("");
    setConfirmed(false);
    try {
      const result = await api<{ revoked: boolean }>(
        "/demo-checkin/appointments/" +
          encodeURIComponent(String(appointment.id)) +
          "/revoke",
        "PATCH",
        {},
      );
      if (run !== sequence.current) return;
      if (result.revoked !== true) throw Error("Revocation not confirmed.");
      setExpiresAt("");
      setSuccess("Check-in token revoked.");
    } catch (e) {
      if (run === sequence.current) setError(message(e));
    } finally {
      if (run === sequence.current) setBusy(false);
    }
  }
  if (appointment.status !== "CONFIRMED") return null;
  return (
    <div
      className="calendar-tools checkin-box"
      role="group"
      aria-label={"Demo check-in appointment " + appointment.id}
    >
      <h3>Private demo check-in code</h3>
      <p>
        For this synthetic appointment only. A token is available on the
        appointment's IST date from 30 minutes before start through the slot
        end. A code does not establish real arrival, consultation or care.
      </p>
      {!eligible && (
        <p className="calendar-empty">
          Check-in is outside the eligible time window.
        </p>
      )}
      <Feedback error={error} success={success} />
      {active ? (
        <>
          <p role="status">
            Code expires {dateTimeIST(expiresAt)} IST.{" "}
            {Math.max(0, Math.ceil((end - now) / 1000))} seconds remaining.
          </p>
          {token ? (
            <div className="checkin-secret">
              {qr ? (
                <img
                  src={qr}
                  width={240}
                  height={240}
                  alt="Private QR code containing only an opaque demo check-in token"
                />
              ) : busy ? (
                <p role="status">Generating private QR code…</p>
              ) : null}
              <label>
                Opaque token for authorized staff only
                <input
                  type="text"
                  readOnly
                  value={token}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <small>
                Keep this private. Do not share as a link, screenshot, or with
                anyone other than authorized demo staff. The code contains no
                appointment or personal information.
              </small>
              <button
                type="button"
                className="button outline"
                onClick={() => {
                  clearSecret();
                  setBusy(false);
                  setSuccess(
                    "Private code hidden. Revoke it if it is no longer needed.",
                  );
                }}
              >
                Hide and clear code
              </button>
            </div>
          ) : (
            <p className="calendar-empty">
              The private code has been cleared from this page and cannot be
              redisplayed.
            </p>
          )}
        </>
      ) : (
        <>
          <label className="checkin-confirm">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!eligible || busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm this is a synthetic demo check-in and I will present the
            code only to authorized demo staff.
          </label>
          <button
            className="button primary calendar-fit"
            type="button"
            disabled={busy || !eligible || !confirmed}
            onClick={() => void generate()}
          >
            {busy ? "Please wait…" : "Generate private check-in code"}
          </button>
        </>
      )}
      <button
        className="button outline calendar-fit"
        type="button"
        disabled={busy}
        onClick={() => void revoke()}
      >
        Revoke any active check-in code
      </button>
    </div>
  );
}
export function DemoCheckInStaff({
  api,
  onChanged,
}: {
  api: Api;
  onChanged?: () => void | Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const clearOnLeave = () => {
      setValue("");
      setConfirmed(false);
    };
    window.addEventListener("pagehide", clearOnLeave);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", clearOnLeave);
    };
  }, []);
  async function consume(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!confirmed || !tokenPattern.test(value.trim()) || busy) return;
    const candidate = value.trim();
    setValue("");
    setConfirmed(false);
    setBusy(true);
    try {
      const result = await api<{
        appointmentId: number | string;
        status: "CHECKED_IN";
      }>("/demo-checkin/consume", "POST", {
        token: candidate,
        confirmedDemo: true,
      });
      if (!mounted.current) return;
      if (result.status !== "CHECKED_IN")
        throw Error("No check-in status confirmed.");
      setSuccess(
        "Synthetic appointment #" +
          result.appointmentId +
          " marked checked in. This is not real arrival or care.",
      );
      try {
        await onChanged?.();
      } catch {
        if (mounted.current)
          setError(
            "Demo check-in saved, but the schedule display could not refresh.",
          );
      }
    } catch {
      if (mounted.current)
        setError(
          "Check-in code was not accepted. Verify that it is current, unused, and for an appointment you are authorized to manage.",
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section
      className="panel calendar-tools calendar-panel"
      aria-labelledby="staff-checkin-title"
    >
      <span className="kicker">Authorized synthetic staff</span>
      <h2 id="staff-checkin-title">Redeem demo check-in code</h2>
      <p>
        Paste the opaque code privately from a QR reader or the demo patient's
        authorized display. No camera access, location collection, actual
        arrival, dispatch, or clinical service is performed.
      </p>
      <Feedback error={error} success={success} />
      <form
        className="calendar-filters checkin-form"
        aria-label="Redeem demo check-in"
        onSubmit={consume}
      >
        <label>
          Opaque check-in code
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            maxLength={43}
            minLength={43}
            pattern="[A-Za-z0-9_\-]{43}"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required
            disabled={busy}
          />
        </label>
        <label className="checkin-confirm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            disabled={busy}
            required
          />
          I confirm this is a synthetic demo check-in and I am authorized to
          redeem the code.
        </label>
        <button
          className="button primary"
          disabled={busy || !confirmed || !tokenPattern.test(value.trim())}
        >
          {busy ? "Checking code…" : "Redeem check-in code"}
        </button>
        <button
          className="button outline"
          type="button"
          disabled={busy || (!value && !confirmed)}
          onClick={() => {
            setValue("");
            setConfirmed(false);
            setError("");
            setSuccess("");
          }}
        >
          Clear code
        </button>
      </form>
      <small>
        The form clears the code after submission or when you leave this page;
        no code is retained here.
      </small>
    </section>
  );
}
