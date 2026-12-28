import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./supply-assignment-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Id = string | number;
type Organization = { id: Id; name: string; type?: string };
type Batch = {
  id: Id;
  organizationId: Id;
  medicineName: string;
  batchLabel: string;
  quantity: number;
  expiryDate: string | null;
};
type TrainingInventory = { organizations: Organization[]; batches: Batch[] };
type Label = "DEMO-SUPPLIER-A" | "DEMO-SUPPLIER-B" | "DEMO-SUPPLIER-C";
type Purchase = {
  id: number;
  supplierId: number;
  batchId: number;
  quantity: number;
  status: "REQUESTED" | "RECEIVED" | "CANCELLED";
  receivedMovementId: number | null;
  createdAt: string;
};
type Supply = {
  organizationId: number;
  suppliers: { id: number; label: Label; createdAt: string }[];
  purchases: Purchase[];
};
type Analytics = {
  organizationId: number;
  batchCount: number;
  unitCount: number;
  expiredBatchCount: number;
  expiredUnits: number;
  expiringSoonBatchCount: number;
  expiringSoonUnits: number;
  unknownExpiryBatchCount: number;
  unknownExpiryUnits: number;
  supplierCount: number;
  purchases: {
    requested: number;
    received: number;
    cancelled: number;
    receivedUnits: number;
  };
  movements: { addedUnits: number; removedUnits: number };
};
type Tech = { id: number; displayName: string };
type Assignment = {
  requestId: number;
  stage: string;
  assignedTechnicianId: number | null;
  assignment: "UNASSIGNED" | "MINE" | "OTHER";
  updatedAt: string | null;
};
type LabData = {
  organizationId: number;
  technicians: Tech[];
  assignments: Assignment[];
};
type AssignmentEvent = {
  action: "REGISTER" | "CLAIM" | "TRANSFER" | "RELEASE";
  previousTechnicianId: number | null;
  nextTechnicianId: number | null;
  createdAt: string;
};
export const TRAINING_OPERATIONS_EVENT = "medisync:training-operations-changed";
const notify = (kind: "pharmacy" | "laboratory") =>
  window.dispatchEvent(
    new CustomEvent(TRAINING_OPERATIONS_EVENT, {
      detail: { kind, source: kind === "pharmacy" ? "supply" : "assignment" },
    }),
  );
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Training data unavailable.";
const same = (a: Id, b: Id) => String(a) === String(b);
const date = () =>
  new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const human = (s: string) => s.toLowerCase().replaceAll("_", " ");
function useQuery<T>(
  api: Api,
  path: string | null,
  refreshKey?: string | number,
) {
  const seq = useRef(0),
    [state, setState] = useState<{
      path: string | null;
      loading: boolean;
      error: string;
      data: T | null;
    }>({ path: null, loading: false, error: "", data: null });
  const reload = useCallback(async () => {
    const n = ++seq.current;
    if (!path) {
      setState({ path, loading: false, error: "", data: null });
      return;
    }
    setState({ path, loading: true, error: "", data: null });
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
  }, [reload, refreshKey]);
  return {
    ...(state.path === path
      ? state
      : { path, loading: Boolean(path), error: "", data: null }),
    reload,
  };
}
function useChanges(
  reload: () => Promise<unknown>,
  kind: "pharmacy" | "laboratory",
) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function run(operation: () => Promise<unknown>, notice: string) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await operation();
      setSuccess(notice);
      notify(kind);
      await reload();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, run, error, success };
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
      {loading && <p role="status">Loading training data…</p>}
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
    </>
  );
}
function Organizations({
  data,
  value,
  onChange,
  label,
}: {
  data: Organization[];
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose synthetic organization</option>
        {data.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  );
}
const labels: Label[] = [
  "DEMO-SUPPLIER-A",
  "DEMO-SUPPLIER-B",
  "DEMO-SUPPLIER-C",
];
export function PharmacySupplyTools({ api }: { api: Api }) {
  const [externalStockRefresh, setExternalStockRefresh] = useState(0);
  useEffect(() => {
    const update = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.kind === "pharmacy" && d?.source === "inventory")
        setExternalStockRefresh((n) => n + 1);
    };
    window.addEventListener(TRAINING_OPERATIONS_EVENT, update);
    return () => window.removeEventListener(TRAINING_OPERATIONS_EVENT, update);
  }, []);
  const inventory = useQuery<TrainingInventory>(
    api,
    "/operational-tools/pharmacy",
    externalStockRefresh,
  );
  const [org, setOrg] = useState(""),
    [label, setLabel] = useState<Label | "">(""),
    [supplier, setSupplier] = useState(""),
    [batch, setBatch] = useState(""),
    [quantity, setQuantity] = useState("1");
  const supply = useQuery<Supply>(
    api,
    org
      ? "/demo-pharmacy-supply?organizationId=" + encodeURIComponent(org)
      : null,
  );
  const analytics = useQuery<Analytics>(
    api,
    org
      ? "/demo-pharmacy-supply/analytics?organizationId=" +
          encodeURIComponent(org)
      : null,
    externalStockRefresh,
  );
  const refresh = useCallback(async () => {
    await Promise.all([
      inventory.reload(),
      supply.reload(),
      analytics.reload(),
    ]);
  }, [inventory.reload, supply.reload, analytics.reload]);
  const m = useChanges(refresh, "pharmacy");
  const available = (inventory.data?.batches ?? []).filter(
    (b) =>
      same(b.organizationId, org) &&
      b.expiryDate !== null &&
      b.expiryDate >= date() &&
      b.quantity < 10000 &&
      !supply.data?.purchases.some(
        (p) => same(p.batchId, b.id) && p.status === "REQUESTED",
      ),
  );
  const selected = available.find((b) => same(b.id, batch));
  const unused = labels.filter(
    (l) => !supply.data?.suppliers.some((s) => s.label === l),
  );
  function create(e: FormEvent) {
    e.preventDefault();
    if (!org || !unused.includes(label as Label)) return;
    void m.run(async () => {
      await api("/demo-pharmacy-supply/suppliers", "POST", {
        organizationId: Number(org),
        label,
      });
      setLabel("");
    }, "Fictional supplier label created.");
  }
  function request(e: FormEvent) {
    e.preventDefault();
    if (!selected || !supplier) return;
    void m.run(async () => {
      await api("/demo-pharmacy-supply/purchases", "POST", {
        organizationId: Number(org),
        supplierId: Number(supplier),
        batchId: Number(batch),
        quantity: Number(quantity),
      });
      setBatch("");
      setQuantity("1");
    }, "Training purchase request recorded. No external order sent.");
  }
  return (
    <section className="panel supply-assignment">
      <span className="kicker">Synthetic administrative practice</span>
      <h2>Fictional suppliers and purchase-count exercises</h2>
      <p>
        Training stock counts for demo nonprescription catalog batches only. No
        supplier contact, procurement, actual medication, dispensing, pricing,
        payment or clinical stock management.
      </p>
      <Feedback
        loading={inventory.loading || supply.loading || analytics.loading}
        error={m.error || inventory.error || supply.error || analytics.error}
        success={m.success}
      />
      <div className="supply-actions">
        <Organizations
          data={inventory.data?.organizations ?? []}
          value={org}
          onChange={(v) => {
            setOrg(v);
            setLabel("");
            setSupplier("");
            setBatch("");
          }}
          label="Supply organization"
        />
        <button
          type="button"
          className="button outline"
          disabled={m.busy}
          onClick={() => void refresh()}
        >
          Refresh supply and inventory
        </button>
      </div>
      {supply.data && (
        <>
          <h3>Fictional supplier labels</h3>
          <ul>
            {supply.data.suppliers.map((s) => (
              <li key={s.id}>{s.label}</li>
            ))}
          </ul>
          {!supply.data.suppliers.length && (
            <p>No fictional supplier labels yet.</p>
          )}
          {unused.length > 0 && (
            <form className="supply-form" onSubmit={create}>
              <label>
                Unused supplier label
                <select
                  aria-label="Unused supplier label"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value as Label)}
                >
                  <option value="">Select fixed fictional label</option>
                  {unused.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button primary" disabled={m.busy}>
                Create fictional supplier
              </button>
            </form>
          )}
          <h3>Record a local purchase exercise</h3>
          <p>
            Only batches with a current explicit fictional expiry and no
            outstanding request are eligible. Receiving updates the local
            training count once; no real goods are ordered or received.
          </p>
          <form className="supply-form" onSubmit={request}>
            <label>
              Fictional supplier
              <select
                aria-label="Fictional supplier"
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
              >
                <option value="">Choose supplier label</option>
                {supply.data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Eligible training batch
              <select
                aria-label="Eligible training batch"
                required
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
              >
                <option value="">Choose batch</option>
                {available.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchLabel} · {b.medicineName} · count {b.quantity}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Requested training units
              <input
                type="number"
                min={1}
                max={selected ? 10000 - selected.quantity : 10000}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
            <button
              className="button primary"
              disabled={m.busy || !selected || !supplier}
            >
              Request fictional purchase
            </button>
          </form>
          {!available.length && (
            <p>
              No eligible training batches. Create or refresh a current
              explicitly dated batch in the training inventory above.
            </p>
          )}
          <h3>Purchase training history</h3>
          {!supply.data.purchases.length && (
            <p>No purchase exercises recorded.</p>
          )}
          <div className="supply-list">
            {supply.data.purchases.map((p) => (
              <article key={p.id} data-testid={"training-purchase-" + p.id}>
                <h4>Purchase exercise {p.id}</h4>
                <p>
                  {supply.data!.suppliers.find((s) => same(s.id, p.supplierId))
                    ?.label ?? "Fictional supplier"}{" "}
                  ·{" "}
                  {inventory.data?.batches.find((b) => same(b.id, p.batchId))
                    ?.batchLabel ?? "Training batch"}
                </p>
                <p data-testid="purchase-training-status">
                  Status: {human(p.status)}
                </p>
                <p>{p.quantity} requested units</p>
                {p.receivedMovementId !== null && (
                  <p>Local receipt movement recorded.</p>
                )}
                {p.status === "REQUESTED" && (
                  <div className="supply-actions">
                    <button
                      type="button"
                      className="button primary"
                      disabled={m.busy}
                      onClick={() =>
                        void m.run(
                          () =>
                            api(
                              "/demo-pharmacy-supply/purchases/" + p.id,
                              "PATCH",
                              { action: "receive" },
                            ),
                          "Fictional receipt recorded; local training stock updated.",
                        )
                      }
                    >
                      Receive training count
                    </button>
                    <button
                      type="button"
                      className="button outline"
                      disabled={m.busy}
                      onClick={() =>
                        void m.run(
                          () =>
                            api(
                              "/demo-pharmacy-supply/purchases/" + p.id,
                              "PATCH",
                              { action: "cancel" },
                            ),
                          "Training purchase cancelled.",
                        )
                      }
                    >
                      Cancel training purchase
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {analytics.data && (
        <>
          <h3>Training inventory analytics</h3>
          <dl className="supply-metrics">
            {Object.entries({
              "Training batches": analytics.data.batchCount,
              "Training units": analytics.data.unitCount,
              "Expired batches": analytics.data.expiredBatchCount,
              "Expired units": analytics.data.expiredUnits,
              "Expiring soon batches": analytics.data.expiringSoonBatchCount,
              "Expiring soon units": analytics.data.expiringSoonUnits,
              "Unknown expiry batches": analytics.data.unknownExpiryBatchCount,
              "Unknown expiry units": analytics.data.unknownExpiryUnits,
              "Fictional suppliers": analytics.data.supplierCount,
              "Requested purchases": analytics.data.purchases.requested,
              "Received purchases": analytics.data.purchases.received,
              "Cancelled purchases": analytics.data.purchases.cancelled,
              "Received training units": analytics.data.purchases.receivedUnits,
              "Added movement units": analytics.data.movements.addedUnits,
              "Removed movement units": analytics.data.movements.removedUnits,
            }).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            Counts are actual local synthetic records, not real procurement or
            supply analytics.
          </p>
        </>
      )}
    </section>
  );
}
export function LabAssignmentTools({
  api,
  refreshKey,
}: {
  api: Api;
  refreshKey?: string | number;
}) {
  const workspace = useQuery<{ organizations: Organization[] }>(
    api,
    "/workspace",
  );
  const [org, setOrg] = useState(""),
    [selected, setSelected] = useState<number | null>(null),
    [target, setTarget] = useState("");
  const [externalRefresh, setExternalRefresh] = useState(0);
  useEffect(() => {
    const onChange = (e: Event) => {
      if (
        (e as CustomEvent).detail?.kind === "laboratory" &&
        (e as CustomEvent).detail?.source === "sample"
      )
        setExternalRefresh((n) => n + 1);
    };
    window.addEventListener(TRAINING_OPERATIONS_EVENT, onChange);
    return () =>
      window.removeEventListener(TRAINING_OPERATIONS_EVENT, onChange);
  }, []);
  const list = useQuery<LabData>(
    api,
    org
      ? "/demo-lab-assignment?organizationId=" + encodeURIComponent(org)
      : null,
    String(refreshKey ?? "") + ":" + externalRefresh,
  );
  const history = useQuery<AssignmentEvent[]>(
    api,
    selected !== null
      ? "/demo-lab-assignment/samples/" + selected + "/history"
      : null,
    externalRefresh,
  );
  const m = useChanges(async () => {
    await Promise.all([list.reload(), history.reload()]);
  }, "laboratory");
  const name = (id: number | null) =>
    id === null
      ? "Unassigned"
      : (list.data?.technicians.find((t) => t.id === id)?.displayName ??
        "Previous synthetic technician");
  return (
    <section className="panel supply-assignment">
      <span className="kicker">Synthetic staff assignment</span>
      <h2>Training lab sample assignment</h2>
      <p>
        Assign registered fictional sample exercises to active eligible demo
        staff in the selected training organization. A current assignee alone
        may advance a sample stage. No actual specimen handling, laboratory
        staffing or diagnostic work.
      </p>
      <Feedback
        loading={workspace.loading || list.loading}
        error={m.error || workspace.error || list.error}
        success={m.success}
      />
      <div className="supply-actions">
        <Organizations
          data={(workspace.data?.organizations ?? []).filter(
            (o) => o.type === "laboratory",
          )}
          value={org}
          onChange={(v) => {
            setOrg(v);
            setSelected(null);
            setTarget("");
          }}
          label="Assignment laboratory"
        />
        <button
          type="button"
          className="button outline"
          disabled={m.busy}
          onClick={() =>
            void Promise.all([
              workspace.reload(),
              list.reload(),
              history.reload(),
            ])
          }
        >
          Refresh assignments
        </button>
      </div>
      {list.data && (
        <>
          <h3>Registered fictional sample exercises</h3>
          {!list.data.assignments.length && (
            <p>No registered training samples in this organization.</p>
          )}
          <div className="supply-list">
            {list.data.assignments.map((a) => {
              const terminal =
                a.stage === "COMPLETED" || a.stage === "CANCELLED";
              return (
                <article
                  key={a.requestId}
                  data-testid={"lab-assignment-" + a.requestId}
                >
                  <h4>Training sample request {a.requestId}</h4>
                  <p>{human(a.stage)}</p>
                  <p data-testid="sample-assignment-status">
                    {a.assignment === "MINE"
                      ? "Assigned to you"
                      : a.assignment === "OTHER"
                        ? "Assigned to another training technician"
                        : "Unassigned"}
                  </p>
                  {a.assignedTechnicianId !== null && (
                    <p>{name(a.assignedTechnicianId)}</p>
                  )}
                  <div className="supply-actions">
                    {!terminal && a.assignment === "UNASSIGNED" && (
                      <button
                        type="button"
                        className="button primary"
                        disabled={m.busy}
                        onClick={() =>
                          void m.run(
                            () =>
                              api(
                                "/demo-lab-assignment/samples/" + a.requestId,
                                "PATCH",
                                { action: "claim" },
                              ),
                            "Training sample claimed.",
                          )
                        }
                      >
                        Claim training sample
                      </button>
                    )}
                    {!terminal && a.assignment === "MINE" && (
                      <>
                        <button
                          type="button"
                          className="button outline"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              () =>
                                api(
                                  "/demo-lab-assignment/samples/" + a.requestId,
                                  "PATCH",
                                  { action: "release" },
                                ),
                              "Training assignment released.",
                            )
                          }
                        >
                          Release training assignment
                        </button>
                        {list.data!.technicians.some(
                          (t) => t.id !== a.assignedTechnicianId,
                        ) && (
                          <button
                            type="button"
                            className="button outline"
                            disabled={m.busy}
                            onClick={() => {
                              setSelected(a.requestId);
                              setTarget("");
                            }}
                          >
                            Choose transfer
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="button outline"
                      onClick={() => {
                        setSelected(a.requestId);
                        setTarget("");
                      }}
                    >
                      View assignment history
                    </button>
                  </div>
                  {selected === a.requestId && (
                    <div className="supply-detail">
                      {!terminal &&
                        a.assignment === "MINE" &&
                        list.data!.technicians.some(
                          (t) => t.id !== a.assignedTechnicianId,
                        ) && (
                          <form
                            className="supply-form"
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!target) return;
                              void m.run(async () => {
                                await api(
                                  "/demo-lab-assignment/samples/" + a.requestId,
                                  "PATCH",
                                  {
                                    action: "transfer",
                                    technicianId: Number(target),
                                  },
                                );
                                setTarget("");
                              }, "Training assignment transferred.");
                            }}
                          >
                            <label>
                              Transfer to training technician
                              <select
                                aria-label="Transfer to training technician"
                                required
                                value={target}
                                onChange={(e) => setTarget(e.target.value)}
                              >
                                <option value="">
                                  Choose eligible technician
                                </option>
                                {list
                                  .data!.technicians.filter(
                                    (t) => t.id !== a.assignedTechnicianId,
                                  )
                                  .map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.displayName}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <button
                              className="button primary"
                              disabled={m.busy || !target}
                            >
                              Transfer training assignment
                            </button>
                          </form>
                        )}
                      <h5>Assignment history</h5>
                      <Feedback
                        loading={history.loading}
                        error={history.error}
                      />
                      {history.data?.length === 0 && (
                        <p>No assignment history.</p>
                      )}
                      <ol>
                        {history.data?.map((event, i) => (
                          <li key={i}>
                            {human(event.action)} ·{" "}
                            {name(event.previousTechnicianId)} →{" "}
                            {name(event.nextTechnicianId)}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
