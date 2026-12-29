import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { patientSettingsText } from "../../i18n/patient-settings-locale";
import { useCallback, useEffect, useRef, useState } from "react";
import { Sun, Moon, Leaf, Waves, UserRound } from "lucide-react";
import "./patient-demographic-training-tools.css";
import { PatientIdentityTraining } from "./patient-identity-training";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Profile = {
  avatar: "sun" | "moon" | "leaf" | "wave" | null;
  trainingDob: "1990-01-15" | "2000-06-15" | "2005-09-15" | null;
  gender: "woman" | "man" | "non_binary" | "prefer_not_to_say" | null;
  bloodGroup: "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-" | null;
  heightCm: number | null;
  weightKg: number | null;
  allergyLabel: "TRAINING_ALLERGY_A" | "TRAINING_ALLERGY_B" | null;
  conditionLabel: "TRAINING_CONDITION_A" | "TRAINING_CONDITION_B" | null;
  historyLabel: "TRAINING_HISTORY_A" | "TRAINING_HISTORY_B" | null;
};
type Data = {
  profile: Profile & { updatedAt: string | null };
  linked: {
    emailVerified: boolean;
    language: "en" | "hi" | "mr" | "gu";
    timezone: "Asia/Kolkata" | "UTC";
    textScale: "standard" | "large";
    reducedMotion: boolean;
    highContrast: boolean;
    addressConfigured: boolean;
    contactConfigured: boolean;
    preferredContact: "in_app" | "email_placeholder";
    trackingInsuranceCount: number;
  };
  notice: string;
};
const empty: Profile = {
  avatar: null,
  trainingDob: null,
  gender: null,
  bloodGroup: null,
  heightCm: null,
  weightKg: null,
  allergyLabel: null,
  conditionLabel: null,
  historyLabel: null,
};
const avatars = { sun: Sun, moon: Moon, leaf: Leaf, wave: Waves };
const path = "/demo-patient-demographics";
const fixedOptions = {
  avatar: ["sun", "moon", "leaf", "wave"],
  trainingDob: ["1990-01-15", "2000-06-15", "2005-09-15"],
  gender: ["woman", "man", "non_binary", "prefer_not_to_say"],
  bloodGroup: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
  heightCm: Array.from({ length: 13 }, (_, i) => 140 + i * 5),
  weightKg: Array.from({ length: 17 }, (_, i) => 40 + i * 5),
  allergyLabel: ["TRAINING_ALLERGY_A", "TRAINING_ALLERGY_B"],
  conditionLabel: ["TRAINING_CONDITION_A", "TRAINING_CONDITION_B"],
  historyLabel: ["TRAINING_HISTORY_A", "TRAINING_HISTORY_B"],
} as const;
const fields: { key: keyof Profile; label: string }[] = [
  { key: "avatar", label: "Illustrative avatar" },
  { key: "trainingDob", label: "Fictional birth date" },
  { key: "gender", label: "Fictional gender preset" },
  { key: "bloodGroup", label: "Simulated blood group" },
  { key: "heightCm", label: "Simulated height (cm)" },
  { key: "weightKg", label: "Simulated weight (kg)" },
  { key: "allergyLabel", label: "Fictional allergy marker" },
  { key: "conditionLabel", label: "Fictional condition marker" },
  { key: "historyLabel", label: "Fictional history marker" },
];
const human = (s: string) =>
  s
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const lang = { en: "English", hi: "Hindi", mr: "Marathi", gu: "Gujarati" };
const yes = (b: boolean) => (b ? "Recorded" : "Not recorded");
export function PatientDemographicTrainingTools({ api }: { api: Api }) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => patientSettingsText(language, key, baseT);
  const [data, setData] = useState<Data | null>(null),
    [draft, setDraft] = useState<Profile>(empty),
    [confirmed, setConfirmed] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const seq = useRef(0);
  const adopt = (actual: Data) => {
    setData(actual);
    const { updatedAt, ...profile } = actual.profile;
    setDraft(profile);
    setConfirmed(false);
  };
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setData(null);
    setSuccess("");
    setError("");
    setConfirmed(false);
    try {
      const actual = await api<Data>(path);
      if (n === seq.current) adopt(actual);
    } catch (e) {
      if (n === seq.current)
        setError(
          e instanceof Error ? e.message : "Could not read fictional presets.",
        );
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void refresh();
    return () => {
      seq.current++;
    };
  }, [refresh]);
  async function save() {
    if (!confirmed || busy || !data) return;
    const n = ++seq.current;
    setBusy(true);
    setError("");
    setSuccess("");
    setConfirmed(false);
    try {
      const actual = await api<Data>(path, "PATCH", {
        ...draft,
        confirmedTraining: true,
      });
      if (n === seq.current) {
        adopt(actual);
        setSuccess("Fictional demographic presets saved.");
      }
    } catch (e) {
      if (n === seq.current)
        setError(
          e instanceof Error ? e.message : "Could not save fictional presets.",
        );
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  const Avatar = draft.avatar ? avatars[draft.avatar] : UserRound;
  const linked = data?.linked;
  return (
    <section
      className="panel pdt-panel"
      aria-labelledby="pdt-title"
      aria-busy={busy || loading}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <header className="pdt-head">
        <div>
          <span className="kicker">{t("Fictional profile exercise")}</span>
          <h2 id="pdt-title">{t("Fictional demographic training presets")}</h2>
        </div>
        <button
          className="button outline"
          disabled={loading || busy}
          onClick={() => void refresh()}
        >
          {t("Refresh fictional demographic presets")}
        </button>
      </header>
      <p>
        {t(
          "Use only these fixed illustrative choices. Never enter a real identity, medical history, allergy, blood group or body measurement. These values are not clinical records and provide no medical advice, diagnosis or identity verification.",
        )}
      </p>
      {loading && <p role="status">{t("Loading fictional presets…")}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {success && <p role="status">{t(success)}</p>}
      {data && (
        <>
          <p>{t(data.notice)}</p>
          <form
            className="pdt-form"
            aria-label={t("Edit fictional demographic training presets")}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div
              className="pdt-avatar"
              aria-label={t("Illustrative avatar preview")}
            >
              <Avatar size={38} aria-hidden="true" />
              <p>
                {draft.avatar
                  ? t(human(draft.avatar)) + " " + t("avatar preview")
                  : t("No avatar selected")}
              </p>
            </div>
            <div className="pdt-grid">
              {fields.map(({ key, label }) => (
                <label key={key}>
                  {t(label)}
                  <select
                    aria-label={t(label)}
                    value={draft[key] ?? ""}
                    disabled={busy}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const value =
                        raw === ""
                          ? null
                          : key === "heightCm" || key === "weightKg"
                            ? Number(raw)
                            : raw;
                      setDraft((old) => ({ ...old, [key]: value }));
                      setConfirmed(false);
                    }}
                  >
                    <option value="">{t("Not set")}</option>
                    {fixedOptions[key].map((v) => (
                      <option key={v} value={v}>
                        {key === "avatar" ||
                        key === "gender" ||
                        key.endsWith("Label")
                          ? t(human(String(v)))
                          : key === "trainingDob" && language !== "en"
                            ? new Intl.DateTimeFormat(dateLocale(language), {
                                dateStyle: "medium",
                                timeZone: "UTC",
                              }).format(new Date(String(v) + "T00:00:00Z"))
                            : typeof v === "number"
                              ? new Intl.NumberFormat(
                                  dateLocale(language),
                                ).format(v)
                              : v}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={() => {
                setDraft({ ...empty });
                setConfirmed(false);
              }}
            >
              {t("Clear all preset selections")}
            </button>
            <p>
              {t(
                "Clear sets all nine presets to “Not set”; confirm and save to persist. Linked settings below are unchanged.",
              )}
            </p>
            <label className="pdt-check">
              <input
                type="checkbox"
                disabled={busy}
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t("I confirm these are fictional training choices only.")}
            </label>
            <button className="button primary" disabled={!confirmed || busy}>
              {t("Save fictional demographic presets")}
            </button>
          </form>
          <p>
            {data.profile.updatedAt
              ? t("Last saved:") +
                " " +
                new Date(data.profile.updatedAt).toLocaleString(
                  dateLocale(language),
                  {
                    timeZone: "Asia/Kolkata",
                  },
                ) +
                " IST"
              : t("No fictional demographic preset save recorded.")}
          </p>
          {linked && (
            <section
              className="pdt-linked"
              aria-label={t("Linked read-only workspace summaries")}
            >
              <h3>{t("Linked workspace summaries")}</h3>
              <p>
                {t(
                  "Read-only existing settings, managed separately. Contact and address values are not shown.",
                )}
              </p>
              <dl>
                {(
                  [
                    ["Account email verification", yes(linked.emailVerified)],
                    ["Interface language", lang[linked.language]],
                    ["Display timezone", linked.timezone],
                    ["Text size", human(linked.textScale)],
                    ["Reduced motion", linked.reducedMotion ? "On" : "Off"],
                    ["Higher contrast", linked.highContrast ? "On" : "Off"],
                    [
                      "Fictional address metadata",
                      yes(linked.addressConfigured),
                    ],
                    [
                      "Fictional contact metadata",
                      yes(linked.contactConfigured),
                    ],
                    ["Preferred contact", human(linked.preferredContact)],
                    [
                      "Tracked insurance exercises",
                      linked.trackingInsuranceCount,
                    ],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{t(label)}</dt>
                    <dd>
                      {typeof value === "number"
                        ? new Intl.NumberFormat(dateLocale(language)).format(
                            value,
                          )
                        : t(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </>
      )}
      <PatientIdentityTraining api={api} />
    </section>
  );
}
