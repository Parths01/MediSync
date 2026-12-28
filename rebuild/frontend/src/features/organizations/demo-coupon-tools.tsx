import React, { useCallback, useEffect, useRef, useState } from "react";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Status = "CLAIMED" | "REDEEMED";
type Coupon = {
  code: string;
  label: string;
  percentOff: number;
  status: Status | null;
};
type Receipt = {
  id: number;
  reference: string;
  status: Status;
  code: string;
  percentOff: number;
  basePaise: number | null;
  discountPaise: number | null;
  remainingPaise: number | null;
  claimedAt: string;
  redeemedAt: string | null;
};
type Invoice = {
  id: number;
  reference: string;
  status: string;
  line: { totalPaise: number };
};
const path = "/demo-coupon-exercises";
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paise / 100,
  );
export function DemoCouponTools({ api }: { api: Api }) {
  const [catalog, setCatalog] = useState<Coupon[]>([]),
    [receipts, setReceipts] = useState<Receipt[]>([]),
    [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selection, setSelection] = useState<Record<number, string>>({}),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const serial = useRef(0);
  const reload = useCallback(async () => {
    const run = ++serial.current;
    setLoading(true);
    setError("");
    try {
      const [c, r, i] = await Promise.all([
        api<{ items: Coupon[] }>(path + "/catalog"),
        api<{ items: Receipt[] }>(path + "?limit=10&sort=newest"),
        api<{ items: Invoice[] }>("/demo-training-invoices"),
      ]);
      if (run === serial.current) {
        setCatalog(c.items);
        setReceipts(r.items);
        setInvoices(
          i.items.filter(
            (x) => x.status === "PENDING" && x.line.totalPaise === 10000,
          ),
        );
      }
    } catch (e) {
      if (run === serial.current) {
        setCatalog([]);
        setReceipts([]);
        setInvoices([]);
        setError(
          e instanceof Error ? e.message : "Fictional exercises unavailable",
        );
      }
    } finally {
      if (run === serial.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void reload();
    return () => {
      serial.current++;
    };
  }, [reload]);
  async function action(endpoint: string, data: unknown, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(endpoint, "POST", data);
      setNotice(message);
      await reload();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Fictional exercise unavailable",
      );
    } finally {
      setBusy(false);
      setConfirmed(false);
    }
  }
  return (
    <section className="panel" aria-labelledby="demo-coupon-title">
      <span className="kicker">Synthetic billing lesson</span>
      <h2 id="demo-coupon-title">Fictional coupon arithmetic</h2>
      <p>
        Practise percentage calculations on your own pending fictional training
        invoice. Coupon claims and redemptions never reduce an invoice, charge
        money or provide a real commercial discount.
      </p>
      <button
        className="button outline"
        disabled={busy || loading}
        onClick={() => void reload()}
      >
        Refresh fictional coupon exercises
      </button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <label>
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
        />{" "}
        I understand this is an arithmetic-only exercise.
      </label>
      {loading ? (
        <p role="status">Loading fictional coupon exercises…</p>
      ) : (
        <>
          <h3>Fixed practice catalog</h3>
          {catalog.map((c) => (
            <article key={c.code} className="panel">
              <h4>{c.label}</h4>
              <p>
                {c.code} · {c.percentOff}% illustration
              </p>
              <button
                className="button outline"
                disabled={busy || !confirmed || c.status !== null}
                onClick={() =>
                  void action(
                    path + "/claim",
                    { code: c.code, confirmedTraining: true },
                    "Fictional coupon exercise claimed.",
                  )
                }
              >
                {c.status === "REDEEMED"
                  ? "Already illustrated"
                  : c.status === "CLAIMED"
                    ? "Already claimed"
                    : "Claim fictional exercise"}
              </button>
            </article>
          ))}
          <h3>Your fictional receipts</h3>
          {!receipts.length && <p>No practice receipts yet.</p>}
          {receipts.map((r) => (
            <article key={r.id} className="panel">
              <h4>{r.reference}</h4>
              <p>
                {r.code} · {r.status}
              </p>
              {r.status === "REDEEMED" ? (
                <p>
                  Arithmetic only: {money(r.basePaise!)} −{" "}
                  {money(r.discountPaise!)} = {money(r.remainingPaise!)}.
                  Invoice unchanged.
                </p>
              ) : (
                <>
                  <label>
                    Own eligible fictional invoice
                    <select
                      value={selection[r.id] ?? ""}
                      onChange={(e) =>
                        setSelection((p) => ({ ...p, [r.id]: e.target.value }))
                      }
                      disabled={busy}
                    >
                      <option value="">
                        Choose a pending fictional invoice
                      </option>
                      {invoices.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.reference}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!invoices.length && (
                    <p>
                      Create a pending fictional training invoice before
                      illustrating a discount.
                    </p>
                  )}
                  <button
                    className="button primary"
                    disabled={busy || !confirmed || !selection[r.id]}
                    onClick={() =>
                      void action(
                        path + "/" + r.id + "/redeem",
                        {
                          invoiceId: Number(selection[r.id]),
                          confirmedTraining: true,
                        },
                        "Arithmetic illustration recorded. Invoice remains unchanged.",
                      )
                    }
                  >
                    Record fictional illustration
                  </button>
                </>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
