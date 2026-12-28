import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./workflow-extended-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Priority = "LOW" | "NORMAL" | "HIGH";
type Escalation = "workflow_blocker" | "account_access" | "policy_question";
type Assignment = "UNASSIGNED" | "MINE" | "OTHER" | "ASSIGNED";
export type SupportWorkflowRow = {
  ticketId: number | string;
  status: string;
  priority: Priority;
  assignment: Assignment;
  escalation: Escalation | null;
  updatedAt: string | null;
};
type AdminTicket = SupportWorkflowRow & { assignedWorkerId: number | null };
type Worker = { id: number; displayName: string };
type Receipt = {
  datasetId: string;
  rowCount: number;
  mappedCount: number;
  createdAt: string;
  entities: Array<{ entityType: string; count: number }>;
};
const countLabels = {
  users: "Synthetic accounts",
  patients: "Synthetic patients",
  doctors: "Synthetic providers",
  organizations: "Synthetic organizations",
  appointments: "Synthetic appointments",
  supportTickets: "Synthetic support tickets",
  sharedTickets: "Consented shared tickets",
  assignedTickets: "Assigned shared tickets",
  escalatedTickets: "Escalated shared tickets",
} as const;
type OperationsSummary = {
  counts: Record<keyof typeof countLabels, number>;
  receipts: Receipt[];
};
type AdminSupportData = { tickets: AdminTicket[]; workers: Worker[] };
const priorityLabels: Record<Priority, string> = {
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
};
const escalationLabels: Record<Escalation, string> = {
  workflow_blocker: "Workflow blocker",
  account_access: "Account access",
  policy_question: "Policy question",
};
const statusLabel = (value: string) =>
  value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (x) => x.toUpperCase());
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Unable to complete this request.";
const localTime = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
};
function useResource<T>(api: Api, path: string | null, refreshKey?: unknown) {
  const sequence = useRef(0);
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ path, data: null, loading: Boolean(path), error: "" });
  const reload = useCallback(async () => {
    const run = ++sequence.current;
    setState({ path, data: null, loading: Boolean(path), error: "" });
    if (!path) return;
    try {
      const data = await api<T>(path);
      if (run === sequence.current)
        setState({ path, data, loading: false, error: "" });
    } catch (error) {
      if (run === sequence.current)
        setState({
          path,
          data: null,
          loading: false,
          error: errorMessage(error),
        });
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      sequence.current++;
    };
  }, [reload, refreshKey]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, loading: Boolean(path), error: "" }),
    reload,
  };
}
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
      {error && (
        <p className="workflow-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="workflow-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="workflow-empty" role="status">
      {children}
    </p>
  );
}
function assignmentText(row: SupportWorkflowRow, owner: boolean) {
  if (row.assignment === "UNASSIGNED") return "Unassigned";
  if (owner) return "Assigned to demo support";
  if (row.assignment === "MINE") return "Assigned to you";
  if (row.assignment === "OTHER") return "Assigned to another worker";
  return "Assigned";
}
function WorkflowDetails({
  row,
  owner = false,
}: {
  row: SupportWorkflowRow;
  owner?: boolean;
}) {
  return (
    <div className="workflow-meta">
      <span className="badge">{assignmentText(row, owner)}</span>
      <span className="badge">Priority: {priorityLabels[row.priority]}</span>
      <span className="badge">
        {row.escalation
          ? "Escalation: " + escalationLabels[row.escalation]
          : "No escalation"}
      </span>
      {row.updatedAt && (
        <small>Metadata updated {localTime(row.updatedAt)}</small>
      )}
    </div>
  );
}
export function useSupportWorkflowQueue(
  api: Api,
  enabled: boolean,
  refreshKey?: unknown,
) {
  return useResource<SupportWorkflowRow[]>(
    api,
    enabled ? "/support-workflow/queue" : null,
    refreshKey,
  );
}
export function SupportOwnerDetails({
  api,
  ticketId,
  enabled,
}: {
  api: Api;
  ticketId: number | string;
  enabled: boolean;
}) {
  const list = useResource<SupportWorkflowRow>(
    api,
    enabled
      ? "/support-workflow/" + encodeURIComponent(String(ticketId))
      : null,
  );
  if (!enabled) return null;
  return (
    <div
      className="workflow-extended workflow-owner"
      role="group"
      aria-label="Shared ticket workflow details"
    >
      {list.loading && <Loading>Loading shared workflow details…</Loading>}
      {list.error && (
        <>
          <Feedback error={list.error} />
          <button
            type="button"
            className="button outline"
            onClick={() => void list.reload()}
          >
            Retry shared ticket details
          </button>
        </>
      )}
      {list.data && (
        <>
          <WorkflowDetails row={list.data} owner />
          <small>
            Read-only support metadata. Assignment identifies only the demo
            support team, not a person's identity.
          </small>
        </>
      )}
    </div>
  );
}
type Action =
  | { action: "claim" | "release" | "clear_escalation" }
  | { action: "set_priority"; priority: Priority }
  | { action: "escalate"; escalation: Escalation };
export function SupportWorkflowControls({
  api,
  row,
  onChanged,
}: {
  api: Api;
  row: SupportWorkflowRow;
  onChanged: () => void | Promise<void>;
}) {
  const [priority, setPriority] = useState(row.priority);
  const [escalation, setEscalation] = useState<Escalation>(
    row.escalation || "workflow_blocker",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [current, setCurrent] = useState(row);
  const [confirmRelease, setConfirmRelease] = useState(false);
  useEffect(() => {
    setCurrent(row);
    setPriority(row.priority);
    setEscalation(row.escalation || "workflow_blocker");
    setConfirmRelease(false);
  }, [row]);
  const closed = current.status === "RESOLVED";
  const mine = current.assignment === "MINE";
  async function update(body: Action, message: string) {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const result = await api<SupportWorkflowRow>(
        "/support-workflow/" + encodeURIComponent(String(current.ticketId)),
        "PATCH",
        body,
      );
      setCurrent(result);
      setPriority(result.priority);
      setEscalation(result.escalation || "workflow_blocker");
      setConfirmRelease(false);
      setSuccess(message);
      try {
        await onChanged();
      } catch {
        setError("Saved, but the queue could not refresh.");
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="workflow-extended workflow-control"
      role="group"
      aria-label={"Support workflow for ticket " + current.ticketId}
    >
      <WorkflowDetails row={current} />
      <Feedback error={error} success={success} />
      {current.assignment === "UNASSIGNED" && !closed && (
        <div className="row-actions">
          <button
            className="button primary"
            type="button"
            disabled={busy}
            onClick={() => void update({ action: "claim" }, "Ticket claimed.")}
          >
            Claim ticket
          </button>
        </div>
      )}
      {mine && !closed && (
        <>
          <div className="workflow-form-row">
            <label>
              Support priority
              <select
                aria-label="Support priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                disabled={busy}
              >
                {Object.entries(priorityLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button outline"
              type="button"
              disabled={busy || priority === current.priority}
              onClick={() =>
                void update(
                  { action: "set_priority", priority },
                  "Support priority saved.",
                )
              }
            >
              Save priority
            </button>
          </div>
          <div className="workflow-form-row">
            <label>
              Escalation reason
              <select
                aria-label="Escalation reason"
                value={escalation}
                onChange={(e) => setEscalation(e.target.value as Escalation)}
                disabled={busy}
              >
                {Object.entries(escalationLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button outline"
              type="button"
              disabled={busy || current.escalation === escalation}
              onClick={() =>
                void update(
                  { action: "escalate", escalation },
                  "Administrative escalation saved.",
                )
              }
            >
              Escalate ticket
            </button>
            {current.escalation !== null && (
              <button
                className="button outline"
                type="button"
                disabled={busy}
                onClick={() =>
                  void update(
                    { action: "clear_escalation" },
                    "Administrative escalation cleared.",
                  )
                }
              >
                Clear escalation
              </button>
            )}
          </div>
          <small>
            Priority and escalation are for platform/account workflow only, not
            medical triage or emergency support.
          </small>
        </>
      )}
      {mine &&
        (confirmRelease ? (
          <div className="workflow-release">
            <p>Release this ticket to the consenting support queue?</p>
            <div className="row-actions">
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() => setConfirmRelease(false)}
              >
                Keep assignment
              </button>
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() =>
                  void update({ action: "release" }, "Ticket released.")
                }
              >
                Confirm release
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="button outline workflow-fit"
            disabled={busy}
            onClick={() => setConfirmRelease(true)}
          >
            Release ticket
          </button>
        ))}
      {!mine && current.assignment !== "UNASSIGNED" && (
        <small>
          Only the assigned worker may update this workflow or open its
          conversation.
        </small>
      )}
    </div>
  );
}
function CountCards({ data }: { data: OperationsSummary }) {
  return (
    <div
      className="workflow-counts"
      role="group"
      aria-label="Synthetic workflow counts"
    >
      {(Object.keys(countLabels) as (keyof typeof countLabels)[]).map((key) => (
        <div className="workflow-count" key={key}>
          <strong>{data.counts[key]}</strong>
          <span>{countLabels[key]}</span>
        </div>
      ))}
    </div>
  );
}
function Receipts({ data }: { data: OperationsSummary }) {
  return (
    <div className="workflow-receipts">
      <h3>Dataset import receipts</h3>
      <p>
        Redacted metadata for actual recorded synthetic dataset imports. No
        patient or source row details.
      </p>
      {data.receipts.length === 0 ? (
        <p className="workflow-empty">
          No synthetic dataset import receipts recorded.
        </p>
      ) : (
        <div className="workflow-list">
          {data.receipts.map((receipt) => (
            <article
              key={receipt.datasetId}
              className="workflow-record"
              aria-label={"Dataset import " + receipt.datasetId}
            >
              <strong>Dataset {receipt.datasetId}</strong>
              <small>
                Imported {localTime(receipt.createdAt) || "Date unavailable"}
              </small>
              <div className="workflow-counts">
                <div className="workflow-count">
                  <strong>{receipt.rowCount}</strong>
                  <span>Rows recorded</span>
                </div>
                <div className="workflow-count">
                  <strong>{receipt.mappedCount}</strong>
                  <span>Mapped rows</span>
                </div>
              </div>
              {receipt.entities.length ? (
                <ul
                  className="workflow-entities"
                  aria-label="Mapped entity counts"
                >
                  {receipt.entities.map((entity) => (
                    <li key={entity.entityType}>
                      <span>{statusLabel(entity.entityType)}</span>
                      <strong>{entity.count}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <small>No entity counts recorded.</small>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
function AdminAssignment({
  api,
  row,
  workers,
  onChanged,
}: {
  api: Api;
  row: AdminTicket;
  workers: Worker[];
  onChanged: () => void | Promise<void>;
}) {
  const [selection, setSelection] = useState(
    row.assignedWorkerId === null ? "" : String(row.assignedWorkerId),
  );
  const [current, setCurrent] = useState(row);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setCurrent(row);
    setSelection(
      row.assignedWorkerId === null ? "" : String(row.assignedWorkerId),
    );
  }, [row]);
  const assigned = workers.find(
    (w) => Number(w.id) === Number(current.assignedWorkerId),
  );
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const workerId = selection ? Number(selection) : null;
      if (workerId !== null && !workers.some((w) => w.id === workerId))
        throw Error("Choose an available synthetic support worker.");
      const result = await api<AdminTicket>(
        "/admin/operations/support/" +
          encodeURIComponent(String(current.ticketId)) +
          "/assignment",
        "PATCH",
        { workerId },
      );
      setCurrent(result);
      setSelection(
        result.assignedWorkerId === null ? "" : String(result.assignedWorkerId),
      );
      setSuccess(
        workerId === null
          ? "Demo ticket assignment released."
          : "Demo ticket assignment saved.",
      );
      try {
        await onChanged();
      } catch {
        setError("Saved, but the assignment queue could not refresh.");
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article
      className="workflow-record"
      aria-label={"Admin assignment ticket " + current.ticketId}
    >
      <div className="workflow-heading">
        <strong>Shared ticket #{current.ticketId}</strong>
        <span className="badge">{statusLabel(current.status)}</span>
      </div>
      <WorkflowDetails row={current} owner />
      <p>
        Assigned worker:{" "}
        {current.assignedWorkerId === null
          ? "Unassigned"
          : assigned?.displayName || "Assigned synthetic support worker"}
      </p>
      <Feedback error={error} success={success} />
      <form
        className="workflow-form-row"
        aria-label={"Manage assignment for ticket " + current.ticketId}
        onSubmit={save}
      >
        <label>
          Assign to synthetic worker
          <select
            aria-label="Assign to synthetic worker"
            value={selection}
            onChange={(e) => setSelection(e.target.value)}
            disabled={busy}
          >
            <option value="">Unassigned (release)</option>
            {current.assignedWorkerId !== null && !assigned && (
              <option disabled value={String(current.assignedWorkerId)}>
                Current assignment unavailable
              </option>
            )}
            {workers.map((worker) => (
              <option
                value={String(worker.id)}
                key={worker.id}
                disabled={
                  current.status === "RESOLVED" &&
                  Number(worker.id) !== current.assignedWorkerId
                }
              >
                {worker.displayName} (#{worker.id})
              </option>
            ))}
          </select>
        </label>
        <button
          className="button outline"
          disabled={
            busy ||
            selection ===
              (current.assignedWorkerId === null
                ? ""
                : String(current.assignedWorkerId))
          }
        >
          Save assignment
        </button>
      </form>
    </article>
  );
}
function AdminSupportQueue({
  api,
  onChanged,
}: {
  api: Api;
  onChanged: () => void | Promise<void>;
}) {
  const list = useResource<AdminSupportData>(api, "/admin/operations/support");
  const [ticketFilter, setTicketFilter] = useState("");
  const [assignmentFilter, setAssignmentFilter] = useState<
    "" | "assigned" | "unassigned"
  >("");
  const [page, setPage] = useState(0);
  const visible =
    list.data?.tickets.filter(
      (ticket) =>
        (!ticketFilter.trim() ||
          String(ticket.ticketId).includes(ticketFilter.trim())) &&
        (assignmentFilter === "" ||
          (assignmentFilter === "assigned"
            ? ticket.assignedWorkerId !== null
            : ticket.assignedWorkerId === null)),
    ) || [];
  const pages = Math.ceil(visible.length / 20);
  const currentPage = Math.min(page, Math.max(0, pages - 1));
  return (
    <section
      className="panel workflow-panel"
      aria-labelledby="admin-support-workflow-title"
    >
      <div className="workflow-heading">
        <div>
          <span className="kicker">Consented synthetic inquiries</span>
          <h2 id="admin-support-workflow-title">
            Support assignment administration
          </h2>
        </div>
        <button
          type="button"
          className="button outline"
          disabled={list.loading}
          onClick={() => void list.reload()}
        >
          Refresh assignment queue
        </button>
      </div>
      <p>
        Assign or release operational ownership of explicitly shared demo
        tickets. Only ticket references, administrative metadata and synthetic
        support worker names are shown. No conversation or owner details are
        available here.
      </p>
      <Feedback error={list.error} />
      {list.loading && <Loading>Loading support assignment queue…</Loading>}
      {!list.loading && list.error && (
        <button
          className="button outline workflow-fit"
          type="button"
          onClick={() => void list.reload()}
        >
          Retry assignment queue
        </button>
      )}
      {list.data && (
        <>
          <div className="workflow-form-row">
            <label>
              Filter ticket reference
              <input
                aria-label="Filter ticket reference"
                type="search"
                inputMode="numeric"
                value={ticketFilter}
                onChange={(e) => {
                  setTicketFilter(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label>
              Assignment filter
              <select
                value={assignmentFilter}
                onChange={(e) => {
                  setAssignmentFilter(
                    e.target.value as typeof assignmentFilter,
                  );
                  setPage(0);
                }}
              >
                <option value="">All assignments</option>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </label>
          </div>
          {visible.length ? (
            <div className="workflow-list">
              {visible
                .slice(currentPage * 20, currentPage * 20 + 20)
                .map((row) => (
                  <AdminAssignment
                    api={api}
                    row={row}
                    key={row.ticketId}
                    workers={list.data!.workers}
                    onChanged={async () => {
                      await list.reload();
                      await onChanged();
                    }}
                  />
                ))}
            </div>
          ) : (
            <p className="workflow-empty">
              No shared synthetic tickets match these filters.
            </p>
          )}
          {pages > 1 && (
            <div className="workflow-heading">
              <small>
                Page {currentPage + 1} of {pages}
              </small>
              <div className="row-actions">
                <button
                  className="button outline"
                  disabled={currentPage === 0}
                  type="button"
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </button>
                <button
                  className="button outline"
                  disabled={currentPage + 1 >= pages}
                  type="button"
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function AdminOperationsTools({ api }: { api: Api }) {
  const summary = useResource<OperationsSummary>(
    api,
    "/admin/operations/summary",
  );
  return (
    <div className="workflow-extended workflow-admin">
      <section
        className="panel workflow-panel"
        aria-labelledby="admin-operation-title"
      >
        <div className="workflow-heading">
          <div>
            <span className="kicker">Demo operations</span>
            <h2 id="admin-operation-title">Synthetic workflow overview</h2>
          </div>
          <button
            type="button"
            className="button outline"
            disabled={summary.loading}
            onClick={() => void summary.reload()}
          >
            Refresh operations summary
          </button>
        </div>
        <p>
          Actual current counts from synthetic records only. Not production
          statistics, clinical metrics or patient outcomes.
        </p>
        <Feedback error={summary.error} />
        {summary.loading && <Loading>Loading operations summary…</Loading>}
        {!summary.loading && summary.error && (
          <button
            className="button outline workflow-fit"
            type="button"
            onClick={() => void summary.reload()}
          >
            Retry operations summary
          </button>
        )}
        {summary.data && (
          <>
            <CountCards data={summary.data} />
            <Receipts data={summary.data} />
          </>
        )}
      </section>
      <AdminSupportQueue api={api} onChanged={summary.reload} />
    </div>
  );
}
