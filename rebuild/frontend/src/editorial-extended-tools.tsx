import { StructuredArticleBody } from "./structured-article-tools";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import "./editorial-extended-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Id = number | string;
type LibraryItem = {
  articleId: Id;
  title: string;
  summary: string;
  category: string;
  bookmarked: boolean;
  readAt: string | null;
};
type Schedule = {
  articleId: Id;
  title: string;
  scheduledAt: string;
  status: "SCHEDULED" | "CANCELLED" | "PUBLISHED";
  approvedAt: string | null;
};
type Article = {
  id: Id;
  title: string;
  summary?: string;
  body?: string;
  category?: string;
  status?: string;
  contentHash?: string;
};
type Review = {
  id: Id;
  rating: number;
  comment: string;
  revision?: number;
  status?: string;
  providerReply?: string | null;
};
type ProviderReview = {
  reviewId: Id;
  rating: number;
  comment: string;
  revision: number;
  replyText: string | null;
  replyStatus: "PENDING" | "PUBLISHED" | "REJECTED" | null;
  replyVersion: number;
};
type Report = {
  id: Id;
  reviewId: Id;
  revision: number;
  reason: string;
  status: "OPEN" | "RESOLVED";
  resolution: "DISMISSED" | "HIDDEN" | "OBSOLETE" | null;
  currentRevision: number;
  reviewStatus: string;
};
type Reply = {
  reviewId: Id;
  revision: number;
  replyVersion: number;
  replyText: string;
  status: string;
  reviewStatus: string;
};
const text = (e: unknown) =>
  e instanceof Error ? e.message : "Request unavailable.";
const label = (v: string) =>
  v
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const date = (s: string | null) => (s ? new Date(s).toLocaleString() : "—");
const eq = (a: Id, b: Id) => String(a) === String(b);
function useQuery<T>(api: Api, path: string) {
  const seq = useRef(0),
    [state, setState] = useState<{
      data: T | null;
      loading: boolean;
      error: string;
    }>({ data: null, loading: true, error: "" });
  const reload = useCallback(async () => {
    const id = ++seq.current;
    setState({ data: null, loading: true, error: "" });
    try {
      const data = await api<T>(path);
      if (id === seq.current) setState({ data, loading: false, error: "" });
    } catch (e) {
      if (id === seq.current)
        setState({ data: null, loading: false, error: text(e) });
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  return { ...state, reload };
}
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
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
    </>
  );
}
function LoadState({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: string;
  retry: () => void;
}) {
  return loading ? (
    <p role="status">Loading…</p>
  ) : error ? (
    <>
      <Feedback error={error} />
      <button className="button outline" onClick={retry}>
        Retry
      </button>
    </>
  ) : null;
}
type LibraryResult = { items: LibraryItem[]; limit: 100 };
function useLibrary(api: Api) {
  const list = useQuery<LibraryResult>(api, "/article-library"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function change(
    id: Id,
    action: "bookmark" | "unbookmark" | "mark_read" | "clear_history",
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/article-library/" + encodeURIComponent(String(id)), "PATCH", {
        action,
      });
      setSuccess(
        action === "bookmark"
          ? "Article bookmarked."
          : action === "unbookmark"
            ? "Bookmark removed."
            : action === "mark_read"
              ? "Article marked read."
              : "Reading history cleared for this article.",
      );
      await list.reload();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  return {
    ...list,
    loadError: list.error,
    busy,
    error: error || list.error,
    success,
    change,
  };
}
export function ArticleLibrary({ api }: { api: Api }) {
  const l = useLibrary(api),
    [filter, setFilter] = useState("all");
  const visible = (l.data?.items || []).filter(
    (a) =>
      filter === "all" ||
      (filter === "bookmarks" && a.bookmarked) ||
      (filter === "read" && a.readAt),
  );
  return (
    <section className="panel editorial-extended">
      <h2>My platform-help library</h2>
      <p>
        Private bookmarks and explicitly marked reading history for published
        platform guides. Visiting a guide does not record history automatically.
      </p>
      <Feedback error={l.error} success={l.success} />
      <label>
        Library filter
        <select
          aria-label="Library filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All saved activity</option>
          <option value="bookmarks">Bookmarks</option>
          <option value="read">Marked read</option>
        </select>
      </label>
      {l.loading ? (
        <p role="status">Loading library…</p>
      ) : l.loadError ? (
        <button className="button outline" onClick={l.reload}>
          Retry library
        </button>
      ) : visible.length === 0 ? (
        <p>No articles match your library filter.</p>
      ) : (
        visible.map((item) => (
          <div className="editorial-row" key={item.articleId}>
            <div>
              <Link className="inline-link" to={"/help/" + item.articleId}>
                {item.title}
              </Link>
              <p>{item.summary}</p>
              <small>
                {label(item.category)} ·{" "}
                {item.readAt
                  ? "Marked read " + date(item.readAt)
                  : "Not marked read"}
              </small>
            </div>
            <div className="editorial-actions">
              <button
                className="button outline"
                disabled={l.busy}
                onClick={() =>
                  l.change(
                    item.articleId,
                    item.bookmarked ? "unbookmark" : "bookmark",
                  )
                }
              >
                {item.bookmarked ? "Remove bookmark" : "Bookmark article"}
              </button>
              <button
                className="button outline"
                disabled={l.busy}
                onClick={() =>
                  l.change(
                    item.articleId,
                    item.readAt ? "clear_history" : "mark_read",
                  )
                }
              >
                {item.readAt ? "Clear reading history" : "Mark article read"}
              </button>
            </div>
          </div>
        ))
      )}
    </section>
  );
}
export function ArticleLibraryActions({
  api,
  articleId,
}: {
  api: Api;
  articleId: Id;
}) {
  const l = useLibrary(api);
  const item = l.data?.items.find((a) => eq(a.articleId, articleId));
  return (
    <section
      className="editorial-extended article-library-actions"
      aria-label="Private article actions"
    >
      <h2>My library</h2>
      <p>
        Save this guide or mark it read deliberately. No automatic reading
        tracking.
      </p>
      <Feedback error={l.error} success={l.success} />
      {l.loading ? (
        <p role="status">Loading private library…</p>
      ) : l.loadError ? (
        <button className="button outline" onClick={l.reload}>
          Retry private library
        </button>
      ) : (
        <div className="editorial-actions">
          <button
            className="button outline"
            disabled={l.busy}
            aria-pressed={Boolean(item?.bookmarked)}
            onClick={() =>
              l.change(articleId, item?.bookmarked ? "unbookmark" : "bookmark")
            }
          >
            {item?.bookmarked ? "Remove bookmark" : "Bookmark article"}
          </button>
          <button
            className="button outline"
            disabled={l.busy}
            onClick={() =>
              l.change(articleId, item?.readAt ? "clear_history" : "mark_read")
            }
          >
            {item?.readAt ? "Clear reading history" : "Mark article read"}
          </button>
        </div>
      )}
    </section>
  );
}
export function ArticleScheduleTools({
  api,
  articles,
  onChanged,
}: {
  api: Api;
  articles: Article[];
  onChanged?: () => void;
}) {
  const list = useQuery<Schedule[]>(api, "/admin/article-schedules"),
    [selected, setSelected] = useState(""),
    [when, setWhen] = useState(""),
    [confirmedHash, setConfirmedHash] = useState<string | null>(null),
    [dueConfirmed, setDueConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const before = useRef(articles);
  useEffect(() => {
    if (before.current !== articles) {
      before.current = articles;
      void list.reload();
    }
  }, [articles, list.reload]);
  const drafts = articles.filter((a) => a.status === "DRAFT");
  const selectedDraft = drafts.find((a) => String(a.id) === selected);
  const viewedHash =
    selectedDraft &&
    typeof selectedDraft.summary === "string" &&
    typeof selectedDraft.body === "string" &&
    typeof selectedDraft.category === "string" &&
    /^[a-f0-9]{64}$/.test(selectedDraft.contentHash || "")
      ? selectedDraft.contentHash!
      : null;
  const confirmed = Boolean(viewedHash && confirmedHash === viewedHash);
  useEffect(() => {
    setConfirmedHash(null);
  }, [selected, viewedHash]);
  async function run(action: "schedule" | "cancel" | "publish", id?: Id) {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      if (action === "schedule") {
        const timestamp = new Date(when);
        if (
          !selected ||
          !confirmed ||
          !confirmedHash ||
          confirmedHash !== viewedHash ||
          !Number.isFinite(timestamp.getTime()) ||
          timestamp.getTime() <= Date.now() ||
          timestamp.getTime() > Date.now() + 30 * 86400000
        ) {
          setError(
            "Select a draft, confirm platform-only content and choose a future time within 30 days.",
          );
          return;
        }
        await api(
          "/admin/article-schedules/" + encodeURIComponent(selected),
          "POST",
          {
            scheduledAt: timestamp.toISOString(),
            confirmedPlatformOnly: true,
            expectedContentHash: confirmedHash,
          },
        );
        setSuccess("Publication schedule saved.");
        setSelected("");
        setWhen("");
        setConfirmedHash(null);
      } else if (action === "cancel") {
        await api(
          "/admin/article-schedules/" +
            encodeURIComponent(String(id)) +
            "/cancel",
          "PATCH",
          {},
        );
        setSuccess("Publication schedule cancelled.");
      } else {
        if (!dueConfirmed) return;
        const result = await api<{
          publishedCount: number;
          cancelledCount: number;
        }>("/admin/article-schedules/publish-due", "POST", {
          confirmedPlatformOnly: true,
        });
        setSuccess(
          "Local publication check: " +
            result.publishedCount +
            " published, " +
            result.cancelledCount +
            " cancelled.",
        );
        setDueConfirmed(false);
      }
      await list.reload();
      onChanged?.();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel editorial-extended">
      <h2>Platform-help publication schedules</h2>
      <p>
        Schedule reviewed demo platform instructions only, not health advice.
        The optional local runner is disabled by default; use the explicit
        manual due check. Editing, archiving or manually publishing a draft
        invalidates its schedule.
      </p>
      <Feedback error={error} success={success} />
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void run("schedule");
        }}
      >
        <label>
          Draft to schedule
          <select
            aria-label="Draft to schedule"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setConfirmedHash(null);
            }}
            required
          >
            <option value="">Choose draft</option>
            {drafts.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.title}
              </option>
            ))}
          </select>
        </label>
        {selectedDraft && (
          <article
            className="editorial-review-card"
            aria-label="Exact draft preview"
          >
            <h3>{selectedDraft.title}</h3>
            <p>{selectedDraft.summary}</p>
            <small>
              Category:{" "}
              {selectedDraft.category
                ? label(selectedDraft.category)
                : "Unavailable"}
            </small>
            <StructuredArticleBody body={selectedDraft.body} />
            {!viewedHash && (
              <p role="alert">
                The exact current draft content could not be verified;
                scheduling is locked.
              </p>
            )}
          </article>
        )}
        <label>
          Publication time (local)
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            required
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={!viewedHash || busy}
            onChange={(e) =>
              setConfirmedHash(e.target.checked ? viewedHash : null)
            }
          />{" "}
          I reviewed this platform-only guide and confirm it contains no
          clinical claims.
        </label>
        <button
          className="button primary"
          disabled={busy || !selected || !confirmed}
        >
          Schedule platform article
        </button>
      </form>
      <h3>Publication schedule history</h3>
      <LoadState
        loading={list.loading}
        error={list.error}
        retry={list.reload}
      />
      {!list.loading && !list.error && (list.data || []).length === 0 && (
        <p>No scheduled articles.</p>
      )}
      {(list.data || []).map((row) => (
        <div
          className="editorial-row"
          key={row.articleId}
          data-testid={"article-schedule-" + row.articleId}
        >
          <div>
            <strong>{row.title}</strong>
            <p>
              {date(row.scheduledAt)} · {label(row.status)}
            </p>
            <small>Approved: {date(row.approvedAt)}</small>
          </div>
          {row.status === "SCHEDULED" && (
            <button
              className="button outline"
              disabled={busy}
              onClick={() => run("cancel", row.articleId)}
            >
              Cancel publication schedule
            </button>
          )}
        </div>
      ))}
      <div className="editorial-manual">
        <label className="check-row">
          <input
            type="checkbox"
            checked={dueConfirmed}
            onChange={(e) => setDueConfirmed(e.target.checked)}
          />{" "}
          I confirm only reviewed platform-help drafts may be published.
        </label>
        <button
          className="button outline"
          disabled={busy || !dueConfirmed}
          onClick={() => run("publish")}
        >
          Publish due platform articles
        </button>
      </div>
    </section>
  );
}
export function ReviewEditTools({
  api,
  review,
  onChanged,
}: {
  api: Api;
  review: Review;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false),
    [rating, setRating] = useState(review.rating),
    [comment, setComment] = useState(review.comment),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  useEffect(() => {
    setOpen(false);
    setRating(review.rating);
    setComment(review.comment);
    setError("");
  }, [review.revision, review.id]);
  if (review.status === "WITHDRAWN") return null;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!review.revision) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/review-tools/" + encodeURIComponent(String(review.id)) + "/edit",
        "PATCH",
        { revision: review.revision, rating, comment },
      );
      setOpen(false);
      setSuccess("Edited feedback is pending independent moderation.");
      onChanged?.();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="editorial-review-actions">
      <Feedback error={error} success={success} />
      {open ? (
        <form className="form" onSubmit={submit}>
          <label>
            Edited rating
            <select
              aria-label="Edited rating"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Edited workflow feedback
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required
              maxLength={500}
            />
          </label>
          <p>
            Keep feedback synthetic and platform-only; any edit returns it to
            pending moderation. No identifiers, clinical claims or actual
            testimonials.
          </p>
          <div className="editorial-actions">
            <button className="button primary" disabled={busy}>
              Submit edited feedback
            </button>
            <button
              className="button outline"
              type="button"
              onClick={() => setOpen(false)}
            >
              Cancel edit
            </button>
          </div>
        </form>
      ) : (
        <button
          className="button outline"
          disabled={!review.revision}
          onClick={() => setOpen(true)}
        >
          Edit my feedback
        </button>
      )}
    </div>
  );
}
export function PublicReviewTools({
  api,
  review,
  reportEnabled,
  onChanged,
}: {
  api: Api;
  review: Review;
  reportEnabled: boolean;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  useEffect(() => {
    setOpen(false);
    setReason("");
    setError("");
    setSuccess("");
  }, [review.id, review.revision]);
  async function report(e: FormEvent) {
    e.preventDefault();
    if (!reportEnabled || !review.revision || !reason) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/review-tools/" + encodeURIComponent(String(review.id)) + "/report",
        "POST",
        { revision: review.revision, reason },
      );
      setSuccess("Report submitted for independent moderation.");
      setOpen(false);
      onChanged?.();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="editorial-review-actions">
      {review.providerReply && (
        <aside className="editorial-reply">
          <strong>Moderated demo provider response</strong>
          <p>{review.providerReply}</p>
          <small>
            Platform-workflow discussion only; not a clinical response.
          </small>
        </aside>
      )}
      {reportEnabled && review.revision && (
        <>
          <Feedback error={error} success={success} />
          {!success &&
            (open ? (
              <form className="form" onSubmit={report}>
                <label>
                  Report reason
                  <select
                    aria-label="Report reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                  >
                    <option value="">Choose reason</option>
                    <option value="private_identifiers">
                      Private identifiers
                    </option>
                    <option value="clinical_claim">Clinical claim</option>
                    <option value="abuse">Abuse</option>
                    <option value="other">Other concern</option>
                  </select>
                </label>
                <p>
                  No free-text report or additional private details are
                  collected. Report another user's synthetic published feedback
                  only.
                </p>
                <div className="editorial-actions">
                  <button className="button primary" disabled={busy || !reason}>
                    Submit feedback report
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
              <button className="button outline" onClick={() => setOpen(true)}>
                Report feedback
              </button>
            ))}
        </>
      )}
    </div>
  );
}
export function ProviderReviewTools({ api }: { api: Api }) {
  const list = useQuery<ProviderReview[]>(api, "/review-tools/provider"),
    [editing, setEditing] = useState<Id | null>(null),
    [reply, setReply] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function submit(e: FormEvent, row: ProviderReview) {
    e.preventDefault();
    if (!confirmed || !reply.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api("/review-tools/" + row.reviewId + "/reply", "POST", {
        revision: row.revision,
        expectedReplyVersion: row.replyVersion,
        replyText: reply,
        confirmedPlatformOnly: true,
      });
      setSuccess("Response submitted for independent moderation.");
      setEditing(null);
      await list.reload();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel editorial-extended">
      <h1>Demo provider feedback responses</h1>
      <p>
        Respond to published synthetic platform feedback only. Patient
        identifiers are not included. No medical advice, clinical claims or
        personal data; replies require independent moderation.
      </p>
      <Feedback error={error} success={success} />
      <LoadState
        loading={list.loading}
        error={list.error}
        retry={list.reload}
      />
      {!list.loading && !list.error && (list.data || []).length === 0 && (
        <p>No published synthetic feedback.</p>
      )}
      {(list.data || []).map((row) => (
        <article
          className="editorial-review-card"
          key={row.reviewId}
          data-testid={"provider-feedback-" + row.reviewId}
        >
          <strong>
            Rating {row.rating}/5 · Revision {row.revision}
          </strong>
          <p>{row.comment}</p>
          {row.replyText && (
            <div className="editorial-reply">
              <span className="badge">
                {row.replyStatus ? label(row.replyStatus) : "No status"}
              </span>
              <p>{row.replyText}</p>
            </div>
          )}
          {editing !== null && eq(editing, row.reviewId) ? (
            <form className="form" onSubmit={(e) => submit(e, row)}>
              <label>
                Platform-only response
                <textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  maxLength={500}
                  required
                />
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />{" "}
                I confirm this reply contains only platform-workflow feedback.
              </label>
              <div className="editorial-actions">
                <button
                  className="button primary"
                  disabled={busy || !confirmed || !reply.trim()}
                >
                  Submit response for moderation
                </button>
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setEditing(null)}
                >
                  Cancel response
                </button>
              </div>
            </form>
          ) : (
            <button
              className="button outline"
              onClick={() => {
                setEditing(row.reviewId);
                setReply(row.replyText || "");
                setConfirmed(false);
              }}
            >
              {row.replyText ? "Edit my response" : "Write platform response"}
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
export function AdminReviewModerationTools({
  api,
  onChanged,
}: {
  api: Api;
  onChanged?: () => void;
}) {
  const reports = useQuery<Report[]>(api, "/review-tools/admin/reports"),
    replies = useQuery<Reply[]>(api, "/review-tools/admin/replies"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  async function report(row: Report, action: "dismiss" | "hide") {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/review-tools/admin/reports/" + row.id, "PATCH", { action });
      setSuccess(
        action === "hide" ? "Reported revision hidden." : "Report dismissed.",
      );
      await reports.reload();
      await replies.reload();
      onChanged?.();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  async function reply(row: Reply, status: "PUBLISHED" | "REJECTED") {
    if (!confirmed[String(row.reviewId)]) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/review-tools/admin/replies/" + row.reviewId, "PATCH", {
        revision: row.revision,
        replyVersion: row.replyVersion,
        status,
        confirmedPlatformOnly: true,
      });
      setSuccess("Response moderation decision saved.");
      setConfirmed({});
      await replies.reload();
      onChanged?.();
    } catch (e) {
      setError(text(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="editorial-extended">
      <section className="panel">
        <h2>Feedback reports</h2>
        <p>
          Review reports independently. Hiding a current published revision
          removes it from public view; no clinical claims or private identifiers
          are permitted.
        </p>
        <Feedback error={error} success={success} />
        <LoadState
          loading={reports.loading}
          error={reports.error}
          retry={reports.reload}
        />
        {!reports.loading &&
          !reports.error &&
          (reports.data || []).length === 0 && <p>No reports recorded.</p>}
        {(reports.data || []).map((row) => (
          <article
            className="editorial-row"
            data-testid={"feedback-report-" + row.id}
            key={row.id}
          >
            <div>
              <strong>{label(row.reason)}</strong>
              <p>
                Revision {row.revision} · {label(row.status)}
                {row.resolution ? " · " + label(row.resolution) : ""}
              </p>
              <small>
                Current revision {row.currentRevision} ·{" "}
                {label(row.reviewStatus)}
              </small>
            </div>
            {row.status === "OPEN" && (
              <div className="editorial-actions">
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => report(row, "dismiss")}
                >
                  Dismiss report
                </button>
                {row.currentRevision === row.revision &&
                  row.reviewStatus === "PUBLISHED" && (
                    <button
                      className="button danger"
                      disabled={busy}
                      onClick={() => report(row, "hide")}
                    >
                      Hide reported feedback
                    </button>
                  )}
              </div>
            )}
          </article>
        ))}
      </section>
      <section className="panel">
        <h2>Provider response moderation</h2>
        <p>
          Reject responses containing identifiers, symptoms, medical claims,
          actual testimonials or provider advice. Publish only verified
          platform-workflow wording after independent review.
        </p>
        <LoadState
          loading={replies.loading}
          error={replies.error}
          retry={replies.reload}
        />
        {!replies.loading &&
          !replies.error &&
          (replies.data || []).length === 0 && (
            <p>No responses awaiting review.</p>
          )}
        {(replies.data || []).map((row) => (
          <article
            className="editorial-review-card"
            data-testid={"response-review-" + row.reviewId}
            key={row.reviewId + ":" + row.replyVersion}
          >
            <strong>
              Response revision {row.revision} · Version {row.replyVersion}
            </strong>
            <p>{row.replyText}</p>
            <span className="badge">
              {label(row.status)} · Review {label(row.reviewStatus)}
            </span>
            {row.status === "PENDING" && row.reviewStatus === "PUBLISHED" && (
              <>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(confirmed[String(row.reviewId)])}
                    onChange={(e) =>
                      setConfirmed((prev) => ({
                        ...prev,
                        [String(row.reviewId)]: e.target.checked,
                      }))
                    }
                  />{" "}
                  I independently reviewed this platform-only response.
                </label>
                <div className="editorial-actions">
                  <button
                    className="button primary"
                    disabled={busy || !confirmed[String(row.reviewId)]}
                    onClick={() => reply(row, "PUBLISHED")}
                  >
                    Publish provider response
                  </button>
                  <button
                    className="button outline"
                    disabled={busy || !confirmed[String(row.reviewId)]}
                    onClick={() => reply(row, "REJECTED")}
                  >
                    Reject provider response
                  </button>
                </div>
              </>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
