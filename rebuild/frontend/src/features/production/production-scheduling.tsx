import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  CalendarDays,
  Check,
  CircleAlert,
  MapPin,
  ShieldCheck,
} from "lucide-react";

type Request = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Viewer = { role: string } | null;
type Provider = { id: string; publicName: string; city: string };
type Listing = Provider & {
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  reviewedAt: string | null;
  evidenceRef?: string | null;
};
type Slot = {
  id: string;
  startsAt: string;
  endsAt: string;
  enabled?: boolean;
  booked?: boolean;
};
type Booking = {
  id: string;
  slotId: string;
  providerId: string;
  publicName: string;
  city: string;
  startsAt: string;
  endsAt: string;
  status: "BOOKED" | "CANCELLED";
  providerAvailable: boolean;
  createdAt: string;
};
type Audit = { action: string; count: number };
const prefix = "/scheduling";
const time = (v: string | null) =>
  v
    ? new Date(v).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Scheduling request unavailable.";
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="restricted-feedback restricted-error">
          <CircleAlert size={18} />
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="restricted-feedback restricted-success">
          <Check size={18} />
          {success}
        </p>
      )}
    </>
  );
}
function useRows<T>(api: Request, path: string | null) {
  const n = useRef(0);
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ path, data: null, loading: Boolean(path), error: "" });
  const reload = useCallback(async () => {
    const seq = ++n.current;
    if (!path) {
      setState({ path, data: null, loading: false, error: "" });
      return;
    }
    setState({ path, data: null, loading: true, error: "" });
    try {
      const data = await api<T>(prefix + path);
      if (seq === n.current)
        setState({ path, data, loading: false, error: "" });
    } catch (e) {
      if (seq === n.current)
        setState({ path, data: null, loading: false, error: err(e) });
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      n.current++;
    };
  }, [reload]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, loading: Boolean(path), error: "" }),
    reload,
  };
}
function ReloadError({
  message,
  reload,
}: {
  message: string;
  reload: () => Promise<void>;
}) {
  return (
    <>
      <Feedback error={message} />
      <button className="button outline" onClick={reload}>
        Retry
      </button>
    </>
  );
}
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function SchedulingPortal({
  viewer,
  publicApi,
  privateApi,
  initialSection = "directory",
  onSectionChange,
}: {
  viewer: Viewer;
  publicApi: Request;
  privateApi: Request;
  initialSection?: "directory" | "bookings" | "review" | "audit";
  onSectionChange?: (section: "directory" | "bookings" | "review") => void;
}) {
  const role = viewer?.role,
    patient = role === "patient",
    doctor = role === "doctor",
    admin = role === "super_admin";
  const [section, setSection] = useState<string>(initialSection);
  const selectSection = (
    next: "directory" | "bookings" | "review" | "provider",
  ) => {
    setSection(next);
    if (next !== "provider") onSectionChange?.(next);
  };
  useEffect(() => {
    if (!viewer) setSection("directory");
  }, [viewer]);
  return (
    <div className="scheduling-workspace">
      <div className="restricted-work-heading">
        <div>
          <span className="restricted-eyebrow">
            Restricted scheduling · Administrative only
          </span>
          <h1>Appointment scheduling</h1>
          <p>
            Find approved public listings and manage administrative appointment
            times.
          </p>
        </div>
      </div>
      <aside className="restricted-scope">
        <ShieldCheck size={24} />
        <div>
          <strong>No clinical services or emergencies.</strong>
          <p>
            A scheduled time is an administrative booking, not medical advice,
            treatment, a clinical referral, payment or a guarantee of care.
            Operator listing approval does not establish clinical
            qualifications. Do not enter symptoms or patient details.
          </p>
        </div>
      </aside>
      <nav className="scheduling-nav" aria-label="Scheduling navigation">
        <button
          className={
            section === "directory" ? "button primary" : "button outline"
          }
          aria-pressed={section === "directory"}
          onClick={() => selectSection("directory")}
        >
          Provider directory
        </button>
        {(patient || doctor) && (
          <button
            className={
              section === "bookings" ? "button primary" : "button outline"
            }
            aria-pressed={section === "bookings"}
            onClick={() => selectSection("bookings")}
          >
            My bookings
          </button>
        )}
        {doctor && (
          <button
            className={
              section === "provider" ? "button primary" : "button outline"
            }
            aria-pressed={section === "provider"}
            onClick={() => selectSection("provider")}
          >
            My listing and slots
          </button>
        )}
        {admin && (
          <button
            className={
              section === "review" ? "button primary" : "button outline"
            }
            aria-pressed={section === "review"}
            onClick={() => selectSection("review")}
          >
            Listing review and audit
          </button>
        )}
      </nav>
      {section === "directory" && (
        <Directory
          publicApi={publicApi}
          privateApi={privateApi}
          canBook={patient}
        />
      )}
      {section === "bookings" && (patient || doctor) && (
        <Bookings
          privateApi={privateApi}
          publicApi={publicApi}
          patient={patient}
        />
      )}
      {section === "provider" && doctor && <DoctorListing api={privateApi} />}
      {(section === "review" || section === "audit") && admin && (
        <AdminReview api={privateApi} auditOnly={section === "audit"} />
      )}
    </div>
  );
}
function Directory({
  publicApi,
  privateApi,
  canBook,
}: {
  publicApi: Request;
  privateApi: Request;
  canBook: boolean;
}) {
  const directory = useRows<Provider[]>(publicApi, "/providers");
  const [selected, setSelected] = useState<string | null>(null),
    [slot, setSlot] = useState<string | null>(null);
  const slots = useRows<Slot[]>(
    publicApi,
    selected != null ? "/providers/" + selected + "/slots" : null,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function book() {
    if (
      !canBook ||
      slot == null ||
      busy ||
      !slots.data?.some((s) => s.id === slot)
    )
      return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await privateApi(prefix + "/me/bookings", "POST", { slotId: slot });
      setSlot(null);
      setSuccess(
        "Administrative booking recorded. See My bookings for its status.",
      );
      await slots.reload();
    } catch (e) {
      setError(err(e));
      await slots.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="restricted-card">
      <h2>Approved public listings</h2>
      <p>
        Only currently approved listings and available times returned by the
        service appear here.
      </p>
      <Feedback error={error} success={success} />
      {directory.loading ? (
        <p role="status">Loading directory…</p>
      ) : directory.error ? (
        <ReloadError message={directory.error} reload={directory.reload} />
      ) : directory.data?.length === 0 ? (
        <p>No approved public listings are available.</p>
      ) : (
        <div className="scheduling-directory">
          {(directory.data || []).map((provider) => (
            <article className="scheduling-provider" key={provider.id}>
              <div>
                <span className="scheduling-icon">
                  <CalendarDays size={22} />
                </span>
                <h3>{provider.publicName}</h3>
                <p>
                  <MapPin size={16} />
                  {provider.city}
                </p>
              </div>
              <button
                className="button outline"
                aria-expanded={selected === provider.id}
                disabled={busy}
                onClick={() => {
                  setSelected((current) =>
                    current === provider.id ? null : provider.id,
                  );
                  setSlot(null);
                  setError("");
                  setSuccess("");
                }}
              >
                {selected === provider.id
                  ? "Hide appointment times"
                  : "View appointment times"}
              </button>
              {selected === provider.id && (
                <div className="scheduling-times">
                  {slots.loading ? (
                    <p role="status">Loading available times…</p>
                  ) : slots.error ? (
                    <ReloadError message={slots.error} reload={slots.reload} />
                  ) : slots.data?.length === 0 ? (
                    <p>No available appointment times.</p>
                  ) : (
                    <>
                      {canBook ? (
                        <fieldset className="scheduling-time-options">
                          <legend>Select available time</legend>
                          {(slots.data || []).map((s) => (
                            <label key={s.id} className="scheduling-time">
                              <input
                                type="radio"
                                name="directory-slot"
                                checked={slot === s.id}
                                onChange={() => setSlot(s.id)}
                              />
                              {time(s.startsAt)} – {time(s.endsAt)}
                            </label>
                          ))}
                        </fieldset>
                      ) : (
                        <ul className="scheduling-times-list">
                          {(slots.data || []).map((s) => (
                            <li key={s.id}>
                              {time(s.startsAt)} – {time(s.endsAt)}
                            </li>
                          ))}
                        </ul>
                      )}
                      {canBook ? (
                        <button
                          className="button primary"
                          disabled={slot == null || busy}
                          onClick={book}
                        >
                          Book selected appointment time
                        </button>
                      ) : (
                        <p>
                          Only provisioned patient accounts can book. Sign into
                          a patient account to reserve an available time.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
function Bookings({
  privateApi,
  publicApi,
  patient,
}: {
  privateApi: Request;
  publicApi: Request;
  patient: boolean;
}) {
  const bookings = useRows<Booking[]>(privateApi, "/me/bookings");
  const [cancel, setCancel] = useState<string | null>(null),
    [reschedule, setReschedule] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function cancelBooking(id: string) {
    if (cancel !== id) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await privateApi(prefix + "/me/bookings/" + id + "/cancel", "PATCH", {});
      setSuccess("Administrative booking cancelled.");
      setCancel(null);
      await bookings.reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="restricted-card">
      <h2>
        {patient ? "My administrative bookings" : "Bookings for my own slots"}
      </h2>
      <p>
        {patient
          ? "Your own booked and cancelled time records."
          : "Only slot, listing, time and booking status are shown; no patient identity or medical information is exposed."}
      </p>
      <Feedback error={error} success={success} />
      {bookings.loading ? (
        <p role="status">Loading bookings…</p>
      ) : bookings.error ? (
        <ReloadError message={bookings.error} reload={bookings.reload} />
      ) : bookings.data?.length === 0 ? (
        <p>No booking records.</p>
      ) : (
        (bookings.data || []).map((b) => (
          <div
            className="scheduling-booking"
            data-testid={"booking-" + b.id}
            key={b.id}
          >
            <div>
              <h3>{b.publicName}</h3>
              <p>
                {b.city} · {time(b.startsAt)} – {time(b.endsAt)}
              </p>
              <span className="restricted-mode">{label(b.status)}</span>
              {b.status === "BOOKED" && b.providerAvailable !== true && (
                <p
                  className="restricted-feedback restricted-error"
                  role="alert"
                >
                  <CircleAlert size={18} />
                  Provider unavailable; contact operator. Reservation is not a
                  guarantee of care.
                </p>
              )}
            </div>
            {b.status === "BOOKED" &&
              new Date(b.startsAt).getTime() > Date.now() && (
                <div className="restricted-actions">
                  {cancel === b.id ? (
                    <>
                      <button
                        className="button danger"
                        disabled={busy}
                        onClick={() => cancelBooking(b.id)}
                      >
                        Confirm cancellation
                      </button>
                      <button
                        className="button outline"
                        onClick={() => setCancel(null)}
                      >
                        Keep booking
                      </button>
                    </>
                  ) : (
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() => {
                        setCancel(b.id);
                        setReschedule(null);
                      }}
                    >
                      Cancel booking
                    </button>
                  )}
                  {patient &&
                    b.providerAvailable === true &&
                    reschedule !== b.id && (
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() => {
                          setReschedule(b.id);
                          setCancel(null);
                        }}
                      >
                        Reschedule booking
                      </button>
                    )}
                </div>
              )}
            {patient && b.providerAvailable === true && reschedule === b.id && (
              <Reschedule
                booking={b}
                publicApi={publicApi}
                privateApi={privateApi}
                onClose={() => setReschedule(null)}
                onSaved={() => {
                  setReschedule(null);
                  setSuccess("Administrative booking rescheduled.");
                  void bookings.reload();
                }}
              />
            )}
          </div>
        ))
      )}
    </section>
  );
}
function Reschedule({
  booking,
  publicApi,
  privateApi,
  onClose,
  onSaved,
}: {
  booking: Booking;
  publicApi: Request;
  privateApi: Request;
  onClose: () => void;
  onSaved: () => void;
}) {
  const slots = useRows<Slot[]>(
    publicApi,
    "/providers/" + booking.providerId + "/slots",
  );
  const [slot, setSlot] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (slot == null || !slots.data?.some((s) => s.id === slot) || busy) return;
    setBusy(true);
    setError("");
    try {
      await privateApi(
        prefix + "/me/bookings/" + booking.id + "/reschedule",
        "PATCH",
        { slotId: slot },
      );
      onSaved();
    } catch (e) {
      setError(err(e));
      await slots.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="restricted-form scheduling-reschedule" onSubmit={submit}>
      <h3>Choose another time with the same listing</h3>
      <Feedback error={error} />
      {slots.loading ? (
        <p role="status">Loading times…</p>
      ) : slots.error ? (
        <ReloadError message={slots.error} reload={slots.reload} />
      ) : slots.data?.length === 0 ? (
        <p>No alternative times available.</p>
      ) : (
        <fieldset className="scheduling-time-options">
          <legend>Available replacement time</legend>
          {(slots.data || []).map((s) => (
            <label key={s.id} className="scheduling-time">
              <input
                type="radio"
                name="replacement-slot"
                checked={slot === s.id}
                onChange={() => setSlot(s.id)}
              />
              {time(s.startsAt)} – {time(s.endsAt)}
            </label>
          ))}
        </fieldset>
      )}
      <div className="restricted-actions">
        <button
          className="button primary"
          disabled={
            busy || slot == null || !slots.data?.some((s) => s.id === slot)
          }
        >
          Confirm reschedule
        </button>
        <button
          className="button outline"
          type="button"
          onClick={onClose}
          disabled={busy}
        >
          Keep current time
        </button>
      </div>
    </form>
  );
}
function DoctorListing({ api }: { api: Request }) {
  const listing = useRows<Listing | null>(api, "/me/provider");
  const approved = listing.data?.status === "APPROVED";
  const slots = useRows<Slot[]>(api, listing.data ? "/me/slots" : null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget,
      d = new FormData(f);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(prefix + "/me/provider", "POST", {
        publicName: String(d.get("publicName")).trim(),
        city: String(d.get("city")).trim(),
      });
      setSuccess("Listing submitted for operator review.");
      f.reset();
      await listing.reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  async function addSlot(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget,
      d = new FormData(f),
      start = new Date(String(d.get("start")));
    if (
      !Number.isFinite(start.getTime()) ||
      start.getTime() <= Date.now() ||
      start.getTime() > Date.now() + 90 * 86400000 ||
      start.getTime() % 1800000 !== 0
    ) {
      setError("Choose a future UTC half-hour boundary within 90 days.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(prefix + "/me/slots", "POST", {
        startsAt: start.toISOString(),
      });
      setSuccess("Thirty-minute appointment slot created.");
      f.reset();
      await slots.reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  async function toggle(s: Slot) {
    if (s.booked) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(prefix + "/me/slots/" + s.id, "PATCH", { enabled: !s.enabled });
      setSuccess(s.enabled ? "Slot disabled." : "Slot enabled.");
      await slots.reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="restricted-card">
      <h2>My public scheduling listing</h2>
      <p>
        Only verified provisioned doctor accounts can request a listing.
        Approval requires an operator review. The system does not certify
        clinical qualifications.
      </p>
      <Feedback error={error} success={success} />
      {listing.loading ? (
        <p role="status">Loading listing…</p>
      ) : listing.error ? (
        <ReloadError message={listing.error} reload={listing.reload} />
      ) : listing.data ? (
        <div className="scheduling-listing">
          <h3>{listing.data.publicName}</h3>
          <p>{listing.data.city}</p>
          <span className="restricted-mode">{label(listing.data.status)}</span>
          <p>Reviewed: {time(listing.data.reviewedAt)}</p>
          <button
            className="button outline"
            disabled={busy}
            onClick={listing.reload}
          >
            Refresh listing status
          </button>
        </div>
      ) : (
        <form className="restricted-form" onSubmit={create}>
          <label>
            Public listing name
            <input name="publicName" minLength={2} maxLength={100} required />
          </label>
          <label>
            City
            <input name="city" minLength={2} maxLength={80} required />
          </label>
          <p>
            Only a public listing name and city are collected. No clinical or
            personal patient information.
          </p>
          <button className="button primary" disabled={busy}>
            Submit listing for review
          </button>
        </form>
      )}
      {listing.data && (
        <>
          <h2>Manage available times</h2>
          <p>
            Slots are fixed at 30 minutes, future times within 90 days, aligned
            to a UTC half-hour boundary. Time is displayed in your device’s
            local timezone.
          </p>
          {approved ? (
            <form className="restricted-form" onSubmit={addSlot}>
              <label>
                Start time (local)
                <input
                  name="start"
                  type="datetime-local"
                  required
                  step={1800}
                />
              </label>
              <button className="button primary" disabled={busy}>
                Add appointment slot
              </button>
            </form>
          ) : (
            <p>New or re-enabled slots require an approved listing.</p>
          )}
          {slots.loading ? (
            <p role="status">Loading slots…</p>
          ) : slots.error ? (
            <ReloadError message={slots.error} reload={slots.reload} />
          ) : slots.data?.length === 0 ? (
            <p>No slots created.</p>
          ) : (
            (slots.data || []).map((s) => (
              <div
                className="scheduling-booking"
                data-testid={"slot-" + s.id}
                key={s.id}
              >
                <div>
                  <h3>{time(s.startsAt)}</h3>
                  <p>Ends {time(s.endsAt)}</p>
                  <span className="restricted-mode">
                    {s.booked ? "Booked" : s.enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <button
                  className="button outline"
                  disabled={
                    busy ||
                    (!s.enabled && !approved) ||
                    Boolean(s.booked) ||
                    new Date(s.startsAt).getTime() <= Date.now()
                  }
                  onClick={() => toggle(s)}
                >
                  {s.enabled ? "Disable slot" : "Enable slot"}
                </button>
              </div>
            ))
          )}
        </>
      )}
    </section>
  );
}
function AdminReview({
  api,
  auditOnly = false,
}: {
  api: Request;
  auditOnly?: boolean;
}) {
  const listings = useRows<Listing[]>(
      api,
      auditOnly ? null : "/admin/providers",
    ),
    audit = useRows<Audit[]>(api, "/admin/audit-summary");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function review(e: FormEvent<HTMLFormElement>, l: Listing) {
    e.preventDefault();
    const f = e.currentTarget,
      d = new FormData(f);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(prefix + "/admin/providers/" + l.id, "PATCH", {
        decision: d.get("decision"),
        evidenceRef: String(d.get("evidenceRef")).trim(),
      });
      setSuccess("Operator review decision recorded.");
      f.reset();
      await listings.reload();
      await audit.reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="scheduling-workspace">
      {!auditOnly && (
        <section className="restricted-card">
          <h2>Operator listing review</h2>
          <p>
            Review the actual authorization evidence outside MediSync. Enter
            only the opaque review reference, not document content, patient
            identity, medical information or credentials. Approval is not
            automatic validation or clinical certification.
          </p>
          <Feedback error={error} success={success} />
          {listings.loading ? (
            <p role="status">Loading listing review…</p>
          ) : listings.error ? (
            <ReloadError message={listings.error} reload={listings.reload} />
          ) : listings.data?.length === 0 ? (
            <p>No listings to review.</p>
          ) : (
            (listings.data || []).map((l) => (
              <article
                className="scheduling-review"
                data-testid={"listing-" + l.id}
                key={l.id}
              >
                <div>
                  <h3>{l.publicName}</h3>
                  <p>
                    {l.city} · {label(l.status)}
                  </p>
                  <p>
                    Reviewed: {time(l.reviewedAt)}
                    {l.evidenceRef ? " · Reference: " + l.evidenceRef : ""}
                  </p>
                </div>
                {["PENDING", "APPROVED", "REJECTED", "SUSPENDED"].includes(
                  l.status,
                ) && (
                  <form
                    className="restricted-form"
                    onSubmit={(e) => review(e, l)}
                  >
                    <label>
                      Review decision
                      <select
                        aria-label="Review decision"
                        name="decision"
                        required
                        defaultValue=""
                      >
                        <option value="">Choose decision</option>
                        {l.status === "PENDING" ? (
                          <>
                            <option value="APPROVE">Approve listing</option>
                            <option value="REJECT">Reject listing</option>
                          </>
                        ) : l.status === "APPROVED" ? (
                          <option value="SUSPEND">Suspend listing</option>
                        ) : (
                          <option value="APPROVE">
                            Approve listing after review
                          </option>
                        )}
                      </select>
                    </label>
                    <label>
                      Opaque evidence reference
                      <input
                        name="evidenceRef"
                        required
                        minLength={6}
                        maxLength={80}
                        pattern="[A-Z0-9][A-Z0-9_\-]{5,79}"
                        placeholder="REVIEW-REF-001"
                      />
                    </label>
                    <label className="restricted-check">
                      <input type="checkbox" required /> I performed the
                      operator review and will record only the evidence
                      reference.
                    </label>
                    <button className="button primary" disabled={busy}>
                      Record operator decision
                    </button>
                  </form>
                )}
              </article>
            ))
          )}
        </section>
      )}
      <section className="restricted-card">
        <h2>Redacted scheduling audit</h2>
        <p>
          Aggregate action counts only. No actor identity or individual booking
          records.
        </p>
        {audit.loading ? (
          <p role="status">Loading audit summary…</p>
        ) : audit.error ? (
          <ReloadError message={audit.error} reload={audit.reload} />
        ) : audit.data?.length === 0 ? (
          <p>No audit activity recorded.</p>
        ) : (
          <table className="scheduling-audit">
            <caption>Scheduling action totals</caption>
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">Count</th>
              </tr>
            </thead>
            <tbody>
              {(audit.data || []).map((a) => (
                <tr key={a.action}>
                  <th scope="row">{a.action.replace(/_/g, " ")}</th>
                  <td>{a.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
