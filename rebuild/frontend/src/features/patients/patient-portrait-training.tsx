import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../i18n/locale-tools";
import { identityText } from "../../i18n/patient-identity-locale";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
const options = {
  theme: ["coral", "ocean", "forest"],
  style: ["round", "square", "diamond"],
  accent: ["none", "star", "leaf"],
} as const;
type Recipe = { [K in keyof typeof options]: (typeof options)[K][number] };
type Result = { recipe: Recipe | null; imageDataUri: string | null };
const path = "/demo-patient-demographics/identity/portrait";
const defaults: Recipe = { theme: "ocean", style: "round", accent: "none" };
export function PatientPortraitTraining({ api }: { api: Api }) {
  const { language } = useLocale();
  const t = (key: string) => identityText(language, key);
  const [draft, setDraft] = useState<Recipe | null>(null);
  const [saved, setSaved] = useState<Result | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    setSaved(null);
    setDraft(null);
    setConfirmed(false);
    setBusy(false);
    setStatus("");
    api<Result>(path)
      .then((r) => {
        if (n === seq.current) {
          setSaved(r);
          setDraft(r.recipe);
        }
      })
      .catch(() => {
        if (n === seq.current) setStatus("Profile unavailable");
      });
    return () => {
      seq.current++;
    };
  }, [api]);
  function change<K extends keyof Recipe>(key: K, value: Recipe[K]) {
    setDraft((p) => ({ ...(p ?? defaults), [key]: value }));
    setConfirmed(false);
    setStatus("");
  }
  async function save() {
    if (!saved || !confirmed || busy) return;
    const n = ++seq.current;
    setBusy(true);
    setConfirmed(false);
    setStatus("");
    try {
      const r = await api<Result>(path, "PATCH", {
        recipe: draft,
        confirmedTraining: true,
      });
      if (n === seq.current) {
        setSaved(r);
        setDraft(r.recipe);
        setStatus("Synthetic portrait saved");
      }
    } catch {
      if (n === seq.current) setStatus("Could not save fictional identity");
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  const labels = {
    theme: "Portrait palette",
    style: "Portrait shape",
    accent: "Portrait accent",
  };
  const image = saved?.imageDataUri;
  // Only server-created bounded SVG data URI is ever passed as an img source.
  const safe =
    image && /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]{1,2048}$/.test(image);
  return (
    <section className="pdt-linked" aria-labelledby="portrait-lab-heading">
      <h3 id="portrait-lab-heading">{t("Synthetic portrait studio")}</h3>
      <p>
        {t(
          "Create a fictional illustration from fixed shapes and colors. No upload or real photograph is accepted.",
        )}
      </p>
      {safe && (
        <div className="pdt-avatar">
          <img
            src={image}
            width="88"
            height="88"
            alt={t("Saved synthetic portrait")}
          />
          <a
            className="button outline"
            href={image}
            download="fictional-portrait.svg"
          >
            {t("Download synthetic portrait")}
          </a>
        </div>
      )}
      {status && <p role="status">{t(status)}</p>}
      {saved && (
        <form
          className="pdt-form"
          aria-label={t("Customize synthetic portrait")}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy} className="pdt-grid">
            <legend>{t("Customize synthetic portrait")}</legend>
            {(Object.keys(options) as (keyof Recipe)[]).map((key) => (
              <label key={key}>
                {t(labels[key])}
                <select
                  value={draft?.[key] ?? ""}
                  onChange={(e) =>
                    change(key, e.target.value as Recipe[typeof key])
                  }
                >
                  {!draft && (
                    <option value="" disabled>
                      {t("Not set")}
                    </option>
                  )}
                  {options[key].map((v) => (
                    <option value={v} key={v}>
                      {t(v[0].toUpperCase() + v.slice(1))}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="button outline"
            disabled={busy}
            onClick={() => {
              setDraft(null);
              setConfirmed(false);
            }}
          >
            {t("Clear synthetic portrait")}
          </button>
          <label className="pdt-check">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            {t("I confirm these are fictional identity details only.")}
          </label>
          <button className="button primary" disabled={!confirmed || busy}>
            {t("Save synthetic portrait")}
          </button>
        </form>
      )}
    </section>
  );
}
