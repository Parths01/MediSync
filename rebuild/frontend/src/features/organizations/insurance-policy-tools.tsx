import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "./insurance-policy-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Id = string | number;
type Dates = {
  validFrom: string;
  validTo: string;
  renewalReminderDate: string;
};
type Policy = Dates & {
  id: Id;
  insurerId: Id;
  insurerName: string;
  reference: string;
  status: "TRACKING" | "ARCHIVED";
  validity: "UPCOMING" | "ACTIVE" | "EXPIRED";
};
type Scenario = "document_check" | "eligibility_exercise" | "status_training";
type Claim = {
  id: Id;
  policyId: Id;
  insurerName: string;
  reference: string;
  scenario: Scenario;
  status: "REQUESTED" | "REVIEWED" | "NEEDS_INFORMATION" | "CANCELLED";
  createdAt: string;
};
type Insurer = { id: Id; name: string; isDemo: boolean };
const date = (offset = 0) =>
  new Date(Date.now() + (offset * 1440 + 330) * 60000)
    .toISOString()
    .slice(0, 10);
const defaults = (): Dates => ({
  validFrom: date(),
  validTo: date(180),
  renewalReminderDate: date(150),
});
const readable = (s: string) => s.toLowerCase().replaceAll("_", " ");
const same = (a: Id, b: Id) => String(a) === String(b);
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Training request unavailable.";
const active = (c: Claim) =>
  c.status === "REQUESTED" || c.status === "NEEDS_INFORMATION";
const scenarios: Record<Scenario, string> = {
  document_check: "Fictional document check (no document upload)",
  eligibility_exercise:
    "Eligibility workflow exercise (no eligibility decision)",
  status_training: "Status tracking rehearsal",
};
function useData(api: Api, patient: boolean) {
  const seq = useRef(0);
  const [state, setState] = useState<{
    loading: boolean;
    error: string;
    policies: Policy[];
    insurers: Insurer[];
    claims: Claim[];
  }>({ loading: true, error: "", policies: [], insurers: [], claims: [] });
  const reload = useCallback(async () => {
    const run = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const [policies, insurers, claims] = await Promise.all([
        patient ? api<Policy[]>("/insurance-policies") : Promise.resolve([]),
        patient ? api<Insurer[]>("/insurers") : Promise.resolve([]),
        api<Claim[]>("/insurance-claims"),
      ]);
      if (run === seq.current)
        setState({
          loading: false,
          error: "",
          policies,
          insurers: insurers.filter((i) => i.isDemo),
          claims,
        });
    } catch (e) {
      if (run === seq.current)
        setState({
          loading: false,
          error: message(e),
          policies: [],
          insurers: [],
          claims: [],
        });
    }
  }, [api, patient]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  return { ...state, reload };
}
function DatesEditor({
  value,
  onChange,
  prefix,
}: {
  value: Dates;
  onChange: (v: Dates) => void;
  prefix: string;
}) {
  return (
    <>
      <label>
        {prefix} valid from (IST)
        <input
          aria-label={prefix + " valid from (IST)"}
          required
          type="date"
          min={date(-365)}
          max={date(730)}
          value={value.validFrom}
          onChange={(e) => onChange({ ...value, validFrom: e.target.value })}
        />
      </label>
      <label>
        {prefix} valid through (IST)
        <input
          aria-label={prefix + " valid through (IST)"}
          required
          type="date"
          min={value.validFrom || date(-365)}
          max={date(730)}
          value={value.validTo}
          onChange={(e) => onChange({ ...value, validTo: e.target.value })}
        />
      </label>
      <label>
        {prefix} renewal reminder date (IST)
        <input
          aria-label={prefix + " renewal reminder date (IST)"}
          required
          type="date"
          min={value.validFrom || date(-365)}
          max={value.validTo || date(730)}
          value={value.renewalReminderDate}
          onChange={(e) =>
            onChange({ ...value, renewalReminderDate: e.target.value })
          }
        />
      </label>
    </>
  );
}
export function InsurancePolicyTools({
  api,
  patient,
}: {
  api: Api;
  patient: boolean;
}) {
  const q = useData(api, patient),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState(""),
    [notice, setNotice] = useState(""),
    [insurerId, setInsurer] = useState(""),
    [dates, setDates] = useState<Dates>(defaults),
    [edit, setEdit] = useState<Id | null>(null),
    [editedDates, setEditedDates] = useState<Dates>(defaults),
    [policyId, setPolicyId] = useState(""),
    [scenario, setScenario] = useState<Scenario>("document_check"),
    [confirmed, setConfirmed] = useState(false);
  const eligible = q.policies.filter(
    (p) =>
      p.status === "TRACKING" &&
      p.validity === "ACTIVE" &&
      !q.claims.some((c) => same(c.policyId, p.id) && active(c)),
  );
  async function action(fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setNotice("");
    setFailure("");
    try {
      await fn();
      setNotice(success);
      await q.reload();
    } catch (e) {
      setFailure(message(e));
    } finally {
      setBusy(false);
    }
  }
  const create = (e: FormEvent) => {
    e.preventDefault();
    void action(async () => {
      await api("/insurance-policies", "POST", {
        insurerId: Number(insurerId),
        ...dates,
      });
      setInsurer("");
      setDates(defaults());
    }, "Fictional tracking record created. No real policy exists.");
  };
  const submitClaim = (e: FormEvent) => {
    e.preventDefault();
    if (!confirmed || !eligible.some((p) => same(p.id, policyId))) return;
    void action(async () => {
      await api("/insurance-claims", "POST", {
        policyId: Number(policyId),
        scenario,
        confirmTraining: true,
      });
      setPolicyId("");
      setConfirmed(false);
    }, "Training scenario requested; no claim submitted.");
  };
  return (
    <section className="panel insurance-policy-tools">
      <span className="kicker">Synthetic insurance training only</span>
      <h2>
        {patient
          ? "Fictional policy tracking"
          : "Assigned fictional claim exercises"}
      </h2>
      <p>
        No real policy, coverage, insurance eligibility, renewal, claim
        submission, approval, settlement, payment or insurer verification is
        performed. Do not enter real policy references, patient details or
        documents. All identifiers are generated locally for the exercise.
      </p>
      {q.loading && <p role="status">Loading fictional insurance workspace…</p>}
      {q.error && (
        <>
          <p role="alert">{q.error}</p>
          <button
            type="button"
            className="button outline"
            onClick={() => void q.reload()}
          >
            Retry training records
          </button>
        </>
      )}
      {failure && <p role="alert">{failure}</p>}
      {notice && <p role="status">{notice}</p>}
      {patient && !q.error && (
        <>
          <form className="insurance-policy-form" onSubmit={create}>
            <label>
              Tracking insurer
              <select
                aria-label="Tracking insurer"
                required
                value={insurerId}
                onChange={(e) => setInsurer(e.target.value)}
              >
                <option value="">Select synthetic insurer</option>
                {q.insurers.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <DatesEditor value={dates} onChange={setDates} prefix="Policy" />
            <button
              className="button primary"
              disabled={busy || q.loading || !q.insurers.length}
            >
              Create fictional tracking record
            </button>
          </form>
          <h3>My fictional policies</h3>
          {!q.loading && !q.policies.length && (
            <p>No fictional tracking records yet.</p>
          )}
          <div className="insurance-policy-list">
            {q.policies.map((p) => {
              const locked = q.claims.some(
                (c) => same(c.policyId, p.id) && active(c),
              );
              return (
                <article key={p.id} data-testid={"fictional-policy-" + p.id}>
                  <h4>{p.reference}</h4>
                  <p>{p.insurerName}</p>
                  <p>
                    Tracking status: {readable(p.status)} · Period:{" "}
                    {readable(p.validity)}
                  </p>
                  <p>
                    {p.validFrom} through {p.validTo} (IST)
                  </p>
                  <p>
                    Renewal reminder: {p.renewalReminderDate} (local tracking
                    only)
                  </p>
                  {locked && (
                    <p>
                      Resolve or cancel the active exercise before editing or
                      archiving this record.
                    </p>
                  )}
                  {p.status === "TRACKING" && !locked && (
                    <div className="insurance-policy-actions">
                      <button
                        type="button"
                        className="button outline"
                        disabled={busy}
                        onClick={() => {
                          setEdit(p.id);
                          setEditedDates({
                            validFrom: p.validFrom,
                            validTo: p.validTo,
                            renewalReminderDate: p.renewalReminderDate,
                          });
                        }}
                      >
                        Edit tracking dates
                      </button>
                      <button
                        type="button"
                        className="button outline"
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await api("/insurance-policies/" + p.id, "DELETE");
                            setEdit(null);
                          }, "Fictional policy tracking archived; record retained.")
                        }
                      >
                        Archive tracking
                      </button>
                    </div>
                  )}
                  {edit !== null &&
                    same(edit, p.id) &&
                    !locked &&
                    p.status === "TRACKING" && (
                      <form
                        className="insurance-policy-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void action(async () => {
                            await api(
                              "/insurance-policies/" + p.id,
                              "PATCH",
                              editedDates,
                            );
                            setEdit(null);
                          }, "Fictional tracking dates updated.");
                        }}
                      >
                        <DatesEditor
                          value={editedDates}
                          onChange={setEditedDates}
                          prefix="Edited policy"
                        />
                        <button className="button primary" disabled={busy}>
                          Save tracking dates
                        </button>
                        <button
                          type="button"
                          className="button outline"
                          onClick={() => setEdit(null)}
                        >
                          Cancel edit
                        </button>
                      </form>
                    )}
                </article>
              );
            })}
          </div>
          <h3>Request a fictional claim scenario</h3>
          <p>
            Choose a current fictional record with no active training scenario.
            The assigned demo reviewer can mark the exercise reviewed or request
            additional information as a training status. No real information or
            document is requested.
          </p>
          <form className="insurance-policy-form" onSubmit={submitClaim}>
            <label>
              Current fictional policy
              <select
                aria-label="Current fictional policy"
                required
                value={policyId}
                onChange={(e) => {
                  setPolicyId(e.target.value);
                  setConfirmed(false);
                }}
              >
                <option value="">Select current tracking record</option>
                {eligible.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.reference} · {p.insurerName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Training scenario
              <select
                aria-label="Training scenario"
                value={scenario}
                onChange={(e) => {
                  setScenario(e.target.value as Scenario);
                  setConfirmed(false);
                }}
              >
                {Object.entries(scenarios).map(([id, label]) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="check-row insurance-confirm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm this is a fictional administrative exercise, not a real
              claim.
            </label>
            <button
              className="button primary"
              disabled={
                busy ||
                q.loading ||
                !confirmed ||
                !eligible.some((p) => same(p.id, policyId))
              }
            >
              Request training scenario
            </button>
          </form>
        </>
      )}
      <h3>
        {patient
          ? "My fictional claim exercises"
          : "Assigned training scenario status"}
      </h3>
      {!q.loading && !q.error && !q.claims.length && (
        <p>No training scenario records.</p>
      )}
      <div className="insurance-policy-list">
        {q.claims.map((c) => (
          <article key={c.id} data-testid={"fictional-claim-" + c.id}>
            <h4>{c.reference}</h4>
            <p>
              {c.insurerName} · {scenarios[c.scenario]}
            </p>
            <p data-testid="claim-training-status">
              Training status: {readable(c.status)}
            </p>
            {c.status === "NEEDS_INFORMATION" && (
              <p>
                This status is practice only; no documents or actual policy
                details should be supplied.
              </p>
            )}
            <div className="insurance-policy-actions">
              {patient && active(c) && (
                <button
                  type="button"
                  className="button outline"
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () =>
                        api("/insurance-claims/" + c.id + "/status", "PATCH", {
                          status: "CANCELLED",
                        }),
                      "Training scenario cancelled.",
                    )
                  }
                >
                  Cancel training scenario
                </button>
              )}
              {!patient && active(c) && (
                <>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      void action(
                        () =>
                          api(
                            "/insurance-claims/" + c.id + "/status",
                            "PATCH",
                            { status: "REVIEWED" },
                          ),
                        "Training exercise reviewed; no approval or coverage decision.",
                      )
                    }
                  >
                    Mark exercise reviewed
                  </button>
                  {c.status === "REQUESTED" && (
                    <button
                      type="button"
                      className="button outline"
                      disabled={busy}
                      onClick={() =>
                        void action(
                          () =>
                            api(
                              "/insurance-claims/" + c.id + "/status",
                              "PATCH",
                              { status: "NEEDS_INFORMATION" },
                            ),
                          "Training information-needed status recorded.",
                        )
                      }
                    >
                      Mark training information needed
                    </button>
                  )}
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
