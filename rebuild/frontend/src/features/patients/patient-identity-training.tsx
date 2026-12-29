import { PatientPortraitTraining } from "./patient-portrait-training";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../i18n/locale-tools";
import { identityText } from "../../i18n/patient-identity-locale";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Portrait = "coral" | "ocean" | "forest";
type Profile = {
  alias: string | null;
  birthDate: string | null;
  phone: string | null;
  portrait: Portrait | null;
  historyEvent: string | null;
  historyDate: string | null;
};
const path = "/demo-patient-demographics/identity";
const empty: Profile = {
  alias: null,
  birthDate: null,
  phone: null,
  portrait: null,
  historyEvent: null,
  historyDate: null,
};
const palette = {
  coral: ["#FDE8D8", "#9F1239"],
  ocean: ["#DBEAFE", "#075985"],
  forest: ["#D1FAE5", "#065F46"],
};
export function PatientIdentityTraining({ api }: { api: Api }) {
  const { language } = useLocale();
  const t = (key: string) => identityText(language, key);
  const [draft, setDraft] = useState<Profile>(empty);
  const [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    setReady(false);
    setConfirmed(false);
    setBusy(false);
    setDraft(empty);
    setError("");
    setStatus("");
    api<Profile & { updatedAt: string | null }>(path)
      .then((p) => {
        if (n !== seq.current) return;
        const { updatedAt: _updatedAt, ...profile } = p;
        setDraft(profile);
        setReady(true);
      })
      .catch((e) => {
        if (n === seq.current)
          setError(e instanceof Error ? e.message : "Profile unavailable");
      });
    return () => {
      seq.current++;
    };
  }, [api]);
  function change<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft((p) => ({ ...p, [key]: value }));
    setConfirmed(false);
    setStatus("");
  }
  async function save() {
    if (!confirmed || busy || !ready) return;
    const n = ++seq.current;
    setBusy(true);
    setConfirmed(false);
    setError("");
    setStatus("");
    try {
      const result = await api<Profile & { updatedAt: string | null }>(
        path,
        "PATCH",
        { ...draft, confirmedTraining: true },
      );
      if (n === seq.current) {
        const { updatedAt: _updatedAt, ...profile } = result;
        setDraft(profile);
        setStatus("Fictional identity saved");
      }
    } catch (e) {
      if (n === seq.current)
        setError(
          e instanceof Error ? e.message : "Could not save fictional identity",
        );
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  const [bg, ink] = palette[draft.portrait ?? "ocean"];
  return (
    <section aria-labelledby="identity-heading" className="pdt-linked">
      <h3 id="identity-heading">
        {t("Private fictional patient identity exercise")}
      </h3>
      <p>
        {t(
          "Use a made-up training alias, date, non-dialable contact token and illustrative portrait only. Never supply actual names, photos, contact numbers or medical history. No contact or clinical services are triggered.",
        )}
      </p>
      {status && <p role="status">{t(status)}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {!ready && !error && (
        <p role="status">{t("Loading fictional identity\u2026")}</p>
      )}
      {ready && (
        <form
          className="pdt-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          aria-label={t("Edit fictional identity")}
        >
          <div className="pdt-avatar">
            {draft.portrait ? (
              <svg
                role="img"
                aria-label={t(
                  draft.portrait + " fictional illustrated portrait",
                )}
                width="88"
                height="88"
                viewBox="0 0 88 88"
              >
                <rect width="88" height="88" rx="22" fill={bg} />
                <circle cx="44" cy="34" r="18" fill="#D49D78" />
                <path
                  d="M25 35 Q20 8 44 10 Q68 10 63 35 L55 26 Q42 28 30 23 Z"
                  fill={ink}
                />
                <path d="M9 88 Q12 59 44 59 Q76 59 79 88" fill={ink} />
                <circle cx="38" cy="34" r="2" fill="#38291F" />
                <circle cx="50" cy="34" r="2" fill="#38291F" />
                <path
                  d="M39 43 Q44 47 49 43"
                  fill="none"
                  stroke="#38291F"
                  strokeWidth="1.8"
                />
              </svg>
            ) : (
              <p>{t("No fictional illustrated portrait selected")}</p>
            )}
          </div>
          <fieldset disabled={busy} className="pdt-grid">
            <legend>{t("Fictional identity details")}</legend>
            <label>
              {t("Training alias")}
              <input
                value={draft.alias ?? ""}
                pattern="Demo Patient [A-Z0-9]{1,12}"
                placeholder="Demo Patient A123"
                maxLength={25}
                onChange={(e) => change("alias", e.target.value || null)}
              />
            </label>
            <label>
              {t("Training birth date")}
              <input
                type="date"
                min="1900-01-01"
                max={new Date().toISOString().slice(0, 10)}
                value={draft.birthDate ?? ""}
                onChange={(e) => change("birthDate", e.target.value || null)}
              />
            </label>
            <label>
              {t("Non-dialable training contact")}
              <input
                value={draft.phone ?? ""}
                pattern="DEMO-000-[0-9]{4}"
                placeholder="DEMO-000-1234"
                maxLength={13}
                onChange={(e) => change("phone", e.target.value || null)}
              />
            </label>
            <label>
              {t("Illustrated training portrait")}
              <select
                value={draft.portrait ?? ""}
                onChange={(e) =>
                  change(
                    "portrait",
                    (e.target.value || null) as Portrait | null,
                  )
                }
              >
                <option value="">{t("Not set")}</option>
                <option value="coral">{t("Coral")}</option>
                <option value="ocean">{t("Ocean")}</option>
                <option value="forest">{t("Forest")}</option>
              </select>
            </label>
            <label>
              {t("Fictional history event")}
              <select
                value={draft.historyEvent ?? ""}
                onChange={(e) => change("historyEvent", e.target.value || null)}
              >
                <option value="">{t("Not set")}</option>
                <option value="TRAINING_VISIT">{t("Training visit")}</option>
                <option value="TRAINING_PROCEDURE">
                  {t("Training procedure")}
                </option>
                <option value="TRAINING_REVIEW">{t("Training review")}</option>
              </select>
            </label>
            <label>
              {t("Fictional history date")}
              <input
                type="date"
                min={draft.birthDate ?? "1900-01-01"}
                max={new Date().toISOString().slice(0, 10)}
                required={!!draft.historyEvent}
                value={draft.historyDate ?? ""}
                onChange={(e) => change("historyDate", e.target.value || null)}
              />
            </label>
          </fieldset>
          <button
            type="button"
            className="button outline"
            disabled={busy}
            onClick={() => {
              setDraft(empty);
              setConfirmed(false);
              setStatus("");
            }}
          >
            {t("Clear fictional identity")}
          </button>
          <label className="pdt-check">
            <input
              type="checkbox"
              disabled={busy}
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            {t("I confirm these are fictional identity details only.")}
          </label>
          <button className="button primary" disabled={!confirmed || busy}>
            {t("Save fictional identity")}
          </button>
        </form>
      )}
      <PatientPortraitTraining api={api} />
    </section>
  );
}
