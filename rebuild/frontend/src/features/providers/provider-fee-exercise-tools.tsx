import { useCallback, useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  feeConfirmationResolver,
  feeRangeError,
  feeRangeResolver,
  feeTrainingDay,
  type FeeExerciseConfirmation,
  type FeeExerciseRange,
} from "./provider-fee-exercise-form";
import "./provider-fee-exercise-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Snapshot = { revision: number; feePaise: number };
type Exercise = {
  profileRevision: number;
  feePaise: number;
  recordedAt: string;
};
type Item = {
  appointmentId: number;
  startsAt: string;
  status: "COMPLETED";
  exercise: Exercise | null;
  canRecord: boolean;
};
type Listing = {
  from: string;
  to: string;
  timezone: "Asia/Kolkata";
  profile: Snapshot | null;
  items: Item[];
  page: number;
  limit: number;
  hasMore: boolean;
  summary: {
    trainingFeeTotalPaise: number;
    recordedCount: number;
    unattributedCompletedCount: number;
  };
  notice: string;
};
type Receipt = Exercise & { appointmentId: number };
const endpoint = "/demo-provider-fee-exercises";
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
const local = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Unable to complete this fictional exercise.";
export function ProviderFeeExerciseTools({
  api,
  onChanged,
}: {
  api: Api;
  onChanged?: () => void | Promise<void>;
}) {
  const {
    register: registerRange,
    handleSubmit: submitRange,
    formState: { errors: rangeErrors },
  } = useForm<FeeExerciseRange>({
    defaultValues: { from: feeTrainingDay(-6), to: feeTrainingDay() },
    resolver: feeRangeResolver,
  });
  const {
    register: registerConfirmation,
    handleSubmit: submitConfirmation,
    control: confirmationControl,
    reset: resetConfirmation,
    formState: { errors: confirmationErrors, isSubmitting },
  } = useForm<FeeExerciseConfirmation>({
    defaultValues: { confirmedTraining: false },
    resolver: feeConfirmationResolver,
  });
  const confirmed = useWatch({
    control: confirmationControl,
    name: "confirmedTraining",
  });
  const [query, setQuery] = useState({
      from: feeTrainingDay(-6),
      to: feeTrainingDay(),
      page: 1,
    }),
    [data, setData] = useState<Listing | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [review, setReview] = useState<
      (Snapshot & { appointmentId: number; startsAt: string }) | null
    >(null);
  const seq = useRef(0);
  const reset = useCallback(() => {
    setReview(null);
    resetConfirmation({ confirmedTraining: false });
  }, [resetConfirmation]);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setData(null);
    setError("");
    reset();
    try {
      const next = await api<Listing>(
        endpoint +
          "?" +
          new URLSearchParams({
            from: query.from,
            to: query.to,
            page: String(query.page),
            limit: "25",
          }),
      );
      if (seq.current === n) setData(next);
    } catch (e) {
      if (seq.current === n) setError(message(e));
    } finally {
      if (seq.current === n) setLoading(false);
    }
  }, [api, query, reset]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  function range({ from, to }: FeeExerciseRange) {
    reset();
    setStatus("");
    setQuery({ from, to, page: 1 });
  }
  function invalidRange() {
    reset();
    setStatus("");
    setError("");
  }
  function pick(item: Item) {
    if (!data?.profile || !item.canRecord || item.exercise || busy || loading)
      return;
    setReview({
      ...data.profile,
      appointmentId: item.appointmentId,
      startsAt: item.startsAt,
    });
    resetConfirmation({ confirmedTraining: false });
    setStatus("");
    setError("");
  }
  async function record({ confirmedTraining }: FeeExerciseConfirmation) {
    if (
      !review ||
      !confirmedTraining ||
      busy ||
      loading ||
      !data?.profile ||
      data.profile.revision !== review.revision ||
      data.profile.feePaise !== review.feePaise
    )
      return;
    const exact = review;
    setBusy(true);
    setError("");
    setStatus("");
    resetConfirmation({ confirmedTraining: false });
    try {
      const result = await api<Receipt>(
        endpoint + "/" + exact.appointmentId,
        "POST",
        {
          expectedProfileRevision: exact.revision,
          expectedFeePaise: exact.feePaise,
          confirmedTraining: true,
        },
      );
      if (
        result.appointmentId !== exact.appointmentId ||
        result.profileRevision !== exact.revision ||
        result.feePaise !== exact.feePaise
      )
        throw Error(
          "Recorded snapshot did not match the reviewed fictional amount. Refresh before retrying.",
        );
      reset();
      await reload();
      setStatus(
        "Fictional fee exercise recorded. No real charge or payment was created.",
      );
      if (onChanged) await Promise.resolve(onChanged()).catch(() => {});
    } catch (e) {
      await reload();
      reset();
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel pfe-panel" aria-labelledby="pfe-title">
      <span className="kicker">Explicit synthetic attribution</span>
      <h2 id="pfe-title">Provider fictional fee exercises</h2>
      <p>
        Review and record an exact, previously approved fictional profile fee
        against your own completed demo appointment. No actual fee collection,
        patient balance, payment transaction, invoice, earnings, or clinical
        service. An unattributed appointment is never estimated.
      </p>
      <form
        className="pfe-filter"
        aria-label="Fictional fee exercise dates"
        onSubmit={submitRange(range, invalidRange)}
        noValidate
      >
        <label>
          Fee exercise from (IST)
          <input
            type="date"
            max={feeTrainingDay()}
            required
            disabled={busy}
            aria-invalid={Boolean(rangeErrors.from)}
            aria-describedby={rangeErrors.from ? "pfe-range-error" : undefined}
            {...registerRange("from", { onChange: reset })}
          />
        </label>
        <label>
          Fee exercise to (IST)
          <input
            type="date"
            max={feeTrainingDay()}
            required
            disabled={busy}
            aria-invalid={Boolean(rangeErrors.to)}
            aria-describedby={rangeErrors.to ? "pfe-range-error" : undefined}
            {...registerRange("to", { onChange: reset })}
          />
        </label>
        <button className="button primary" disabled={busy || loading}>
          Show fictional fee exercises
        </button>
        <button
          type="button"
          className="button outline"
          disabled={busy || loading}
          onClick={() => void reload()}
        >
          Refresh fictional fee exercises
        </button>
      </form>
      {(rangeErrors.from || rangeErrors.to) && (
        <p id="pfe-range-error" role="alert">
          {feeRangeError}
        </p>
      )}
      {loading && <p role="status">Loading own fictional fee exercises…</p>}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {data && (
        <>
          <p>
            Selected appointment start dates: {data.from} to {data.to} (IST).{" "}
            {data.notice}
          </p>
          <dl className="pfe-metrics">
            <div>
              <dt>Recorded fictional fee exercise total</dt>
              <dd>{money(data.summary.trainingFeeTotalPaise)}</dd>
            </div>
            <div>
              <dt>Recorded fictional fee exercises</dt>
              <dd>{data.summary.recordedCount}</dd>
            </div>
            <div>
              <dt>Unattributed completed exercises</dt>
              <dd>{data.summary.unattributedCompletedCount}</dd>
            </div>
          </dl>
          <p>
            {data.profile ? (
              <>
                Current approved fictional profile revision{" "}
                {data.profile.revision}:{" "}
                <strong>{money(data.profile.feePaise)}</strong> illustrative
                amount only.
              </>
            ) : (
              "No current approved fictional profile fee. Existing records remain immutable; new recordings are unavailable."
            )}
          </p>
          {data.items.length === 0 ? (
            <p>No completed fictional appointments in this date range.</p>
          ) : (
            <div className="pfe-list">
              {data.items.map((item) => (
                <article
                  className="pfe-row"
                  key={item.appointmentId}
                  aria-label={
                    "Fictional fee exercise appointment " + item.appointmentId
                  }
                >
                  <h3>Appointment exercise #{item.appointmentId}</h3>
                  <p>{local(item.startsAt)} · Completed</p>
                  {item.exercise ? (
                    <>
                      <p>
                        <strong>Recorded</strong> ·{" "}
                        {money(item.exercise.feePaise)} fictional only
                      </p>
                      <p>
                        Approved profile revision{" "}
                        {item.exercise.profileRevision} · recorded{" "}
                        {local(item.exercise.recordedAt)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p>Unattributed (no estimate)</p>
                      <button
                        type="button"
                        className="button outline"
                        disabled={
                          busy || loading || !item.canRecord || !data.profile
                        }
                        onClick={() => pick(item)}
                      >
                        Review fictional fee attribution
                      </button>
                    </>
                  )}
                  {review?.appointmentId === item.appointmentId && (
                    <form
                      className="pfe-review"
                      aria-label="Confirm exact fictional fee attribution"
                      noValidate
                      onSubmit={submitConfirmation(record)}
                    >
                      <h4>Confirm immutable fictional attribution</h4>
                      <dl>
                        <div>
                          <dt>Appointment</dt>
                          <dd>
                            #{review.appointmentId} · {local(review.startsAt)}
                          </dd>
                        </div>
                        <div>
                          <dt>Exact approved revision</dt>
                          <dd>{review.revision}</dd>
                        </div>
                        <div>
                          <dt>Exact fictional amount</dt>
                          <dd>{money(review.feePaise)}</dd>
                        </div>
                      </dl>
                      <label className="pfe-check">
                        <input
                          type="checkbox"
                          disabled={busy || isSubmitting}
                          aria-invalid={Boolean(
                            confirmationErrors.confirmedTraining,
                          )}
                          aria-describedby={
                            confirmationErrors.confirmedTraining
                              ? "pfe-confirmation-error"
                              : undefined
                          }
                          {...registerConfirmation("confirmedTraining")}
                        />
                        I confirm only this exact fictional fee exercise, not a
                        real charge, balance or payment.
                      </label>
                      {confirmationErrors.confirmedTraining && (
                        <p id="pfe-confirmation-error" role="alert">
                          {confirmationErrors.confirmedTraining.message}
                        </p>
                      )}
                      <div className="pfe-actions">
                        <button
                          className="button primary"
                          disabled={busy || isSubmitting || !confirmed}
                        >
                          Record exact fictional fee
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          disabled={busy}
                          onClick={reset}
                        >
                          Cancel review
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
          <div className="pfe-actions">
            <button
              type="button"
              className="button outline"
              disabled={busy || loading || data.page <= 1}
              onClick={() => {
                reset();
                setQuery((x) => ({ ...x, page: x.page - 1 }));
              }}
            >
              Previous fee page
            </button>
            <span>Page {data.page}</span>
            <button
              type="button"
              className="button outline"
              disabled={busy || loading || !data.hasMore || data.page >= 100}
              onClick={() => {
                reset();
                setQuery((x) => ({ ...x, page: x.page + 1 }));
              }}
            >
              Next fee page
            </button>
          </div>
        </>
      )}
    </section>
  );
}
