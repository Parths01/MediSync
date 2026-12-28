import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./provider-extended-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Id = string | number;
type Consultation = "in_person" | "online";
type Language = "en" | "hi" | "mr" | "gu";
type Accessibility = "step_free" | "speech_text" | "hearing_support";
type Qualification =
  "foundation_training" | "advanced_training" | "workflow_training";
type ReviewStatus = "NOT_SUBMITTED" | "PENDING" | "APPROVED" | "REJECTED";
type ProfileMeta = {
  revision: number;
  reviewStatus: ReviewStatus;
  consultationTypes: Consultation[];
  languages: Language[];
  accessibility: Accessibility[];
  qualifications: Qualification[];
  affiliationId: number | null;
};
type ProviderProfile = {
  doctorId: number;
  specialtyId: number;
  city: string;
  bio: string;
  consultationFeePaise: number;
  profile: ProfileMeta;
  specialties: { id: number; name: string }[];
  affiliations: { id: number; name: string }[];
};
type ProfileReview = Omit<ProfileMeta, "affiliationId"> & {
  doctorId: number;
  displayName: string;
  affiliationName: string | null;
  city: string;
  specialty: string;
  consultationFeePaise: number;
  bio: string;
};
type Calendar = {
  from: string;
  to: string;
  view: "day" | "week" | "month";
  slots: {
    id: Id;
    startsAt: string;
    endsAt: string;
    enabled: boolean;
    appointmentStatus: string | null;
    consultationType: Consultation | null;
  }[];
  leaveDates: string[];
  stats: {
    total: number;
    completed: number;
    cancelled: number;
    pending: number;
    active: number;
    upcoming: number;
    queue: number;
    followUps: number;
    referrals: number;
    reviewCount: number;
    averageRating: number | null;
    illustrativeCompletedFeePaise: number | null;
    trainingFeeTotalPaise: number;
    trainingFeeRecordedCount: number;
    unattributedCompletedCount: number;
  };
  daily: {
    date: string;
    appointments: number;
    completed: number;
    cancelled: number;
  }[];
};
type Eligible = { appointmentId: number; doctorId: number; startsAt: string };
type Plan = {
  id: number;
  kind: "FOLLOW_UP" | "REFERRAL";
  sourceAppointmentId: number;
  targetDoctorId: number;
  targetDoctorName: string;
  slotId: number;
  startsAt: string;
  consultationType: Consultation;
  status: "PROPOSED" | "BOOKED" | "CANCELLED";
  bookedAppointmentId: null | number;
};
type Plans = { eligible: Eligible[]; plans: Plan[] };
type Doctor = { id: number; displayName: string; isDemo: boolean };
type Slot = { id: number; startsAt: string; endsAt: string };
const prefix = "/demo-provider-tools";
const date = (n = 0) =>
  new Date(Date.now() + (n * 1440 + 330) * 60000).toISOString().slice(0, 10);
const istDate = (value: string) =>
  new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 10);
const ist = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
const hour = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
const money = (v: number) =>
  new Intl.NumberFormat("en-IN", {
    currency: "INR",
    style: "currency",
    maximumFractionDigits: 2,
  }).format(v / 100);
const human = (s: string) => s.toLowerCase().replaceAll("_", " ");
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Training workspace unavailable.";
const consultations: Record<Consultation, string> = {
  in_person: "In-person exercise",
  online: "Online workflow exercise (no video service)",
};
const languages: Record<Language, string> = {
  en: "English",
  hi: "Hindi",
  mr: "Marathi",
  gu: "Gujarati",
};
const access: Record<Accessibility, string> = {
  step_free: "Step-free access training flag",
  speech_text: "Speech/text support training flag",
  hearing_support: "Hearing support training flag",
};
const qualifications: Record<Qualification, string> = {
  foundation_training: "Foundation training",
  advanced_training: "Advanced training",
  workflow_training: "Workflow training",
};
function query<T>(api: Api, path: string | null) {
  const seq = useRef(0),
    [state, setState] = useState<{
      path: string | null;
      data: T | null;
      loading: boolean;
      error: string;
    }>({ path: null, data: null, loading: false, error: "" });
  const reload = useCallback(async () => {
    const n = ++seq.current;
    if (!path) {
      setState({ path, data: null, loading: false, error: "" });
      return;
    }
    setState({ path, data: null, loading: true, error: "" });
    try {
      const data = await api<T>(path);
      if (n === seq.current)
        setState({ path, data, loading: false, error: "" });
    } catch (e) {
      if (n === seq.current)
        setState({ path, data: null, loading: false, error: err(e) });
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, loading: Boolean(path), error: "" }),
    reload,
  };
}
function useAction(reload: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function run(fn: () => Promise<unknown>, notice: string) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await fn();
      setSuccess(notice);
      await reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, success, run };
}
function Feedback({
  loading,
  error,
  success,
}: {
  loading: boolean;
  error?: string;
  success?: string;
}) {
  return (
    <>
      {loading && <p role="status">Loading provider training workspace…</p>}
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
    </>
  );
}
function Checklist<T extends string>({
  title,
  options,
  selected,
  onChange,
}: {
  title: string;
  options: Record<T, string>;
  selected: T[];
  onChange: (v: T[]) => void;
}) {
  return (
    <fieldset className="provider-training-fieldset">
      <legend>{title}</legend>
      {(Object.keys(options) as T[]).map((k) => (
        <label key={k} className="check-row">
          <input
            type="checkbox"
            checked={selected.includes(k)}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...selected, k]
                  : selected.filter((v) => v !== k),
              )
            }
          />
          {options[k]}
        </label>
      ))}
    </fieldset>
  );
}
function Meta({
  profile,
}: {
  profile: Pick<
    ProfileMeta,
    "consultationTypes" | "languages" | "accessibility" | "qualifications"
  >;
}) {
  return (
    <dl className="provider-meta">
      <div>
        <dt>Training consultation types</dt>
        <dd>
          {profile.consultationTypes.map((v) => consultations[v]).join(", ") ||
            "Not recorded"}
        </dd>
      </div>
      <div>
        <dt>Recorded languages</dt>
        <dd>
          {profile.languages.map((v) => languages[v]).join(", ") ||
            "Not recorded"}
        </dd>
      </div>
      <div>
        <dt>Fictional accessibility flags</dt>
        <dd>
          {profile.accessibility.map((v) => access[v]).join(", ") ||
            "Not recorded"}
        </dd>
      </div>
      <div>
        <dt>Fictional qualification labels</dt>
        <dd>
          {profile.qualifications.map((v) => qualifications[v]).join(", ") ||
            "Not recorded"}
        </dd>
      </div>
    </dl>
  );
}
export function ProviderProfileTools({ api }: { api: Api }) {
  const q = query<ProviderProfile>(api, prefix + "/profile"),
    m = useAction(q.reload),
    [draft, setDraft] = useState<ProviderProfile | null>(null),
    [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (q.data) setDraft(q.data);
  }, [q.data]);
  function edit<K extends keyof ProviderProfile>(
    field: K,
    v: ProviderProfile[K],
  ) {
    setDraft((d) => (d ? { ...d, [field]: v } : d));
    setConfirmed(false);
  }
  function meta<K extends keyof ProfileMeta>(field: K, v: ProfileMeta[K]) {
    setDraft((d) => (d ? { ...d, profile: { ...d.profile, [field]: v } } : d));
    setConfirmed(false);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft || !confirmed) return;
    void m.run(async () => {
      const result = await api<ProviderProfile>(prefix + "/profile", "PATCH", {
        expectedRevision: draft.profile.revision,
        specialtyId: draft.specialtyId,
        city: draft.city,
        bio: draft.bio,
        consultationFeePaise: draft.consultationFeePaise,
        consultationTypes: draft.profile.consultationTypes,
        languages: draft.profile.languages,
        accessibility: draft.profile.accessibility,
        qualifications: draft.profile.qualifications,
        affiliationId: draft.profile.affiliationId,
        confirmedTraining: true,
      });
      setDraft(result);
      setConfirmed(false);
    }, "Fictional provider profile revision submitted for review.");
  }
  return (
    <section className="panel provider-training">
      <span className="kicker">Synthetic provider profile only</span>
      <h2>Fictional provider profile management</h2>
      <p>
        These are educational directory and workflow labels, not credentials,
        medical licensing, actual services or clinic accessibility verification.
        Affiliation display is restricted to your existing synthetic
        organization memberships and does not create or change membership.
      </p>
      <Feedback
        loading={q.loading}
        error={m.error || q.error}
        success={m.success}
      />
      <button
        type="button"
        className="button outline"
        disabled={m.busy || q.loading}
        onClick={() => {
          setConfirmed(false);
          void q.reload();
        }}
      >
        Reload provider training profile
      </button>
      {draft && (
        <>
          <p data-testid="training-profile-review-status">
            Revision {draft.profile.revision} · Review:{" "}
            {human(draft.profile.reviewStatus)}
          </p>
          <form className="provider-training-form" onSubmit={submit}>
            <label>
              Training specialty
              <select
                aria-label="Training specialty"
                required
                value={draft.specialtyId}
                onChange={(e) => edit("specialtyId", Number(e.target.value))}
              >
                {draft.specialties.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fictional directory city
              <input
                required
                maxLength={100}
                value={draft.city}
                onChange={(e) => edit("city", e.target.value)}
              />
            </label>
            <label>
              Illustrative consultation fee (paise)
              <input
                type="number"
                required
                min={0}
                max={100000}
                step={1}
                value={draft.consultationFeePaise}
                onChange={(e) =>
                  edit("consultationFeePaise", Number(e.target.value))
                }
              />
            </label>
            <label>
              Fictional platform bio
              <textarea
                required
                minLength={5}
                maxLength={500}
                placeholder="Demo platform workflow experience only"
                value={draft.bio}
                onChange={(e) => edit("bio", e.target.value)}
              />
            </label>
            <label>
              Display affiliation
              <select
                aria-label="Display affiliation"
                value={draft.profile.affiliationId ?? ""}
                onChange={(e) =>
                  meta(
                    "affiliationId",
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
              >
                <option value="">No affiliation displayed</option>
                {draft.affiliations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <Checklist
              title="Training consultation types"
              options={consultations}
              selected={draft.profile.consultationTypes}
              onChange={(v) => meta("consultationTypes", v)}
            />
            <Checklist
              title="Recorded language labels"
              options={languages}
              selected={draft.profile.languages}
              onChange={(v) => meta("languages", v)}
            />
            <Checklist
              title="Fictional accessibility labels"
              options={access}
              selected={draft.profile.accessibility}
              onChange={(v) => meta("accessibility", v)}
            />
            <Checklist
              title="Fictional qualification labels"
              options={qualifications}
              selected={draft.profile.qualifications}
              onChange={(v) => meta("qualifications", v)}
            />
            <label className="check-row provider-confirm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm the profile fields are fictional educational metadata,
              not genuine credentials or services.
            </label>
            <button
              className="button primary"
              disabled={
                m.busy ||
                !confirmed ||
                !draft.profile.consultationTypes.length ||
                !draft.profile.languages.length ||
                !/^Demo\s/i.test(draft.bio.trim())
              }
            >
              Submit fictional profile revision
            </button>
          </form>
        </>
      )}
    </section>
  );
}
export function ProviderProfileReviewTools({ api }: { api: Api }) {
  const q = query<ProfileReview[]>(api, prefix + "/review"),
    m = useAction(q.reload),
    [approvedRevision, setApprovedRevision] = useState<Record<number, number>>(
      {},
    );
  return (
    <section className="panel provider-training">
      <span className="kicker">Synthetic administrator review</span>
      <h2>Fictional provider profile revision review</h2>
      <p>
        Review the exact educational metadata revision only. This does not
        verify real identity, licenses, medical qualifications, facility access
        or provide authority to practice. Reject real personal information or
        claims.
      </p>
      <Feedback
        loading={q.loading}
        error={m.error || q.error}
        success={m.success}
      />
      <button
        type="button"
        className="button outline"
        disabled={m.busy || q.loading}
        onClick={() => void q.reload()}
      >
        Refresh provider profile revisions
      </button>
      {q.data?.length === 0 && <p>No fictional provider profile revisions.</p>}
      <div className="provider-training-list">
        {q.data?.map((p) => (
          <article
            key={p.doctorId}
            data-testid={"provider-profile-review-" + p.doctorId}
          >
            <h3>{p.displayName}</h3>
            <p data-testid="provider-profile-review-state">
              Revision {p.revision} · {human(p.reviewStatus)}
            </p>
            <p>
              {p.specialty} · {p.city} · {money(p.consultationFeePaise)}{" "}
              illustrative
            </p>
            <p>{p.bio}</p>
            <p>
              Displayed fictional affiliation: {p.affiliationName ?? "None"}
            </p>
            <Meta profile={p} />
            {p.reviewStatus === "PENDING" && (
              <>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={approvedRevision[p.doctorId] === p.revision}
                    onChange={(e) =>
                      setApprovedRevision((old) => ({
                        ...old,
                        [p.doctorId]: e.target.checked ? p.revision : -1,
                      }))
                    }
                  />
                  I reviewed this exact fictional profile revision only.
                </label>
                <div className="provider-actions">
                  {(["APPROVED", "REJECTED"] as const).map((status) => (
                    <button
                      type="button"
                      key={status}
                      className={
                        status === "APPROVED"
                          ? "button primary"
                          : "button outline"
                      }
                      disabled={
                        m.busy || approvedRevision[p.doctorId] !== p.revision
                      }
                      onClick={() =>
                        void m.run(
                          () =>
                            api(prefix + "/review/" + p.doctorId, "PATCH", {
                              expectedRevision: p.revision,
                              status,
                              confirmedTraining: true,
                            }),
                          "Fictional profile review recorded; no credential verification.",
                        )
                      }
                    >
                      {status === "APPROVED"
                        ? "Approve fictional profile revision"
                        : "Reject fictional profile revision"}
                    </button>
                  ))}
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
export function ProviderCalendarExtendedTools({ api }: { api: Api }) {
  const [view, setView] = useState<Calendar["view"]>("week"),
    [day, setDay] = useState(date()),
    [applied, setApplied] = useState({
      view: "week" as Calendar["view"],
      date: date(),
    });
  const q = query<Calendar>(
    api,
    prefix + "/calendar?" + new URLSearchParams(applied),
  );
  return (
    <section className="panel provider-training">
      <span className="kicker">Synthetic administrative calendar</span>
      <h2>Provider training calendar and statistics</h2>
      <p>
        Calendar and counts are actual scoped synthetic administrative records.
        No patient identities, care outcomes, revenue, medical performance, or
        clinical service guarantee. Explicit recorded fictional fee attributions
        and unattributed appointments are separate; no actual revenue or patient
        payment. Review ratings are all-time. Follow-up and referral totals
        count proposal creation dates.
      </p>
      <form
        className="provider-training-form"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied({ view, date: day });
          if (applied.view === view && applied.date === day) void q.reload();
        }}
      >
        <label>
          Training calendar view
          <select
            aria-label="Training calendar view"
            value={view}
            onChange={(e) => setView(e.target.value as Calendar["view"])}
          >
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
        </label>
        <label>
          Training calendar anchor date (IST)
          <input
            type="date"
            required
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <button className="button primary">Show training calendar</button>
      </form>
      <Feedback loading={q.loading} error={q.error} />
      {q.data && (
        <>
          <p>
            {q.data.view} calendar · {q.data.from}–{q.data.to} IST
          </p>
          <dl className="provider-calendar-stats">
            {Object.entries({
              "Total appointment exercises": q.data.stats.total,
              Completed: q.data.stats.completed,
              Cancelled: q.data.stats.cancelled,
              Pending: q.data.stats.pending,
              Active: q.data.stats.active,
              Upcoming: q.data.stats.upcoming,
              "Current active training queue entries": q.data.stats.queue,
              "Follow-up proposals created in range": q.data.stats.followUps,
              "Referral proposals created in range": q.data.stats.referrals,
              "All-time published synthetic reviews": q.data.stats.reviewCount,
              "All-time published synthetic review average":
                q.data.stats.averageRating ?? "No published feedback",
              "Recorded fictional fee exercise total": money(
                q.data.stats.trainingFeeTotalPaise,
              ),
              "Recorded fictional fee exercises":
                q.data.stats.trainingFeeRecordedCount,
              "Unattributed completed exercises":
                q.data.stats.unattributedCompletedCount,
              "Actual payment attribution": "Unavailable (no real payment)",
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div
            className={
              "provider-calendar-grid " +
              (q.data.view === "month" ? "calendar-month" : "")
            }
          >
            {q.data.daily.map((d) => {
              const slots = q.data!.slots.filter(
                (s) => istDate(s.startsAt) === d.date,
              );
              return (
                <article
                  key={d.date}
                  data-testid={"training-calendar-day-" + d.date}
                >
                  <h4>{d.date}</h4>
                  {q.data?.leaveDates.includes(d.date) && (
                    <p>Provider leave / holiday exercise</p>
                  )}
                  <p>
                    {d.appointments} requests · {d.completed} completed ·{" "}
                    {d.cancelled} cancelled
                  </p>
                  {slots.length === 0 && <p>No listed training slots.</p>}
                  <ul>
                    {slots.map((s) => (
                      <li key={s.id}>
                        {hour(s.startsAt)}–{hour(s.endsAt)} IST ·{" "}
                        {s.appointmentStatus
                          ? human(s.appointmentStatus)
                          : s.enabled
                            ? "Listed training slot"
                            : "Disabled slot"}
                        {s.consultationType
                          ? " · " + human(s.consultationType)
                          : ""}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
export function ProviderPlanTools({
  api,
  patient,
  onChanged,
}: {
  api: Api;
  patient: boolean;
  onChanged?: () => void | Promise<void>;
}) {
  const q = query<Plans>(api, prefix + "/plans"),
    directory = query<Doctor[]>(api, patient ? null : "/doctors"),
    m = useAction(async () => {
      await q.reload();
      try {
        await onChanged?.();
      } catch {}
    });
  const [source, setSource] = useState(""),
    [kind, setKind] = useState<Plan["kind"]>("FOLLOW_UP"),
    [target, setTarget] = useState(""),
    [slot, setSlot] = useState(""),
    [consultation, setConsultation] = useState<Consultation>("in_person"),
    [confirmed, setConfirmed] = useState(false),
    [bookingConfirm, setBookingConfirm] = useState<Record<number, boolean>>({});
  const selected = q.data?.eligible.find(
      (a) => String(a.appointmentId) === source,
    ),
    targetId = kind === "FOLLOW_UP" ? String(selected?.doctorId ?? "") : target;
  const slots = query<Slot[]>(
    api,
    !patient && targetId ? "/doctors/" + targetId + "/slots" : null,
  );
  const providers = (directory.data ?? []).filter((p) => p.isDemo);
  function create(e: FormEvent) {
    e.preventDefault();
    if (!selected || !slot || !targetId || !confirmed) return;
    void m.run(async () => {
      await api(prefix + "/plans", "POST", {
        sourceAppointmentId: selected.appointmentId,
        kind,
        targetDoctorId: Number(targetId),
        slotId: Number(slot),
        consultationType: consultation,
        confirmedTraining: true,
      });
      setSlot("");
      setConfirmed(false);
    }, "Administrative training proposal saved. No actual clinical referral or care instruction.");
  }
  return (
    <section className="panel provider-training">
      <span className="kicker">Administrative appointment exercises only</span>
      <h2>
        {patient
          ? "My follow-up and referral training proposals"
          : "Fictional follow-up and referral proposals"}
      </h2>
      <p>
        Use only synthetic completed appointment records. A proposal is an
        administrative workflow rehearsal, not a medical recommendation, real
        referral, clinical follow-up or slot reservation. Only the patient can
        explicitly book the ordinary training appointment; the slot may no
        longer be available.
      </p>
      <Feedback
        loading={q.loading || directory.loading || slots.loading}
        error={m.error || q.error || directory.error || slots.error}
        success={m.success}
      />
      <button
        type="button"
        className="button outline"
        disabled={m.busy || q.loading}
        onClick={() => void Promise.all([q.reload(), slots.reload()])}
      >
        Refresh training proposals
      </button>
      {!patient && q.data && (
        <form className="provider-training-form" onSubmit={create}>
          <label>
            Completed source appointment
            <select
              aria-label="Completed source appointment"
              required
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setTarget("");
                setSlot("");
                setConfirmed(false);
              }}
            >
              <option value="">Choose completed demo appointment</option>
              {q.data.eligible.map((a) => (
                <option key={a.appointmentId} value={a.appointmentId}>
                  Training appointment {a.appointmentId} · {ist(a.startsAt)} IST
                </option>
              ))}
            </select>
          </label>
          <label>
            Proposal exercise type
            <select
              aria-label="Proposal exercise type"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as Plan["kind"]);
                setTarget("");
                setSlot("");
                setConfirmed(false);
              }}
            >
              <option value="FOLLOW_UP">
                Same-provider follow-up exercise
              </option>
              <option value="REFERRAL">
                Other-provider referral workflow exercise
              </option>
            </select>
          </label>
          {kind === "REFERRAL" ? (
            <label>
              Other fictional target provider
              <select
                aria-label="Other fictional target provider"
                value={target}
                required
                onChange={(e) => {
                  setTarget(e.target.value);
                  setSlot("");
                  setConfirmed(false);
                }}
              >
                <option value="">Choose another demo provider</option>
                {providers
                  .filter((p) => p.id !== selected?.doctorId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            selected && <p>Same fictional provider as source appointment.</p>
          )}
          <label>
            Proposed training slot
            <select
              aria-label="Proposed training slot"
              required
              value={slot}
              onChange={(e) => {
                setSlot(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">Choose listed training slot</option>
              {slots.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {ist(s.startsAt)} IST
                </option>
              ))}
            </select>
          </label>
          <label>
            Proposal consultation exercise
            <select
              aria-label="Proposal consultation exercise"
              value={consultation}
              onChange={(e) => {
                setConsultation(e.target.value as Consultation);
                setConfirmed(false);
              }}
            >
              {Object.entries(consultations).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="check-row provider-confirm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm this is administrative training only, not a clinical
            referral or recommendation.
          </label>
          <button
            className="button primary"
            disabled={
              m.busy ||
              !selected ||
              !targetId ||
              !confirmed ||
              !slots.data?.some((s) => String(s.id) === slot)
            }
          >
            Create training proposal
          </button>
        </form>
      )}
      {q.data?.plans.length === 0 && <p>No training proposals recorded.</p>}
      <div className="provider-training-list">
        {q.data?.plans.map((p) => (
          <article key={p.id} data-testid={"training-provider-plan-" + p.id}>
            <h3>
              {p.kind === "FOLLOW_UP"
                ? "Fictional follow-up"
                : "Fictional referral workflow"}
            </h3>
            <p>
              Source exercise {p.sourceAppointmentId} · {p.targetDoctorName}
            </p>
            <p>
              {ist(p.startsAt)} IST · {consultations[p.consultationType]}
            </p>
            <p data-testid="provider-plan-status">
              Training status: {human(p.status)}
            </p>
            {p.bookedAppointmentId !== null && (
              <p>Linked training appointment {p.bookedAppointmentId}</p>
            )}
            {p.status === "PROPOSED" && (
              <>
                {patient && (
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={Boolean(bookingConfirm[p.id])}
                      onChange={(e) =>
                        setBookingConfirm((old) => ({
                          ...old,
                          [p.id]: e.target.checked,
                        }))
                      }
                    />
                    I confirm this is an ordinary fictional appointment request,
                    not real care.
                  </label>
                )}
                <div className="provider-actions">
                  {patient && (
                    <button
                      type="button"
                      className="button primary"
                      disabled={m.busy || !bookingConfirm[p.id]}
                      onClick={() =>
                        void m.run(
                          () =>
                            api(prefix + "/plans/" + p.id + "/book", "POST", {
                              confirmedTraining: true,
                            }),
                          "Training appointment booked. No clinical care guaranteed.",
                        )
                      }
                    >
                      Book proposed training appointment
                    </button>
                  )}
                  <button
                    type="button"
                    className="button outline"
                    disabled={m.busy}
                    onClick={() =>
                      void m.run(
                        () =>
                          api(
                            prefix + "/plans/" + p.id + "/cancel",
                            "PATCH",
                            {},
                          ),
                        "Training proposal cancelled.",
                      )
                    }
                  >
                    Cancel training proposal
                  </button>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
