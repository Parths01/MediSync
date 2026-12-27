import React, { useCallback, useEffect, useRef, useState } from "react";
import "./service-feedback-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Kind = "pharmacy" | "lab" | "hospital";
type Comment = "REQUEST_CLEAR" | "STATUS_CLEAR" | "WORKFLOW_CONFUSING";
type ReplyComment = "THANK_YOU" | "WORKFLOW_NOTED" | "TRAINING_HELP_AVAILABLE";
type ReviewStatus = "PENDING" | "PUBLISHED" | "REJECTED" | "WITHDRAWN";
type Reply = {
  comment: ReplyComment;
  status: "PENDING" | "PUBLISHED" | "REJECTED";
  revision: number;
};
type Eligible = {
  kind: Kind;
  serviceId: number;
  organizationId: number;
  organizationName: string;
};
type PublicReview = {
  id: number;
  kind: Kind;
  organizationId: number;
  organizationName: string;
  rating: number;
  comment: Comment;
  revision: number;
  providerReply: ReplyComment | null;
};
type OwnReview = PublicReview & { serviceId: number; status: ReviewStatus };
type ProviderReview = PublicReview & { reply: Reply | null };
type AdminReview = ProviderReview & { status: ReviewStatus };
type Report = {
  id: number;
  reviewId: number;
  revision: number;
  reason: "INACCURATE" | "UNSUITABLE";
  status: "OPEN" | "DISMISSED" | "OBSOLETE" | "HIDDEN";
};
type Patient = { eligible: Eligible[]; reviews: OwnReview[] };
type Admin = { reviews: AdminReview[]; reports: Report[] };
const kinds: Record<Kind, string> = {
  pharmacy: "Pharmacy request training",
  lab: "Laboratory sample-chain training",
  hospital: "Hospital intake training",
};
const comments: Record<Comment, string> = {
  REQUEST_CLEAR: "The fictional request workflow was clear.",
  STATUS_CLEAR: "The fictional status updates were clear.",
  WORKFLOW_CONFUSING: "The fictional administrative workflow was confusing.",
};
const replies: Record<ReplyComment, string> = {
  THANK_YOU: "Thank you for the training feedback.",
  WORKFLOW_NOTED: "The training workflow feedback is noted.",
  TRAINING_HELP_AVAILABLE: "Help with the fictional workflow is available.",
};
const reasons = {
  INACCURATE: "Inaccurate training workflow information",
  UNSUITABLE: "Unsuitable training feedback",
};
const human = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const root = "/demo-service-feedback";
const message = (e: unknown) =>
  e instanceof Error
    ? e.message
    : "Unable to complete the training feedback request.";
function Feedback({ error, success }: { error: string; success: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="sf-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="sf-success">
          {success}
        </p>
      )}
    </>
  );
}
function useResource<T>(api: Api, path: string, refreshKey?: unknown) {
  const [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setError("");
    setData(null);
    try {
      const result = await api<T>(root + path);
      if (n === seq.current) setData(result);
    } catch (e) {
      if (n === seq.current) setError(message(e));
    } finally {
      if (n === seq.current) setLoading(false);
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
function useMutation(api: Api, reload: () => Promise<void>) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function run(path: string, method: string, body: unknown, ok: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(root + path, method, body);
      await reload();
      setSuccess(ok);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, success, run };
}
function ReviewContent({ review }: { review: PublicReview }) {
  return (
    <>
      <h4>{review.organizationName}</h4>
      <small>
        {kinds[review.kind]} · Revision {review.revision}
      </small>
      <p>
        <strong>Workflow rating: {review.rating} / 5</strong>
      </p>
      <p>{comments[review.comment]}</p>
      {review.providerReply && (
        <p>
          <strong>Published training response:</strong>{" "}
          {replies[review.providerReply]}
        </p>
      )}
    </>
  );
}
function ReviewForm({
  rating: initialRating = 5,
  comment: initialComment = "REQUEST_CLEAR",
  busy,
  onSave,
  edit = false,
}: {
  rating?: number;
  comment?: Comment;
  busy: boolean;
  onSave: (rating: number, comment: Comment) => void;
  edit?: boolean;
}) {
  const [rating, setRating] = useState(initialRating),
    [comment, setComment] = useState<Comment>(initialComment),
    [confirmed, setConfirmed] = useState(false);
  return (
    <form
      className="sf-form"
      aria-label={
        edit ? "Edit fictional feedback" : "Create fictional feedback"
      }
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmed) onSave(rating, comment);
      }}
    >
      <label>
        Administrative workflow rating
        <select
          aria-label="Administrative workflow rating"
          value={rating}
          onChange={(e) => setRating(Number(e.target.value))}
          disabled={busy}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n} of 5
            </option>
          ))}
        </select>
      </label>
      <label>
        Fictional feedback statement
        <select
          aria-label="Fictional feedback statement"
          value={comment}
          onChange={(e) => setComment(e.target.value as Comment)}
          disabled={busy}
        >
          {Object.entries(comments).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label className="sf-check">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
        />
        I confirm this is feedback about my eligible fictional administrative
        workflow only.
      </label>
      <button className="button primary" disabled={busy || !confirmed}>
        {edit
          ? "Submit edited fictional feedback"
          : "Submit fictional feedback"}
      </button>
    </form>
  );
}
function OwnerReview({
  review,
  busy,
  run,
}: {
  review: OwnReview;
  busy: boolean;
  run: ReturnType<typeof useMutation>["run"];
}) {
  const [mode, setMode] = useState<"edit" | "withdraw" | null>(null);
  return (
    <article
      className="sf-card"
      aria-label={"Own fictional service feedback " + review.id}
    >
      <ReviewContent review={review} />
      <span className="badge">{human(review.status)}</span>
      {review.status !== "WITHDRAWN" && (
        <div className="sf-actions">
          <button
            className="button outline"
            disabled={busy || review.revision >= 100}
            onClick={() => setMode(mode === "edit" ? null : "edit")}
          >
            Edit fictional feedback
          </button>
          <button
            className="button outline"
            disabled={busy}
            onClick={() => setMode(mode === "withdraw" ? null : "withdraw")}
          >
            Withdraw fictional feedback
          </button>
        </div>
      )}
      {mode === "edit" && (
        <>
          <p>
            Editing creates a new pending revision; it must be moderated again,
            and the old reply does not carry forward.
          </p>
          <ReviewForm
            edit
            rating={review.rating}
            comment={review.comment}
            busy={busy}
            onSave={(rating, comment) =>
              void run(
                "/reviews/" + review.id,
                "PATCH",
                {
                  rating,
                  comment,
                  expectedRevision: review.revision,
                  confirmedTraining: true,
                },
                "New fictional feedback revision submitted for moderation.",
              )
            }
          />
        </>
      )}
      {mode === "withdraw" && (
        <div className="sf-actions">
          <button
            className="button primary"
            disabled={busy}
            onClick={() =>
              void run(
                "/reviews/" + review.id + "/withdraw",
                "POST",
                { expectedRevision: review.revision },
                "Fictional feedback withdrawn.",
              )
            }
          >
            Confirm withdrawal
          </button>
          <button className="button outline" onClick={() => setMode(null)}>
            Keep feedback
          </button>
        </div>
      )}
    </article>
  );
}
function ReportForm({
  review,
  busy,
  run,
}: {
  review: PublicReview;
  busy: boolean;
  run: ReturnType<typeof useMutation>["run"];
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState<keyof typeof reasons>("INACCURATE");
  return open ? (
    <form
      className="sf-form"
      aria-label="Report fictional feedback"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          "/reviews/" + review.id + "/report",
          "POST",
          { expectedRevision: review.revision, reason },
          "Fictional feedback report submitted for moderation.",
        );
      }}
    >
      <label>
        Training report reason
        <select
          aria-label="Training report reason"
          value={reason}
          onChange={(e) => setReason(e.target.value as keyof typeof reasons)}
        >
          {Object.entries(reasons).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <div className="sf-actions">
        <button className="button primary" disabled={busy}>
          Submit fictional report
        </button>
        <button
          type="button"
          className="button outline"
          onClick={() => setOpen(false)}
        >
          Cancel report
        </button>
      </div>
    </form>
  ) : (
    <button
      className="button outline"
      disabled={busy}
      onClick={() => setOpen(true)}
    >
      Report fictional feedback
    </button>
  );
}
export function PublicServiceFeedback({
  api,
  canReport = false,
  ownReviewIds = [],
  refreshKey,
}: {
  api: Api;
  canReport?: boolean;
  ownReviewIds?: number[];
  refreshKey?: unknown;
}) {
  const q = useResource<PublicReview[]>(api, "/public", refreshKey);
  const m = useMutation(api, q.reload);
  return (
    <section className="panel sf-panel" aria-labelledby="sf-public">
      <div className="sf-heading">
        <div>
          <span className="kicker">Fictional public examples</span>
          <h2 id="sf-public">Published training workflow feedback</h2>
        </div>
        <button
          className="button outline"
          disabled={q.loading || m.busy}
          onClick={() => void q.reload()}
        >
          Refresh published feedback
        </button>
      </div>
      <p>
        Only moderated, synthetic administrative workflow statements. No real
        customer experience, medicine fulfillment, test result, treatment,
        satisfaction guarantee, patient identity or clinical provider rating.
      </p>
      <Feedback error={q.error || m.error} success={m.success} />
      {q.loading ? (
        <p role="status">Loading published training feedback…</p>
      ) : q.data?.length ? (
        <div className="sf-grid">
          {q.data.map((r) => (
            <article
              className="sf-card"
              key={r.id}
              aria-label={"Published fictional service feedback " + r.id}
            >
              <ReviewContent review={r} />
              {canReport &&
                !ownReviewIds.some((id) => String(id) === String(r.id)) && (
                  <ReportForm review={r} busy={m.busy} run={m.run} />
                )}
            </article>
          ))}
        </div>
      ) : (
        <p>No published training feedback.</p>
      )}
    </section>
  );
}
export function PatientServiceFeedbackTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: unknown;
}) {
  const q = useResource<Patient>(api, "", refreshKey);
  const m = useMutation(api, q.reload);
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <>
      <section className="panel sf-panel" aria-labelledby="sf-owner">
        <div className="sf-heading">
          <div>
            <span className="kicker">Eligible fictional workflows</span>
            <h2 id="sf-owner">Your administrative training feedback</h2>
          </div>
          <button
            className="button outline"
            disabled={q.loading || m.busy}
            onClick={() => void q.reload()}
          >
            Refresh your fictional feedback
          </button>
        </div>
        <p>
          Only your eligible, linked fictional administrative exercises:
          reviewed pharmacy request, reviewed laboratory request with completed
          fictional sample chain, or released hospital intake. Feedback does not
          claim real fulfillment, diagnosis, treatment, attendance or medical
          outcome. Fixed statements avoid identity or health content.
        </p>
        <Feedback error={q.error || m.error} success={m.success} />
        {q.loading ? (
          <p role="status">Loading eligible training workflows…</p>
        ) : q.data ? (
          <>
            <section
              className="sf-section"
              aria-label="Eligible training requests"
            >
              <h3>Eligible fictional workflows</h3>
              {q.data.eligible.length ? (
                <div className="sf-grid">
                  {q.data.eligible.map((e) => {
                    const key = e.kind + ":" + e.serviceId;
                    return (
                      <article
                        className="sf-card"
                        key={key}
                        aria-label={"Eligible fictional workflow " + key}
                      >
                        <h4>{e.organizationName}</h4>
                        <p>
                          {kinds[e.kind]} · reference {e.serviceId}
                        </p>
                        <button
                          className="button outline"
                          disabled={m.busy}
                          onClick={() =>
                            setSelected(selected === key ? null : key)
                          }
                        >
                          {selected === key
                            ? "Close feedback form"
                            : "Write fictional feedback"}
                        </button>
                        {selected === key && (
                          <ReviewForm
                            busy={m.busy}
                            onSave={(rating, comment) =>
                              void m.run(
                                "",
                                "POST",
                                {
                                  kind: e.kind,
                                  serviceId: Number(e.serviceId),
                                  rating,
                                  comment,
                                  confirmedTraining: true,
                                },
                                "Fictional feedback submitted for moderation.",
                              )
                            }
                          />
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p>No eligible unreviewed fictional workflows.</p>
              )}
            </section>
            <section
              className="sf-section"
              aria-label="My fictional feedback history"
            >
              <h3>Your feedback status and history</h3>
              {q.data.reviews.length ? (
                <div className="sf-grid">
                  {q.data.reviews.map((r) => (
                    <OwnerReview
                      key={r.id + ":" + r.revision}
                      review={r}
                      busy={m.busy}
                      run={m.run}
                    />
                  ))}
                </div>
              ) : (
                <p>No fictional feedback submitted.</p>
              )}
            </section>
          </>
        ) : (
          <p>No owner feedback data available.</p>
        )}
      </section>
      <PublicServiceFeedback
        api={api}
        canReport={Boolean(q.data)}
        ownReviewIds={q.data?.reviews.map((r) => r.id) || []}
        refreshKey={q.data}
      />
    </>
  );
}
function ProviderResponse({
  review,
  busy,
  run,
}: {
  review: ProviderReview;
  busy: boolean;
  run: ReturnType<typeof useMutation>["run"];
}) {
  const [comment, setComment] = useState<ReplyComment>("THANK_YOU"),
    [confirmed, setConfirmed] = useState(false);
  return (
    <article
      className="sf-card"
      aria-label={"Scoped fictional service feedback " + review.id}
    >
      <ReviewContent review={review} />
      {review.reply ? (
        <p>
          <strong>Response status: {human(review.reply.status)}</strong> ·{" "}
          {replies[review.reply.comment]}
        </p>
      ) : (
        <form
          className="sf-form"
          aria-label="Fictional provider response"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirmed)
              void run(
                "/reviews/" + review.id + "/reply",
                "POST",
                {
                  expectedRevision: review.revision,
                  comment,
                  confirmedTraining: true,
                },
                "Fictional response submitted for independent moderation.",
              );
          }}
        >
          <label>
            Fixed training response
            <select
              aria-label="Fixed training response"
              value={comment}
              onChange={(e) => setComment(e.target.value as ReplyComment)}
              disabled={busy}
            >
              {Object.entries(replies).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="sf-check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={busy}
            />
            I confirm this is a fictional administrative response only.
          </label>
          <button className="button primary" disabled={busy || !confirmed}>
            Submit fictional provider response
          </button>
        </form>
      )}
    </article>
  );
}
export function ProviderServiceFeedbackTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: unknown;
}) {
  const q = useResource<{ reviews: ProviderReview[] }>(
    api,
    "/provider",
    refreshKey,
  );
  const m = useMutation(api, q.reload);
  return (
    <section className="panel sf-panel" aria-labelledby="sf-provider">
      <div className="sf-heading">
        <div>
          <span className="kicker">Scoped synthetic organization</span>
          <h2 id="sf-provider">Training feedback responses</h2>
        </div>
        <button
          className="button outline"
          disabled={q.loading || m.busy}
          onClick={() => void q.reload()}
        >
          Refresh scoped training feedback
        </button>
      </div>
      <p>
        Only current published feedback for your fictional organization and
        role. One response per exact review revision; responses require
        independent moderation and are not actual service communications.
      </p>
      <Feedback error={q.error || m.error} success={m.success} />
      {q.loading ? (
        <p role="status">Loading scoped training feedback…</p>
      ) : q.data?.reviews.length ? (
        <div className="sf-grid">
          {q.data.reviews.map((r) => (
            <ProviderResponse
              key={r.id + ":" + r.revision}
              review={r}
              busy={m.busy}
              run={m.run}
            />
          ))}
        </div>
      ) : (
        <p>No published scoped training feedback.</p>
      )}
    </section>
  );
}
export function AdminServiceFeedbackTools({ api }: { api: Api }) {
  const q = useResource<Admin>(api, "/admin");
  const m = useMutation(api, q.reload);
  return (
    <section className="panel sf-panel" aria-labelledby="sf-admin">
      <div className="sf-heading">
        <div>
          <span className="kicker">Synthetic moderation only</span>
          <h2 id="sf-admin">Training service feedback moderation</h2>
        </div>
        <button
          className="button outline"
          disabled={q.loading || m.busy}
          onClick={() => void q.reload()}
        >
          Refresh service feedback moderation
        </button>
      </div>
      <p>
        Independent review of fixed fictional workflow statements and responses.
        Public views never include patient identity, service reference or
        clinical data. Report hiding applies only to the current flagged
        revision.
      </p>
      <Feedback error={q.error || m.error} success={m.success} />
      {q.loading ? (
        <p role="status">Loading training moderation…</p>
      ) : q.data ? (
        <>
          <section
            className="sf-section"
            aria-label="Fictional review moderation"
          >
            <h3>Fictional reviews and responses</h3>
            {q.data.reviews.length ? (
              <div className="sf-grid">
                {q.data.reviews.map((r) => (
                  <article
                    className="sf-card"
                    key={r.id}
                    aria-label={"Moderate fictional service feedback " + r.id}
                  >
                    <ReviewContent review={r} />
                    <span className="badge">{human(r.status)}</span>
                    {r.status === "PENDING" && (
                      <div className="sf-actions">
                        <button
                          className="button primary"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              "/admin/reviews/" + r.id,
                              "PATCH",
                              {
                                expectedRevision: r.revision,
                                status: "PUBLISHED",
                              },
                              "Fictional feedback published.",
                            )
                          }
                        >
                          Publish fictional feedback
                        </button>
                        <button
                          className="button outline"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              "/admin/reviews/" + r.id,
                              "PATCH",
                              {
                                expectedRevision: r.revision,
                                status: "REJECTED",
                              },
                              "Fictional feedback rejected.",
                            )
                          }
                        >
                          Reject fictional feedback
                        </button>
                      </div>
                    )}
                    {r.reply && (
                      <>
                        <p>
                          Training response: {replies[r.reply.comment]} ·{" "}
                          {human(r.reply.status)}
                        </p>
                        {r.status === "PUBLISHED" &&
                          r.reply.status === "PENDING" && (
                            <div className="sf-actions">
                              <button
                                className="button primary"
                                disabled={m.busy}
                                onClick={() =>
                                  void m.run(
                                    "/admin/reviews/" + r.id + "/reply",
                                    "PATCH",
                                    {
                                      expectedRevision: r.revision,
                                      status: "PUBLISHED",
                                    },
                                    "Fictional response published.",
                                  )
                                }
                              >
                                Publish fictional response
                              </button>
                              <button
                                className="button outline"
                                disabled={m.busy}
                                onClick={() =>
                                  void m.run(
                                    "/admin/reviews/" + r.id + "/reply",
                                    "PATCH",
                                    {
                                      expectedRevision: r.revision,
                                      status: "REJECTED",
                                    },
                                    "Fictional response rejected.",
                                  )
                                }
                              >
                                Reject fictional response
                              </button>
                            </div>
                          )}
                      </>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p>No fictional reviews.</p>
            )}
          </section>
          <section className="sf-section" aria-label="Fictional review reports">
            <h3>Reported fictional feedback</h3>
            {q.data.reports.length ? (
              <div className="sf-grid">
                {q.data.reports.map((r) => (
                  <article
                    className="sf-card"
                    key={r.id}
                    aria-label={"Fictional service feedback report " + r.id}
                  >
                    <h4>
                      Review reference {r.reviewId} · Revision {r.revision}
                    </h4>
                    <p>{reasons[r.reason]}</p>
                    <span className="badge">{human(r.status)}</span>
                    {r.status === "OPEN" && (
                      <div className="sf-actions">
                        <button
                          className="button outline"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              "/admin/reports/" + r.id,
                              "PATCH",
                              { action: "dismiss" },
                              "Fictional report reviewed.",
                            )
                          }
                        >
                          Dismiss fictional report
                        </button>
                        <button
                          className="button primary"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              "/admin/reports/" + r.id,
                              "PATCH",
                              { action: "hide" },
                              "Fictional report reviewed; check current status.",
                            )
                          }
                        >
                          Hide flagged current revision
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p>No fictional reports.</p>
            )}
          </section>
        </>
      ) : (
        <p>No moderation data available.</p>
      )}
    </section>
  );
}
