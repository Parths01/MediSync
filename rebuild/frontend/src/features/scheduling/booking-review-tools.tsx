import { useEffect, useRef, useState } from "react";
import "./booking-review-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Attachment = "none" | "training_checklist" | "schedule_context";
type Selection = {
  slotId: number;
  doctorId: number;
  consultationType: "in_person" | "online";
  scope: "self" | "family";
  familyId?: number;
};
type Review = {
  reviewId: string;
  expiresAt: string;
  slotId: number;
  doctorId: number;
  providerName: string;
  startsAt: string;
  endsAt: string;
  consultationType: Selection["consultationType"];
  scope: Selection["scope"];
  family: {
    id: number;
    name: string;
    access: "OWNER" | "DELEGATE";
    grantExpiresAt: string | null;
  } | null;
  attachmentKind: Attachment;
  feePaise: 0;
};
type Result = {
  appointmentId: number;
  status: "PENDING";
  attachmentKind: Attachment;
};
const root = "/demo-booking-review";
const time = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
const labels: Record<Attachment, string> = {
  none: "None",
  training_checklist: "Fixed fictional training checklist",
  schedule_context: "Fixed fictional schedule context",
};
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Review unavailable. Please try again.";
function Snapshot({
  review,
}: {
  review: Omit<Review, "reviewId" | "expiresAt">;
}) {
  return (
    <dl className="br-snapshot">
      <div>
        <dt>Provider</dt>
        <dd>{review.providerName}</dd>
      </div>
      <div>
        <dt>Starts</dt>
        <dd>{time(review.startsAt)}</dd>
      </div>
      <div>
        <dt>Ends</dt>
        <dd>{time(review.endsAt)}</dd>
      </div>
      <div>
        <dt>Mode</dt>
        <dd>
          {review.consultationType === "online"
            ? "Online (demo only)"
            : "In person (demo only)"}
        </dd>
      </div>
      <div>
        <dt>Booking account</dt>
        <dd>Your own fictional account</dd>
      </div>
      <div>
        <dt>Family reference</dt>
        <dd>
          {review.family ? (
            <>
              {review.family.name} ·{" "}
              {review.family.access === "OWNER"
                ? "Owner"
                : "Temporary delegate"}
              {review.family.grantExpiresAt && (
                <>
                  <br />
                  Grant expires {time(review.family.grantExpiresAt)}
                </>
              )}
            </>
          ) : review.scope === "family" ? (
            "Family reference no longer available"
          ) : (
            "Self only"
          )}
        </dd>
      </div>
      <div>
        <dt>Attachment</dt>
        <dd>{labels[review.attachmentKind]}</dd>
      </div>
      <div>
        <dt>Fee</dt>
        <dd>₹0 · no real payment</dd>
      </div>
    </dl>
  );
}
/** Parent keys this control by exact selection/account; changed fields discard review. */
export function DemoBookingReview({
  api,
  selection,
  disabled,
  onBusyChange,
  onBooked,
}: {
  api: Api;
  selection: Selection;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onBooked: (result: Result) => void | Promise<void>;
}) {
  const [attachment, setAttachment] = useState<Attachment>("none"),
    [review, setReview] = useState<Review | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  const generation = useRef(0);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (review) reviewHeading.current?.focus({ preventScroll: true });
  }, [review]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!review) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [review]);
  const expired = !!review && Date.parse(review.expiresAt) <= now;
  function lock(value: boolean) {
    setBusy(value);
    onBusyChange?.(value);
  }
  async function preview() {
    if (disabled || busy || !selection.slotId || !selection.doctorId) return;
    const n = ++generation.current;
    lock(true);
    setError("");
    setReview(null);
    setConfirmed(false);
    try {
      const { doctorId, ...payload } = selection;
      const next = await api<Review>(root + "/preview", "POST", {
        ...payload,
        attachmentKind: attachment,
      });
      if (generation.current !== n) return;
      if (
        Number(next.slotId) !== selection.slotId ||
        Number(next.doctorId) !== doctorId ||
        next.consultationType !== selection.consultationType ||
        next.scope !== selection.scope ||
        next.attachmentKind !== attachment ||
        next.feePaise !== 0 ||
        (selection.scope === "family"
          ? Number(next.family?.id) !== selection.familyId
          : next.family !== null)
      )
        throw Error(
          "The reviewed selection changed. Review the current selection again.",
        );
      setNow(Date.now());
      setReview(next);
    } catch (e) {
      if (generation.current === n) setError(errorText(e));
    } finally {
      if (generation.current === n) lock(false);
    }
  }
  async function commit() {
    if (!review || !confirmed || expired || busy || disabled) return;
    const n = ++generation.current;
    lock(true);
    setError("");
    setConfirmed(false);
    try {
      const next = await api<Result>(
        root + "/" + encodeURIComponent(review.reviewId) + "/confirm",
        "POST",
        { confirmedTraining: true },
      );
      if (generation.current !== n) return;
      setReview(null);
      await onBooked(next);
    } catch (e) {
      if (generation.current === n) {
        setReview(null);
        setError(
          errorText(e) +
            " Review the available selection again before retrying.",
        );
      }
    } finally {
      onBusyChange?.(false);
      if (generation.current === n) setBusy(false);
    }
  }
  return (
    <section className="br-panel" aria-label="Fictional booking review">
      <p>
        No clinical reason, medical file or personal document is collected in
        this training flow. Optional attachment is a fixed platform-generated
        fictional note only.
      </p>
      <label>
        Fictional attachment template
        <select
          aria-label="Fictional attachment template"
          value={attachment}
          disabled={busy || disabled}
          onChange={(e) => {
            setAttachment(e.target.value as Attachment);
            setReview(null);
            setConfirmed(false);
            setError("");
          }}
        >
          {(Object.entries(labels) as [Attachment, string][]).map(
            ([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ),
          )}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      {!review ? (
        <button
          type="button"
          className="button primary"
          disabled={
            disabled || busy || !selection.slotId || !selection.doctorId
          }
          onClick={() => void preview()}
        >
          {busy ? "Checking selection…" : "Review fictional booking"}
        </button>
      ) : (
        <>
          <h3 tabIndex={-1} ref={reviewHeading}>
            Review your fictional booking
          </h3>
          <Snapshot review={review} />
          <p>
            Review expires {time(review.expiresAt)}. This is not a slot hold;
            final availability and consent are rechecked.
          </p>
          {expired && (
            <p role="alert">
              Review expired. Create a new review before confirming.
            </p>
          )}
          <label className="br-check">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={expired || busy || disabled}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm the exact reviewed fictional reservation, including the
            selected attachment and any family access.
          </label>
          <div className="br-actions">
            <button
              type="button"
              className="button primary"
              disabled={disabled || busy || expired || !confirmed}
              onClick={() => void commit()}
            >
              Confirm reviewed fictional booking
            </button>
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={() => {
                setConfirmed(false);
                setReview(null);
              }}
            >
              Edit selection or review again
            </button>
          </div>
        </>
      )}
    </section>
  );
}
export function BookingReviewReceipt({
  api,
  appointmentId,
  download,
}: {
  api: Api;
  appointmentId: number | string;
  download: (path: string) => Promise<void>;
}) {
  const [show, setShow] = useState(false),
    [review, setReview] = useState<
      (Omit<Review, "reviewId" | "expiresAt"> & { bookedAt: string }) | null
    >(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!show) return;
    let live = true;
    setLoading(true);
    setReview(null);
    setError("");
    api<Omit<Review, "reviewId" | "expiresAt"> & { bookedAt: string }>(
      root + "/appointments/" + appointmentId,
    )
      .then((data) => {
        if (live) setReview(data);
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [show, api, appointmentId]);
  return (
    <div className="br-receipt">
      <button
        type="button"
        className="button outline"
        onClick={() => setShow((x) => !x)}
      >
        {show ? "Hide booking review receipt" : "View booking review receipt"}
      </button>
      {show && (
        <section aria-label="Saved fictional booking review receipt">
          {loading && <p role="status">Loading booking receipt…</p>}
          {error && <p role="alert">No available reviewed receipt: {error}</p>}
          {review && (
            <>
              <p>
                Original confirmed review at {time(review.bookedAt)}. This is
                historical; consult the current appointment for later changes.
              </p>
              <Snapshot review={review} />
              {review.attachmentKind !== "none" && (
                <button
                  className="button outline"
                  type="button"
                  onClick={() =>
                    void download(
                      root +
                        "/appointments/" +
                        appointmentId +
                        "/attachment.txt",
                    ).catch((e) => setError(errorText(e)))
                  }
                >
                  Download fixed fictional attachment
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
