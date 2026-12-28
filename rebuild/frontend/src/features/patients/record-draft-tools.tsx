import React, { useCallback, useEffect, useRef, useState } from "react";
import "./record-draft-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Category =
  | "personal_note"
  | "appointment_planning"
  | "document_checklist"
  | "account_and_access"
  | "reflection";
const categories: Record<Category, string> = {
  personal_note: "Personal note",
  appointment_planning: "Appointment planning",
  document_checklist: "Document checklist",
  account_and_access: "Account and access",
  reflection: "Reflection",
};
type NoteFields = { title: string; content: string; category: Category };
type Note = NoteFields & {
  id: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
};
type Version = NoteFields & { revision: number; amendedAt: string };
type Page<T> = { items: T[]; page: number; limit: number; hasMore: boolean };
const initial: NoteFields = {
  title: "",
  content: "",
  category: "personal_note",
};
const local = (s: string) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Request could not be completed.";
function Feedback({ error, success }: { error: string; success: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="rd-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="rd-success">
          {success}
        </p>
      )}
    </>
  );
}
function NoteForm({
  value,
  setValue,
  confirmed,
  setConfirmed,
  busy,
  onSubmit,
  editing,
}: {
  value: NoteFields;
  setValue: (x: NoteFields) => void;
  confirmed: boolean;
  setConfirmed: (v: boolean) => void;
  busy: boolean;
  onSubmit: () => void;
  editing: boolean;
}) {
  return (
    <form
      className="rd-form"
      aria-label={editing ? "Amend fictional note" : "Create fictional note"}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmed) onSubmit();
      }}
    >
      <label>
        Fictional note title
        <input
          required
          maxLength={160}
          value={value.title}
          onChange={(e) => setValue({ ...value, title: e.target.value })}
          disabled={busy}
        />
      </label>
      <label>
        Fictional note category
        <select
          value={value.category}
          onChange={(e) =>
            setValue({ ...value, category: e.target.value as Category })
          }
          disabled={busy}
        >
          {Object.entries(categories).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Fictional note content
        <textarea
          required
          maxLength={10000}
          value={value.content}
          onChange={(e) => setValue({ ...value, content: e.target.value })}
          disabled={busy}
        />
      </label>
      <label className="rd-check">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
        />
        I confirm this note contains fictional information only, no real patient
        data.
      </label>
      <button
        className="button primary"
        disabled={
          busy || !confirmed || !value.title.trim() || !value.content.trim()
        }
      >
        {editing ? "Save note amendment" : "Create fictional note"}
      </button>
    </form>
  );
}
export function RecordVersionTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: number | string;
}) {
  const [filters, setFilters] = useState({
      category: "all",
      q: "",
      from: "",
      to: "",
    }),
    [applied, setApplied] = useState(filters),
    [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Note> | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [create, setCreate] = useState(initial),
    [confirmed, setConfirmed] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null),
    [draft, setDraft] = useState(initial),
    [editConfirmed, setEditConfirmed] = useState(false);
  const [historyId, setHistoryId] = useState<number | null>(null),
    [history, setHistory] = useState<Page<Version> | null>(null),
    [historyLoading, setHistoryLoading] = useState(false),
    [historyError, setHistoryError] = useState("");
  const request = useRef(0),
    historyRequest = useRef(0);
  const load = useCallback(async () => {
    const run = ++request.current;
    setLoading(true);
    setError("");
    setData(null);
    const query = new URLSearchParams({
      category: applied.category,
      page: String(page),
      limit: "20",
    });
    if (applied.q.trim()) query.set("q", applied.q.trim());
    if (applied.from && applied.to) {
      query.set("from", applied.from);
      query.set("to", applied.to);
    }
    try {
      const result = await api<Page<Note>>("/demo-record-tools?" + query);
      if (request.current === run) setData(result);
    } catch (e) {
      if (request.current === run) setError(errorText(e));
    } finally {
      if (request.current === run) setLoading(false);
    }
  }, [api, applied, page]);
  useEffect(() => {
    void load();
    return () => {
      request.current++;
      historyRequest.current++;
    };
  }, [load, refreshKey]);
  function apply(e: React.FormEvent) {
    e.preventDefault();
    const days =
      (Date.parse(filters.to) - Date.parse(filters.from)) / 86400000 + 1;
    if (
      Boolean(filters.from) !== Boolean(filters.to) ||
      (filters.from && (!Number.isFinite(days) || days < 1 || days > 366))
    ) {
      setError(
        "Choose both dates with an inclusive range of 1 to 366 days, or leave both empty.",
      );
      return;
    }
    setPage(1);
    setEditing(null);
    setHistoryId(null);
    setApplied({ ...filters });
  }
  async function loadHistory(id: number, p = 1) {
    const run = ++historyRequest.current;
    setHistoryId(id);
    setHistory(null);
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const result = await api<Page<Version>>(
        `/demo-record-tools/${id}/history?page=${p}&limit=20`,
      );
      if (historyRequest.current === run) setHistory(result);
    } catch (e) {
      if (historyRequest.current === run) setHistoryError(errorText(e));
    } finally {
      if (historyRequest.current === run) setHistoryLoading(false);
    }
  }
  async function save(isEdit: boolean) {
    if (busy || !(isEdit ? editConfirmed : confirmed)) return;
    setBusy(true);
    setError("");
    setSuccess("");
    const note = editing;
    try {
      const item = await api<Note>(
        isEdit ? `/demo-record-tools/${note!.id}` : "/demo-record-tools",
        isEdit ? "PATCH" : "POST",
        {
          ...(isEdit ? draft : create),
          confirmedDemo: true,
          ...(isEdit ? { expectedRevision: note!.revision } : {}),
        },
      );
      setEditing(null);
      setEditConfirmed(false);
      setConfirmed(false);
      if (!isEdit) setCreate(initial);
      setSuccess(
        isEdit
          ? "Fictional note amended with version history."
          : "Fictional note created.",
      );
      await load();
      if (historyId === item.id) await loadHistory(item.id);
    } catch (e) {
      setError(
        errorText(e) +
          " Refresh the timeline before retrying an amendment if the saved revision changed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel rd-panel" aria-labelledby="rd-notes">
      <div className="rd-heading">
        <div>
          <span className="kicker">Fictional personal notes only</span>
          <h2 id="rd-notes">Personal note timeline and versions</h2>
        </div>
        <button
          className="button outline"
          onClick={() => {
            setEditing(null);
            setEditConfirmed(false);
            void load();
          }}
          disabled={busy || loading}
        >
          Refresh note timeline
        </button>
      </div>
      <p>
        Organize synthetic personal notes by category or date. These are not
        verified clinical records, diagnoses or clinical advice. A currently
        consented provider can see the latest note; earlier revision history
        remains owner-only. Amendments preserve previous revisions. Do not
        include private or actual clinical information.
      </p>
      <Feedback error={error} success={success} />
      <NoteForm
        value={create}
        setValue={setCreate}
        confirmed={confirmed}
        setConfirmed={setConfirmed}
        busy={busy}
        editing={false}
        onSubmit={() => void save(false)}
      />
      <form
        className="rd-filter"
        aria-label="Filter fictional note timeline"
        onSubmit={apply}
      >
        <label>
          Note category filter
          <select
            value={filters.category}
            onChange={(e) =>
              setFilters({ ...filters, category: e.target.value })
            }
          >
            <option value="all">All categories</option>
            {Object.entries(categories).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Search note title or content
          <input
            maxLength={100}
            type="search"
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
        </label>
        <label>
          Created from (IST)
          <input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </label>
        <label>
          Created to (IST)
          <input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </label>
        <button className="button primary" disabled={busy || loading}>
          Apply note filters
        </button>
      </form>
      {loading ? (
        <p role="status">Loading note timeline…</p>
      ) : data?.items.length === 0 ? (
        <p>No fictional notes match this filter.</p>
      ) : (
        data?.items.map((n) => (
          <article
            key={n.id}
            className="rd-row"
            aria-label={"Fictional note " + n.id}
          >
            <div className="rd-heading">
              <div>
                <h3>{n.title}</h3>
                <small>
                  {categories[n.category]} · Revision {n.revision}
                </small>
              </div>
              <span className="badge">Personal note</span>
            </div>
            <p className="rd-body">{n.content}</p>
            <small>
              Created {local(n.createdAt)} · Updated {local(n.updatedAt)}
            </small>
            <div className="rd-actions">
              <button
                className="button outline"
                disabled={busy || n.revision >= 100}
                onClick={() => {
                  setEditing(n);
                  setDraft({
                    title: n.title,
                    content: n.content,
                    category: n.category,
                  });
                  setEditConfirmed(false);
                }}
              >
                Amend note
              </button>
              <button
                className="button outline"
                disabled={busy}
                onClick={() => {
                  if (historyId === n.id) {
                    historyRequest.current++;
                    setHistoryId(null);
                  } else void loadHistory(n.id);
                }}
              >
                {historyId === n.id
                  ? "Close note history"
                  : "View note history"}
              </button>
            </div>
            {editing?.id === n.id && (
              <>
                <p>
                  Amending revision {editing.revision}; concurrent changes
                  require refreshing first.
                </p>
                <NoteForm
                  value={draft}
                  setValue={setDraft}
                  confirmed={editConfirmed}
                  setConfirmed={setEditConfirmed}
                  busy={busy}
                  editing={true}
                  onSubmit={() => void save(true)}
                />
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  Cancel amendment
                </button>
              </>
            )}
            {historyId === n.id && (
              <div
                aria-label="Fictional note history"
                role="group"
                className="rd-history"
              >
                {historyLoading ? (
                  <p role="status">Loading note revisions…</p>
                ) : historyError ? (
                  <p role="alert">{historyError}</p>
                ) : (
                  history?.items.map((v) => (
                    <article key={v.revision}>
                      <h4>Revision {v.revision}</h4>
                      <strong>{v.title}</strong>
                      <small>
                        {categories[v.category]} · {local(v.amendedAt)}
                      </small>
                      <p className="rd-body">{v.content}</p>
                    </article>
                  ))
                )}
                {history && (
                  <div className="rd-actions">
                    <button
                      className="button outline"
                      disabled={historyLoading || history.page <= 1}
                      onClick={() => void loadHistory(n.id, history.page - 1)}
                    >
                      Previous revisions
                    </button>
                    <button
                      className="button outline"
                      disabled={historyLoading || !history.hasMore}
                      onClick={() => void loadHistory(n.id, history.page + 1)}
                    >
                      More revisions
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
        ))
      )}
      {data && (
        <div className="rd-actions">
          <button
            className="button outline"
            disabled={busy || loading || page <= 1}
            onClick={() => {
              setEditing(null);
              setHistoryId(null);
              setPage((p) => p - 1);
            }}
          >
            Previous notes
          </button>
          <span>Page {page}</span>
          <button
            className="button outline"
            disabled={busy || loading || !data.hasMore}
            onClick={() => {
              setEditing(null);
              setHistoryId(null);
              setPage((p) => p + 1);
            }}
          >
            More notes
          </button>
        </div>
      )}
    </section>
  );
}
type DraftKind = "consultation" | "prescription";
type DraftVersion = {
  revision: number;
  label: string;
  text: string;
  demoItem: string | null;
  createdAt: string;
};
type DraftHistory = {
  currentRevision: number;
  status: "DRAFT" | "SHARED";
  versions: DraftVersion[];
};
export function EducationalDraftHistoryTools({
  api,
  kind,
  appointmentId,
  draftId,
  writer,
  status,
  download,
  onChanged,
}: {
  api: Api;
  kind: DraftKind;
  appointmentId: number | string;
  draftId: number | string;
  writer: boolean;
  status: string;
  download: (path: string, format: "pdf") => Promise<void>;
  onChanged?: () => void | Promise<void>;
}) {
  const path = `/demo-draft-history/${kind}/${appointmentId}/${draftId}`;
  const [open, setOpen] = useState(false),
    [data, setData] = useState<DraftHistory | null>(null),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [draft, setDraft] = useState<{
      label: string;
      text: string;
      demoItem: string;
    }>({ label: "", text: "", demoItem: "" }),
    [editing, setEditing] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const run = ++seq.current;
    setLoading(true);
    setData(null);
    setError("");
    setEditing(false);
    try {
      const result = await api<DraftHistory>(path);
      if (run === seq.current) setData(result);
    } catch (e) {
      if (run === seq.current) setError(errorText(e));
    } finally {
      if (run === seq.current) setLoading(false);
    }
  }, [api, path]);
  useEffect(() => {
    if (open) void load();
    return () => {
      seq.current++;
    };
  }, [load, open, status]);
  const current = data?.versions.find(
    (v) => v.revision === data.currentRevision,
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!writer || data?.status !== "DRAFT" || !editing || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    const run = ++seq.current;
    try {
      await api(path, "PATCH", {
        expectedRevision: data.currentRevision,
        label: draft.label,
        text: draft.text,
        ...(kind === "prescription" ? { demoItem: draft.demoItem } : {}),
      });
      if (run === seq.current) {
        setSuccess("Educational draft amendment saved.");
        setEditing(false);
        await load();
        await onChanged?.();
      }
    } catch (e) {
      if (run === seq.current)
        setError(
          errorText(e) +
            " Refresh history before retrying if the revision changed.",
        );
    } finally {
      setBusy(false);
    }
  }
  async function exportPdf() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await download(path + "/statement.pdf", "pdf");
      setSuccess("Educational metadata statement download started.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="rd-panel"
      role="group"
      aria-label={`Educational draft history ${draftId}`}
    >
      <div className="rd-actions">
        <button
          className="button outline"
          disabled={busy}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Close draft history" : "View draft history"}
        </button>
      </div>
      {open && (
        <>
          <p>
            Fictional educational history only. Shared drafts are read-only;
            recipient sees only the final shared revision. Metadata statements
            are not medical documents, prescriptions, lab reports or actual
            orders.
          </p>
          <Feedback error={error} success={success} />
          {loading ? (
            <p role="status">Loading educational draft history…</p>
          ) : !data ? (
            <button className="button outline" onClick={() => void load()}>
              Retry draft history
            </button>
          ) : (
            <>
              <p>
                Current revision: {data.currentRevision} ·{" "}
                {data.status === "DRAFT" ? "Draft" : "Shared"}
              </p>
              <div
                className="rd-history"
                aria-label="Draft revisions"
                role="group"
              >
                {data.versions.map((v) => (
                  <article key={v.revision}>
                    <h4>Revision {v.revision}</h4>
                    <strong>{v.label}</strong>
                    {v.demoItem && <small>{v.demoItem}</small>}
                    <p className="rd-body">{v.text}</p>
                    <small>{local(v.createdAt)}</small>
                  </article>
                ))}
              </div>
              <div className="rd-actions">
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => void exportPdf()}
                >
                  Download educational statement PDF
                </button>
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => void load()}
                >
                  Refresh draft history
                </button>
                {writer && data.status === "DRAFT" && current && (
                  <button
                    className="button outline"
                    disabled={busy || editing}
                    onClick={() => {
                      setDraft({
                        label: current.label,
                        text: current.text,
                        demoItem: current.demoItem || "",
                      });
                      setEditing(true);
                    }}
                  >
                    Amend educational draft
                  </button>
                )}
              </div>
              {editing && (
                <form
                  className="rd-form"
                  aria-label="Amend educational draft"
                  onSubmit={save}
                >
                  <p>
                    Use fictional educational or workflow text only. Never
                    include actual treatment, dosage, clinical findings,
                    diagnosis or identity information.
                  </p>
                  <label>
                    Amended fictional label
                    <input
                      required
                      minLength={5}
                      maxLength={160}
                      pattern="[Dd][Ee][Mm][Oo]( .*)?"
                      value={draft.label}
                      onChange={(e) =>
                        setDraft({ ...draft, label: e.target.value })
                      }
                    />
                  </label>
                  {kind === "prescription" && (
                    <label>
                      Amended demo item
                      <input
                        required
                        minLength={5}
                        maxLength={160}
                        pattern="[Dd][Ee][Mm][Oo]( .*)?"
                        value={draft.demoItem}
                        onChange={(e) =>
                          setDraft({ ...draft, demoItem: e.target.value })
                        }
                      />
                    </label>
                  )}
                  <label>
                    Amended synthetic text
                    <textarea
                      required
                      maxLength={kind === "prescription" ? 1000 : 2000}
                      value={draft.text}
                      onChange={(e) =>
                        setDraft({ ...draft, text: e.target.value })
                      }
                    />
                  </label>
                  <div className="rd-actions">
                    <button className="button primary" disabled={busy}>
                      Save educational amendment
                    </button>
                    <button
                      type="button"
                      className="button outline"
                      disabled={busy}
                      onClick={() => setEditing(false)}
                    >
                      Cancel draft amendment
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
