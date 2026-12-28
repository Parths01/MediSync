import { useEffect, useId, useRef, useState } from "react";
import { useLocale, type Locale } from "../../i18n/locale-tools";
import {
  loadTrainingDirectory,
  PublicTrainingDirectoryError,
  type TrainingDirectoryFailure,
  type TrainingDirectoryFilters,
  type TrainingDirectoryKind,
  type TrainingDirectoryPage,
} from "./public-training-directory-api";
import "./public-training-directory-tools.css";

const initialFilters: TrainingDirectoryFilters = {
  q: "",
  city: "",
  status: "all",
  sort: "title",
  limit: 10,
};

const titles: Record<TrainingDirectoryKind, [string, string, string, string]> =
  {
    hospital: [
      "Fictional hospital directory",
      "काल्पनिक अस्पताल निर्देशिका",
      "काल्पनिक रुग्णालय निर्देशिका",
      "કાલ્પનિક હોસ્પિટલ સૂચિ",
    ],
    pharmacy: [
      "Fictional pharmacy directory",
      "काल्पनिक फार्मेसी निर्देशिका",
      "काल्पनिक औषधालय निर्देशिका",
      "કાલ્પનિક ફાર્મસી સૂચિ",
    ],
    laboratory: [
      "Fictional laboratory directory",
      "काल्पनिक प्रयोगशाला निर्देशिका",
      "काल्पनिक प्रयोगशाळा निर्देशिका",
      "કાલ્પનિક પ્રયોગશાળા સૂચિ",
    ],
  };
const words = {
  browse: [
    "Browse fictional directory",
    "काल्पनिक निर्देशिका देखें",
    "काल्पनिक निर्देशिका पाहा",
    "કાલ્પનિક સૂચિ જુઓ",
  ],
  close: [
    "Close fictional directory",
    "काल्पनिक निर्देशिका बंद करें",
    "काल्पनिक निर्देशिका बंद करा",
    "કાલ્પનિક સૂચિ બંધ કરો",
  ],
  notice: [
    "This optional training directory contains fictional organization labels only. A training verification marker is not real accreditation, service availability, or a recommendation.",
    "इस वैकल्पिक प्रशिक्षण निर्देशिका में केवल काल्पनिक संस्थाओं के नाम हैं। प्रशिक्षण सत्यापन वास्तविक मान्यता, सेवा उपलब्धता या अनुशंसा नहीं है।",
    "या ऐच्छिक प्रशिक्षण निर्देशिकेत फक्त काल्पनिक संस्थांची नावे आहेत. प्रशिक्षण पडताळणी म्हणजे खरी मान्यता, सेवा उपलब्धता किंवा शिफारस नाही.",
    "આ વૈકલ્પિક તાલીમ સૂચિમાં ફક્ત કાલ્પનિક સંસ્થાનાં નામ છે. તાલીમ ચકાસણી વાસ્તવિક માન્યતા, સેવા ઉપલબ્ધતા કે ભલામણ નથી.",
  ],
  name: [
    "Literal organization name search",
    "संस्था के नाम में शाब्दिक खोज",
    "संस्थेच्या नावात अक्षरशः शोध",
    "સંસ્થાના નામમાં શબ્દશઃ શોધ",
  ],
  city: [
    "Exact city filter",
    "शहर का सटीक फ़िल्टर",
    "शहराचा अचूक फिल्टर",
    "શહેરનું ચોક્કસ ફિલ્ટર",
  ],
  status: [
    "Training verification filter",
    "प्रशिक्षण सत्यापन फ़िल्टर",
    "प्रशिक्षण पडताळणी फिल्टर",
    "તાલીમ ચકાસણી ફિલ્ટર",
  ],
  all: [
    "All training markers",
    "सभी प्रशिक्षण संकेत",
    "सर्व प्रशिक्षण चिन्हे",
    "બધા તાલીમ સૂચકો",
  ],
  verified: [
    "Training marker present",
    "प्रशिक्षण संकेत मौजूद",
    "प्रशिक्षण चिन्ह आहे",
    "તાલીમ સૂચક હાજર",
  ],
  unverified: [
    "Training marker absent",
    "प्रशिक्षण संकेत अनुपस्थित",
    "प्रशिक्षण चिन्ह नाही",
    "તાલીમ સૂચક ગેરહાજર",
  ],
  sort: ["Directory sort", "निर्देशिका क्रम", "निर्देशिका क्रम", "સૂચિ ક્રમ"],
  alphabetical: [
    "Alphabetical name",
    "नाम का वर्णक्रम",
    "नावाचा वर्णक्रम",
    "નામનો વર્ણક્રમ",
  ],
  recent: ["Newest first", "नवीनतम पहले", "नवीनतम आधी", "નવીનતમ પહેલાં"],
  oldest: ["Oldest first", "पुराने पहले", "जुने आधी", "જૂના પહેલાં"],
  size: [
    "Directory page size",
    "निर्देशिका पेज का आकार",
    "निर्देशिका पृष्ठाचा आकार",
    "સૂચિ પાનાનું કદ",
  ],
  load: [
    "Show fictional listings",
    "काल्पनिक सूचियाँ दिखाएँ",
    "काल्पनिक नोंदी दाखवा",
    "કાલ્પનિક નોંધો બતાવો",
  ],
  cancel: [
    "Cancel directory request",
    "निर्देशिका अनुरोध रद्द करें",
    "निर्देशिका विनंती रद्द करा",
    "સૂચિ વિનંતી રદ કરો",
  ],
  loading: [
    "Loading fictional directory…",
    "काल्पनिक निर्देशिका लोड हो रही है…",
    "काल्पनिक निर्देशिका लोड होत आहे…",
    "કાલ્પનિક સૂચિ લોડ થઈ રહી છે…",
  ],
  empty: [
    "No matching fictional listings.",
    "कोई मेल खाती काल्पनिक सूची नहीं।",
    "जुळणारी काल्पनिक नोंद नाही.",
    "મેળ ખાતી કાલ્પનિક નોંધ નથી.",
  ],
  cityUnknown: [
    "City unavailable",
    "शहर उपलब्ध नहीं",
    "शहर उपलब्ध नाही",
    "શહેર ઉપલબ્ધ નથી",
  ],
  only: [
    "Fictional training only",
    "केवल काल्पनिक प्रशिक्षण",
    "फक्त काल्पनिक प्रशिक्षण",
    "ફક્ત કાલ્પનિક તાલીમ",
  ],
  previous: [
    "Previous directory page",
    "पिछला निर्देशिका पेज",
    "मागील निर्देशिका पृष्ठ",
    "પાછલું સૂચિ પાનું",
  ],
  next: [
    "Next directory page",
    "अगला निर्देशिका पेज",
    "पुढील निर्देशिका पृष्ठ",
    "આગલું સૂચિ પાનું",
  ],
  total: [
    "matching fictional listings",
    "मेल खाती काल्पनिक सूचियाँ",
    "जुळणाऱ्या काल्पनिक नोंदी",
    "મેળ ખાતી કાલ્પનિક નોંધો",
  ],
  page: ["Page", "पेज", "पृष्ठ", "પાનું"],
  limit: [
    "Directory page limit reached. Narrow the name or city filter.",
    "निर्देशिका पेज की सीमा पहुँच गई। नाम या शहर का फ़िल्टर संकीर्ण करें।",
    "निर्देशिका पृष्ठ मर्यादा गाठली. नाव किंवा शहराचा फिल्टर संकुचित करा.",
    "સૂચિ પાનાની મર્યાદા પહોંચી. નામ અથવા શહેરનું ફિલ્ટર સંકુચિત કરો.",
  ],
  filters: [
    "Check the bounded directory filters.",
    "निर्देशिका के सीमित फ़िल्टर जाँचें।",
    "निर्देशिकेचे मर्यादित फिल्टर तपासा.",
    "સૂચિના મર્યાદિત ફિલ્ટર તપાસો.",
  ],
  unavailable: [
    "This fictional directory is unavailable.",
    "यह काल्पनिक निर्देशिका उपलब्ध नहीं है।",
    "ही काल्पनिक निर्देशिका उपलब्ध नाही.",
    "આ કાલ્પનિક સૂચિ ઉપલબ્ધ નથી.",
  ],
  connection: [
    "Unable to load fictional listings. Try again.",
    "काल्पनिक सूचियाँ लोड नहीं हुईं। फिर प्रयास करें।",
    "काल्पनिक नोंदी लोड झाल्या नाहीत. पुन्हा प्रयत्न करा.",
    "કાલ્પનિક નોંધો લોડ થઈ નથી. ફરી પ્રયાસ કરો.",
  ],
} satisfies Record<string, [string, string, string, string]>;
const localeIndex: Record<Locale, number> = { en: 0, hi: 1, mr: 2, gu: 3 };

export function PublicTrainingDirectoryTools({
  kind,
}: {
  kind: TrainingDirectoryKind;
}) {
  // A public-route kind change always clears the previous result and aborts
  // its pending request, even if React preserves the parent route component.
  return <TrainingDirectoryContent key={kind} kind={kind} />;
}

function TrainingDirectoryContent({ kind }: { kind: TrainingDirectoryKind }) {
  const { language } = useLocale();
  const lang = localeIndex[language];
  const text = (key: keyof typeof words) => words[key][lang];
  const title = titles[kind][lang];
  const bodyId = useId();
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [filters, setFilters] =
    useState<TrainingDirectoryFilters>(initialFilters);
  const [result, setResult] = useState<TrainingDirectoryPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TrainingDirectoryFailure | null>(null);
  const pending = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
      pending.current?.abort();
    },
    [],
  );
  function cancel() {
    sequence.current++;
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setResult(null);
    setError(null);
  }
  function change<K extends keyof TrainingDirectoryFilters>(
    key: K,
    value: TrainingDirectoryFilters[K],
  ) {
    cancel();
    setFilters((previous) => ({ ...previous, [key]: value }));
  }
  async function load(page: number) {
    const generation = ++sequence.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const data = await loadTrainingDirectory(
        kind,
        filters,
        page,
        controller.signal,
      );
      if (generation === sequence.current && !controller.signal.aborted)
        setResult(data);
    } catch (e) {
      if (generation === sequence.current && !controller.signal.aborted)
        setError(
          e instanceof PublicTrainingDirectoryError ? e.reason : "connection",
        );
    } finally {
      if (generation === sequence.current) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  function toggle() {
    if (open) {
      cancel();
      setFilters(initialFilters);
      setOpen(false);
    } else {
      setOpen(true);
      void load(1);
    }
  }
  return (
    <section className="panel ptd-panel" aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <p>{text("notice")}</p>
      <button
        type="button"
        className="button outline"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={toggle}
      >
        {text(open ? "close" : "browse")}
      </button>
      <div id={bodyId} hidden={!open}>
        {open && (
          <>
            <form
              className="ptd-filters"
              aria-label={title + " " + text("sort")}
              onSubmit={(e) => {
                e.preventDefault();
                void load(1);
              }}
            >
              <label>
                {text("name")}
                <input
                  type="search"
                  maxLength={100}
                  value={filters.q}
                  onChange={(e) => change("q", e.target.value)}
                />
              </label>
              <label>
                {text("city")}
                <input
                  type="search"
                  maxLength={100}
                  value={filters.city}
                  onChange={(e) => change("city", e.target.value)}
                />
              </label>
              <label>
                {text("status")}
                <select
                  aria-label={text("status")}
                  value={filters.status}
                  onChange={(e) =>
                    change(
                      "status",
                      e.target.value as TrainingDirectoryFilters["status"],
                    )
                  }
                >
                  <option value="all">{text("all")}</option>
                  <option value="TRAINING_VERIFIED">{text("verified")}</option>
                  <option value="TRAINING_UNVERIFIED">
                    {text("unverified")}
                  </option>
                </select>
              </label>
              <label>
                {text("sort")}
                <select
                  aria-label={text("sort")}
                  value={filters.sort}
                  onChange={(e) =>
                    change(
                      "sort",
                      e.target.value as TrainingDirectoryFilters["sort"],
                    )
                  }
                >
                  <option value="title">{text("alphabetical")}</option>
                  <option value="recent">{text("recent")}</option>
                  <option value="oldest">{text("oldest")}</option>
                </select>
              </label>
              <label>
                {text("size")}
                <select
                  aria-label={text("size")}
                  value={filters.limit}
                  onChange={(e) => change("limit", Number(e.target.value))}
                >
                  {[1, 5, 10, 20, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? text("loading") : text("load")}
              </button>
              {busy && (
                <button
                  type="button"
                  className="button outline"
                  onClick={cancel}
                >
                  {text("cancel")}
                </button>
              )}
            </form>
            {busy && <p role="status">{text("loading")}</p>}
            {error && <p role="alert">{text(error)}</p>}
            {result && (
              <>
                <p role="status">
                  {result.meta.total} {text("total")} · {text("page")}{" "}
                  {result.meta.page}
                </p>
                {result.items.length ? (
                  <div className="directory-grid ptd-results">
                    {result.items.map((item) => (
                      <article className="doctor-card" key={item.id}>
                        <div className="doctor-info">
                          <h3>{item.name}</h3>
                          <p>{item.city || text("cityUnknown")}</p>
                          <span className="badge warning">{text("only")}</span>
                          <p>
                            {text(
                              item.trainingVerified ? "verified" : "unverified",
                            )}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p>{text("empty")}</p>
                )}
                {result.meta.page >= 100 && result.meta.hasMore && (
                  <p role="status">{text("limit")}</p>
                )}
                <div className="ptd-actions">
                  <button
                    type="button"
                    className="button outline"
                    disabled={busy || result.meta.page <= 1}
                    onClick={() => void load(result.meta.page - 1)}
                  >
                    {text("previous")}
                  </button>
                  <button
                    type="button"
                    className="button outline"
                    disabled={
                      busy || !result.meta.hasMore || result.meta.page >= 100
                    }
                    onClick={() => void load(result.meta.page + 1)}
                  >
                    {text("next")}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
