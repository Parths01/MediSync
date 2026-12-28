import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./cart-package-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Item = {
  pharmacyId: number;
  medicineId: number;
  pharmacyName: string;
  medicineName: string;
  illustrativeUnitPaise: number;
  availability: "AVAILABLE" | "NONE" | "UNKNOWN";
  trainingAvailableUnits: number | null;
  eligible: boolean;
};
type CartItem = Item & { quantity: number; illustrativeLinePaise: number };
type Receipt = {
  id: number;
  checkoutKey: string;
  createdAt: string;
  illustrativeTotalPaise: number;
  items: {
    requestId: number;
    pharmacyId: number;
    medicineId: number;
    quantity: number;
    illustrativeUnitPaise: number;
    status: string;
  }[];
};
type Shopping = {
  currency: "INR";
  catalog: Item[];
  wishlist: Item[];
  cart: CartItem[];
  orders: Receipt[];
};
type Package = {
  id: number;
  labId: number;
  labName: string;
  label: string;
  enabled: boolean;
  eligible: boolean;
  illustrativePricePaise: number;
  preparation: string;
  items: { testId: number; name: string }[];
};
type Booking = {
  id: number;
  packageId: number;
  labId: number;
  label: string;
  requestedDate: string;
  status: "REQUESTED" | "REVIEWED" | "DECLINED" | "CANCELLED";
  illustrativePricePaise: number;
  createdAt: string;
  updatedAt: string;
};
type LabData = {
  currency: "INR";
  organizations: { id: number; name: string }[];
  catalog: { labId: number; testId: number; name: string }[];
  packages: Package[];
  bookings: Booking[];
};
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
const key = (i: Pick<Item, "pharmacyId" | "medicineId">) =>
  i.pharmacyId + "-" + i.medicineId;
const pair = (i: Item) => ({
  pharmacyId: i.pharmacyId,
  medicineId: i.medicineId,
});
const date = (days = 0) =>
  new Date(Date.now() + (days * 1440 + 330) * 60000).toISOString().slice(0, 10);
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Training request unavailable.";
const human = (s: string) => s.toLowerCase().replaceAll("_", " ");
const shop = "/demo-pharmacy-shopping",
  lab = "/demo-lab-packages";
function useData<T>(api: Api, path: string) {
  const gen = useRef(0),
    [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const reload = useCallback(async () => {
    const n = ++gen.current;
    setLoading(true);
    setError("");
    try {
      const result = await api<T>(path);
      if (n === gen.current) setData(result);
    } catch (e) {
      if (n === gen.current) {
        setData(null);
        setError(err(e));
      }
    } finally {
      if (n === gen.current) setLoading(false);
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
    return () => {
      gen.current++;
    };
  }, [reload]);
  return { data, loading, error, reload };
}
function useAction(reload: () => Promise<void>) {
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
      {loading && <p role="status">Loading training records…</p>}
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
    </>
  );
}
function availability(i: Item) {
  return !i.eligible
    ? "Unavailable in demo catalog"
    : i.availability === "AVAILABLE"
      ? "Recorded local training units: " + i.trainingAvailableUnits
      : i.availability === "NONE"
        ? "No recorded available training units"
        : "Training availability unknown; no stock is reserved";
}
const max = (i: Item) =>
  i.availability === "AVAILABLE"
    ? Math.min(10, i.trainingAvailableUnits ?? 0)
    : i.availability === "NONE"
      ? 0
      : 10;
function CheckoutQuantity({
  item,
  busy,
  submit,
}: {
  item: CartItem;
  busy: boolean;
  submit: (n: number) => void;
}) {
  const [quantity, setQuantity] = useState(String(item.quantity));
  useEffect(() => setQuantity(String(item.quantity)), [item.quantity]);
  return (
    <form
      className="commerce-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit(Number(quantity));
      }}
    >
      <label>
        Cart training quantity
        <input
          aria-label="Cart training quantity"
          type="number"
          min={1}
          max={max(item)}
          value={quantity}
          required
          onChange={(e) => setQuantity(e.target.value)}
        />
      </label>
      <button
        className="button outline"
        disabled={busy || !item.eligible || max(item) < 1}
      >
        Update training quantity
      </button>
    </form>
  );
}
export function PharmacyCartTools({
  api,
  onChanged,
}: {
  api: Api;
  onChanged?: () => void | Promise<void>;
}) {
  const q = useData<Shopping>(api, shop),
    m = useAction(q.reload),
    [confirmed, setConfirmed] = useState(false),
    [retryKey, setRetryKey] = useState<string | null>(null),
    checkoutKey = useRef<string | null>(null),
    [chosen, setChosen] = useState<Receipt | null>(null);
  const cart = q.data?.cart ?? [],
    blocked = cart.some(
      (i) => !i.eligible || i.availability === "NONE" || i.quantity > max(i),
    ),
    unknown = cart.some((i) => i.availability === "UNKNOWN"),
    total = cart.reduce((n, i) => n + i.illustrativeLinePaise, 0);
  useEffect(() => {
    if (!retryKey) return;
    const existing = q.data?.orders.find((r) => r.checkoutKey === retryKey);
    if (existing) {
      setChosen(existing);
      checkoutKey.current = null;
      setRetryKey(null);
      setConfirmed(false);
      void Promise.resolve(onChanged?.()).catch(() => {});
    }
  }, [retryKey, q.data, onChanged]);
  function change(fn: () => Promise<unknown>, notice: string) {
    setConfirmed(false);
    void m.run(fn, notice);
  }
  function checkout(e: FormEvent) {
    e.preventDefault();
    if (!confirmed || blocked || !cart.length) return;
    const id = checkoutKey.current ?? crypto.randomUUID();
    checkoutKey.current = id;
    setRetryKey(id);
    void m.run(async () => {
      const receipt = await api<Receipt>(shop + "/checkout", "POST", {
        checkoutKey: id,
        confirmedTraining: true,
      });
      setChosen(receipt);
      checkoutKey.current = null;
      setRetryKey(null);
      setConfirmed(false);
      try {
        await onChanged?.();
      } catch {
        /* receipt already confirmed; existing request list can be refreshed */
      }
    }, "Synthetic checkout recorded. Only local requests created; no order sent, stock reserved or payment made.");
  }
  return (
    <section className="panel cart-package-tools">
      <span className="kicker">Synthetic nonprescription catalog practice</span>
      <h2>Fictional pharmacy wishlist and cart</h2>
      <p>
        Use demo nonprescription items only. Amounts are illustrative training
        figures, not actual prices. Checkout creates only local administrative
        requests; no dispensing, actual availability guarantee, purchase,
        payment, delivery, stock reservation or deduction.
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
        Refresh shopping training records
      </button>
      {q.data && (
        <>
          <h3>Demo catalog</h3>
          {!q.data.catalog.length && <p>No eligible demo catalog items.</p>}
          <div className="commerce-list">
            {q.data.catalog.map((i) => {
              const wish = q.data!.wishlist.some((w) => key(w) === key(i));
              const inCart = cart.some((c) => key(c) === key(i));
              return (
                <article
                  key={key(i)}
                  data-testid={"shopping-catalog-" + key(i)}
                >
                  <h4>{i.medicineName}</h4>
                  <p>{i.pharmacyName}</p>
                  <p>
                    {money(i.illustrativeUnitPaise)} illustrative per unit ·{" "}
                    {availability(i)}
                  </p>
                  <div className="commerce-actions">
                    <button
                      type="button"
                      className="button outline"
                      disabled={m.busy || !i.eligible || wish}
                      onClick={() =>
                        change(
                          () => api(shop + "/wishlist", "PUT", pair(i)),
                          "Saved to fictional wishlist.",
                        )
                      }
                    >
                      {wish ? "Wishlisted" : "Save to training wishlist"}
                    </button>
                    <button
                      type="button"
                      className="button primary"
                      disabled={
                        m.busy ||
                        !i.eligible ||
                        inCart ||
                        max(i) < 1 ||
                        cart.length >= 20
                      }
                      onClick={() =>
                        change(
                          () =>
                            api(shop + "/cart", "PUT", {
                              ...pair(i),
                              quantity: 1,
                            }),
                          "Added to fictional cart.",
                        )
                      }
                    >
                      {inCart ? "In training cart" : "Add to training cart"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <h3>My training wishlist</h3>
          {!q.data.wishlist.length && <p>No wishlist items.</p>}
          <div className="commerce-list">
            {q.data.wishlist.map((i) => (
              <article key={key(i)} data-testid={"wishlist-" + key(i)}>
                <h4>{i.medicineName}</h4>
                <p>
                  {i.pharmacyName} · {availability(i)}
                </p>
                <button
                  type="button"
                  className="button outline"
                  disabled={m.busy}
                  onClick={() =>
                    change(
                      () =>
                        api(
                          shop +
                            "/wishlist/" +
                            i.pharmacyId +
                            "/" +
                            i.medicineId,
                          "DELETE",
                        ),
                      "Removed from training wishlist.",
                    )
                  }
                >
                  Remove wishlist item
                </button>
              </article>
            ))}
          </div>
          <h3>My local training cart</h3>
          {!cart.length && <p>No cart items.</p>}
          <div className="commerce-list">
            {cart.map((i) => (
              <article key={key(i)} data-testid={"cart-line-" + key(i)}>
                <h4>{i.medicineName}</h4>
                <p>
                  {i.pharmacyName} · {availability(i)}
                </p>
                <p>
                  Quantity: {i.quantity} · {money(i.illustrativeLinePaise)}{" "}
                  illustrative line amount
                </p>
                <CheckoutQuantity
                  item={i}
                  busy={m.busy}
                  submit={(n) =>
                    change(
                      () =>
                        api(shop + "/cart", "PUT", { ...pair(i), quantity: n }),
                      "Training cart quantity updated.",
                    )
                  }
                />
                <button
                  type="button"
                  className="button outline"
                  disabled={m.busy}
                  onClick={() =>
                    change(
                      () =>
                        api(
                          shop + "/cart/" + i.pharmacyId + "/" + i.medicineId,
                          "DELETE",
                        ),
                      "Removed from training cart.",
                    )
                  }
                >
                  Remove training cart item
                </button>
              </article>
            ))}
          </div>
          <div className="commerce-checkout">
            <h4>Illustrative cart total: {money(total)}</h4>
            {blocked && (
              <p role="alert">
                Remove unavailable items or reduce quantities to recorded
                training availability before checkout.
              </p>
            )}
            {unknown && (
              <p>
                One or more item counts are unknown. You may request a training
                exercise only; no stock guarantee follows.
              </p>
            )}
            {retryKey && (
              <p role="status">
                A checkout attempt has a retained retry reference. Retry uses
                that same reference to avoid duplicate requests.
              </p>
            )}
            <form onSubmit={checkout}>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={m.busy}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I confirm the local training checkout only, including any
                unknown availability. No money, order fulfillment or real
                medicine is requested.
              </label>
              <button
                className="button primary"
                disabled={
                  m.busy || !confirmed || blocked || !cart.length || q.loading
                }
              >
                {retryKey
                  ? "Retry training checkout"
                  : "Record training checkout"}
              </button>
            </form>
          </div>
          <h3>My synthetic checkout receipts</h3>
          {!q.data.orders.length && !chosen && <p>No checkout receipts.</p>}
          <div className="commerce-list">
            {(chosen && !q.data.orders.some((r) => r.id === chosen.id)
              ? [chosen, ...q.data.orders]
              : q.data.orders
            ).map((r) => (
              <article key={r.id} data-testid={"training-receipt-" + r.id}>
                <h4>Training receipt {r.id}</h4>
                <p>
                  {money(r.illustrativeTotalPaise)} illustrative total · no
                  payment
                </p>
                <ul>
                  {r.items.map((i) => (
                    <li key={i.requestId}>
                      Request {i.requestId} ·{" "}
                      {q.data?.catalog.find((c) => key(c) === key(i))
                        ?.medicineName ?? "Fictional catalog item"}{" "}
                      · {i.quantity} unit(s) · {human(i.status)}
                    </li>
                  ))}
                </ul>
                <p>
                  Review request statuses in the existing Pharmacy requests
                  workspace.
                </p>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
const packageLabels = ["DEMO-PACKAGE-A", "DEMO-PACKAGE-B", "DEMO-PACKAGE-C"];
export function LabPackageTools({
  api,
  patient,
  download,
}: {
  api: Api;
  patient: boolean;
  download: (path: string) => Promise<void>;
}) {
  const q = useData<LabData>(api, lab),
    m = useAction(q.reload);
  const [org, setOrg] = useState(""),
    [label, setLabel] = useState(""),
    [testIds, setTestIds] = useState<number[]>([]),
    [createConfirm, setCreateConfirm] = useState(false),
    [pkg, setPkg] = useState(""),
    [requestedDate, setRequestedDate] = useState(date()),
    [bookingConfirm, setBookingConfirm] = useState(false);
  const packages = q.data?.packages ?? [],
    available = packages.filter((p) => p.enabled && p.eligible),
    choices = (q.data?.catalog ?? []).filter((t) => String(t.labId) === org),
    unused = packageLabels.filter(
      (l) => !packages.some((p) => String(p.labId) === org && p.label === l),
    );
  function create(e: FormEvent) {
    e.preventDefault();
    if (
      !createConfirm ||
      testIds.length < 2 ||
      testIds.length > 6 ||
      !label ||
      !org
    )
      return;
    void m.run(async () => {
      await api(lab + "/packages", "POST", {
        labId: Number(org),
        label,
        testIds,
        confirmedTraining: true,
      });
      setLabel("");
      setTestIds([]);
      setCreateConfirm(false);
    }, "Fictional package created. No clinical service is offered.");
  }
  function book(e: FormEvent) {
    e.preventDefault();
    if (!bookingConfirm || !available.some((p) => String(p.id) === pkg)) return;
    void m.run(async () => {
      await api(lab + "/bookings", "POST", {
        packageId: Number(pkg),
        requestedDate,
        confirmedTraining: true,
      });
      setPkg("");
      setBookingConfirm(false);
    }, "Local training package date request recorded. No clinical booking or payment.");
  }
  return (
    <section className="panel cart-package-tools">
      <span className="kicker">Administrative training package only</span>
      <h2>
        {patient
          ? "Fictional lab package date requests"
          : "Fictional package catalog and review"}
      </h2>
      <p>
        All test names are synthetic catalog items, and prices are illustrative
        training figures. No clinical advice, preparation, test booking,
        specimen collection, results, payment or actual appointment is provided.
      </p>
      <Feedback
        loading={q.loading}
        error={m.error || q.error}
        success={m.success}
      />
      <button
        type="button"
        className="button outline"
        disabled={q.loading || m.busy}
        onClick={() => void q.reload()}
      >
        Refresh package training records
      </button>
      {q.data && (
        <>
          {!patient && (
            <>
              <h3>Create a fictional catalog package</h3>
              <form className="commerce-form" onSubmit={create}>
                <label>
                  Package laboratory
                  <select
                    aria-label="Package laboratory"
                    required
                    value={org}
                    onChange={(e) => {
                      setOrg(e.target.value);
                      setLabel("");
                      setTestIds([]);
                      setCreateConfirm(false);
                    }}
                  >
                    <option value="">Choose training laboratory</option>
                    {q.data.organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Fixed package label
                  <select
                    aria-label="Fixed package label"
                    value={label}
                    required
                    onChange={(e) => {
                      setLabel(e.target.value);
                      setCreateConfirm(false);
                    }}
                  >
                    <option value="">Choose unused fictional label</option>
                    {unused.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset className="commerce-fieldset">
                  <legend>Choose 2–6 distinct training catalog items</legend>
                  {choices.map((t) => (
                    <label key={t.testId} className="check-row">
                      <input
                        type="checkbox"
                        checked={testIds.includes(t.testId)}
                        disabled={
                          !testIds.includes(t.testId) && testIds.length >= 6
                        }
                        onChange={(e) => {
                          setCreateConfirm(false);
                          setTestIds((ids) =>
                            e.target.checked
                              ? [...ids, t.testId]
                              : ids.filter((id) => id !== t.testId),
                          );
                        }}
                      />
                      {t.name}
                    </label>
                  ))}
                </fieldset>
                <p>
                  Illustrative total for {testIds.length} selected items:{" "}
                  {money(testIds.length * 5000)}
                </p>
                <label className="check-row commerce-confirm">
                  <input
                    type="checkbox"
                    checked={createConfirm}
                    onChange={(e) => setCreateConfirm(e.target.checked)}
                  />
                  I confirm this package is administrative training only.
                </label>
                <button
                  className="button primary"
                  disabled={
                    m.busy ||
                    !createConfirm ||
                    !label ||
                    !org ||
                    testIds.length < 2 ||
                    testIds.length > 6
                  }
                >
                  Create fictional lab package
                </button>
              </form>
            </>
          )}
          <h3>Fictional package catalog</h3>
          {packages.length === 0 && <p>No fictional packages listed.</p>}
          <div className="commerce-list">
            {packages.map((p) => (
              <article key={p.id} data-testid={"training-package-" + p.id}>
                <h4>{p.label}</h4>
                <p>
                  {p.labName} · {money(p.illustrativePricePaise)} illustrative
                  total
                </p>
                <p data-testid="package-training-status">
                  {p.enabled && p.eligible
                    ? "Available for training requests"
                    : "Not available for new training requests"}
                </p>
                <ul>
                  {p.items.map((i) => (
                    <li key={i.testId}>{i.name}</li>
                  ))}
                </ul>
                <p>{p.preparation}</p>
                {!patient && (
                  <button
                    className="button outline"
                    disabled={m.busy || (!p.enabled && !p.eligible)}
                    onClick={() =>
                      void m.run(
                        () =>
                          api(lab + "/packages/" + p.id, "PATCH", {
                            enabled: !p.enabled,
                          }),
                        "Fictional package status updated.",
                      )
                    }
                  >
                    {p.enabled
                      ? "Disable training package"
                      : "Enable training package"}
                  </button>
                )}
              </article>
            ))}
          </div>
          {patient && (
            <>
              <h3>Request a training date</h3>
              <form className="commerce-form" onSubmit={book}>
                <label>
                  Available training package
                  <select
                    aria-label="Available training package"
                    required
                    value={pkg}
                    onChange={(e) => {
                      setPkg(e.target.value);
                      setBookingConfirm(false);
                    }}
                  >
                    <option value="">Choose package</option>
                    {available.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} · {p.labName}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Training requested date (IST)
                  <input
                    aria-label="Training requested date (IST)"
                    type="date"
                    required
                    min={date()}
                    max={date(90)}
                    value={requestedDate}
                    onChange={(e) => {
                      setRequestedDate(e.target.value);
                      setBookingConfirm(false);
                    }}
                  />
                </label>
                <label className="check-row commerce-confirm">
                  <input
                    type="checkbox"
                    checked={bookingConfirm}
                    onChange={(e) => setBookingConfirm(e.target.checked)}
                  />
                  I confirm this date request is fictional training only, with
                  no clinical preparation or test booking.
                </label>
                <button
                  className="button primary"
                  disabled={
                    m.busy ||
                    !bookingConfirm ||
                    !available.some((p) => String(p.id) === pkg)
                  }
                >
                  Request training package date
                </button>
              </form>
            </>
          )}
          <h3>
            {patient
              ? "My package training requests"
              : "Assigned package training requests"}
          </h3>
          {!q.data.bookings.length && (
            <p>No package date training requests yet.</p>
          )}
          <div className="commerce-list">
            {q.data.bookings.map((b) => (
              <article
                key={b.id}
                data-testid={"training-package-booking-" + b.id}
              >
                <h4>{b.label}</h4>
                <p>
                  {b.requestedDate} IST · {money(b.illustrativePricePaise)}{" "}
                  illustrative only
                </p>
                <p data-testid="package-booking-status">
                  Training status: {human(b.status)}
                </p>
                <div className="commerce-actions">
                  {b.status === "REQUESTED" &&
                    (patient ? (
                      <button
                        type="button"
                        className="button outline"
                        disabled={m.busy}
                        onClick={() =>
                          void m.run(
                            () =>
                              api(
                                lab + "/bookings/" + b.id + "/status",
                                "PATCH",
                                { status: "CANCELLED" },
                              ),
                            "Package training request cancelled.",
                          )
                        }
                      >
                        Cancel package training request
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="button primary"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              () =>
                                api(
                                  lab + "/bookings/" + b.id + "/status",
                                  "PATCH",
                                  { status: "REVIEWED" },
                                ),
                              "Package training request reviewed; not confirmed clinical care.",
                            )
                          }
                        >
                          Mark package exercise reviewed
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          disabled={m.busy}
                          onClick={() =>
                            void m.run(
                              () =>
                                api(
                                  lab + "/bookings/" + b.id + "/status",
                                  "PATCH",
                                  { status: "DECLINED" },
                                ),
                              "Package training request declined.",
                            )
                          }
                        >
                          Decline package exercise
                        </button>
                      </>
                    ))}
                  {patient &&
                    b.requestedDate >= date() &&
                    (b.status === "REQUESTED" || b.status === "REVIEWED") && (
                      <button
                        type="button"
                        className="button outline"
                        disabled={m.busy}
                        onClick={() =>
                          void m.run(
                            () =>
                              download(
                                lab + "/bookings/" + b.id + "/calendar.ics",
                              ),
                            "Private all-day training reminder downloaded locally; no calendar sync.",
                          )
                        }
                      >
                        Download training calendar reminder
                      </button>
                    )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
