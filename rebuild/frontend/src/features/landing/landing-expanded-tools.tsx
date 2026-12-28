import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  MapPin,
  MessageCircle,
  PhoneCall,
  Pill,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  Users,
} from "lucide-react";
import { NewsletterPreferenceTools } from "../content/structured-article-tools";
import "./landing-expanded-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Overview = {
  counts: {
    doctors: number;
    hospitals: number;
    pharmacies: number;
    laboratories: number;
    publishedHelp: number;
    publishedFeedback: number;
  };
  specialties: { name: string; count: number }[];
  availableDoctors: {
    id: number;
    displayName: string;
    specialty: string;
    city: string;
    nextSlotStartsAt: string;
  }[];
  hospitals: { id: number; name: string; city: string }[];
  articles: {
    id: number;
    title: string;
    summary: string;
    category: string;
    publishedAt: string;
  }[];
  feedback: {
    id: number;
    rating: number;
    comment: string | null;
    createdAt: string;
  }[];
};
type LandingContext = {
  data: Overview | null;
  loading: boolean;
  error: string;
  city: string;
  setCity: (v: string) => void;
  retry: () => void;
};
const Landing = createContext<LandingContext>({
  data: null,
  loading: true,
  error: "",
  city: "",
  setCity: () => {},
  retry: () => {},
});
const time = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
export function LandingOverviewProvider({
  api,
  children,
  enabled = true,
}: {
  api: Api;
  children: ReactNode;
  enabled?: boolean;
}) {
  const [data, setData] = useState<Overview | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [city, setCity] = useState(""),
    [retryKey, retry] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!enabled) {
      setLoading(false);
      setData(null);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    api<Overview>("/demo-public-overview")
      .then((value) => {
        if (alive) setData(value);
      })
      .catch((e) => {
        if (alive) {
          setData(null);
          setError(
            e instanceof Error
              ? e.message
              : "Public training overview unavailable.",
          );
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [api, retryKey, enabled]);
  return (
    <Landing.Provider
      value={{
        data,
        loading,
        error,
        city,
        setCity,
        retry: () => retry((n) => n + 1),
      }}
    >
      {children}
    </Landing.Provider>
  );
}
function Block({
  id,
  title,
  kicker,
  children,
  accent = false,
}: {
  id: string;
  title: string;
  kicker: string;
  children: ReactNode;
  accent?: boolean;
}) {
  return (
    <section
      id={"landing-" + id}
      data-landing-section={id}
      className={
        "landing-section container" + (accent ? " landing-emphasis" : "")
      }
    >
      <div className="landing-heading">
        <span className="kicker">{kicker}</span>
        <h2 id={"landing-title-" + id} tabIndex={-1}>
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}
function Status({ empty, emptyText }: { empty?: boolean; emptyText: string }) {
  const { loading, error, retry } = useContext(Landing);
  if (loading) return <p role="status">Loading synthetic public directory…</p>;
  if (error)
    return (
      <p className="landing-empty" role="status">
        Public training data is unavailable right now.{" "}
        <button type="button" className="button outline" onClick={retry}>
          Retry public overview
        </button>
      </p>
    );
  if (empty) return <p className="landing-empty">{emptyText}</p>;
  return null;
}
function Action({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="button outline landing-action">
      {children}
      <ArrowRight size={17} aria-hidden="true" />
    </Link>
  );
}
function SmallCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Activity;
  title: string;
  children: ReactNode;
}) {
  return (
    <article className="landing-small-card">
      <span className="glyph">
        <Icon aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      {children}
    </article>
  );
}
export function LandingDirectorySearch() {
  const { data, loading, city, setCity } = useContext(Landing),
    [query, setQuery] = useState(""),
    navigate = useNavigate();
  const cities = [
    ...new Set(data?.hospitals.map((h) => h.city).filter(Boolean) ?? []),
  ].sort();
  function doctor(e: FormEvent) {
    e.preventDefault();
    navigate(
      "/doctors" +
        (query.trim() ? "?q=" + encodeURIComponent(query.trim()) : ""),
    );
  }
  function hospital(e: FormEvent) {
    e.preventDefault();
    document.getElementById("landing-title-hospitals")?.focus();
    document.getElementById("landing-hospitals")?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }
  return (
    <Block
      id="search"
      kicker="Explore the directory"
      title="Search by name or chosen city"
    >
      <p>
        Find fictional listed providers, not a medical recommendation. Hospital
        results match a city you choose; no device location or distance is
        inferred.
      </p>
      <div className="landing-search-grid">
        <form className="landing-search-form" onSubmit={doctor}>
          <label>
            Doctor directory search
            <input
              aria-label="Doctor directory search"
              value={query}
              placeholder="Name, specialty or city"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button className="button primary">Search doctor directory</button>
        </form>
        <form className="landing-search-form" onSubmit={hospital}>
          <label>
            Hospital directory city
            <select
              aria-label="Hospital directory city"
              disabled={loading}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">Show listed cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <button className="button outline" disabled={loading}>
            Find listed hospitals
          </button>
        </form>
      </div>
    </Block>
  );
}
export function DecorativePulse() {
  const [reduced, setReduced] = useState(
      () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [playing, setPlaying] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      setReduced(media.matches);
      if (media.matches) setPlaying(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return (
    <figure className="landing-pulse">
      <svg
        viewBox="0 0 560 245"
        role="img"
        aria-label="Decorative heart and abstract pulse illustration. No ECG data or medical interpretation."
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="pulse-grid"
            width="26"
            height="26"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M26 0H0V26"
              stroke="#a5ded6"
              strokeWidth="1"
              fill="none"
              opacity=".33"
            />
          </pattern>
        </defs>
        <rect width="560" height="245" rx="18" fill="#e8f7f5" />
        <rect width="560" height="245" rx="18" fill="url(#pulse-grid)" />
        <path
          d="M280 197 C214 161 150 106 173 55 C193 13 246 26 280 68 C315 26 367 14 387 55 C410 106 346 161 280 197Z"
          fill="#c1eae4"
          stroke="#0f766e"
          strokeWidth="3"
        />
        <path
          d="M24 120H100L124 84L156 153L185 120H221L249 90L274 170L301 77L328 120H365L390 98L414 144L443 120H536"
          fill="none"
          stroke="#155e62"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          className={
            playing && !reduced ? "pulse-lit pulse-running" : "pulse-lit"
          }
          d="M24 120H100L124 84L156 153L185 120H221L249 90L274 170L301 77L328 120H365L390 98L414 144L443 120H536"
          fill="none"
          stroke="#087e70"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength="100"
        />
      </svg>
      <figcaption>
        <strong>Illustrative pulse motif.</strong> Not an ECG recording,
        measurement or medical interpretation.
      </figcaption>
      <button
        type="button"
        className="button outline"
        aria-pressed={playing && !reduced}
        disabled={reduced}
        onClick={() => setPlaying((p) => !p)}
      >
        {reduced
          ? "Motion reduced (static illustration)"
          : playing
            ? "Pause decorative pulse"
            : "Play decorative pulse"}
      </button>
    </figure>
  );
}
export function LandingExpandedTools({
  api,
  signedInDemo,
  signedIn,
}: {
  api: Api;
  signedInDemo: boolean;
  signedIn: boolean;
}) {
  const { data, city } = useContext(Landing);
  const hospitals =
    data?.hospitals.filter((h) => !city || h.city === city) ?? [];
  return (
    <>
      <Block
        id="specialties"
        kicker="Directory categories"
        title="Popular listed specialties"
      >
        <p>
          Shown by the number of actual synthetic directory listings, not
          patient popularity or a suggested treatment.
        </p>
        <Status
          empty={!data?.specialties.length}
          emptyText="No synthetic specialties with listed providers."
        />
        <div className="landing-tag-grid">
          {data?.specialties.map((s) => (
            <Link
              key={s.name}
              to={"/doctors?q=" + encodeURIComponent(s.name)}
              className="landing-tag"
            >
              <Stethoscope size={19} aria-hidden="true" />
              <span>
                {s.name}
                <small>
                  {s.count} synthetic {s.count === 1 ? "listing" : "listings"}
                </small>
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </Block>
      <Block
        id="available-doctors"
        kicker="Training availability"
        title="Currently listed provider times"
      >
        <p>
          These are current, unreserved fictional time slots. Availability can
          change; no real doctor, care or appointment is guaranteed.
        </p>
        <Status
          empty={!data?.availableDoctors.length}
          emptyText="No available synthetic provider slots are currently listed."
        />
        <div className="landing-preview-grid">
          {data?.availableDoctors.map((d) => (
            <SmallCard key={d.id} icon={Stethoscope} title={d.displayName}>
              <p>
                {d.specialty} · {d.city}
              </p>
              <p>{time(d.nextSlotStartsAt)} IST</p>
              <Link
                className="inline-link"
                to={"/doctors?q=" + encodeURIComponent(d.displayName)}
              >
                View training directory
              </Link>
            </SmallCard>
          ))}
        </div>
        <Action to="/doctors">Browse all listed providers</Action>
      </Block>
      <Block
        id="hospitals"
        kicker="City-filtered directory"
        title="Hospitals in a chosen city"
      >
        <p>
          {city
            ? "Selected city: " + city + "."
            : "No city selected; showing the listed public preview."}{" "}
          No device location, distance, travel time, hospital capacity or real
          admission status is inferred.
        </p>
        <Status
          empty={Boolean(data && !hospitals.length)}
          emptyText="No hospitals in this bounded public preview for the selected city. Browse the full directory."
        />
        <div className="landing-preview-grid">
          {hospitals.map((h) => (
            <SmallCard key={h.id} icon={Building2} title={h.name}>
              <p>
                <MapPin size={16} aria-hidden="true" /> {h.city}
              </p>
              <p>Synthetic directory listing only.</p>
            </SmallCard>
          ))}
        </div>
        <Action to="/hospitals">Explore hospital directory</Action>
      </Block>
      <Block id="ai" kicker="Capability status" title="Ask MediSync AI">
        <div className="landing-split">
          <div>
            <p>
              Clinical AI chat, symptom inference, diagnosis and treatment
              recommendations are unavailable. A configured demo administrator
              may request a fixed platform-help topic preview; no health details
              are sent.
            </p>
            <Action to="/help">Read available platform help</Action>
          </div>
          <div className="landing-notice-card">
            <MessageCircle size={32} aria-hidden="true" />
            <h3>Platform guidance only</h3>
            <p>
              Public AI assistant unavailable. Do not enter real medical
              information.
            </p>
          </div>
        </div>
      </Block>
      <Block
        id="how-it-works"
        kicker="Three administrative steps"
        title="How the educational workspace works"
      >
        <div className="landing-preview-grid">
          <SmallCard icon={Users} title="1. Create a demo account">
            <p>
              Start with a synthetic training account and keep real patient
              information out.
            </p>
          </SmallCard>
          <SmallCard icon={CalendarDays} title="2. Choose a practice workflow">
            <p>
              Explore the directory and record a synthetic request or
              measurement.
            </p>
          </SmallCard>
          <SmallCard icon={ShieldCheck} title="3. Review your own records">
            <p>
              Use the account workspace and scoped permissions to manage your
              training data.
            </p>
          </SmallCard>
        </div>
        <Action to={signedIn ? "/dashboard" : "/register"}>
          {signedIn ? "Open your workspace" : "Create a demo account"}
        </Action>
      </Block>
      <Block
        id="passport"
        kicker="Owner-controlled training sharing"
        title="Digital health passport exercise"
      >
        <div className="landing-split">
          <div>
            <p>
              Create a short-lived fictional sharing link containing only
              redacted educational metadata. No clinical record, identity
              information, QR health ID or actual passport is provided.
            </p>
            <Action to={signedInDemo ? "/dashboard/passport" : "/login"}>
              {signedInDemo
                ? "Open demo sharing controls"
                : "Sign in to explore sharing"}
            </Action>
          </div>
          <SmallCard icon={ShieldCheck} title="Temporary access">
            <p>
              Expiry, revocation and scoped access are available in the
              synthetic owner workspace.
            </p>
          </SmallCard>
        </div>
      </Block>
      <Block
        id="online-consultation"
        kicker="Administrative coordination"
        title="Online consultation workflow"
      >
        <p>
          Book a fictional online appointment type and practice scoped local
          messages or review workflows. Actual video telemedicine, diagnosis,
          treatment, prescription and emergency response are unavailable.
        </p>
        <Action to="/doctors">Explore appointment exercises</Action>
      </Block>
      <Block
        id="pharmacy"
        kicker="Nonprescription catalog exercise"
        title="Pharmacy training requests"
      >
        <div className="landing-split">
          <div>
            <p>
              Explore synthetic catalog items, maintain a training wishlist and
              cart, and create local administrative requests. Illustrative
              pricing only; no purchase, stock reservation, dispensing or
              delivery.
            </p>
            <Action to="/pharmacy">Browse pharmacy catalog</Action>
          </div>
          <SmallCard icon={Pill} title="Local request exercise">
            <p>
              Scoped training status, not actual supply or medication guidance.
            </p>
          </SmallCard>
        </div>
      </Block>
      <Block
        id="laboratory"
        kicker="Administrative catalog"
        title="Laboratory package exercises"
      >
        <div className="landing-split">
          <SmallCard icon={FlaskConical} title="Fictional package and date">
            <p>
              Training-only package labels, local proposals and a private
              calendar reminder.
            </p>
          </SmallCard>
          <div>
            <p>
              Browse synthetic laboratory entries and practice administrative
              requests. No clinical test appointments, specimen collection,
              diagnostic result, interpretation or preparation advice.
            </p>
            <Action to="/laboratory">Browse laboratory catalog</Action>
          </div>
        </div>
      </Block>
      <Block
        id="emergency"
        kicker="Official information"
        title="In a real emergency, call 112 in India"
        accent
      >
        <div className="landing-split">
          <div>
            <p>
              MediSync does not dispatch ambulances or provide emergency,
              diagnostic or triage services. Do not rely on the application for
              urgent care.
            </p>
            <Action to="/emergency">View official emergency information</Action>
          </div>
          <a className="landing-emergency-call" href="tel:112">
            <PhoneCall aria-hidden="true" size={26} />
            Call 112 (India)
          </a>
        </div>
      </Block>
      <Block
        id="stats"
        kicker="Actual public demo catalog"
        title="Platform demonstration counts"
      >
        <p>
          Counts are actual eligible synthetic public records, not real users,
          providers, clinical outcomes, transactions, or verified quality
          metrics.
        </p>
        <Status empty={false} emptyText="" />
        {data && (
          <dl className="landing-stat-grid">
            {Object.entries({
              "Listed fictional providers": data.counts.doctors,
              "Synthetic hospitals": data.counts.hospitals,
              "Synthetic pharmacies": data.counts.pharmacies,
              "Synthetic laboratories": data.counts.laboratories,
              "Published platform-help articles": data.counts.publishedHelp,
              "Published synthetic feedback entries":
                data.counts.publishedFeedback,
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v.toLocaleString("en-IN")}</dd>
              </div>
            ))}
          </dl>
        )}
        <DecorativePulse />
      </Block>
      <Block
        id="doctor-benefits"
        kicker="Synthetic professional workspace"
        title="Provider administrative tools"
      >
        <p>
          Practice availability, leave, appointment status, training profile
          revisions, calendar statistics and fictional administrative proposals.
          These are not a licensed practitioner workspace for real care.
        </p>
        <div className="landing-preview-grid">
          <SmallCard icon={CalendarDays} title="Calendar practice">
            <p>
              Review actual scoped synthetic availability and status counts.
            </p>
          </SmallCard>
          <SmallCard icon={ClipboardList} title="Profile revision review">
            <p>
              Educational metadata, not professional credential verification.
            </p>
          </SmallCard>
        </div>
        <Action to={signedIn ? "/dashboard" : "/login"}>
          {signedIn ? "Open role workspace" : "Sign in to a demo workspace"}
        </Action>
      </Block>
      <Block
        id="hospital-benefits"
        kicker="Synthetic organization workspace"
        title="Hospital administrative tools"
      >
        <p>
          Practice scoped intake requests, bed counts, fictional staff
          assignments and equipment exercises. No actual admission, personnel
          management, patient assignment or clinical service.
        </p>
        <div className="landing-preview-grid">
          <SmallCard icon={Building2} title="Scoped training coordination">
            <p>Only authorized synthetic organization records.</p>
          </SmallCard>
          <SmallCard icon={Users} title="Practice staffing">
            <p>Fictional shifts, not real staff schedules or employment.</p>
          </SmallCard>
        </div>
        <Action to="/hospitals">Explore synthetic directory</Action>
      </Block>
      <Block
        id="reviews"
        kicker="Moderated synthetic feedback"
        title="Published demo workflow feedback"
      >
        <p>
          These are moderated educational exercise records only, not genuine
          patient testimonials, independent medical quality ratings or
          endorsements. No fabricated reviews are displayed.
        </p>
        <Status
          empty={!data?.feedback.length}
          emptyText="No moderated synthetic feedback has been published yet."
        />
        <div className="landing-preview-grid">
          {data?.feedback.map((r) => (
            <SmallCard
              key={r.id}
              icon={MessageCircle}
              title={"Synthetic workflow rating: " + r.rating + " / 5"}
            >
              <p>
                Moderated demonstration entry ·{" "}
                {new Date(r.createdAt).toLocaleDateString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}
              </p>
              <p>Not actual patient feedback.</p>
            </SmallCard>
          ))}
        </div>
        <Action to="/reviews">Read published demo feedback</Action>
      </Block>
      <Block
        id="articles"
        kicker="Original platform help"
        title="Platform-help articles"
      >
        <p>
          Published platform navigation, privacy and account guidance only. No
          medical advice or invented medical articles.
        </p>
        <Status
          empty={!data?.articles.length}
          emptyText="No platform-help articles are published yet."
        />
        <div className="landing-preview-grid">
          {data?.articles.map((a) => (
            <SmallCard key={a.id} icon={BookOpen} title={a.title}>
              <p>{a.summary}</p>
              <Link to={"/help/" + a.id} className="inline-link">
                Read platform-help article
              </Link>
            </SmallCard>
          ))}
        </div>
        <Action to="/help">Open the help center</Action>
      </Block>
      <Block
        id="faq"
        kicker="Before you start"
        title="Frequently asked questions"
      >
        <div className="landing-faq">
          {[
            [
              "Is MediSync a real healthcare service?",
              "No. This is an educational demonstration. Real clinical care, medical diagnosis, prescription, payments and emergency dispatch are unavailable.",
            ],
            [
              "Do appointment requests reserve real care?",
              "No. They are local synthetic administrative exercises, not actual booking or care guarantees.",
            ],
            [
              "Can I enter real patient data?",
              "No. Use fictional training data only, and keep access within authorized accounts.",
            ],
            [
              "Are the directory providers verified practitioners?",
              "No. Synthetic metadata may receive an educational review, which is not licensure or credential verification.",
            ],
            [
              "Can I install the demo offline?",
              "On supported devices, the educational public shell can be installed. Only static public offline assets are cached; private account records and API responses are not stored by the app's service worker.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </Block>
      <Block
        id="mobile-pwa"
        kicker="Responsive public shell"
        title="Use MediSync on mobile"
      >
        <div className="landing-split">
          <div>
            <p>
              The educational public site works on mobile browsers. On supported
              browsers, use the browser's install option if offered. Offline
              mode provides only a public static shell; authentication, account
              data and live requests require a connection.
            </p>
            <Action to="/help">Read platform help</Action>
          </div>
          <SmallCard icon={Smartphone} title="Browser-based workspace">
            <p>
              No claim of a native app store release or background clinical
              service.
            </p>
          </SmallCard>
        </div>
      </Block>
      <Block
        id="newsletter"
        kicker="Consent exercise"
        title="Fictional newsletter preference"
      >
        <p>
          Practice a local account opt-in or unsubscribe. No actual newsletter,
          external mail service or real email collection.
        </p>
        {signedInDemo ? (
          <NewsletterPreferenceTools api={api} />
        ) : (
          <Action to="/login">Sign in to manage demo consent</Action>
        )}
      </Block>
    </>
  );
}
