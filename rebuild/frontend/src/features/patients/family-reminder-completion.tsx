import { DemoBookingReview } from "../scheduling/booking-review-tools";
import React, { useCallback, useEffect, useRef, useState } from "react";
import "./family-reminder-completion.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
const dateIST = (n = 0) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
const timeIST = (s: string) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const human = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Request unavailable.";
function Feedback({ error, success }: { error: string; success: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="fr-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="fr-success">
          {success}
        </p>
      )}
    </>
  );
}
function useRemote<T>(api: Api, path: string, refreshKey?: unknown) {
  const [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setData(null);
    setLoading(true);
    setError("");
    try {
      const next = await api<T>(path);
      if (seq.current === n) setData(next);
    } catch (e) {
      if (seq.current === n) setError(msg(e));
    } finally {
      if (seq.current === n) setLoading(false);
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload, refreshKey]);
  return { data, loading, error, reload };
}
type Grant = {
  id: number;
  delegateDisplayName: string;
  expiresAt: string;
  revokedAt: string | null;
};
type Booking = {
  appointmentId: number;
  createdBySelf: boolean;
  startsAt: string;
  endsAt: string;
  status: string;
};
type Marker = {
  id: number;
  kind: "vaccination" | "medicine";
  plannedDate: string;
  status: "PLANNED" | "RECORDED" | "CANCELLED";
};
type Member = {
  familyId: number;
  name: string;
  relationship: string;
  ageBand: string;
  access: "OWNER" | "DELEGATE";
  grantExpiresAt: string | null;
  grants: Grant[];
  bookings: Booking[];
  markers: Marker[];
};
type Family = { members: Member[] };
type Doctor = {
  id: number | string;
  displayName: string;
  specialty: string;
  isDemo: boolean;
};
type Slot = { id: number | string; startsAt: string; endsAt: string };
const familyPath = "/demo-family-schedule";
function FamilyMemberTools({
  member,
  api,
  busy,
  run,
  onBooked,
}: {
  member: Member;
  api: Api;
  busy: boolean;
  onBooked: () => void | Promise<void>;
  run: (
    path: string,
    method: string,
    body: unknown,
    success: string,
  ) => Promise<void>;
}) {
  const root = familyPath + "/members/" + member.familyId;
  const [reviewBusy, setReviewBusy] = useState(false);
  const [mode, setMode] = useState<"grant" | "book" | "marker" | null>(null);
  const [confirmed, setConfirmed] = useState(false),
    [email, setEmail] = useState(""),
    [duration, setDuration] = useState("7");
  const [kind, setKind] = useState<Marker["kind"]>("vaccination"),
    [plannedDate, setPlannedDate] = useState(dateIST());
  const [doctor, setDoctor] = useState(""),
    [doctors, setDoctors] = useState<Doctor[]>([]),
    [slots, setSlots] = useState<Slot[]>([]),
    [slot, setSlot] = useState(""),
    [type, setType] = useState("in_person"),
    [lookup, setLookup] = useState(false),
    [lookupError, setLookupError] = useState("");
  const [revoke, setRevoke] = useState<number | null>(null),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (member.access !== "DELEGATE") return;
    const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(timer);
  }, [member.access]);
  const active =
    member.access === "OWNER" ||
    Boolean(member.grantExpiresAt && Date.parse(member.grantExpiresAt) > now);
  useEffect(() => {
    if (mode !== "book") return;
    let live = true;
    setLookup(true);
    setLookupError("");
    api<Doctor[]>("/doctors")
      .then((rows) => {
        if (live) setDoctors(rows.filter((d) => d.isDemo));
      })
      .catch((e) => {
        if (live) setLookupError(msg(e));
      })
      .finally(() => {
        if (live) setLookup(false);
      });
    return () => {
      live = false;
    };
  }, [api, mode]);
  useEffect(() => {
    setSlots([]);
    setSlot("");
    if (mode !== "book" || !doctor) return;
    let live = true;
    setLookup(true);
    setLookupError("");
    api<Slot[]>("/doctors/" + doctor + "/slots")
      .then((rows) => {
        if (live)
          setSlots(rows.filter((s) => Date.parse(s.startsAt) > Date.now()));
      })
      .catch((e) => {
        if (live) setLookupError(msg(e));
      })
      .finally(() => {
        if (live) setLookup(false);
      });
    return () => {
      live = false;
    };
  }, [api, mode, doctor]);
  const choose = (next: typeof mode) => {
    setMode(mode === next ? null : next);
    setConfirmed(false);
    setLookupError("");
  };
  const submit = async (
    e: React.FormEvent,
    path: string,
    body: unknown,
    ok: string,
  ) => {
    e.preventDefault();
    if (!confirmed || !active || busy) return;
    await run(root + path, "POST", body, ok);
    setConfirmed(false);
    setMode(null);
  };
  return (
    <article
      className="fr-card"
      aria-label={"Fictional family schedule " + member.familyId}
    >
      <div className="fr-heading">
        <div>
          <h3>{member.name}</h3>
          <small>
            {human(member.relationship)} · {human(member.ageBand)}
          </small>
        </div>
        <span className="badge">
          {member.access === "OWNER" ? "Owner" : "Delegate (temporary)"}
        </span>
      </div>
      {member.grantExpiresAt && (
        <p>
          Delegated until {timeIST(member.grantExpiresAt)} IST. Access can be
          revoked at any time.
        </p>
      )}
      {!active ? (
        <p>Temporary access has expired. Refresh family schedules.</p>
      ) : (
        <>
          <div className="fr-actions">
            {member.access === "OWNER" && (
              <button
                className="button outline"
                disabled={busy || reviewBusy}
                onClick={() => choose("grant")}
              >
                Grant fictional schedule access
              </button>
            )}
            <button
              className="button outline"
              disabled={busy || reviewBusy}
              onClick={() => choose("book")}
            >
              Request fictional family slot
            </button>
            <button
              className="button outline"
              disabled={busy || reviewBusy}
              onClick={() => choose("marker")}
            >
              Add fictional schedule marker
            </button>
          </div>
          {mode === "grant" && member.access === "OWNER" && (
            <form
              className="fr-form"
              aria-label="Grant fictional schedule access"
              onSubmit={(e) =>
                void submit(
                  e,
                  "/delegates",
                  {
                    delegateEmail: email.trim(),
                    expiresAt: new Date(
                      Date.now() + Number(duration) * 86400000,
                    ).toISOString(),
                    confirmedTraining: true,
                  },
                  "Temporary fictional schedule access granted.",
                )
              }
            >
              <p>
                Only an existing synthetic patient account with a reserved
                example email may receive schedule access. This does not grant
                access to actual health records, treatment, guardian authority,
                identity or personal accounts.
              </p>
              <label>
                Delegate synthetic email
                <input
                  type="email"
                  required
                  placeholder="demo_account@demo.invalid"
                  maxLength={255}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                Access duration
                <select
                  aria-label="Access duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                >
                  {[1, 7, 14, 29].map((v) => (
                    <option key={v} value={v}>
                      {v} days
                    </option>
                  ))}
                </select>
              </label>
              <label className="fr-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I deliberately grant temporary fictional scheduling access only.
              </label>
              <button
                className="button primary"
                disabled={
                  busy ||
                  !confirmed ||
                  !/^([A-Za-z0-9._+\-]+)@demo\.invalid$/i.test(email.trim())
                }
              >
                Confirm temporary access
              </button>
            </form>
          )}
          {mode === "book" && (
            <form
              className="fr-form"
              aria-label="Request fictional family slot"
              onSubmit={(e) => e.preventDefault()}
            >
              <p>
                Creates an actual reservation in the synthetic scheduler under
                your own demo account; not real healthcare, a guardian booking,
                or a treatment request.
              </p>
              <label>
                Training provider
                <select
                  aria-label="Training provider"
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  required
                  disabled={lookup || busy || reviewBusy}
                >
                  <option value="">Choose fictional provider</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.displayName} · {d.specialty}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Available fictional slot
                <select
                  aria-label="Available fictional slot"
                  required
                  value={slot}
                  onChange={(e) => setSlot(e.target.value)}
                  disabled={lookup || !doctor || busy || reviewBusy}
                >
                  <option value="">Choose slot</option>
                  {slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {timeIST(s.startsAt)} IST
                    </option>
                  ))}
                </select>
              </label>
              {lookup && <p role="status">Loading fictional slot choices…</p>}
              {lookupError && <p role="alert">{lookupError}</p>}
              {doctor && !lookup && !slots.length && (
                <p>No currently available fictional slots.</p>
              )}
              <label>
                Training consultation mode
                <select
                  aria-label="Training consultation mode"
                  value={type}
                  disabled={busy || reviewBusy}
                  onChange={(e) => setType(e.target.value)}
                >
                  <option value="in_person">In person (demo)</option>
                  <option value="online">Online (demo)</option>
                </select>
              </label>
              <DemoBookingReview
                key={
                  member.familyId +
                  ":" +
                  member.access +
                  ":" +
                  member.grantExpiresAt +
                  ":" +
                  doctor +
                  ":" +
                  slot +
                  ":" +
                  type
                }
                api={api}
                selection={{
                  slotId: Number(slot),
                  doctorId: Number(doctor),
                  consultationType: type as "in_person" | "online",
                  scope: "family",
                  familyId: member.familyId,
                }}
                disabled={
                  busy ||
                  lookup ||
                  !active ||
                  !slot ||
                  !slots.some((s) => String(s.id) === slot)
                }
                onBusyChange={setReviewBusy}
                onBooked={async () => {
                  setConfirmed(false);
                  setMode(null);
                  await onBooked();
                }}
              />
            </form>
          )}
          {mode === "marker" && (
            <form
              className="fr-form"
              aria-label="Create fictional family marker"
              onSubmit={(e) =>
                void submit(
                  e,
                  "/markers",
                  { kind, plannedDate, confirmedTraining: true },
                  "Fictional family marker saved.",
                )
              }
            >
              <p>
                Generic planning markers only; no medicine name, dose, vaccine
                schedule, administration proof or reminder delivery.
              </p>
              <label>
                Fictional marker type
                <select
                  aria-label="Fictional marker type"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Marker["kind"])}
                >
                  <option value="vaccination">Vaccination exercise</option>
                  <option value="medicine">Medicine exercise</option>
                </select>
              </label>
              <label>
                Marker date (IST)
                <input
                  type="date"
                  required
                  min={dateIST()}
                  max={dateIST(365)}
                  value={plannedDate}
                  onChange={(e) => setPlannedDate(e.target.value)}
                />
              </label>
              <label className="fr-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I confirm this is a fictional planning marker only.
              </label>
              <button className="button primary" disabled={busy || !confirmed}>
                Save fictional marker
              </button>
            </form>
          )}
          <div className="fr-section">
            <h4>Fictional scheduled bookings</h4>
            {member.bookings.length ? (
              member.bookings.map((b) => (
                <div key={b.appointmentId} className="fr-card">
                  <p>
                    {timeIST(b.startsAt)} — {timeIST(b.endsAt)} IST
                  </p>
                  <p>
                    {human(b.status)} ·{" "}
                    {b.createdBySelf
                      ? "Requested by your demo account"
                      : "Requested by authorized delegate"}
                  </p>
                </div>
              ))
            ) : (
              <p>No fictional bookings.</p>
            )}
          </div>
          <div className="fr-section">
            <h4>Fictional planning markers</h4>
            {member.markers.length ? (
              member.markers.map((m) => (
                <div
                  className="fr-card"
                  key={m.id}
                  role="group"
                  aria-label={"Fictional family marker " + m.id}
                >
                  <p>
                    {human(m.kind)} exercise · {m.plannedDate} (IST)
                  </p>
                  <span className="badge">{human(m.status)}</span>
                  {m.status === "PLANNED" && (
                    <div className="fr-actions">
                      <button
                        className="button outline"
                        disabled={busy || m.plannedDate > dateIST()}
                        onClick={() =>
                          void run(
                            root + "/markers/" + m.id + "/status",
                            "PATCH",
                            { status: "RECORDED" },
                            "Fictional marker recorded.",
                          )
                        }
                      >
                        Record fictional marker
                      </button>
                      <button
                        className="button outline"
                        disabled={busy || reviewBusy}
                        onClick={() =>
                          void run(
                            root + "/markers/" + m.id + "/status",
                            "PATCH",
                            { status: "CANCELLED" },
                            "Fictional marker cancelled.",
                          )
                        }
                      >
                        Cancel fictional marker
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p>No fictional planning markers.</p>
            )}
          </div>
          {member.access === "OWNER" && (
            <div className="fr-section">
              <h4>Temporary schedule access grants</h4>
              {member.grants.length ? (
                member.grants.map((g) => (
                  <div
                    className="fr-card"
                    key={g.id}
                    role="group"
                    aria-label={"Fictional schedule grant " + g.id}
                  >
                    <p>{g.delegateDisplayName}</p>
                    <p>
                      {g.revokedAt
                        ? "Revoked"
                        : Date.parse(g.expiresAt) <= Date.now()
                          ? "Expired"
                          : "Active"}{" "}
                      · expires {timeIST(g.expiresAt)} IST
                    </p>
                    {!g.revokedAt &&
                      Date.parse(g.expiresAt) > Date.now() &&
                      (revoke === g.id ? (
                        <div className="fr-actions">
                          <button
                            className="button primary"
                            disabled={busy || reviewBusy}
                            onClick={() => {
                              void run(
                                root + "/delegates/" + g.id + "/revoke",
                                "PATCH",
                                {},
                                "Temporary fictional access revoked.",
                              );
                              setRevoke(null);
                            }}
                          >
                            Confirm access revocation
                          </button>
                          <button
                            className="button outline"
                            onClick={() => setRevoke(null)}
                          >
                            Keep access
                          </button>
                        </div>
                      ) : (
                        <button
                          className="button outline"
                          disabled={busy || reviewBusy}
                          onClick={() => setRevoke(g.id)}
                        >
                          Revoke schedule access
                        </button>
                      ))}
                  </div>
                ))
              ) : (
                <p>No temporary access grants.</p>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}
export function FamilyScheduleTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: unknown;
}) {
  const q = useRemote<Family>(api, familyPath, refreshKey);
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(path: string, method: string, body: unknown, ok: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, body);
      await q.reload();
      setSuccess(ok);
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel fr-panel" aria-labelledby="fr-family">
      <div className="fr-heading">
        <div>
          <span className="kicker">Fictional schedule only</span>
          <h2 id="fr-family">Family schedule and temporary access</h2>
        </div>
        <button
          className="button outline"
          disabled={busy || q.loading}
          onClick={() => void q.reload()}
        >
          Refresh family schedules
        </button>
      </div>
      <p>
        Only synthetic family profile references and limited schedule metadata.
        No actual dependent account, medical records, guardian relationship,
        treatment authority, medication or vaccination guidance. Revocable
        access to fictional scheduling is not medical consent.
      </p>
      <Feedback error={error || q.error} success={success} />
      {q.loading ? (
        <p role="status">Loading fictional family schedules…</p>
      ) : !q.data ? (
        <p>No schedule data available.</p>
      ) : q.data.members.length === 0 ? (
        <p>No owned or delegated fictional family profiles.</p>
      ) : (
        <div className="fr-grid">
          {q.data.members.map((m) => (
            <FamilyMemberTools
              key={m.familyId + ":" + m.access}
              member={m}
              api={api}
              busy={busy}
              run={run}
              onBooked={async () => {
                setError("");
                setSuccess("Fictional family slot requested.");
                await q.reload();
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
type ReminderMeta = {
  id: number;
  medicineName: string;
  enabled: boolean;
  expiryDate: string | null;
  expiryState: "UNKNOWN" | "EXPIRED" | "EXPIRING_SOON" | "CURRENT";
  importSource: { draftId: number; revision: number } | null;
  copiedFictionalInstructions?: {
    demoItem: string;
    instructions: string;
  } | null;
};
type SharedDraft = {
  draftId: number;
  appointmentId: number;
  label: string;
  revision: number;
  importedReminderId: number | null;
  safeInstructionCopy?: { demoItem: string; instructions: string } | null;
};
type Completion = { reminders: ReminderMeta[]; sharedDrafts: SharedDraft[] };
type Adherence = {
  summary: {
    eligibleDue: number;
    eligibleTaken: number;
    adherencePercentage: number | null;
    TAKEN: number;
    SKIPPED: number;
    MISSED: number;
  };
  from: string;
  to: string;
};
const reminderPath = "/demo-reminder-completion";
function ExpiryEditor({
  item,
  busy,
  onSave,
}: {
  item: ReminderMeta;
  busy: boolean;
  onSave: (date: string | null) => void;
}) {
  const [date, setDate] = useState(item.expiryDate || "");
  useEffect(() => setDate(item.expiryDate || ""), [item.expiryDate]);
  return (
    <article className="fr-card" aria-label={"Reminder expiry " + item.id}>
      <h4>{item.medicineName}</h4>
      <p>{item.enabled ? "Enabled" : "Disabled"}</p>
      <p>
        Expiry metadata: {human(item.expiryState)}
        {item.expiryDate ? ` · ${item.expiryDate}` : ""}
      </p>
      {item.importSource && (
        <small>
          Fictional educational draft reference {item.importSource.draftId},
          revision {item.importSource.revision}
        </small>
      )}
      {item.copiedFictionalInstructions && (
        <p>
          <strong>Exact copied training source:</strong>{" "}
          {item.copiedFictionalInstructions.demoItem} ·{" "}
          {item.copiedFictionalInstructions.instructions}
        </p>
      )}
      <form
        className="fr-form"
        aria-label="Save reminder expiry metadata"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(date || null);
        }}
      >
        <label>
          Recorded expiry date
          <input
            type="date"
            min="1900-01-01"
            max="2100-12-31"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            disabled={busy}
          />
        </label>
        <button className="button outline" disabled={busy}>
          Save expiry metadata
        </button>
      </form>
    </article>
  );
}
function DraftImport({
  draft,
  busy,
  run,
}: {
  draft: SharedDraft;
  busy: boolean;
  run: (
    path: string,
    method: string,
    body: unknown,
    ok: string,
  ) => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false),
    [copy, setCopy] = useState(false),
    [time, setTime] = useState("09:00"),
    [startDate, setStart] = useState(dateIST());
  return (
    <article
      className="fr-card"
      aria-label={"Shared educational draft " + draft.draftId}
    >
      <h4>{draft.label}</h4>
      <p>Shared revision {draft.revision}</p>
      {draft.importedReminderId ? (
        <p>
          Already imported as fictional reminder reference{" "}
          {draft.importedReminderId}.
        </p>
      ) : (
        <form
          className="fr-form"
          aria-label="Import disabled fictional reminder"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirmed)
              void run(
                "/import",
                "POST",
                {
                  draftId: draft.draftId,
                  expectedRevision: draft.revision,
                  reminderTime: time,
                  startDate,
                  confirmedTraining: true,
                  copyFictionalInstructions: copy,
                },
                "Fictional reminder imported disabled.",
              );
          }}
        >
          <p>
            Import creates a disabled fictional reminder only. No real medicine,
            dose, treatment or timing inferred. Only the fixed allowed
            nonclinical template can be explicitly copied. You select an
            illustrative time independently.
          </p>
          {draft.safeInstructionCopy && (
            <>
              <div className="fr-card">
                <strong>Exact nonclinical source available</strong>
                <p>{draft.safeInstructionCopy.demoItem}</p>
                <p>{draft.safeInstructionCopy.instructions}</p>
              </div>
              <label className="fr-check">
                <input
                  type="checkbox"
                  checked={copy}
                  onChange={(e) => setCopy(e.target.checked)}
                />
                Copy the exact nonclinical training instruction
              </label>
            </>
          )}
          <label>
            Illustrative reminder time (IST)
            <input
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <label>
            Illustrative start date (IST)
            <input
              type="date"
              required
              min={dateIST()}
              max={dateIST(90)}
              value={startDate}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="fr-check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm this disabled import is fictional training only.
          </label>
          <button className="button primary" disabled={busy || !confirmed}>
            Import disabled training reminder
          </button>
        </form>
      )}
    </article>
  );
}
export function ReminderCompletionTools({
  api,
  refreshKey,
  onChanged,
}: {
  api: Api;
  refreshKey?: unknown;
  onChanged?: () => void | Promise<void>;
}) {
  const q = useRemote<Completion>(api, reminderPath, refreshKey);
  const [window, setWindow] = useState("7"),
    [range, setRange] = useState({ from: dateIST(-6), to: dateIST() });
  const adherence = useRemote<Adherence>(
    api,
    "/reminders/adherence?" + new URLSearchParams(range),
    refreshKey,
  );
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(path: string, method: string, body: unknown, ok: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(reminderPath + path, method, body);
      await q.reload();
      await onChanged?.();
      await adherence.reload();
      setSuccess(ok);
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel fr-panel" aria-labelledby="fr-reminder">
      <div className="fr-heading">
        <div>
          <span className="kicker">Synthetic reminder metadata</span>
          <h2 id="fr-reminder">
            Reminder history, expiry and fictional import
          </h2>
        </div>
        <button
          className="button outline"
          disabled={busy || q.loading || adherence.loading}
          onClick={() => {
            void q.reload();
            void adherence.reload();
          }}
        >
          Refresh reminder completion
        </button>
      </div>
      <p>
        Patient-entered schedule and logs only. No advice on medication, expiry
        safety, dose, treatment, efficacy, clinical adherence, or what to do
        with a real expired item.
      </p>
      <Feedback error={error || q.error || adherence.error} success={success} />
      <section
        className="fr-section"
        aria-label="Recorded reminder adherence ratio"
      >
        <h3>Recorded completion percentage</h3>
        <p>
          Recorded taken events divided by taken + skipped + missed events in
          the selected inclusive IST range. Future, currently due, upcoming and
          snoozed events are excluded. No clinical interpretation.
        </p>
        <form
          className="fr-form"
          aria-label="Reminder completion range"
          onSubmit={(e) => {
            e.preventDefault();
            setRange({ from: dateIST(1 - Number(window)), to: dateIST() });
          }}
        >
          <label>
            Period (IST)
            <select
              aria-label="Completion period (IST)"
              value={window}
              onChange={(e) => setWindow(e.target.value)}
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </label>
          <button className="button outline" disabled={adherence.loading}>
            Apply completion range
          </button>
        </form>
        {adherence.loading ? (
          <p role="status">Loading recorded completion…</p>
        ) : adherence.data ? (
          <>
            <p>
              {adherence.data.from} to {adherence.data.to} (IST)
            </p>
            <dl className="fr-grid">
              <div>
                <dt>Recorded completion percentage</dt>
                <dd>
                  {adherence.data.summary.adherencePercentage === null
                    ? "Not available"
                    : `${adherence.data.summary.adherencePercentage}%`}
                </dd>
              </div>
              <div>
                <dt>Eligible due events</dt>
                <dd>{adherence.data.summary.eligibleDue}</dd>
              </div>
              <div>
                <dt>Eligible taken events</dt>
                <dd>{adherence.data.summary.eligibleTaken}</dd>
              </div>
              <div>
                <dt>Skipped logs</dt>
                <dd>{adherence.data.summary.SKIPPED}</dd>
              </div>
              <div>
                <dt>Missed (not logged)</dt>
                <dd>{adherence.data.summary.MISSED}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p>No recorded completion data available.</p>
        )}
      </section>
      {q.loading ? (
        <p role="status">Loading private reminder metadata…</p>
      ) : !q.data ? (
        <p>No reminder metadata available.</p>
      ) : (
        <>
          <section className="fr-section" aria-label="Reminder expiry metadata">
            <h3>Owner-recorded expiry dates</h3>
            <p>
              Optional date labels only; never use this classification as a
              decision about actual medication safety.
            </p>
            {q.data.reminders.length ? (
              <div className="fr-grid">
                {q.data.reminders.map((item) => (
                  <ExpiryEditor
                    key={item.id}
                    item={item}
                    busy={busy}
                    onSave={(expiryDate) =>
                      void run(
                        "/reminders/" + item.id + "/expiry",
                        "PATCH",
                        { expiryDate },
                        "Expiry metadata saved.",
                      )
                    }
                  />
                ))}
              </div>
            ) : (
              <p>No reminder expiry metadata yet.</p>
            )}
          </section>
          <section
            className="fr-section"
            aria-label="Shared educational draft import"
          >
            <h3>Import current shared fictional draft</h3>
            <p>
              Only your current explicitly shared educational drafts are listed.
              Imports stay disabled initially. Generic placeholders remain the
              default; only an exact allowed nonclinical training template can
              be explicitly copied.
            </p>
            {q.data.sharedDrafts.length ? (
              <div className="fr-grid">
                {q.data.sharedDrafts.map((d) => (
                  <DraftImport
                    key={d.draftId}
                    draft={d}
                    busy={busy}
                    run={run}
                  />
                ))}
              </div>
            ) : (
              <p>No current shared educational drafts available.</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
