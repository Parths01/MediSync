import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import "./operational-extended-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Id = string | number;
type Org = { id: Id; name: string };
type Batch = {
  id: Id;
  organizationId: Id;
  medicineId: Id;
  medicineName: string;
  batchLabel: string;
  quantity: number;
  expiryDate: string | null;
  updatedAt: string;
};
type Pharmacy = {
  organizations: Org[];
  catalog: { organizationId: Id; medicineId: Id; name: string }[];
  batches: Batch[];
};
type Movement = {
  action: string;
  quantity: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
};
type Sample = {
  requestId: Id;
  organizationId: Id;
  testName: string;
  requestedDate: string;
  stage:
    null | "REGISTERED" | "RECEIVED" | "PROCESSING" | "COMPLETED" | "CANCELLED";
  sampleReference: null | string;
  assignment: "UNASSIGNED" | "MINE" | "OTHER" | null;
  assignedTechnicianId: number | null;
};
type Hospital = {
  organizations: Org[];
  staff: {
    organizationId: Id;
    userId: Id;
    displayName: string;
    role: string;
  }[];
  shifts: {
    id: Id;
    organizationId: Id;
    staffId: Id;
    staffName: string;
    shiftDate: string;
    startTime: string;
    endTime: string;
    status: string;
  }[];
  equipment: {
    id: Id;
    organizationId: Id;
    label: string;
    category: string;
    status: string;
  }[];
  beds: {
    bedId: Id;
    organizationId: Id;
    wardName: string;
    bedLabel: string;
    maintenance: boolean;
    reserved: boolean;
    requestCount: number;
    releaseCount: number;
  }[];
};
const same = (a: Id, b: Id) => String(a) === String(b);
const human = (s: string) => s.toLowerCase().replaceAll("_", " ");
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Request unavailable.";
const prefix = "/operational-tools";
function useData<T>(api: Api, path: string, refreshKey?: string | number) {
  const seq = useRef(0),
    [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const next = await api<T>(path);
      if (n === seq.current) setData(next);
    } catch (e) {
      if (n === seq.current) {
        setData(null);
        setError(err(e));
      }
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
function useMutation(
  reload: () => Promise<void>,
  kind?: "pharmacy" | "laboratory",
) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await reload();
      if (kind)
        window.dispatchEvent(
          new CustomEvent("medisync:training-operations-changed", {
            detail: {
              kind,
              source: kind === "pharmacy" ? "inventory" : "sample",
            },
          }),
        );
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, run, message, error };
}
function Panel({
  title,
  intro,
  children,
  loading,
  error,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  loading: boolean;
  error: string;
}) {
  return (
    <section className="panel operational-panel">
      <div className="kicker">Educational practice only</div>
      <h2>{title}</h2>
      <p>{intro}</p>
      {loading && <p role="status">Loading training workspace…</p>}
      {error && <p role="alert">{error}</p>}
      {children}
    </section>
  );
}
function Feedback({ mutation }: { mutation: ReturnType<typeof useMutation> }) {
  return (
    <>
      {mutation.message && <p role="status">{mutation.message}</p>}
      {mutation.error && <p role="alert">{mutation.error}</p>}
    </>
  );
}
function OrgSelect({
  organizations,
  value,
  onChange,
  label = "Training organization",
}: {
  organizations: Org[];
  value: string;
  onChange: (s: string) => void;
  label?: string;
}) {
  return (
    <label>
      {label}
      <select
        required
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose an organization</option>
        {organizations.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function PharmacyInventoryTools({ api }: { api: Api }) {
  const q = useData<Pharmacy>(api, prefix + "/pharmacy"),
    m = useMutation(q.reload, "pharmacy");
  useEffect(() => {
    const onChange = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.kind === "pharmacy" && d?.source === "supply") void q.reload();
    };
    window.addEventListener("medisync:training-operations-changed", onChange);
    return () =>
      window.removeEventListener(
        "medisync:training-operations-changed",
        onChange,
      );
  }, [q.reload]);
  const [organizationId, setOrg] = useState(""),
    [medicineId, setMedicine] = useState(""),
    [batchLabel, setLabel] = useState(""),
    [quantity, setQuantity] = useState("0"),
    [expiryDate, setExpiry] = useState(""),
    [selected, setSelected] = useState<Batch | null>(null),
    [action, setAction] = useState<"ADD" | "REMOVE">("ADD"),
    [delta, setDelta] = useState("1"),
    [reason, setReason] = useState("training_count"),
    [history, setHistory] = useState<Movement[] | null>(null),
    [historyError, setHistoryError] = useState("");
  const selectedId = selected?.id;
  useEffect(() => {
    let active = true;
    setHistory(null);
    setHistoryError("");
    if (selectedId !== undefined)
      api<Movement[]>(prefix + "/pharmacy/batches/" + selectedId + "/movements")
        .then((x) => {
          if (active) setHistory(x);
        })
        .catch((e) => {
          if (active) setHistoryError(err(e));
        });
    return () => {
      active = false;
    };
  }, [api, selectedId, q.data]);
  function create(e: FormEvent) {
    e.preventDefault();
    void m.run(async () => {
      await api(prefix + "/pharmacy/batches", "POST", {
        organizationId,
        medicineId,
        batchLabel,
        quantity: Number(quantity),
        expiryDate: expiryDate || null,
      });
      setLabel("");
      setQuantity("0");
      setExpiry("");
    }, "Training batch recorded.");
  }
  const current = q.data?.batches.find(
    (b) => selected && same(b.id, selected.id),
  );
  return (
    <Panel
      title="Training inventory"
      intro="Fictional stock-count exercises only. No medicine dispensing, purchasing or real inventory management."
      loading={q.loading}
      error={q.error}
    >
      <Feedback mutation={m} />
      {q.data && (
        <>
          <form onSubmit={create} className="operational-form">
            <OrgSelect
              organizations={q.data.organizations}
              value={organizationId}
              onChange={(v) => {
                setOrg(v);
                setMedicine("");
              }}
            />
            <label>
              Training medicine
              <select
                aria-label="Training medicine"
                required
                value={medicineId}
                onChange={(e) => setMedicine(e.target.value)}
              >
                <option value="">Choose demo catalog item</option>
                {q.data.catalog
                  .filter((c) => same(c.organizationId, organizationId))
                  .map((c) => (
                    <option key={c.medicineId} value={c.medicineId}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Batch label
              <input
                required
                pattern={"DEMO-BATCH-[A-Z0-9][A-Z0-9\\-]{0,23}"}
                placeholder="DEMO-BATCH-001"
                value={batchLabel}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <label>
              Opening count
              <input
                type="number"
                required
                min={0}
                max={10000}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
            <label>
              Fictional expiry date
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </label>
            <button disabled={m.busy}>Record training batch</button>
          </form>
          <h3>Recorded batches</h3>
          {!q.data.batches.length && <p>No training batches yet.</p>}
          <div className="operational-list">
            {q.data.batches.map((b) => (
              <article key={b.id} data-testid={"training-batch-" + b.id}>
                <h4>{b.batchLabel}</h4>
                <p>
                  {b.medicineName} ·{" "}
                  {
                    q.data?.organizations.find((o) =>
                      same(o.id, b.organizationId),
                    )?.name
                  }
                </p>
                <p>
                  Count: {b.quantity} · Expiry: {b.expiryDate ?? "Not recorded"}
                </p>
                <button type="button" onClick={() => setSelected(b)}>
                  Stock &amp; history
                </button>
              </article>
            ))}
          </div>
          {current && (
            <section className="operational-detail">
              <h3>{current.batchLabel} stock movements</h3>
              <form
                className="operational-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void m.run(
                    () =>
                      api(
                        prefix + "/pharmacy/batches/" + current.id + "/stock",
                        "PATCH",
                        { action, quantity: Number(delta), reason },
                      ),
                    "Training count updated.",
                  );
                }}
              >
                <label>
                  Movement
                  <select
                    aria-label="Movement"
                    value={action}
                    onChange={(e) =>
                      setAction(e.target.value as "ADD" | "REMOVE")
                    }
                  >
                    <option value="ADD">Add count</option>
                    <option value="REMOVE">Remove count</option>
                  </select>
                </label>
                <label>
                  Movement quantity
                  <input
                    required
                    type="number"
                    min={1}
                    max={1000}
                    value={delta}
                    onChange={(e) => setDelta(e.target.value)}
                  />
                </label>
                <label>
                  Reason
                  <select
                    aria-label="Reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    <option value="training_count">Training count</option>
                    <option value="training_adjustment">
                      Training adjustment
                    </option>
                  </select>
                </label>
                <button disabled={m.busy}>Record stock movement</button>
              </form>
              {historyError && <p role="alert">{historyError}</p>}
              {history === null && !historyError && (
                <p role="status">Loading movements…</p>
              )}
              {history?.length === 0 && <p>No movements recorded.</p>}
              <ul>
                {history?.map((entry, i) => (
                  <li key={i}>
                    {human(entry.action)} {entry.quantity} · balance{" "}
                    {entry.balanceAfter} · {human(entry.reason)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Panel>
  );
}
export function LabSampleTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: string | number;
}) {
  const q = useData<{ requests: Sample[] }>(
      api,
      prefix + "/laboratory",
      refreshKey,
    ),
    m = useMutation(q.reload, "laboratory");
  useEffect(() => {
    const onChange = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.kind === "laboratory" && d?.source === "assignment")
        void q.reload();
    };
    window.addEventListener("medisync:training-operations-changed", onChange);
    return () =>
      window.removeEventListener(
        "medisync:training-operations-changed",
        onChange,
      );
  }, [q.reload]);
  const [selected, setSelected] = useState<Id | null>(null),
    [history, setHistory] = useState<
      { stage: string; createdAt: string }[] | null
    >(null),
    [historyError, setHistoryError] = useState("");
  useEffect(() => {
    let alive = true;
    setHistory(null);
    setHistoryError("");
    if (selected !== null)
      api<{ stage: string; createdAt: string }[]>(
        prefix + "/laboratory/" + selected + "/history",
      )
        .then((data) => {
          if (alive) setHistory(data);
        })
        .catch((e) => {
          if (alive) setHistoryError(err(e));
        });
    return () => {
      alive = false;
    };
  }, [api, selected, q.data]);
  const next: Record<string, string> = {
    REGISTERED: "RECEIVED",
    RECEIVED: "PROCESSING",
    PROCESSING: "COMPLETED",
  };
  return (
    <Panel
      title="Training sample workflow"
      intro="Administrative simulation only. No real samples, test results, diagnostic interpretation or clinical handling."
      loading={q.loading}
      error={q.error}
    >
      <Feedback mutation={m} />
      {q.data?.requests.length === 0 && (
        <p>No reviewed synthetic requests yet.</p>
      )}
      <div className="operational-list">
        {q.data?.requests.map((r) => (
          <article
            key={r.requestId}
            data-testid={"training-sample-" + r.requestId}
          >
            <h3>{r.testName}</h3>
            <p data-testid="sample-stage">
              Requested {r.requestedDate} ·{" "}
              {r.stage ? human(r.stage) : "Not registered"}
            </p>
            {r.sampleReference && <p>{r.sampleReference}</p>}
            {r.stage && (
              <p data-testid="sample-stage-assignment">
                {r.assignment === "MINE"
                  ? "Assigned to you"
                  : r.assignment === "OTHER"
                    ? "Assigned to another training technician"
                    : "Unassigned — claim in the training assignment panel before advancing."}
              </p>
            )}
            <div className="operational-actions">
              {r.stage === null && (
                <button
                  type="button"
                  disabled={m.busy}
                  onClick={() =>
                    void m.run(
                      () =>
                        api(
                          prefix + "/laboratory/" + r.requestId + "/start",
                          "POST",
                          { confirmedTraining: true },
                        ),
                      "Fictional sample registered.",
                    )
                  }
                >
                  Register fictional sample
                </button>
              )}
              {r.stage && next[r.stage] && r.assignment === "MINE" && (
                <>
                  <button
                    type="button"
                    disabled={m.busy}
                    onClick={() =>
                      void m.run(
                        () =>
                          api(
                            prefix + "/laboratory/" + r.requestId + "/stage",
                            "PATCH",
                            { stage: next[r.stage!], confirmedTraining: true },
                          ),
                        "Training stage updated.",
                      )
                    }
                  >
                    Mark {human(next[r.stage])}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={m.busy}
                    onClick={() =>
                      void m.run(
                        () =>
                          api(
                            prefix + "/laboratory/" + r.requestId + "/stage",
                            "PATCH",
                            { stage: "CANCELLED", confirmedTraining: true },
                          ),
                        "Training sample cancelled.",
                      )
                    }
                  >
                    Cancel training sample
                  </button>
                </>
              )}
              {r.stage && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setSelected(r.requestId)}
                >
                  View sample history
                </button>
              )}
            </div>
            {selected !== null && same(selected, r.requestId) && (
              <div className="operational-detail">
                <h4>Training history</h4>
                {historyError && <p role="alert">{historyError}</p>}
                {history === null && !historyError && (
                  <p role="status">Loading history…</p>
                )}
                <ol>
                  {history?.map((h, i) => (
                    <li key={i}>
                      {human(h.stage)} ·{" "}
                      {new Date(h.createdAt).toLocaleString()}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </article>
        ))}
      </div>
    </Panel>
  );
}
export function HospitalOperationsTools({ api }: { api: Api }) {
  const q = useData<Hospital>(api, prefix + "/hospital"),
    m = useMutation(q.reload);
  const [org, setOrg] = useState(""),
    [staffId, setStaff] = useState(""),
    [shiftDate, setDate] = useState(""),
    [startTime, setStart] = useState("09:00"),
    [endTime, setEnd] = useState("17:00"),
    [equipmentOrg, setEquipmentOrg] = useState(""),
    [label, setLabel] = useState(""),
    [category, setCategory] = useState("training_device");
  return (
    <Panel
      title="Training hospital operations"
      intro="Fictional administrative practice only. Not actual staffing, employment, equipment care or bed availability for patients."
      loading={q.loading}
      error={q.error}
    >
      <Feedback mutation={m} />
      {q.data && (
        <>
          <h3>Practice staff shifts (IST)</h3>
          <form
            className="operational-form"
            onSubmit={(e) => {
              e.preventDefault();
              void m.run(
                () =>
                  api(prefix + "/hospital/shifts", "POST", {
                    organizationId: org,
                    staffId,
                    shiftDate,
                    startTime,
                    endTime,
                  }),
                "Training shift recorded.",
              );
            }}
          >
            <OrgSelect
              label="Shift organization"
              organizations={q.data.organizations}
              value={org}
              onChange={(v) => {
                setOrg(v);
                setStaff("");
              }}
            />
            <label>
              Training staff
              <select
                required
                aria-label="Training staff"
                value={staffId}
                onChange={(e) => setStaff(e.target.value)}
              >
                <option value="">Choose staff</option>
                {q.data.staff
                  .filter((s) => same(s.organizationId, org))
                  .map((s) => (
                    <option key={s.userId} value={s.userId}>
                      {s.displayName} · {human(s.role)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Shift date
              <input
                required
                type="date"
                value={shiftDate}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Start time (IST)
              <input
                required
                type="time"
                value={startTime}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              End time (IST)
              <input
                required
                type="time"
                value={endTime}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            <button disabled={m.busy}>Record training shift</button>
          </form>
          <div className="operational-list">
            {q.data.shifts.map((s) => (
              <article key={s.id} data-testid={"training-shift-" + s.id}>
                <h4>{s.staffName}</h4>
                <p>
                  {s.shiftDate} · {s.startTime}–{s.endTime} IST ·{" "}
                  {human(s.status)}
                </p>
                {s.status !== "CANCELLED" && (
                  <button
                    type="button"
                    disabled={m.busy}
                    onClick={() =>
                      void m.run(
                        () =>
                          api(
                            prefix + "/hospital/shifts/" + s.id + "/cancel",
                            "PATCH",
                            {},
                          ),
                        "Training shift cancelled.",
                      )
                    }
                  >
                    Cancel training shift
                  </button>
                )}
              </article>
            ))}
          </div>
          {!q.data.shifts.length && <p>No training shifts recorded.</p>}
          <h3>Training equipment register</h3>
          <form
            className="operational-form"
            onSubmit={(e) => {
              e.preventDefault();
              void m.run(async () => {
                await api(prefix + "/hospital/equipment", "POST", {
                  organizationId: equipmentOrg,
                  label,
                  category,
                });
                setLabel("");
              }, "Fictional equipment recorded.");
            }}
          >
            <OrgSelect
              label="Equipment organization"
              organizations={q.data.organizations}
              value={equipmentOrg}
              onChange={setEquipmentOrg}
            />
            <label>
              Equipment label
              <input
                required
                pattern={"Demo Equipment [A-Za-z0-9][A-Za-z0-9 \\-]{0,60}"}
                maxLength={76}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Demo Equipment Desk"
              />
            </label>
            <label>
              Training category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="training_device">Training device</option>
                <option value="office">Office</option>
                <option value="facility">Facility</option>
              </select>
            </label>
            <button disabled={m.busy}>Record fictional equipment</button>
          </form>
          <div className="operational-list">
            {q.data.equipment.map((e) => (
              <article key={e.id} data-testid={"training-equipment-" + e.id}>
                <h4>{e.label}</h4>
                <p>
                  {human(e.category)} · {human(e.status)}
                </p>
                <div className="operational-actions">
                  {e.status !== "RETIRED" &&
                    (["AVAILABLE", "MAINTENANCE", "RETIRED"] as const)
                      .filter((s) => s !== e.status)
                      .map((s) => (
                        <button
                          type="button"
                          key={s}
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              () =>
                                api(
                                  prefix +
                                    "/hospital/equipment/" +
                                    e.id +
                                    "/status",
                                  "PATCH",
                                  { status: s },
                                ),
                              "Fictional equipment status updated.",
                            )
                          }
                        >
                          Mark {human(s)}
                        </button>
                      ))}
                </div>
              </article>
            ))}
          </div>
          {!q.data.equipment.length && <p>No fictional equipment recorded.</p>}
          <h3>Synthetic bed activity summary</h3>
          {!q.data.beds.length && (
            <p>No synthetic beds in this organization.</p>
          )}
          <div className="operational-list">
            {q.data.beds.map((b) => (
              <article key={b.bedId}>
                <h4>
                  {b.wardName} · {b.bedLabel}
                </h4>
                <p>
                  {b.maintenance
                    ? "Maintenance"
                    : b.reserved
                      ? "Reserved in exercise"
                      : "No active training reservation"}
                </p>
                <p>
                  {b.requestCount} requests · {b.releaseCount} releases
                </p>
              </article>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}
