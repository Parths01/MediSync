import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { operationText } from "../../i18n/operation-locale";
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
const money = (paise: number, language: Parameters<typeof dateLocale>[0]) =>
  new Intl.NumberFormat(dateLocale(language), {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
export function DemoCouponTools({ api }: { api: Api }) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => operationText(language, key, baseT);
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
    <section
      className="panel"
      aria-labelledby="demo-coupon-title"
      aria-busy={busy || loading}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <span className="kicker">{t("Synthetic billing lesson")}</span>
      <h2 id="demo-coupon-title">{t("Fictional coupon arithmetic")}</h2>
      <p>
        {t(
          "Practise percentage calculations on your own pending fictional training invoice. Coupon claims and redemptions never reduce an invoice, charge money or provide a real commercial discount.",
        )}
      </p>
      <button
        className="button outline"
        disabled={busy || loading}
        onClick={() => void reload()}
      >
        {t("Refresh fictional coupon exercises")}
      </button>
      {error && <p role="alert">{t(error)}</p>}
      {notice && <p role="status">{t(notice)}</p>}
      <label>
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
        />{" "}
        {t("I understand this is an arithmetic-only exercise.")}
      </label>
      {loading ? (
        <p role="status">{t("Loading fictional coupon exercises…")}</p>
      ) : (
        <>
          <h3>{t("Fixed practice catalog")}</h3>
          {catalog.map((c) => (
            <article key={c.code} className="panel">
              <h4>{t(c.label)}</h4>
              <p>
                {c.code} · {c.percentOff}% {t("illustration")}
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
                  ? t("Already illustrated")
                  : c.status === "CLAIMED"
                    ? t("Already claimed")
                    : t("Claim fictional exercise")}
              </button>
            </article>
          ))}
          <h3>{t("Your fictional receipts")}</h3>
          {!receipts.length && <p>{t("No practice receipts yet.")}</p>}
          {receipts.map((r) => (
            <article key={r.id} className="panel">
              <h4>{r.reference}</h4>
              <p>
                {r.code} · {t(r.status)}
              </p>
              {r.status === "REDEEMED" ? (
                <p>
                  {t("Arithmetic only:")} {money(r.basePaise!, language)} −{" "}
                  {money(r.discountPaise!, language)} ={" "}
                  {money(r.remainingPaise!, language)}.{" "}
                  {t("Invoice unchanged.")}
                </p>
              ) : (
                <>
                  <label>
                    {t("Own eligible fictional invoice")}
                    <select
                      style={{ maxWidth: "100%" }}
                      value={selection[r.id] ?? ""}
                      onChange={(e) =>
                        setSelection((p) => ({ ...p, [r.id]: e.target.value }))
                      }
                      disabled={busy}
                    >
                      <option value="">
                        {t("Choose a pending fictional invoice")}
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
                      {t(
                        "Create a pending fictional training invoice before illustrating a discount.",
                      )}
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
                    {t("Record fictional illustration")}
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
