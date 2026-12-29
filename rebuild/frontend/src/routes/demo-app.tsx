import {
  legacyRouteMappings,
  retiredLegacyRoutes,
  safeWorkspaceReturn,
  type LegacyRoute,
} from "./legacy-routes";
import { BookingReviewReceipt } from "../features/scheduling/booking-review-tools";
import { DemoBookingReview } from "../features/scheduling/booking-review-tools";
import { NotificationRealtimeTools } from "../features/messaging/notification-realtime-tools";
import {
  LandingOverviewProvider,
  LandingDirectorySearch,
  LandingExpandedTools,
} from "../features/landing/landing-expanded-tools";
import {
  StructuredArticleEditor,
  StructuredArticleBody,
  NewsletterPreferenceTools,
} from "../features/content/structured-article-tools";
import {
  PatientServiceFeedbackTools,
  ProviderServiceFeedbackTools,
  PublicServiceFeedback,
  AdminServiceFeedbackTools,
} from "../features/content/service-feedback-tools";
import {
  DirectoryMatchTools,
  QueueEstimateTools,
} from "../features/scheduling/directory-queue-tools";
import {
  LocaleProvider,
  LanguageSelector,
  useLocale,
  dateLocale,
  type Locale,
} from "../i18n/locale-tools";
import {
  ArticleLibrary,
  ArticleLibraryActions,
  ArticleScheduleTools,
  ReviewEditTools,
  PublicReviewTools,
  ProviderReviewTools,
  AdminReviewModerationTools,
} from "../features/content/editorial-extended-tools";
import {
  useSupportWorkflowQueue,
  SupportWorkflowControls,
  SupportOwnerDetails,
  AdminOperationsTools,
} from "../features/messaging/workflow-extended-tools";
import { GlobalSearchTools } from "../features/search/global-search-tools";
import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  createContext,
  useContext,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Navigate,
  useNavigate,
  useLocation,
  useParams,
} from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  HeartPulse,
  House,
  LogOut,
  Menu,
  Pill,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
  X,
  FileText,
  Plus,
  CalendarClock,
  MapPin,
  Sparkles,
  CircleAlert,
  Moon,
  Sun,
  HeartHandshake,
  FlaskConical,
  Building2,
  Users,
  Share2,
  Download,
  BedDouble,
  Settings,
  MessageCircle,
  Paperclip,
  BookOpen,
  Star,
  AlertTriangle,
  PhoneCall,
  Bookmark,
  LockKeyhole,
  MonitorSmartphone,
  TrendingUp,
} from "lucide-react";
import { applyMetadata } from "../platform/metadata";
import { takeActionToken } from "../platform/action-fragment";

import { lazyPanel } from "../components/lazy-panel";
const TheatreRehearsalTools = lazyPanel(() =>
  import("../features/organizations/theatre-rehearsal-tools").then(
    (x) => x.TheatreRehearsalTools,
  ),
);
const DemoCouponTools = lazyPanel(() =>
  import("../features/organizations/demo-coupon-tools").then(
    (x) => x.DemoCouponTools,
  ),
);
const CanonicalOperationTools = lazyPanel(() =>
  import("../features/organizations/canonical-operation-tools").then(
    (x) => x.CanonicalOperationTools,
  ),
);
const CanonicalMetadataTools = lazyPanel(() =>
  import("../features/organizations/canonical-metadata-tools").then(
    (x) => x.CanonicalMetadataTools,
  ),
);
const CanonicalWorkloadTools = lazyPanel(() =>
  import("../features/organizations/canonical-workload-tools").then(
    (x) => x.CanonicalWorkloadTools,
  ),
);
const BloodBankRehearsalTools = lazyPanel(() =>
  import("../features/organizations/blood-bank-rehearsal-tools").then(
    (x) => x.BloodBankRehearsalTools,
  ),
);
const PublicTrainingDirectoryTools = lazyPanel(() =>
  import("../features/organizations/public-training-directory-tools").then(
    (x) => x.PublicTrainingDirectoryTools,
  ),
);
const AdvancedSearchTools = lazyPanel(() =>
  import("../features/search/advanced-search-tools").then(
    (m) => m.AdvancedSearchTools,
  ),
);

// Dashboard-only features are fetched on demand; public-shared modules remain eager.
const PatientComprehensiveOverview = lazyPanel(() =>
  import("../features/patients/patient-comprehensive-overview").then(
    (x) => x.PatientComprehensiveOverview,
  ),
);
const ProviderFeeExerciseTools = lazyPanel(() =>
  import("../features/providers/provider-fee-exercise-tools").then(
    (x) => x.ProviderFeeExerciseTools,
  ),
);
const OwnerListExplorer = lazyPanel(() =>
  import("../features/patients/owner-list-explorer").then(
    (x) => x.OwnerListExplorer,
  ),
);
const SyntheticMediaRehearsal = lazyPanel(() =>
  import("../features/messaging/synthetic-media-rehearsal").then(
    (x) => x.SyntheticMediaRehearsal,
  ),
);
const NavigationHelpTools = lazyPanel(() =>
  import("../features/search/navigation-help-tools").then(
    (x) => x.NavigationHelpTools,
  ),
);
const HospitalJourneyTools = lazyPanel(() =>
  import("../features/organizations/hospital-journey-tools").then(
    (x) => x.HospitalJourneyTools,
  ),
);
const PatientDemographicTrainingTools = lazyPanel(() =>
  import("../features/patients/patient-demographic-training-tools").then(
    (x) => x.PatientDemographicTrainingTools,
  ),
);
const PatientPreferencesTools = lazyPanel(() =>
  import("../features/patients/patient-preference-tools").then(
    (x) => x.PatientPreferencesTools,
  ),
);
const PatientAccessibilityController = lazyPanel(() =>
  import("../features/patients/patient-preference-tools").then(
    (x) => x.PatientAccessibilityController,
  ),
);
const DemoEventDuePreferenceTools = lazyPanel(() =>
  import("../features/messaging/demo-event-due-preference-tools").then(
    (x) => x.DemoEventDuePreferenceTools,
  ),
);
const DemoEventDeliveryTools = lazyPanel(() =>
  import("../features/messaging/demo-event-delivery-tools").then(
    (x) => x.DemoEventDeliveryTools,
  ),
);
const DemoEventStatusTools = lazyPanel(() =>
  import("../features/messaging/demo-event-delivery-tools").then(
    (x) => x.DemoEventStatusTools,
  ),
);
const RoleDashboardTools = lazyPanel(() =>
  import("../features/admin/role-dashboard-tools").then(
    (x) => x.RoleDashboardTools,
  ),
);
const AdminAccountGovernanceTools = lazyPanel(() =>
  import("../features/admin/admin-account-governance-tools").then(
    (x) => x.AdminAccountGovernanceTools,
  ),
);
const TrainingInvoiceTools = lazyPanel(() =>
  import("../features/organizations/training-invoice-branch-tools").then(
    (module) => module.TrainingInvoiceTools,
  ),
);
const OrganizationBranchReportTools = lazyPanel(() =>
  import("../features/organizations/training-invoice-branch-tools").then(
    (module) => module.OrganizationBranchReportTools,
  ),
);
const ProviderProfileTools = lazyPanel(() =>
  import("../features/providers/provider-extended-tools").then(
    (module) => module.ProviderProfileTools,
  ),
);
const ProviderProfileReviewTools = lazyPanel(() =>
  import("../features/providers/provider-extended-tools").then(
    (module) => module.ProviderProfileReviewTools,
  ),
);
const ProviderCalendarExtendedTools = lazyPanel(() =>
  import("../features/providers/provider-extended-tools").then(
    (module) => module.ProviderCalendarExtendedTools,
  ),
);
const ProviderPlanTools = lazyPanel(() =>
  import("../features/providers/provider-extended-tools").then(
    (module) => module.ProviderPlanTools,
  ),
);
const AdminOperationsControlTools = lazyPanel(() =>
  import("../features/admin/admin-operations-control-tools").then(
    (module) => module.AdminOperationsControlTools,
  ),
);
const DescriptiveHealthTools = lazyPanel(() =>
  import("../features/patients/descriptive-health-tools").then(
    (module) => module.DescriptiveHealthTools,
  ),
);
const FamilyScheduleTools = lazyPanel(() =>
  import("../features/patients/family-reminder-completion").then(
    (module) => module.FamilyScheduleTools,
  ),
);
const ReminderCompletionTools = lazyPanel(() =>
  import("../features/patients/family-reminder-completion").then(
    (module) => module.ReminderCompletionTools,
  ),
);
const PharmacyCartTools = lazyPanel(() =>
  import("../features/organizations/cart-package-tools").then(
    (module) => module.PharmacyCartTools,
  ),
);
const LabPackageTools = lazyPanel(() =>
  import("../features/organizations/cart-package-tools").then(
    (module) => module.LabPackageTools,
  ),
);
const DemoSecurityAlerts = lazyPanel(() =>
  import("../features/patients/security-vaccination-tools").then(
    (module) => module.DemoSecurityAlerts,
  ),
);
const DemoVaccinationTools = lazyPanel(() =>
  import("../features/patients/security-vaccination-tools").then(
    (module) => module.DemoVaccinationTools,
  ),
);
const PharmacySupplyTools = lazyPanel(() =>
  import("../features/organizations/supply-assignment-tools").then(
    (module) => module.PharmacySupplyTools,
  ),
);
const LabAssignmentTools = lazyPanel(() =>
  import("../features/organizations/supply-assignment-tools").then(
    (module) => module.LabAssignmentTools,
  ),
);
const HospitalAdministrationTools = lazyPanel(() =>
  import("../features/organizations/hospital-administration-tools").then(
    (module) => module.HospitalAdministrationTools,
  ),
);
const RecordVersionTools = lazyPanel(() =>
  import("../features/patients/record-draft-tools").then(
    (module) => module.RecordVersionTools,
  ),
);
const EducationalDraftHistoryTools = lazyPanel(() =>
  import("../features/patients/record-draft-tools").then(
    (module) => module.EducationalDraftHistoryTools,
  ),
);
const InsurancePolicyTools = lazyPanel(() =>
  import("../features/organizations/insurance-policy-tools").then(
    (module) => module.InsurancePolicyTools,
  ),
);
const DemoReadinessTools = lazyPanel(() =>
  import("../features/organizations/readiness-billing-tools").then(
    (module) => module.DemoReadinessTools,
  ),
);
const DemoBillingTools = lazyPanel(() =>
  import("../features/organizations/readiness-billing-tools").then(
    (module) => module.DemoBillingTools,
  ),
);
const AdminReportTools = lazyPanel(() =>
  import("../features/admin/admin-report-tools").then(
    (module) => module.AdminReportTools,
  ),
);
const SupportAnalyticsTools = lazyPanel(() =>
  import("../features/admin/admin-report-tools").then(
    (module) => module.SupportAnalyticsTools,
  ),
);
const RealtimeThreadTools = lazyPanel(() =>
  import("../features/messaging/realtime-tools").then(
    (module) => module.RealtimeThreadTools,
  ),
);
const PatientProfileTools = lazyPanel(() =>
  import("../features/patients/profile-extended-tools").then(
    (module) => module.PatientProfileTools,
  ),
);
const DemoPassportPdf = lazyPanel(() =>
  import("../features/patients/profile-extended-tools").then(
    (module) => module.DemoPassportPdf,
  ),
);
const ProviderCalendarTools = lazyPanel(() =>
  import("../features/scheduling/calendar-checkin-tools").then(
    (module) => module.ProviderCalendarTools,
  ),
);
const DemoCheckInToken = lazyPanel(() =>
  import("../features/scheduling/calendar-checkin-tools").then(
    (module) => module.DemoCheckInToken,
  ),
);
const DemoCheckInStaff = lazyPanel(() =>
  import("../features/scheduling/calendar-checkin-tools").then(
    (module) => module.DemoCheckInStaff,
  ),
);
const PharmacyInventoryTools = lazyPanel(() =>
  import("../features/organizations/operational-extended-tools").then(
    (module) => module.PharmacyInventoryTools,
  ),
);
const LabSampleTools = lazyPanel(() =>
  import("../features/organizations/operational-extended-tools").then(
    (module) => module.LabSampleTools,
  ),
);
const HospitalOperationsTools = lazyPanel(() =>
  import("../features/organizations/operational-extended-tools").then(
    (module) => module.HospitalOperationsTools,
  ),
);
const InAppDeliveryTools = lazyPanel(() =>
  import("../features/messaging/inapp-delivery-tools").then(
    (module) => module.InAppDeliveryTools,
  ),
);
const HealthExtendedTools = lazyPanel(() =>
  import("../features/patients/patient-extended-tools").then(
    (module) => module.HealthExtendedTools,
  ),
);
const ReminderExtendedTools = lazyPanel(() =>
  import("../features/patients/patient-extended-tools").then(
    (module) => module.ReminderExtendedTools,
  ),
);

type User = {
  id: number | string;
  email: string;
  displayName: string;
  role: string;
  isDemo: boolean;
  emailVerified?: boolean;
};
type Doctor = {
  id: number | string;
  displayName: string;
  specialty: string;
  city: string;
  bio: string;
  feePaise: number;
  isDemo: boolean;
};
type Slot = { id: number | string; startsAt: string; endsAt: string };
type Appt = {
  id: number | string;
  doctorName: string;
  doctorId?: number | string;
  patientName?: string;
  startsAt: string;
  endsAt: string;
  status: string;
  consultationType: string;
  reason: string;
  hasReviewReceipt?: boolean | number;
};
type Row = Record<string, unknown>;
type Profile = {
  displayName: string;
  phone: string;
  city: string;
  preferredLanguage: string;
};
class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function rawApi<T>(
  path: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const opts: RequestInit = {
    method,
    signal,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  };
  let response: Response;
  try {
    response = await fetch("/api/v1" + path, opts);
  } catch {
    signal?.throwIfAborted();
    throw new ApiError(
      "Could not connect to MediSync. Check your connection and try again.",
      0,
    );
  }
  let result: any;
  try {
    result = await response.json();
  } catch {
    signal?.throwIfAborted();
    throw new ApiError(
      "MediSync is temporarily unavailable. Please try again.",
      response.status,
    );
  }
  if (!response.ok || result.success === false)
    throw new ApiError(
      result.message || "The request could not be completed.",
      response.status,
    );
  return result.data as T;
}
let refreshFlight: Promise<unknown> | null = null;
async function refreshSession() {
  if (!refreshFlight) {
    refreshFlight = rawApi("/auth/refresh", "POST").finally(() => {
      refreshFlight = null;
    });
  }
  return refreshFlight;
}
async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  try {
    return await rawApi<T>(path, method, data, signal);
  } catch (e) {
    signal?.throwIfAborted();
    if (
      e instanceof ApiError &&
      e.status === 401 &&
      (!path.startsWith("/auth/") ||
        (e.message === "Authentication required" &&
          (path === "/auth/sessions" ||
            path === "/auth/login-history" ||
            path.startsWith("/auth/mfa/") ||
            path.startsWith("/auth/sessions/"))))
    ) {
      await refreshSession();
      signal?.throwIfAborted();
      return rawApi<T>(path, method, data, signal);
    }
    throw e;
  }
}
async function reauthApi(path: string, data: unknown) {
  try {
    return await rawApi(path, "POST", data);
  } catch (e) {
    if (
      e instanceof ApiError &&
      e.status === 401 &&
      e.message === "Authentication required"
    ) {
      await refreshSession();
      return rawApi(path, "POST", data);
    }
    throw e;
  }
}
function useLoad<T>(path: string | null) {
  const seq = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ path, data: null, loading: Boolean(path), error: "" });
  const reload = useCallback(async () => {
    const run = ++seq.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    if (!path) {
      setState({ path, data: null, loading: false, error: "" });
      return;
    }
    setState({ path, data: null, loading: true, error: "" });
    try {
      const data = await api<T>(path, "GET", undefined, controller.signal);
      if (run === seq.current)
        setState({ path, data, loading: false, error: "" });
    } catch (e) {
      if (run === seq.current)
        setState({ path, data: null, loading: false, error: message(e) });
    }
  }, [path]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
      pending.current?.abort();
    };
  }, [reload]);
  return {
    ...(state.path === path
      ? state
      : { path, data: null, loading: Boolean(path), error: "" }),
    reload,
  };
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please try again.";
const asText = (value: unknown, fallback = "—") =>
  value === null || value === undefined || value === ""
    ? fallback
    : String(value);
const localTime = (value: unknown, language: Locale = "en") => {
  if (!value) return "—";
  const dt = new Date(String(value));
  return Number.isNaN(dt.getTime())
    ? String(value)
    : dt.toLocaleString(dateLocale(language), {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      });
};
const statusLabel = (value: unknown) =>
  asText(value)
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const formatINR = (paise: number, language: Locale = "en") =>
  Number.isFinite(Number(paise))
    ? new Intl.NumberFormat(dateLocale(language), {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(Number(paise) / 100)
    : "Fee unavailable";
function Logo() {
  const { t } = useLocale();
  return (
    <Link to="/" className="logo">
      <img src="/assets/medisync-mark.svg" alt="" />
      <span>
        Medi<span>Sync</span>
        <small>{t("Healthcare, connected.")}</small>
      </span>
    </Link>
  );
}
type AuthValue = {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};
const Auth = createContext<AuthValue>({
  user: null,
  loading: true,
  refresh: async () => {},
  logout: async () => {},
});
function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      setUser(await api<User>("/auth/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        try {
          await refreshSession();
          setUser(await api<User>("/auth/me"));
        } catch {
          setUser(null);
        }
      } else setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <Auth.Provider
      value={{
        user,
        loading,
        refresh,
        logout: async () => {
          await api("/auth/logout", "POST");
          setUser(null);
        },
      }}
    >
      <LocaleProvider api={api} user={user} authLoading={loading}>
        {children}
      </LocaleProvider>
    </Auth.Provider>
  );
}
function LogoHero() {
  const { t } = useLocale();
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="orbit orbit-one" />
      <div className="orbit orbit-two" />
      <div className="hero-art-glow" />
      <div className="hero-medical-object">
        <img
          className="hero-heart-render"
          src="/assets/brand/heart-glass-640.webp"
          srcSet="/assets/brand/heart-glass-640.webp 640w, /assets/brand/heart-glass-1000.webp 1000w"
          sizes="(max-width: 760px) 65vw, (max-width: 1050px) 35vw, 410px"
          width={640}
          height={640}
          alt=""
          fetchPriority="high"
          decoding="async"
        />
      </div>
      <svg
        className="hero-ecg"
        viewBox="0 0 560 100"
        preserveAspectRatio="none"
        focusable="false"
      >
        <path
          className="hero-ecg-base"
          d="M0 50H105L126 36L149 50H192L216 80L242 10L265 69L289 50H338L363 42L385 50H560"
        />
        <path
          className="hero-ecg-pulse"
          pathLength="100"
          d="M0 50H105L126 36L149 50H192L216 80L242 10L265 69L289 50H338L363 42L385 50H560"
        />
      </svg>
      <div className="hero-float float-top">
        <div className="glyph">
          <CalendarDays />
        </div>
        <div>
          <strong>{t("Appointments")}</strong>
          <small>{t("Choose a time that works")}</small>
        </div>
      </div>
      <div className="hero-float float-right">
        <div className="glyph blue">
          <ShieldCheck />
        </div>
        <div>
          <strong>{t("Your privacy")}</strong>
          <small>{t("Control how you share")}</small>
        </div>
      </div>
      <div className="hero-float float-bottom">
        <div className="glyph mint">
          <Activity />
        </div>
        <div>
          <strong>{t("Your daily wellbeing")}</strong>
          <small>{t("Track your own health readings")}</small>
        </div>
      </div>
    </div>
  );
}
function ThemeToggle() {
  const { t } = useLocale();
  const [dark, setDark] = useState(
    () => localStorage.getItem("medisync-theme") === "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("medisync-theme", dark ? "dark" : "light");
  }, [dark]);
  return (
    <button
      className="icon-button"
      aria-label={t(dark ? "Switch to light theme" : "Switch to dark theme")}
      onClick={() => setDark((v) => !v)}
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
function Header() {
  const { t } = useLocale();
  const { user } = useContext(Auth);
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="public-header">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {t("Skip to content")}
      </a>
      <div className="header-inner">
        <Logo />
        <button
          className="icon-button mobile-menu"
          onClick={() => setOpen((v) => !v)}
          aria-label={t("Toggle navigation")}
          ref={toggleRef}
          aria-controls="public-navigation"
          aria-expanded={open}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          id="public-navigation"
          className={open ? "public-nav show" : "public-nav"}
          aria-label={t("Main navigation")}
          onClick={() => setOpen(false)}
        >
          <NavLink to="/" end>
            {t("Home")}
          </NavLink>
          <NavLink to="/doctors">{t("Find doctors")}</NavLink>
          <NavLink to="/hospitals">{t("Hospitals")}</NavLink>
          <NavLink to="/pharmacy">{t("Pharmacy")}</NavLink>
          <NavLink to="/laboratory">{t("Laboratories")}</NavLink>
          <a href="/#care">{t("Care services")}</a>
          <NavLink to="/help">{t("Help")}</NavLink>
          <NavLink to="/emergency">{t("Emergency info")}</NavLink>
        </nav>
        <div className="header-actions">
          <GlobalSearchTools
            api={api}
            privateEnabled={Boolean(user?.isDemo && user.role === "patient")}
          />
          <ThemeToggle />
          {user ? (
            <Link className="button primary" to="/dashboard">
              {t("My dashboard")} <ArrowRight size={17} />
            </Link>
          ) : (
            <>
              <Link className="text-link" to="/login">
                {t("Sign in")}
              </Link>
              <Link className="button primary" to="/register">
                {t("Get started")} <ArrowRight size={16} />
              </Link>
            </>
          )}
        </div>
      </div>
      <LanguageSelector />
    </header>
  );
}
function Footer() {
  const { t } = useLocale();
  return (
    <footer className="footer" data-landing-section="footer">
      <div>
        <Logo />
        <p>{t("Better-organized healthcare, one step at a time.")}</p>
      </div>
      <div>
        <strong>{t("Explore")}</strong>
        <Link to="/doctors">{t("Find doctors")}</Link>
        <Link to="/register">{t("Create an account")}</Link>
        <Link to="/login">{t("Sign in")}</Link>
        <Link to="/help">{t("Platform help")}</Link>
        <Link to="/reviews">{t("Demo reviews")}</Link>
        <Link to="/emergency">{t("Emergency information")}</Link>
        <Link to="/hospitals">{t("Hospitals")}</Link>
        <Link to="/pharmacy">{t("Pharmacy")}</Link>
        <Link to="/laboratory">{t("Laboratories")}</Link>
      </div>
      <div>
        <strong>{t("Important")}</strong>
        <span>{t("Not an emergency or diagnostic service.")}</span>
        <span>{t("Use only supported, verified care services.")}</span>
        <span>{t("Never enter another person's private data.")}</span>
        <Link to="/dashboard/account">{t("Account and data")}</Link>
        <Link to="/dashboard/security">{t("Security and sessions")}</Link>
        <span>
          Educational demonstration only. No genuine clinical care, purchase or
          emergency dispatch.
        </span>
      </div>
      <p className="copyright">© {new Date().getFullYear()} MediSync</p>
    </footer>
  );
}
const features = [
  {
    icon: Stethoscope,
    title: "Find a doctor",
    body: "Explore the available directory and appointment slots.",
    to: "/doctors",
    cta: "Explore doctors",
  },
  {
    icon: CalendarDays,
    title: "Manage appointments",
    body: "Book, review and cancel your consultations in one place.",
    to: "/dashboard/appointments",
    cta: "View appointments",
  },
  {
    icon: ClipboardList,
    title: "Your health record",
    body: "Organize your personal notes and manage your information.",
    to: "/dashboard/records",
    cta: "Open records",
  },
  {
    icon: HeartPulse,
    title: "Everyday wellbeing",
    body: "Keep your own measurements and medicine reminders together.",
    to: "/dashboard/health",
    cta: "Track wellbeing",
  },
  {
    icon: Pill,
    title: "Pharmacy requests",
    body: "Review the catalog and request nonprescription items. No checkout or delivery.",
    to: "/pharmacy",
    cta: "Browse pharmacy catalog",
  },
  {
    icon: FlaskConical,
    title: "Laboratory requests",
    body: "Explore available administrative test requests; clinical interpretation is unavailable.",
    to: "/laboratory",
    cta: "Browse laboratory catalog",
  },
];
function Home({ publicDemo }: { publicDemo: boolean }) {
  const { t, language } = useLocale();
  const { user } = useContext(Auth);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  return (
    <>
      <Header />
      <LandingOverviewProvider api={api} enabled={publicDemo}>
        <main id="main-content" tabIndex={-1}>
          <section
            className="hero container landing-hero"
            data-enter="true"
            data-landing-section="hero"
          >
            <div className="hero-copy">
              <div className="pill">
                <span className="dot" />{" "}
                {t("Your personal healthcare workspace")}
              </div>
              <h1>
                {language === "en" ? "Your Health." : t("Your health.")}
                <br />
                {t("Connected.")}
                <br />
                <span>{t("Simplified.")}</span>
              </h1>
              <p>
                {t(
                  "Manage appointments, personal health notes and everyday wellbeing in one intelligent, organized platform.",
                )}
              </p>
              <form
                className="hero-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  navigate("/doctors?q=" + encodeURIComponent(q));
                }}
              >
                <Search size={21} />
                <input
                  aria-label={t("Search doctors and specialties")}
                  placeholder={t("Search doctors, specialties or cities")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <button className="button primary" type="submit">
                  {t("Search")} <ArrowRight size={18} />
                </button>
              </form>
              <div className="hero-actions">
                <Link to="/doctors" className="button primary large">
                  {language === "en"
                    ? "Book an Appointment"
                    : t("Book appointment")}{" "}
                  <ArrowRight size={18} />
                </Link>
                <a href="#care" className="button outline large">
                  {t("Explore MediSync")}
                </a>
                <a href="#landing-ai" className="button outline large">
                  {t("Ask MediSync AI")}
                </a>
              </div>
              <p className="small-note">
                <ShieldCheck size={17} />{" "}
                {t(
                  "Your information stays within authorized account workflows.",
                )}
              </p>
            </div>
            <LogoHero />
          </section>
          {publicDemo && <LandingDirectorySearch />}
          <section
            className="service-section container"
            id="care"
            data-landing-section="services"
          >
            <div className="section-heading">
              <div>
                <span className="kicker">{t("In one place")}</span>
                <h2>{t("Make your healthcare simpler.")}</h2>
                <p>{t("Practical tools for the moments that matter.")}</p>
              </div>
              <Link to="/dashboard" className="text-link">
                {t("Your workspace")} <ChevronRight size={17} />
              </Link>
            </div>
            <div className="feature-grid">
              {features.map(({ icon: Icon, title, body, to, cta }) => (
                <article className="feature" key={t(title)}>
                  <span className="glyph">
                    <Icon />
                  </span>
                  <h3>{t(title)}</h3>
                  <p>{t(body)}</p>
                  <Link className="inline-link" to={to}>
                    {t(cta)}
                    <ChevronRight size={17} />
                  </Link>
                </article>
              ))}
            </div>
          </section>
          {publicDemo && (
            <LandingExpandedTools
              api={api}
              signedInDemo={Boolean(user?.isDemo)}
              signedIn={Boolean(user)}
            />
          )}
          <section
            className="care-band container"
            data-landing-section="registration"
          >
            <div>
              <div className="pill light">
                <ShieldCheck size={17} /> {t("Designed around your privacy")}
              </div>
              <h2>{t("Care belongs in your hands.")}</h2>
              <p>
                {t(
                  "Start with your account, explore your care options and keep your health information organized. Clinical and external services are enabled only where verified.",
                )}
              </p>
            </div>
            <Link className="button pale large" to="/register">
              {t("Create an account")} <ArrowRight />
            </Link>
          </section>
        </main>
      </LandingOverviewProvider>
      <Footer />
    </>
  );
}
function Feedback({ error, success }: { error?: string; success?: string }) {
  const { t } = useLocale();
  return (
    <>
      {error && (
        <div className="feedback error" role="alert">
          <CircleAlert size={19} />
          {t(error)}
        </div>
      )}
      {success && (
        <div className="feedback success" role="status">
          <Check size={19} />
          {success}
        </div>
      )}
    </>
  );
}
function Waiting() {
  const { t } = useLocale();
  return (
    <div className="waiting" role="status">
      <span className="spinner" /> {t("Loading your information…")}
    </div>
  );
}
function Empty({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="empty">
      <span className="glyph">
        <ClipboardList />
      </span>
      <h3>{t(title)}</h3>
      <p>{t(body)}</p>
      {children}
    </div>
  );
}
function Login({ register = false }: { register?: boolean }) {
  const { t } = useLocale();
  const navigate = useNavigate(),
    auth = useContext(Auth),
    location = useLocation();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [needsMfa, setNeedsMfa] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (needsMfa) codeInput.current?.focus();
  }, [needsMfa]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api("/auth/" + (register ? "register" : "login"), "POST", {
        email: form.get("email"),
        password: form.get("password"),
        ...(register
          ? { displayName: form.get("name") }
          : needsMfa
            ? { mfaCode: String(form.get("mfaCode") || "").trim() }
            : {}),
      });
      await auth.refresh();
      navigate(
        safeWorkspaceReturn(
          (location.state as { from?: unknown } | null)?.from,
        ),
        {
          replace: true,
        },
      );
    } catch (e) {
      if (
        !register &&
        e instanceof ApiError &&
        e.status === 428 &&
        e.message === "Two-factor authentication required"
      ) {
        setNeedsMfa(true);
        setError("");
      } else {
        setError(message(e));
        if (codeInput.current) codeInput.current.value = "";
      }
    } finally {
      setBusy(false);
    }
  };
  if (auth.user)
    return (
      <Navigate
        to={safeWorkspaceReturn(
          (location.state as { from?: unknown } | null)?.from,
        )}
        replace
      />
    );
  return (
    <>
      <Header />
      <main className="auth-layout container" id="main-content" tabIndex={-1}>
        <aside className="auth-aside">
          <div className="pill light">
            <HeartHandshake size={19} /> {t("Welcome to MediSync")}
          </div>
          <h1>
            {t("All your health,")}
            <br />
            {t("one place.")}
          </h1>
          <p>
            {t(
              "Find care, organize information and keep track of your everyday wellbeing.",
            )}
          </p>
          <div className="auth-art" aria-hidden="true">
            <img
              src="/assets/brand/heart-glass-640.webp"
              alt=""
              width={640}
              height={640}
              decoding="async"
            />
          </div>
        </aside>
        <section className="auth-card">
          <span className="kicker">
            {register ? t("Your account starts here") : t("Good to see you")}
          </span>
          <h1>{register ? t("Create your account") : t("Welcome back")}</h1>
          <p>
            {register
              ? t("Register a patient account to get started.")
              : t("Sign in to your MediSync workspace.")}
          </p>
          <Feedback
            error={error}
            success={
              typeof (location.state as any)?.securityNotice === "string"
                ? (location.state as any).securityNotice
                : undefined
            }
          />
          <form className="form" onSubmit={submit}>
            {register && (
              <label>
                {t("Full name")}
                <input
                  name="name"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={120}
                />
              </label>
            )}
            <label>
              {t("Email address")}
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                onChange={() => {
                  if (needsMfa) setNeedsMfa(false);
                }}
              />
            </label>
            <label>
              {t("Password")}
              <input
                name="password"
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                onChange={() => {
                  if (needsMfa) setNeedsMfa(false);
                }}
                required
                minLength={register ? 12 : 1}
                maxLength={72}
              />
              {register && (
                <small>
                  {t(
                    "Use a strong, unique password of at least 12 characters.",
                  )}
                </small>
              )}
            </label>
            {needsMfa && !register && (
              <>
                <div className="notice">
                  {t(
                    "Two-factor authentication is required. Enter a current authenticator code or an unused backup code. No session has been created yet.",
                  )}
                </div>
                <label>
                  {t("Two-factor code")}
                  <input
                    ref={codeInput}
                    name="mfaCode"
                    type="password"
                    autoComplete="one-time-code"
                    required
                    maxLength={24}
                  />
                </label>
              </>
            )}
            <button
              type="submit"
              className="button primary large"
              disabled={busy}
            >
              {busy
                ? t("Please wait…")
                : register
                  ? t("Create patient account")
                  : t("Sign in")}
              <ArrowRight size={18} />
            </button>
          </form>
          {!register && (
            <p>
              <Link className="inline-link" to="/recover-password">
                {t("Recover demo account password")}
              </Link>
            </p>
          )}
          <p>
            {register ? t("Already have an account?") : t("New to MediSync?")}{" "}
            <Link
              className="inline-link"
              to={register ? "/login" : "/register"}
            >
              {register ? t("Sign in") : t("Create an account")}
            </Link>
          </p>
          <p className="fine-print">
            <ShieldCheck size={16} />{" "}
            {t(
              "Do not use real sensitive medical information in a demo environment.",
            )}
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
function Doctors({
  inside = false,
  advancedEnabled = false,
}: {
  inside?: boolean;
  advancedEnabled?: boolean;
}) {
  const { t, language } = useLocale();
  const navigate = useNavigate(),
    location = useLocation(),
    auth = useContext(Auth);
  const initial = new URLSearchParams(location.search).get("q") || "";
  const [q, setQ] = useState(initial),
    [city, setCity] = useState(""),
    [specialty, setSpecialty] = useState(""),
    [criteria, setCriteria] = useState(
      initial ? "?q=" + encodeURIComponent(initial) : "",
    ),
    [doctor, setDoctor] = useState<Doctor | null>(null),
    [slot, setSlot] = useState(""),
    [reason, setReason] = useState(""),
    [consultation, setConsultation] = useState("in_person"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const list = useLoad<Doctor[]>("/doctors" + criteria),
    slots = useLoad<Slot[]>(doctor ? "/doctors/" + doctor.id + "/slots" : null);
  const favorites = useFavorites(auth.user?.role === "patient");
  const reviewedDemo = Boolean(
    auth.user?.isDemo && auth.user.role === "patient" && doctor?.isDemo,
  );
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (city.trim()) p.set("city", city.trim());
    if (specialty.trim()) p.set("specialty", specialty.trim());
    setCriteria(p.size ? "?" + p : "");
    setDoctor(null);
  };
  const book = async (e: FormEvent) => {
    e.preventDefault();
    if (reviewedDemo) return;
    setError("");
    setSuccess("");
    if (!auth.user) {
      navigate("/login", { state: { from: "/dashboard/doctors" } });
      return;
    }
    if (auth.user.role.toLowerCase() !== "patient") {
      setError("Only patient accounts can book an appointment.");
      return;
    }
    if (!slot || !slots.data?.some((x) => String(x.id) === slot)) {
      setError("Choose a currently available time slot first.");
      return;
    }
    setBusy(true);
    try {
      await api("/appointments", "POST", {
        slotId: slot,
        consultationType: consultation,
        reason,
      });
      setSuccess(
        "Appointment request saved. Check your appointments for its current status.",
      );
      setSlot("");
      setReason("");
      void slots.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const contents = (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Care directory")}</span>
          <h1>{t("Find the right doctor.")}</h1>
          <p>
            {t(
              "Search the available directory and choose a suitable appointment time.",
            )}
          </p>
        </div>
      </div>
      {(advancedEnabled || auth.user?.isDemo) && (
        <AdvancedSearchTools
          key={auth.user ? "account:" + auth.user.id : "public"}
          api={api}
          privateEnabled={Boolean(
            auth.user?.isDemo && auth.user.role === "patient",
          )}
          saveEnabled={Boolean(auth.user?.isDemo)}
        />
      )}
      <form className="filter-bar" onSubmit={search}>
        <label>
          <Search size={18} />{" "}
          <input
            aria-label={t("Name or keyword")}
            placeholder={t("Name or keyword")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label>
          <MapPin size={18} />
          <input
            aria-label={t("City")}
            placeholder={t("City")}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </label>
        <label>
          <Stethoscope size={18} />
          <input
            aria-label={t("Specialty")}
            placeholder={t("Specialty")}
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
          />
        </label>
        <button className="button primary" type="submit">
          {t("Search")}
        </button>
      </form>
      {list.data?.some((d) => d.isDemo) && <DirectoryMatchTools api={api} />}
      <Feedback
        error={list.error || favorites.error}
        success={favorites.success}
      />
      {favorites.loadError && (
        <button className="button outline" onClick={favorites.reload}>
          {t("Retry saved providers")}
        </button>
      )}
      {list.error && (
        <button className="button outline" onClick={list.reload}>
          {t("Retry")}
        </button>
      )}
      {list.loading ? (
        <Waiting />
      ) : (
        <div className="directory-grid">
          {(list.data || []).map((d) => (
            <article className="doctor-card" key={d.id}>
              <div className="doctor-icon">
                <Stethoscope size={30} />
              </div>
              <div className="doctor-info">
                <h3>{d.displayName}</h3>
                <p className="inline-link">{d.specialty}</p>
                <p>
                  <MapPin size={15} /> {d.city || t("Location not provided")}
                </p>
                {d.isDemo && (
                  <span className="badge warning">
                    {t("Demo profile — not verified clinical care")}
                  </span>
                )}
                <p>{d.bio}</p>
                <div className="doctor-footer">
                  <strong>{formatINR(d.feePaise, language)}</strong>
                  {auth.user?.role === "patient" &&
                    Boolean(d.isDemo) === Boolean(auth.user.isDemo) && (
                      <FavoriteButton
                        favorites={favorites}
                        entityType="doctor"
                        entityId={d.id}
                        name={d.displayName}
                      />
                    )}
                  {d.isDemo && (
                    <Link
                      className="inline-link"
                      to={
                        "/reviews?doctorId=" + encodeURIComponent(String(d.id))
                      }
                    >
                      {t("Read demo feedback")} <ChevronRight size={16} />
                    </Link>
                  )}
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() => {
                      setDoctor(d);
                      setSlot("");
                      setError("");
                      setSuccess("");
                    }}
                  >
                    {t("View available times")}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {!list.loading && !list.error && list.data?.length === 0 && (
        <Empty
          title="No doctors found"
          body="Try a different name, specialty or city."
        />
      )}
      {doctor && (
        <section className="panel booking-panel">
          <div className="section-heading">
            <div>
              <span className="kicker">{t("Choose your appointment")}</span>
              <h2>{doctor.displayName}</h2>
              <p>
                {doctor.specialty} · {formatINR(doctor.feePaise, language)}
              </p>
            </div>
            <button
              className="icon-button"
              aria-label={t("Close booking panel")}
              disabled={busy}
              onClick={() => setDoctor(null)}
            >
              <X />
            </button>
          </div>
          <Feedback
            error={error || slots.error}
            success={success ? t(success) : undefined}
          />
          {doctor.isDemo && (
            <p className="notice">
              {t(
                "Demo listings are for testing only. They are not verified medical professionals.",
              )}
            </p>
          )}
          {slots.loading ? (
            <Waiting />
          ) : (
            <form className="form" onSubmit={book}>
              <fieldset className="slot-set" disabled={busy}>
                <legend>{t("Available times")}</legend>
                {(slots.data || []).map((s) => (
                  <label
                    className={slot === String(s.id) ? "slot active" : "slot"}
                    key={s.id}
                  >
                    <input
                      type="radio"
                      name="slot"
                      required
                      value={s.id}
                      checked={slot === String(s.id)}
                      onChange={(e) => setSlot(e.target.value)}
                    />
                    {localTime(s.startsAt, language)}
                  </label>
                ))}
                {slots.data?.length === 0 && (
                  <p>{t("No appointment slots are available right now.")}</p>
                )}
              </fieldset>
              <label>
                {t("Consultation type")}
                <select
                  value={consultation}
                  disabled={busy}
                  onChange={(e) => setConsultation(e.target.value)}
                >
                  <option value="in_person">{t("In person")}</option>
                  <option value="online" disabled={!doctor.isDemo}>
                    {t("Online (demo only)")}
                  </option>
                </select>
              </label>
              {!reviewedDemo && (
                <label>
                  {t("Reason for visit")}
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    maxLength={1000}
                    placeholder={t(
                      "Briefly tell the care provider why you want to visit.",
                    )}
                  />
                </label>
              )}
              {Boolean(auth.user) &&
                Boolean(doctor.isDemo) !== Boolean(auth.user?.isDemo) && (
                  <p className="notice">
                    {t(
                      "Demo and ordinary user accounts cannot book each other's listings.",
                    )}
                  </p>
                )}
              {Number(doctor.feePaise) > 0 && (
                <p className="notice">
                  {t(
                    "This appointment requires payment; online payment is not configured.",
                  )}
                </p>
              )}
              {Boolean(auth.user) &&
                !doctor.isDemo &&
                auth.user?.emailVerified === false && (
                  <p className="notice">
                    {t(
                      "Account email verification is required before real bookings; this integration is not configured.",
                    )}
                  </p>
                )}
              {reviewedDemo ? (
                <DemoBookingReview
                  key={
                    String(auth.user?.id) +
                    ":" +
                    doctor.id +
                    ":" +
                    slot +
                    ":" +
                    consultation
                  }
                  api={api}
                  selection={{
                    slotId: Number(slot),
                    doctorId: Number(doctor.id),
                    consultationType: consultation as "in_person" | "online",
                    scope: "self",
                  }}
                  disabled={
                    !slot ||
                    !slots.data?.some((x) => String(x.id) === slot) ||
                    Number(doctor.feePaise) > 0
                  }
                  onBusyChange={setBusy}
                  onBooked={() => {
                    setSuccess(
                      "Appointment request saved. Check your appointments for its current status.",
                    );
                    setError("");
                    setSlot("");
                    setReason("");
                    void slots.reload();
                  }}
                />
              ) : (
                <button
                  className="button primary"
                  type="submit"
                  disabled={
                    !slot ||
                    busy ||
                    Number(doctor.feePaise) > 0 ||
                    (Boolean(auth.user) &&
                      (Boolean(doctor.isDemo) !== Boolean(auth.user?.isDemo) ||
                        (!doctor.isDemo &&
                          auth.user?.emailVerified === false) ||
                        (!doctor.isDemo && consultation === "online")))
                  }
                >
                  {busy
                    ? "Saving…"
                    : auth.user
                      ? t("Request appointment")
                      : t("Sign in to book")}
                </button>
              )}
            </form>
          )}
          {success && (
            <Link className="button outline" to="/dashboard/appointments">
              {t("View my appointments")}
            </Link>
          )}
        </section>
      )}
    </>
  );
  return inside ? (
    <>{contents}</>
  ) : (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        {contents}
      </main>
      <Footer />
    </>
  );
}
const navItems = [
  { name: "Overview", to: "/dashboard", icon: House },
  { name: "Find doctors", to: "/dashboard/doctors", icon: Stethoscope },
  { name: "Appointments", to: "/dashboard/appointments", icon: CalendarDays },
  {
    name: "Appointment waitlist",
    to: "/dashboard/waitlist",
    icon: CalendarClock,
  },
  { name: "Appointment queue", to: "/dashboard/queue", icon: ClipboardList },
  { name: "Audit summary", to: "/dashboard/audit", icon: ShieldCheck },
  { name: "Integration status", to: "/dashboard/integrations", icon: Sparkles },
  { name: "Saved providers", to: "/dashboard/favorites", icon: Bookmark },
  { name: "Health tracking", to: "/dashboard/health", icon: Activity },
  { name: "Health trends", to: "/dashboard/trends", icon: TrendingUp },
  { name: "Medicine reminders", to: "/dashboard/reminders", icon: Pill },
  { name: "Health notes", to: "/dashboard/records", icon: FileText },
  { name: "Sharing permissions", to: "/dashboard/consents", icon: ShieldCheck },
  { name: "Pharmacy requests", to: "/dashboard/orders", icon: Pill },
  { name: "Lab requests", to: "/dashboard/lab-bookings", icon: FlaskConical },
  { name: "Insurance requests", to: "/dashboard/insurance", icon: ShieldCheck },
  {
    name: "Organization application",
    to: "/dashboard/organizations",
    icon: Building2,
  },
  { name: "Family profiles", to: "/dashboard/family", icon: Users },
  { name: "Health passport", to: "/dashboard/passport", icon: Share2 },
  { name: "Hospital intake", to: "/dashboard/intake", icon: BedDouble },
  { name: "My demo reviews", to: "/dashboard/reviews", icon: Star },
  {
    name: "Emergency training",
    to: "/dashboard/emergency-training",
    icon: AlertTriangle,
  },
  {
    name: "Help article editor",
    to: "/dashboard/admin-articles",
    icon: BookOpen,
  },
  { name: "Review moderation", to: "/dashboard/admin-reviews", icon: Star },
  { name: "Account and data", to: "/dashboard/account", icon: Settings },
  {
    name: "Security and sessions",
    to: "/dashboard/security",
    icon: LockKeyhole,
  },
  { name: "Notifications", to: "/dashboard/notifications", icon: Bell },
  { name: "Profile", to: "/dashboard/profile", icon: UserRound },
  { name: "Support", to: "/dashboard/support", icon: CircleHelp },
  {
    name: "Support demo queue",
    to: "/dashboard/support-queue",
    icon: MessageCircle,
  },
];
function DashboardShell() {
  const { t } = useLocale();
  const auth = useContext(Auth),
    loc = useLocation(),
    navigate = useNavigate();
  const [open, setOpen] = useState(false),
    [condensed, setCondensed] = useState(false),
    [error, setError] = useState("");
  const menuToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuToggle.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (auth.loading) return <Waiting />;
  if (!auth.user)
    return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  const user = auth.user,
    patient = user.role.toLowerCase() === "patient";
  const isDoctor = user.role.toLowerCase() === "doctor";
  const role = user.role.toLowerCase();
  const pharmacist = role === "pharmacist";
  const labTech = role === "lab_technician";
  const insuranceManager = role === "insurance_manager";
  const hospitalStaff = ["hospital_admin", "receptionist"].includes(role);
  const supportWorker = role === "support_executive" && user.isDemo;
  const superAdmin = role === "super_admin";
  const ambulanceOperator = role === "ambulance_operator" && user.isDemo;
  const nav = patient
    ? navItems.filter(
        (i) =>
          ![
            "Support demo queue",
            "Help article editor",
            "Review moderation",
            "Audit summary",
            ...(!user.isDemo
              ? ["Appointment waitlist", "Appointment queue"]
              : []),
          ].includes(i.name),
      )
    : isDoctor
      ? [
          ...navItems.filter((i) =>
            [
              "Overview",
              ...(user.isDemo ? ["Profile"] : []),
              "Appointments",
              ...(user.isDemo
                ? ["Appointment waitlist", "Appointment queue"]
                : []),
              "Notifications",
              "Integration status",
              "Support",
              "Account and data",
              "Security and sessions",
            ].includes(i.name),
          ),
          {
            name: "Availability",
            to: "/dashboard/availability",
            icon: CalendarClock,
          },
          ...(user.isDemo
            ? [
                {
                  name: "Provider feedback responses",
                  to: "/dashboard/provider-reviews",
                  icon: Star,
                },
              ]
            : []),
          ...(user.isDemo
            ? [
                {
                  name: "Provider leave",
                  to: "/dashboard/leave",
                  icon: CalendarClock,
                },
              ]
            : []),
          {
            name: "Consented health notes",
            to: "/dashboard/provider-records",
            icon: FileText,
          },
        ]
      : navItems.filter((i) =>
          [
            "Overview",
            ...(user.isDemo ? ["Profile"] : []),
            "Notifications",
            "Integration status",
            "Support",
            "Account and data",
            "Security and sessions",
            ...(hospitalStaff
              ? [
                  "Hospital intake",
                  ...(user.isDemo
                    ? ["Appointment waitlist", "Appointment queue"]
                    : []),
                ]
              : []),
            ...(supportWorker ? ["Support demo queue"] : []),
            ...(pharmacist ? ["Pharmacy requests"] : []),
            ...(labTech ? ["Lab requests"] : []),
            ...(insuranceManager ? ["Insurance requests"] : []),
            ...(superAdmin
              ? [
                  "Organization application",
                  ...(user.isDemo
                    ? [
                        "Help article editor",
                        "Review moderation",
                        "Audit summary",
                      ]
                    : []),
                ]
              : []),
            ...(ambulanceOperator ? ["Emergency training"] : []),
          ].includes(i.name),
        );
  const grouped = [
    { label: "", items: nav.filter((x) => x.name === "Overview") },
    {
      label: "Care workspace",
      items: nav.filter((x) =>
        [
          "Find doctors",
          "Appointments",
          "Appointment waitlist",
          "Appointment queue",
          "Saved providers",
          "Pharmacy requests",
          "Lab requests",
          "Insurance requests",
          "Hospital intake",
          "My demo reviews",
          "Emergency training",
          "Availability",
          "Provider leave",
          "Provider feedback responses",
        ].includes(x.name),
      ),
    },
    {
      label: "Health information",
      items: nav.filter((x) =>
        [
          "Health tracking",
          "Health trends",
          "Medicine reminders",
          "Health notes",
          "Sharing permissions",
          "Family profiles",
          "Health passport",
          "Consented health notes",
        ].includes(x.name),
      ),
    },
    {
      label: "Account",
      items: nav.filter((x) =>
        [
          "Account and data",
          "Security and sessions",
          "Notifications",
          "Integration status",
          "Profile",
          "Support",
        ].includes(x.name),
      ),
    },
    {
      label: "Operations",
      items: nav.filter((x) =>
        [
          "Organization application",
          "Help article editor",
          "Review moderation",
          "Audit summary",
          "Support demo queue",
        ].includes(x.name),
      ),
    },
  ];
  const quickWork =
    patient || isDoctor
      ? "/dashboard/appointments"
      : hospitalStaff
        ? "/dashboard/intake"
        : pharmacist
          ? "/dashboard/orders"
          : labTech
            ? "/dashboard/lab-bookings"
            : insuranceManager
              ? "/dashboard/insurance"
              : ambulanceOperator
                ? "/dashboard/emergency-training"
                : supportWorker
                  ? "/dashboard/support-queue"
                  : superAdmin
                    ? "/dashboard/audit"
                    : "/dashboard/support";
  const shortcuts = [
    { path: "/dashboard", short: "Overview" },
    {
      path: quickWork,
      short:
        patient || isDoctor
          ? "Appointments"
          : hospitalStaff
            ? "Intake"
            : pharmacist
              ? "Pharmacy"
              : labTech
                ? "Lab"
                : insuranceManager
                  ? "Insurance"
                  : ambulanceOperator
                    ? "Emergency info"
                    : supportWorker
                      ? "Support"
                      : superAdmin
                        ? "Audit"
                        : "Support",
    },
    { path: "/dashboard/notifications", short: "Notifications" },
    { path: "/dashboard/account", short: "Account" },
  ].flatMap(({ path, short }) => {
    const item = nav.find((n) => n.to === path);
    return item ? [{ ...item, short }] : [];
  });
  return (
    <div className={condensed ? "app-shell sidebar-condensed" : "app-shell"}>
      {patient && user.isDemo && (
        <PatientAccessibilityController
          key={"preferences:" + user.id}
          api={api}
          enabled={true}
        />
      )}
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {t("Skip to content")}
      </a>
      <aside
        id="workspace-sidebar"
        className={open ? "sidebar open" : "sidebar"}
      >
        <div className="side-brand">
          <Logo />
          <button
            className="icon-button desktop-sidebar-toggle"
            aria-label={t(
              condensed
                ? "Expand workspace sidebar"
                : "Collapse workspace sidebar",
            )}
            aria-expanded={!condensed}
            aria-controls="workspace-sidebar"
            onClick={() => setCondensed((v) => !v)}
          >
            <Menu size={19} />
          </button>
          <button
            className="icon-button mobile-menu"
            onClick={() => setOpen(false)}
            aria-label={t("Close menu")}
          >
            <X />
          </button>
        </div>
        <div className="side-label">{t("Your workspace")}</div>
        <nav aria-label={t("Workspace navigation")}>
          {grouped
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <div className="sidebar-group" key={group.label || "overview"}>
                {group.label && (
                  <span className="sidebar-group-label">{t(group.label)}</span>
                )}
                {group.items.map(({ name, to, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === "/dashboard"}
                    onClick={() => setOpen(false)}
                  >
                    <Icon size={19} aria-hidden="true" />
                    <span className="side-nav-label">{t(name)}</span>
                  </NavLink>
                ))}
              </div>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note">
            <ShieldCheck size={20} />
            <p>
              {t("Your health information should remain private.")}
              <small>{t("Use only authorized account access.")}</small>
            </p>
          </div>
          <button
            onClick={async () => {
              try {
                await auth.logout();
                navigate("/login");
              } catch (e) {
                setError(message(e));
              }
            }}
            className="side-logout"
          >
            <LogOut size={18} aria-hidden="true" />{" "}
            <span className="side-nav-label">{t("Sign out")}</span>
          </button>
          <Feedback error={error} />
        </div>
      </aside>
      <div className="app-body">
        <header className="app-header">
          <button
            className="icon-button mobile-menu"
            aria-label={t("Open menu")}
            ref={menuToggle}
            aria-expanded={open}
            aria-controls="workspace-sidebar"
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </button>
          <span className="app-breadcrumb">
            MediSync <ChevronRight size={16} /> {t("Workspace")}
          </span>
          <div className="app-actions">
            <GlobalSearchTools
              api={api}
              privateEnabled={Boolean(user.isDemo && user.role === "patient")}
            />
            <ThemeToggle />
            <Link
              className="icon-button"
              aria-label={t("Notifications")}
              to="/dashboard/notifications"
            >
              <Bell size={21} />
            </Link>
            <div className="user-chip">
              <span className="avatar">
                {user.displayName?.slice(0, 1).toUpperCase() || "U"}
              </span>
              <div>
                <strong>{user.displayName}</strong>
                <small>
                  {statusLabel(user.role)}
                  {user.isDemo ? " · demo" : ""}
                </small>
              </div>
            </div>
          </div>
        </header>
        <LanguageSelector />
        <main className="app-content" id="main-content" tabIndex={-1}>
          {user.isDemo && (
            <div className="demo-banner">
              <CircleAlert size={18} />{" "}
              {t("Demo workspace. Do not enter real patient information.")}
            </div>
          )}
          <Routes>
            <Route index element={<Overview />} />
            <Route
              path="appointments"
              element={patient || isDoctor ? <Appointments /> : <Unavailable />}
            />
            <Route
              path="appointments/:appointmentId/workspace"
              element={
                (patient || isDoctor) && user.isDemo ? (
                  <AppointmentWorkspace />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="leave"
              element={
                isDoctor && user.isDemo ? <DoctorLeave /> : <Unavailable />
              }
            />
            <Route
              path="availability"
              element={isDoctor ? <Availability /> : <Unavailable />}
            />
            <Route
              path="consents"
              element={patient ? <Consents /> : <Unavailable />}
            />
            <Route
              path="provider-records"
              element={isDoctor ? <ProviderRecords /> : <Unavailable />}
            />
            <Route
              path="doctors"
              element={patient ? <Doctors inside /> : <Unavailable />}
            />
            <Route
              path="health"
              element={patient ? <Health /> : <Unavailable />}
            />
            <Route
              path="trends"
              element={patient ? <HealthTrends /> : <Unavailable />}
            />
            <Route
              path="favorites"
              element={patient ? <FavoritesPage /> : <Unavailable />}
            />
            <Route
              path="reminders"
              element={patient ? <Reminders /> : <Unavailable />}
            />
            <Route
              path="records"
              element={patient ? <Records /> : <Unavailable />}
            />
            <Route
              path="records/:recordId/attachments"
              element={
                patient && user.isDemo ? <RecordAttachments /> : <Unavailable />
              }
            />
            <Route
              path="profile"
              element={
                patient ? (
                  <ProfilePage />
                ) : user.isDemo ? (
                  <DemoProfessionalProfilePage />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="orders"
              element={
                patient || pharmacist ? (
                  <CareRequests key="pharmacy" kind="pharmacy" />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="lab-bookings"
              element={
                patient || labTech ? (
                  <CareRequests key="laboratory" kind="laboratory" />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="lab-bookings/:bookingId/report"
              element={
                (patient || labTech) && user.isDemo ? (
                  <LabReport />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="insurance"
              element={
                patient || insuranceManager ? (
                  <InsuranceRequests />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="organizations"
              element={
                patient || superAdmin ? (
                  <OrganizationApplications />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="family"
              element={patient ? <FamilyProfiles /> : <Unavailable />}
            />
            <Route
              path="passport"
              element={patient ? <HealthPassport /> : <Unavailable />}
            />
            <Route
              path="intake"
              element={
                patient || hospitalStaff ? <HospitalIntake /> : <Unavailable />
              }
            />
            <Route
              path="reviews"
              element={patient ? <MyReviews /> : <Unavailable />}
            />
            <Route
              path="provider-reviews"
              element={
                user.isDemo && isDoctor ? (
                  <ProviderReviewTools api={api} />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="emergency-training"
              element={
                patient || ambulanceOperator ? (
                  <EmergencyTraining />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="admin-articles"
              element={
                superAdmin && user.isDemo ? <AdminArticles /> : <Unavailable />
              }
            />
            <Route
              path="admin-reviews"
              element={
                superAdmin && user.isDemo ? <AdminReviews /> : <Unavailable />
              }
            />
            <Route
              path="waitlist"
              element={
                user.isDemo && (patient || isDoctor || hospitalStaff) ? (
                  <CoordinationRequests key="waitlist" type="waitlist" />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="queue"
              element={
                user.isDemo && (patient || isDoctor || hospitalStaff) ? (
                  <CoordinationRequests key="queue" type="queue" />
                ) : (
                  <Unavailable />
                )
              }
            />
            <Route
              path="audit"
              element={
                user.isDemo && superAdmin ? <AuditSummary /> : <Unavailable />
              }
            />
            <Route path="integrations" element={<IntegrationStatus />} />
            <Route path="account" element={<AccountData />} />
            <Route path="security" element={<SecurityPage />} />
            <Route path="security/mfa" element={<MfaPage />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="support" element={<Support />} />
            <Route
              path="support/:ticketId/messages"
              element={<SupportConversation />}
            />
            <Route
              path="support-queue"
              element={supportWorker ? <SupportQueue /> : <Unavailable />}
            />
            <Route path="*" element={<Unavailable />} />
          </Routes>
        </main>
        <nav
          className="mobile-workspace-nav"
          aria-label={t("Mobile quick navigation")}
        >
          {shortcuts.map(({ name, short, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/dashboard"}
              aria-label={t(name)}
              onClick={() => setOpen(false)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{t(short)}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
function Unavailable() {
  const { t } = useLocale();
  return (
    <Empty
      title={t("This service is unavailable for your account")}
      body={t(
        "Use the services listed in your workspace. Verified professional access is required for clinical services.",
      )}
    >
      <Link to="/dashboard" className="button primary">
        {t("Back to overview")}
      </Link>
    </Empty>
  );
}
function Overview() {
  const { t } = useLocale();
  const { user } = useContext(Auth);
  const patient = user?.role.toLowerCase() === "patient";
  const clinical = patient || user?.role.toLowerCase() === "doctor";
  const a = useLoad<Appt[]>(clinical ? "/appointments" : null),
    r = useLoad<Row[]>(patient ? "/reminders" : null),
    h = useLoad<Row[]>(patient ? "/health-tracking" : null);
  const active = (a.data || []).filter(
    (x) =>
      !["cancelled", "completed", "expired", "no_show"].includes(
        x.status.toLowerCase(),
      ),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Your health at a glance")}</span>
          <h1>
            {t("Hello")}, {user?.displayName.split(" ")[0] || t("there")}.
          </h1>
          <p>
            {patient
              ? t("Here’s your personal healthcare workspace.")
              : t("Review the workflows available to your account.")}
          </p>
        </div>
        {patient && (
          <Link className="button primary" to="/dashboard/doctors">
            <Plus size={19} /> {t("Book appointment")}
          </Link>
        )}
      </div>
      <div className="dashboard-grid">
        <section className="welcome-panel">
          <div className="welcome-text">
            <span className="pill light">
              <HeartPulse size={18} /> {t("Health workspace")}
            </span>
            <h2>{t("Small steps toward better organization.")}</h2>
            <p>
              {t(
                "Manage appointments and personal health details in one place.",
              )}
            </p>
            <Link
              className="button pale"
              to={
                patient
                  ? "/dashboard/doctors"
                  : clinical
                    ? "/dashboard/appointments"
                    : "/dashboard/support"
              }
            >
              {patient
                ? t("Find a doctor")
                : clinical
                  ? t("View appointments")
                  : t("Contact support")}
              <ArrowRight size={18} />
            </Link>
          </div>
          <HeartPulse className="welcome-icon" strokeWidth={1} />
        </section>
        <section className="panel quick-panel">
          <h2>{t("Quick actions")}</h2>
          {navItems
            .filter((x) =>
              patient
                ? [
                    "Appointments",
                    "Health tracking",
                    "Medicine reminders",
                    "Health notes",
                  ].includes(x.name)
                : (clinical
                    ? ["Appointments", "Notifications", "Support"]
                    : ["Notifications", "Support"]
                  ).includes(x.name),
            )
            .map(({ name, to, icon: Icon }) => (
              <Link key={to} className="action-row" to={to}>
                <span className="glyph">
                  <Icon size={20} />
                </span>
                {t(name)}
                <ChevronRight size={18} />
              </Link>
            ))}
        </section>
        {clinical && (
          <section className="stat-card">
            <span className="glyph blue">
              <CalendarClock />
            </span>
            <p>{t("Active appointments")}</p>
            <strong>{a.loading ? "…" : a.error ? "—" : active.length}</strong>
            <Link to="/dashboard/appointments">{t("View appointments")}</Link>
          </section>
        )}
        {patient && (
          <>
            <section className="stat-card">
              <span className="glyph">
                <Pill />
              </span>
              <p>{t("Medicine reminders")}</p>
              <strong>
                {r.loading ? "…" : r.error ? "—" : (r.data?.length ?? 0)}
              </strong>
              <Link to="/dashboard/reminders">{t("Manage reminders")}</Link>
            </section>
            <section className="stat-card">
              <span className="glyph mint">
                <Activity />
              </span>
              <p>{t("Health readings")}</p>
              <strong>
                {h.loading ? "…" : h.error ? "—" : (h.data?.length ?? 0)}
              </strong>
              <Link to="/dashboard/health">{t("View readings")}</Link>
            </section>
          </>
        )}
      </div>
      {clinical && (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>{t("Upcoming appointments")}</h2>
              <p>{t("Your current appointment requests and bookings.")}</p>
            </div>
            <Link to="/dashboard/appointments" className="inline-link">
              {t("View all")} <ChevronRight size={18} />
            </Link>
          </div>
          <Feedback error={a.error} />
          {a.loading ? (
            <Waiting />
          ) : active.length ? (
            active.slice(0, 4).map((x) => <AppointmentRow key={x.id} x={x} />)
          ) : (
            !a.error && (
              <Empty
                title={t("Nothing scheduled yet")}
                body={
                  patient
                    ? t("When you request an appointment, it will appear here.")
                    : t("New appointment requests will appear here.")
                }
              >
                {patient && (
                  <Link className="button outline" to="/dashboard/doctors">
                    {t("Explore doctors")}
                  </Link>
                )}
              </Empty>
            )
          )}
        </section>
      )}
      {!patient && (
        <div className="notice">
          Professional dashboard features are limited to verified permissions
          and available integrations.
        </div>
      )}
      {patient && user?.emailVerified === false && (
        <div className="notice">
          Email is not verified. Real clinical bookings remain disabled. Only
          sandbox verification is supported when configured.
        </div>
      )}
      {user?.isDemo && (
        <AdvancedSearchTools
          key={"advanced-search-account:" + user.id}
          api={api}
          privateEnabled={patient}
          saveEnabled={true}
        />
      )}
      <WorkspaceSummary />
      {user?.isDemo && (
        <RoleDashboardTools
          key={"role-dashboard-account:" + user.id}
          api={api}
        />
      )}
      {patient && user?.isDemo && (
        <PatientComprehensiveOverview
          key={"comprehensive-patient:" + user.id}
          api={api}
        />
      )}
      {patient && user?.isDemo && (
        <OwnerListExplorer key={"owner-list:" + user.id} api={api} />
      )}
      {user?.isDemo &&
        [
          "patient",
          "doctor",
          "hospital_admin",
          "receptionist",
          "super_admin",
        ].includes(user.role) && (
          <CanonicalOperationTools
            key={"canonical-operations:" + user.id}
            role={user.role}
            api={api}
          />
        )}
      {user?.isDemo &&
        [
          "patient",
          "pharmacist",
          "lab_technician",
          "doctor",
          "hospital_admin",
          "ambulance_operator",
          "support_executive",
        ].includes(user.role) && (
          <CanonicalMetadataTools
            key={"canonical-metadata:" + user.id}
            role={user.role}
            api={api}
          />
        )}
      {user?.isDemo && (
        <CanonicalWorkloadTools
          key={"canonical-workload:" + user.id}
          role={user.role}
          api={api}
        />
      )}
      <section className="panel service-status">
        <h2>{t("Service availability")}</h2>
        <p>
          Video consultation, actual payments, dispensing or delivery, clinical
          test reporting, insurance claim submission, prescription services,
          emergency dispatch and AI medical guidance are not enabled. Pharmacy,
          laboratory, hospital intake and insurance requests are administrative
          coordination only. Do not rely on MediSync for urgent care.
        </p>
        <Link className="inline-link" to="/dashboard/integrations">
          {t("View integration status")} <ArrowRight size={16} />
        </Link>
      </section>
    </>
  );
}
function AppointmentRow({ x, children }: { x: Appt; children?: ReactNode }) {
  const { language, t } = useLocale();
  return (
    <div className="record-row" data-testid={"appointment-record-" + x.id}>
      <span className="glyph blue">
        <CalendarDays size={20} />
      </span>
      <div className="row-main">
        <strong>
          {(x.patientName
            ? x.patientName + " · " + x.doctorName
            : x.doctorName) || t("Appointment")}
        </strong>
        <small>
          {localTime(x.startsAt, language)} ·{" "}
          {t(statusLabel(x.consultationType))}
        </small>
        {x.reason && <small>{x.reason}</small>}
      </div>
      <span
        className={
          "badge " + (x.status.toLowerCase() === "confirmed" ? "good" : "")
        }
      >
        {language === "en"
          ? statusLabel(x.status)
          : t(String(x.status).replaceAll("_", " ").toUpperCase())}
      </span>
      {children}
    </div>
  );
}
function Appointments() {
  const { t } = useLocale();
  const auth = useContext(Auth),
    l = useLoad<Appt[]>("/appointments"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState<string | null>(null),
    [cancel, setCancel] = useState<string | null>(null),
    [reschedule, setReschedule] = useState<string | null>(null);
  const patient = auth.user?.role.toLowerCase() === "patient";
  async function change(
    id: number | string,
    kind: "cancel" | "status",
    status?: string,
  ) {
    setBusy(String(id));
    setError("");
    setSuccess("");
    try {
      await api(
        "/appointments/" + id + "/" + kind,
        "PATCH",
        kind === "status" ? { status } : undefined,
      );
      setSuccess("Appointment updated.");
      setCancel(null);
      void l.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }
  async function calendar(id: number | string) {
    setBusy(String(id));
    setError("");
    setSuccess("");
    try {
      await downloadCalendar(id);
      setSuccess(
        "Calendar file downloaded locally. Import it yourself; no calendar was synced.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Appointments")}</span>
          <h1>{t("Your care schedule.")}</h1>
          <p>
            {t("See appointment requests, bookings and their current status.")}
          </p>
        </div>
        {patient && (
          <Link to="/dashboard/doctors" className="button primary">
            <Plus size={18} /> {t("Book appointment")}
          </Link>
        )}
      </div>
      <section className="panel">
        <Feedback
          error={error || l.error}
          success={success ? t(success) : undefined}
        />
        {l.loading ? (
          <Waiting />
        ) : (
          (l.data || []).map((x) => (
            <AppointmentRow key={x.id} x={x}>
              {patient &&
                auth.user?.isDemo &&
                x.status.toUpperCase() === "CONFIRMED" && (
                  <DemoCheckInToken api={api} appointment={x} />
                )}
              {["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(
                x.status,
              ) &&
                new Date(x.startsAt).getTime() > Date.now() && (
                  <button
                    className="button outline"
                    disabled={busy !== null}
                    onClick={() => calendar(x.id)}
                  >
                    <Download size={16} /> {t("Download calendar file")}
                  </button>
                )}
              {auth.user?.isDemo && (
                <Link
                  className="button outline"
                  to={"/dashboard/appointments/" + x.id + "/workspace"}
                >
                  {t("Demo consultation workspace")}
                </Link>
              )}
              {patient &&
                auth.user?.isDemo &&
                (x.hasReviewReceipt === true || x.hasReviewReceipt === 1) && (
                  <BookingReviewReceipt
                    api={api}
                    appointmentId={x.id}
                    download={(path) =>
                      downloadText(path, "medisync-fictional-booking-note.txt")
                    }
                  />
                )}
              {patient && auth.user?.isDemo && x.status === "COMPLETED" && (
                <Link className="button outline" to="/dashboard/reviews">
                  {t("Leave demo feedback")}
                </Link>
              )}
              {patient &&
                ["pending", "confirmed"].includes(x.status.toLowerCase()) &&
                (cancel === String(x.id) ? (
                  <div className="row-actions">
                    <button
                      className="button danger"
                      disabled={busy === String(x.id)}
                      onClick={() => change(x.id, "cancel")}
                    >
                      {t("Confirm cancel")}
                    </button>
                    <button
                      className="button outline"
                      onClick={() => setCancel(null)}
                    >
                      {t("Keep booking")}
                    </button>
                  </div>
                ) : (
                  <button
                    className="button outline"
                    onClick={() => {
                      setReschedule(null);
                      setCancel(String(x.id));
                    }}
                  >
                    {t("Cancel")}
                  </button>
                ))}
              {patient &&
                x.doctorId != null &&
                ["pending", "confirmed"].includes(x.status.toLowerCase()) &&
                new Date(x.startsAt).getTime() > Date.now() &&
                (reschedule === String(x.id) ? (
                  <RescheduleAppointment
                    appointment={x}
                    close={() => setReschedule(null)}
                    saved={() => {
                      setReschedule(null);
                      setSuccess(
                        "Appointment rescheduled. Check the current status.",
                      );
                      void l.reload();
                    }}
                  />
                ) : (
                  <button
                    className="button outline"
                    onClick={() => {
                      setCancel(null);
                      setReschedule(String(x.id));
                    }}
                  >
                    {t("Reschedule")}
                  </button>
                ))}
              {!patient &&
                auth.user?.role.toLowerCase() === "doctor" &&
                ["pending", "confirmed", "checked_in", "in_progress"].includes(
                  x.status.toLowerCase(),
                ) && (
                  <button
                    className="button outline"
                    disabled={busy === String(x.id)}
                    onClick={() =>
                      change(
                        x.id,
                        "status",
                        {
                          pending: "CONFIRMED",
                          confirmed: "CHECKED_IN",
                          checked_in: "IN_PROGRESS",
                          in_progress: "COMPLETED",
                        }[x.status.toLowerCase()] || "",
                      )
                    }
                  >
                    {t(
                      {
                        pending: "Confirm",
                        confirmed: "Check in",
                        checked_in: "Start consultation",
                        in_progress: "Mark completed",
                      }[x.status.toLowerCase()] || "Update status",
                    )}
                  </button>
                )}
            </AppointmentRow>
          ))
        )}
        {!l.loading && !l.error && l.data?.length === 0 && (
          <Empty
            title="No appointments yet"
            body="Your appointment history will appear here."
          />
        )}
      </section>
      {auth.user?.isDemo && auth.user.role === "doctor" && (
        <DemoCheckInStaff api={api} onChanged={() => void l.reload()} />
      )}
      {auth.user?.isDemo && ["patient", "doctor"].includes(auth.user.role) && (
        <ProviderPlanTools api={api} patient={patient} onChanged={l.reload} />
      )}
    </>
  );
}
type Field = {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  options?: [string, string][];
  step?: string;
  required?: boolean;
};
function Module({
  title,
  subtitle,
  kicker,
  endpoint,
  fields,
  render,
  emptyTitle,
  emptyBody,
  submitLabel = "Save",
  transform,
  refreshKey,
  onChanged,
}: {
  title: string;
  subtitle: string;
  kicker: string;
  endpoint: string;
  fields: Field[];
  render: (row: Row) => ReactNode;
  emptyTitle: string;
  emptyBody: string;
  submitLabel?: string;
  transform?: (d: Record<string, FormDataEntryValue>) => unknown;
  refreshKey?: unknown;
  onChanged?: () => void;
}) {
  const { t } = useLocale();
  const l = useLoad<Row[]>(endpoint),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const previousRefresh = useRef(refreshKey);
  useEffect(() => {
    if (previousRefresh.current !== refreshKey) {
      previousRefresh.current = refreshKey;
      void l.reload();
    }
  }, [refreshKey, l.reload]);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    const form = e.currentTarget,
      raw = Object.fromEntries(new FormData(form));
    try {
      await api(endpoint, "POST", transform ? transform(raw) : raw);
      form.reset();
      setSuccess("Saved successfully.");
      void l.reload();
      onChanged?.();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t(kicker)}</span>
          <h1>{t(title)}</h1>
          <p>{t(subtitle)}</p>
        </div>
      </div>
      <div className="module-grid">
        <section className="panel">
          <h2>{t("Add new")}</h2>
          <Feedback error={error} success={success ? t(success) : undefined} />
          <form className="form" onSubmit={submit}>
            {fields.map((f) => (
              <label key={f.name}>
                {t(f.label)}
                {f.options ? (
                  <select name={f.name} required={f.required !== false}>
                    {f.options.map(([v, label]) => (
                      <option value={v} key={v}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                ) : f.type === "textarea" ? (
                  <textarea
                    name={f.name}
                    placeholder={f.placeholder ? t(f.placeholder) : undefined}
                    required={f.required !== false}
                  />
                ) : (
                  <input
                    name={f.name}
                    step={f.step}
                    type={f.type || "text"}
                    placeholder={f.placeholder ? t(f.placeholder) : undefined}
                    required={f.required !== false}
                  />
                )}
              </label>
            ))}
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? t("Saving…") : t(submitLabel)}
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>{t("Your history")}</h2>
          <Feedback error={l.error} />
          {l.loading ? (
            <Waiting />
          ) : (
            (l.data || []).map((row, i) => (
              <React.Fragment key={asText(row.id, String(i))}>
                {render(row)}
              </React.Fragment>
            ))
          )}
          {!l.loading && !l.error && l.data?.length === 0 && (
            <Empty title={emptyTitle} body={emptyBody} />
          )}
        </section>
      </div>
    </>
  );
}
const metricUnits: Record<string, string> = {
  weight: "kg",
  heart_rate: "bpm",
  blood_glucose: "mg/dL",
  temperature: "°C",
  oxygen_saturation: "%",
  sleep: "h",
  water: "mL",
  steps: "steps",
  systolic_bp: "mmHg",
  diastolic_bp: "mmHg",
};
function Health() {
  const { t, language } = useLocale();
  const { user } = useContext(Auth);
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <>
      <Module
        title="Track your wellbeing."
        kicker="Health tracking"
        subtitle="Record your own measurements over time. This is not diagnostic advice; choose the displayed measurement and use its unit."
        endpoint="/health-tracking"
        refreshKey={refreshKey}
        fields={[
          {
            name: "metric",
            label: "Measurement (unit)",
            options: Object.entries(metricUnits).map(([key, unit]) => [
              key,
              t(statusLabel(key)) + " (" + unit + ")",
            ]),
          },
          {
            name: "value",
            label: "Measured value in the listed unit",
            type: "number",
            step: "any",
          },
          { name: "measuredAt", label: "Measured at", type: "datetime-local" },
        ]}
        transform={(d) => ({
          ...d,
          value: Number(d.value),
          unit: metricUnits[String(d.metric)],
          measuredAt: new Date(String(d.measuredAt)).toISOString(),
        })}
        submitLabel="Save reading"
        emptyTitle="No measurements yet"
        emptyBody="Add your first health reading."
        render={(row) => (
          <div className="record-row">
            <span className="glyph mint">
              <Activity />
            </span>
            <div className="row-main">
              <strong>{t(statusLabel(row.metric))}</strong>
              <small>{localTime(row.measuredAt, language)}</small>
            </div>
            <strong>
              {asText(row.value)} {asText(row.unit, "")}
            </strong>
          </div>
        )}
      />
      {user?.isDemo && user.role === "patient" && (
        <>
          <HealthExtendedTools api={api} download={downloadHealthReport} />
          <DescriptiveHealthTools
            api={api}
            onChanged={() => setRefreshKey((x) => x + 1)}
          />
        </>
      )}
    </>
  );
}
async function downloadHealthReport(path: string, format: "csv" | "pdf") {
  if (!path.startsWith(`/health-tracking/export.${format}?`))
    throw Error("Invalid report download path.");
  const expected = format === "pdf" ? "application/pdf" : "text/csv";
  const get = () =>
    fetch("/api/v1" + path, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: expected },
    });
  let res = await get();
  if (res.status === 401) {
    await refreshSession();
    res = await get();
  }
  if (!res.ok)
    throw Error(
      "Private sample report unavailable. Check date range and sign-in.",
    );
  if (!res.headers.get("content-type")?.toLowerCase().startsWith(expected))
    throw Error("Unexpected report format.");
  const blob = await res.blob();
  if (blob.size > 5 * 1024 * 1024)
    throw Error("Report too large; narrow date range.");
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = `medisync-demo-health-measurements.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Records() {
  const { t } = useLocale();
  const { user } = useContext(Auth);
  const [extended, setExtended] = useState(false);
  return (
    <>
      {!extended && (
        <Module
          title="Your personal health notes."
          kicker="Health notes"
          subtitle="Organize personal notes. This feature does not create verified clinical records."
          endpoint="/medical-records"
          fields={[
            { name: "title", label: "Note title" },
            {
              name: "category",
              label: "Category",
              options: [["patient_note", "Personal note"]],
            },
            { name: "content", label: "Note content", type: "textarea" },
          ]}
          submitLabel="Save note"
          emptyTitle="No notes yet"
          emptyBody="Keep a personal note for your next consultation."
          render={(row) => (
            <div className="record-row">
              <span className="glyph">
                <FileText />
              </span>
              <div className="row-main">
                <strong>{asText(row.title)}</strong>
                <small>{t(statusLabel(row.category))}</small>
                <p>{asText(row.content, "")}</p>
                {user?.isDemo && (
                  <Link
                    className="button outline"
                    to={"/dashboard/records/" + rowId(row) + "/attachments"}
                  >
                    <Paperclip size={16} /> {t("Demo text attachments")}
                  </Link>
                )}
              </div>
            </div>
          )}
        />
      )}
      {user?.isDemo && user.role === "patient" && (
        <details
          className="panel"
          onToggle={(e) => setExtended(e.currentTarget.open)}
        >
          <summary>{t("Open versioned fictional note workspace")}</summary>
          {extended && <RecordVersionTools api={api} />}
        </details>
      )}
    </>
  );
}
function Support() {
  const { t } = useLocale();
  const { user } = useContext(Auth),
    list = useLoad<Row[]>("/support");
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/support", "POST", {
        subject: d.subject,
        message: d.message,
        ...(user?.isDemo
          ? { shareWithSupport: d.shareWithSupport === "on" }
          : {}),
      });
      setSuccess(t("Support request saved."));
      form.reset();
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const revokeShare = async (row: Row) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/support/" + rowId(row) + "/revoke-share", "PATCH");
      setSuccess(
        "Demo support access revoked. Previous messages are retained in your own ticket history.",
      );
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Account support")}</span>
          <h1>{t("How can we help?")}</h1>
          <p>
            {t(
              "Record a support inquiry. Do not enter medical information, credentials, or emergency requests.",
            )}
          </p>
        </div>
      </div>
      <Feedback error={error || list.error} success={success} />
      <div className="module-grid">
        <section className="panel">
          <h2>{t("Create support request")}</h2>
          <form className="form" onSubmit={submit}>
            <label>
              {t("Subject")}
              <input name="subject" maxLength={180} required />
            </label>
            <label>
              {t("Message")}
              <textarea name="message" maxLength={5000} required />
            </label>
            {user?.isDemo && (
              <label className="check-row">
                <input type="checkbox" name="shareWithSupport" />
                Share this synthetic inquiry and its conversation with the demo
                support worker.
                <small>Optional. Unchecked tickets remain owner-only.</small>
              </label>
            )}
            <button className="button primary" disabled={busy}>
              {t("Create support request")}
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>{t("Your inquiries")}</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <SupportTicketRow key={rowId(row)} row={row}>
                <SupportOwnerDetails
                  api={api}
                  ticketId={rowId(row)}
                  enabled={Boolean(user?.isDemo && row.sharedWithSupport)}
                />
                {user?.isDemo && Boolean(row.sharedWithSupport) && (
                  <button
                    className="button outline"
                    disabled={busy}
                    onClick={() => revokeShare(row)}
                  >
                    Revoke demo support access
                  </button>
                )}
              </SupportTicketRow>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No support requests"
              body="Requests you create will appear here."
            />
          )}
        </section>
      </div>
    </>
  );
}
async function downloadTrainingReport(
  path: string,
  format: "pdf" | "csv" | "xlsx",
) {
  const allowed =
    path === "/demo-readiness/card.pdf" ||
    /^\/demo-draft-history\/(consultation|prescription)\/\d+\/\d+\/statement\.pdf$/.test(
      path,
    ) ||
    /^\/demo-billing\/\d+\/statement\.pdf$/.test(path) ||
    path === "/demo-billing/report.csv" ||
    path === "/demo-training-invoices/report.csv" ||
    /^\/demo-training-invoices\/\d+\/document\.pdf$/.test(path) ||
    /^\/demo-hospital-branch-reports\/\d+\/download\?/.test(path) ||
    /^\/admin\/reports\/download\?/.test(path);
  if (!allowed) throw Error("Invalid training report path.");
  const mime = {
    pdf: "application/pdf",
    csv: "text/csv",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }[format];
  const get = () =>
    fetch("/api/v1" + path, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: mime },
    });
  let r = await get();
  if (r.status === 401) {
    await refreshSession();
    r = await get();
  }
  if (!r.ok || !r.headers.get("content-type")?.toLowerCase().startsWith(mime))
    throw Error("Private training report unavailable.");
  const blob = await r.blob();
  if (blob.size > 5 * 1024 * 1024) throw Error("Report too large.");
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = path.startsWith("/demo-training-invoices/")
    ? format === "pdf"
      ? "medisync-fictional-invoice-document.pdf"
      : "medisync-fictional-invoice-report.csv"
    : path.startsWith("/demo-hospital-branch-reports/")
      ? `medisync-synthetic-branch-report.${format}`
      : path.startsWith("/demo-draft-history/")
        ? "medisync-educational-draft-metadata.pdf"
        : path.startsWith("/demo-readiness")
          ? "medisync-training-readiness-card.pdf"
          : path.includes("/statement.pdf")
            ? "medisync-training-payment-statement.pdf"
            : path === "/demo-billing/report.csv"
              ? "medisync-training-payment-report.csv"
              : `medisync-synthetic-aggregate.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function downloadProfileSummary(path: string) {
  if (path !== "/profile-tools/summary.pdf")
    throw Error("Invalid profile download path.");
  const get = () =>
    fetch("/api/v1" + path, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/pdf" },
    });
  let res = await get();
  if (res.status === 401) {
    await refreshSession();
    res = await get();
  }
  if (
    !res.ok ||
    !res.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/pdf")
  )
    throw Error("Private summary unavailable.");
  const blob = await res.blob();
  if (blob.size > 2 * 1024 * 1024) throw Error("Summary too large.");
  const url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "medisync-demo-account-summary.pdf";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function DemoProfessionalProfilePage() {
  const { user } = useContext(Auth);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Private fictional account</span>
          <h1>Profile.</h1>
          <p>
            Own account and workspace metadata only. Role and organization
            access are controlled by reviewed permissions.
          </p>
        </div>
      </div>
      {user?.isDemo && (
        <>
          <section className="panel">
            <h2>Account profile</h2>
            <p>{user.displayName}</p>
            <p>{statusLabel(user.role)}</p>
            <Link to="/dashboard/security" className="button outline">
              Security and sessions
            </Link>
          </section>
          {user.role === "doctor" && <ProviderProfileTools api={api} />}
          <NewsletterPreferenceTools api={api} />
        </>
      )}
    </>
  );
}
function ProfilePage() {
  const { t } = useLocale();
  const auth = useContext(Auth);
  const l = useLoad<Profile>("/patients/profile"),
    [draft, setDraft] = useState<Profile>({
      displayName: "",
      phone: "",
      city: "",
      preferredLanguage: "en",
    }),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (l.data)
      setDraft({
        displayName: l.data.displayName || "",
        phone: l.data.phone || "",
        city: l.data.city || "",
        preferredLanguage: l.data.preferredLanguage || "en",
      });
  }, [l.data]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/patients/profile", "PATCH", {
        ...draft,
        phone: draft.phone.trim() || null,
        city: draft.city.trim() || null,
      });
      await auth.refresh();
      setSuccess("Profile saved.");
      if (auth.user?.isDemo)
        window.dispatchEvent(new Event("medisync:patient-preferences-changed"));
      void l.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Account settings")}</span>
          <h1>{t("Your profile.")}</h1>
          <p>{t("Manage the information you share with MediSync.")}</p>
        </div>
      </div>
      <section className="panel narrow">
        <p>
          <strong>{t("Account reference:")}</strong> {auth.user?.id}.{" "}
          {t(
            "Share it only with a provider when you have explicitly granted access.",
          )}
        </p>
        <Feedback
          error={error || l.error}
          success={success ? t(success) : undefined}
        />
        {l.loading ? (
          <Waiting />
        ) : (
          <form className="form" onSubmit={submit}>
            <label>
              {t("Display name")}
              <input
                value={draft.displayName}
                onChange={(e) =>
                  setDraft({ ...draft, displayName: e.target.value })
                }
                autoComplete="name"
                required
                minLength={2}
                maxLength={120}
              />
              <small>{t("Your display name is not verified identity.")}</small>
            </label>
            <label>
              {t("Phone number")}
              <input
                type="tel"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                autoComplete="tel"
                maxLength={20}
              />
              <small>
                {t(
                  "Enter 7 to 15 phone digits. This does not verify your phone.",
                )}
              </small>
            </label>
            <label>
              {t("City")}
              <input
                value={draft.city}
                autoComplete="address-level2"
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              />
            </label>
            <label>
              {t("Preferred language")}
              <select
                value={draft.preferredLanguage}
                onChange={(e) =>
                  setDraft({ ...draft, preferredLanguage: e.target.value })
                }
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="mr">Marathi</option>
                <option value="gu">Gujarati</option>
              </select>
              <small>
                {t(
                  "This saves your preference; translated interface availability may vary.",
                )}
              </small>
            </label>
            <button
              className="button primary"
              disabled={busy || Boolean(l.error)}
            >
              {busy ? t("Saving…") : t("Save changes")}
            </button>
          </form>
        )}
      </section>
      {auth.user?.isDemo && <NewsletterPreferenceTools api={api} />}
      {auth.user?.isDemo && auth.user.role === "doctor" && (
        <ProviderProfileTools api={api} />
      )}
      {auth.user?.isDemo && auth.user.role === "patient" && (
        <>
          <PatientProfileTools api={api} download={downloadProfileSummary} />
          <PatientPreferencesTools api={api} onChanged={l.reload} />
          <PatientDemographicTrainingTools api={api} />
          <DemoVaccinationTools api={api} />
        </>
      )}
    </>
  );
}
function Reminders() {
  const { t } = useLocale();
  const { user } = useContext(Auth);
  const l = useLoad<Row[]>("/reminders"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  async function action(
    path: string,
    method: string,
    data: unknown,
    ok: string,
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(ok);
      await l.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      raw = Object.fromEntries(new FormData(form));
    await action(
      "/reminders",
      "POST",
      { ...raw, endDate: raw.endDate || null },
      "Reminder saved.",
    );
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Medicine reminders")}</span>
          <h1>{t("Stay on track.")}</h1>
          <p>
            {t(
              "Record a schedule you have already been instructed to follow. Reminders are not prescribing instructions.",
            )}
          </p>
        </div>
      </div>
      <Feedback
        error={error || l.error}
        success={success ? t(success) : undefined}
      />
      <div className="module-grid">
        <section className="panel">
          <h2>{t("New reminder")}</h2>
          <form onSubmit={submit} className="form">
            <label>
              {t("Medicine name")}
              <input name="medicineName" required />
            </label>
            <label>
              {t("Dose as instructed")}
              <input
                name="doseText"
                required
                placeholder={t("As prescribed")}
              />
            </label>
            <label>
              {t("Notes")}
              <textarea name="instructions" />
            </label>
            <label>
              {t("Reminder time")}
              <input name="reminderTime" type="time" required />
            </label>
            <label>
              {t("Start date")}
              <input name="startDate" type="date" required />
            </label>
            <label>
              {t("End date")}
              <input name="endDate" type="date" />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? "Saving…" : t("Save reminder")}
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>{t("Your reminders")}</h2>
          {l.loading ? (
            <Waiting />
          ) : (
            (l.data || []).map((row) => (
              <div className="record-row stacked" key={asText(row.id)}>
                <span className="glyph">
                  <Pill />
                </span>
                <div className="row-main">
                  <strong>{asText(row.medicineName)}</strong>
                  <small>
                    {asText(row.doseText)} · {asText(row.reminderTime)}
                  </small>
                  <small>{asText(row.instructions, "")}</small>
                  {Boolean(row.todayStatus) && (
                    <span className="badge good">
                      {t("Today:")} {statusLabel(row.todayStatus)}
                    </span>
                  )}
                  <div className="row-actions">
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() =>
                        action(
                          "/reminders/" + row.id,
                          "PATCH",
                          { enabled: !row.enabled },
                          "Reminder updated.",
                        )
                      }
                    >
                      {row.enabled ? t("Disable") : t("Enable")}
                    </button>
                    {Boolean(row.enabled) && (
                      <button
                        className="button primary"
                        disabled={busy}
                        onClick={() =>
                          action(
                            "/reminders/" + row.id + "/log",
                            "POST",
                            {
                              date: new Date(Date.now() + 19800000)
                                .toISOString()
                                .slice(0, 10),
                              status: "taken",
                            },
                            "Logged as taken.",
                          )
                        }
                      >
                        {t("Log taken today")}
                      </button>
                    )}
                  </div>
                </div>
                <span className="badge">
                  {row.enabled ? t("Enabled") : t("Disabled")}
                </span>
              </div>
            ))
          )}
          {!l.loading && !l.error && l.data?.length === 0 && (
            <Empty
              title="No reminders yet"
              body="Add a schedule to keep your medicine reminders together."
            />
          )}
        </section>
      </div>
      {user?.isDemo && user.role === "patient" && (
        <>
          <ReminderExtendedTools
            api={api}
            refreshKey={l.data}
            onChanged={l.reload}
          />
          <ReminderCompletionTools
            api={api}
            refreshKey={l.data}
            onChanged={l.reload}
          />
        </>
      )}
    </>
  );
}
type NoticePrefs = { unreadOnly: boolean; pageSize: 25 | 50 | 100 };
function Notifications() {
  const { t, language } = useLocale();
  const { user } = useContext(Auth);
  const prefs = useLoad<NoticePrefs>("/notifications/preferences"),
    l = useLoad<Row[]>("/notifications"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [unreadOnly, setUnreadOnly] = useState(false),
    [pageSize, setPageSize] = useState<25 | 50 | 100>(25);
  useEffect(() => {
    if (prefs.data) {
      setUnreadOnly(prefs.data.unreadOnly);
      setPageSize(prefs.data.pageSize);
    }
  }, [prefs.data]);
  async function update(
    path: string,
    data?: unknown,
    done = "Notification updated.",
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, "PATCH", data);
      setSuccess(done);
      if (path.endsWith("/preferences")) await prefs.reload();
      await l.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Stay informed")}</span>
          <h1>{t("Notifications.")}</h1>
          <p>{t("Updates associated with your MediSync account.")}</p>
        </div>
      </div>
      <section className="panel">
        <h2>{t("Display preferences")}</h2>
        <Feedback
          error={error || prefs.error || l.error}
          success={success ? t(success) : undefined}
        />
        {prefs.loading ? (
          <Waiting />
        ) : prefs.error ? (
          <button className="button outline" onClick={prefs.reload}>
            {t("Retry preferences")}
          </button>
        ) : (
          prefs.data && (
            <form
              className="coordination-form"
              onSubmit={(e) => {
                e.preventDefault();
                void update(
                  "/notifications/preferences",
                  { unreadOnly, pageSize },
                  "Notification preferences saved.",
                );
              }}
            >
              <label className="checkline">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />{" "}
                {t("Show unread only")}
              </label>
              <label>
                {t("Maximum updates")}
                <select
                  aria-label={t("Maximum updates")}
                  value={pageSize}
                  onChange={(e) =>
                    setPageSize(Number(e.target.value) as 25 | 50 | 100)
                  }
                >
                  {[25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button primary" disabled={busy}>
                {t("Save preferences")}
              </button>
            </form>
          )
        )}
      </section>
      <section className="panel">
        <div className="page-heading">
          <h2>{t("Account updates")}</h2>
          <button
            className="button outline"
            disabled={busy || l.loading || !!l.error}
            onClick={() =>
              update(
                "/notifications/read-all",
                undefined,
                "All notifications marked read.",
              )
            }
          >
            {t("Mark all read")}
          </button>
        </div>
        {l.loading ? (
          <Waiting />
        ) : l.error ? (
          <button className="button outline" onClick={l.reload}>
            {t("Retry updates")}
          </button>
        ) : (
          (l.data || []).map((row) => (
            <div className="record-row" key={asText(row.id)}>
              <span className="glyph">
                <Bell />
              </span>
              <div className="row-main">
                <strong>{asText(row.title, "Update")}</strong>
                <p>{asText(row.message || row.body, "")}</p>
                <small>{localTime(row.createdAt, language)}</small>
              </div>
              {row.readAt || row.isRead || row.read ? (
                <span className="badge">{t("Read")}</span>
              ) : (
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => update("/notifications/" + row.id + "/read")}
                >
                  {t("Mark read")}
                </button>
              )}
            </div>
          ))
        )}
        {!l.loading && !l.error && l.data?.length === 0 && (
          <Empty
            title="You’re all caught up"
            body="No updates match your display preferences."
          />
        )}
      </section>
      {user?.isDemo && (
        <InAppDeliveryTools
          api={api}
          patientEnabled={user.role === "patient"}
          refreshKey={JSON.stringify(
            l.data?.map((row) => [row.id, row.readAt, row.isRead, row.read]),
          )}
          onChanged={() => {
            void l.reload();
          }}
        />
      )}
      {user?.isDemo && (
        <DemoEventDeliveryTools
          key={"event:" + user.id}
          api={api}
          onChanged={l.reload}
        />
      )}
      {user?.isDemo && user.role === "patient" && (
        <DemoEventDuePreferenceTools key={"event-due:" + user.id} api={api} />
      )}
      {user?.isDemo && (
        <NotificationRealtimeTools
          key={"account:" + user.id}
          api={api}
          enabled={true}
          onChanged={l.reload}
        />
      )}
    </>
  );
}
function Hospitals() {
  const l = useLoad<Row[]>("/hospitals");
  const { user } = useContext(Auth),
    favorites = useFavorites(user?.role === "patient");
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <div className="page-heading">
          <div>
            <span className="kicker">Care directory</span>
            <h1>Explore hospitals.</h1>
            <p>Only available hospital directory entries are displayed.</p>
          </div>
        </div>
        <Feedback
          error={l.error || favorites.error}
          success={favorites.success}
        />
        {favorites.loadError && (
          <button className="button outline" onClick={favorites.reload}>
            Retry saved providers
          </button>
        )}
        {l.loading ? (
          <Waiting />
        ) : (
          <div className="directory-grid">
            {(l.data || []).map((row) => (
              <article className="doctor-card" key={asText(row.id)}>
                <span className="doctor-icon">
                  <HeartPulse />
                </span>
                <div className="doctor-info">
                  <h3>{asText(row.name)}</h3>
                  <p>
                    <MapPin size={16} />
                    {asText(row.city)}
                  </p>
                  {Boolean(row.isDemo) && (
                    <span className="badge warning">Demonstration only</span>
                  )}
                  {user?.role === "patient" &&
                    Boolean(row.isDemo) === Boolean(user.isDemo) && (
                      <FavoriteButton
                        favorites={favorites}
                        entityType="hospital"
                        entityId={rowId(row)}
                        name={rowName(row)}
                      />
                    )}
                </div>
              </article>
            ))}
          </div>
        )}
        {l.data?.some((row) => Boolean(row.isDemo)) && (
          <PublicTrainingDirectoryTools kind="hospital" />
        )}
        {!l.loading && !l.error && l.data?.length === 0 && (
          <Empty
            title="No available hospitals"
            body="This directory will list authorized hospitals when available."
          />
        )}
      </main>
      <Footer />
    </>
  );
}
function Availability() {
  const { t, language } = useLocale();
  const { user } = useContext(Auth);
  const [calendarRefresh, setCalendarRefresh] = useState(0),
    [moduleRefresh, setModuleRefresh] = useState(0);
  return (
    <>
      <Module
        refreshKey={moduleRefresh}
        onChanged={() => setCalendarRefresh((v) => v + 1)}
        title="Manage availability."
        kicker="Provider schedule"
        subtitle="Add future time slots. The server checks provider verification and overlapping slots."
        endpoint="/availability"
        fields={[
          { name: "startsAt", label: "Start time", type: "datetime-local" },
          { name: "endsAt", label: "End time", type: "datetime-local" },
        ]}
        transform={(d) => ({
          startsAt: new Date(String(d.startsAt)).toISOString(),
          endsAt: new Date(String(d.endsAt)).toISOString(),
        })}
        submitLabel="Add available slot"
        emptyTitle="No slots created"
        emptyBody="Add a future slot to set your availability."
        render={(row) => (
          <div className="record-row">
            <span className="glyph blue">
              <CalendarClock />
            </span>
            <div className="row-main">
              <strong>{localTime(row.startsAt, language)}</strong>
              <small>
                {t("Until")} {localTime(row.endsAt, language)}
              </small>
            </div>
            <span className="badge">
              {row.enabled ? t("Enabled") : t("Disabled")}
            </span>
          </div>
        )}
      />
      {user?.isDemo && user.role === "doctor" && (
        <ProviderCalendarTools
          api={api}
          refreshKey={calendarRefresh}
          onChanged={() => setModuleRefresh((v) => v + 1)}
        />
      )}
      {user?.isDemo && user.role === "doctor" && (
        <ProviderCalendarExtendedTools api={api} />
      )}
      {user?.isDemo && user.role === "doctor" && (
        <ProviderFeeExerciseTools api={api} />
      )}
    </>
  );
}
function Consents() {
  const l = useLoad<Row[]>("/consents"),
    d = useLoad<Doctor[]>("/doctors"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const auth = useContext(Auth);
  async function change(path: string, method: string, data?: unknown) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(
        method === "PATCH" ? "Access revoked." : "Sharing permission granted.",
      );
      void l.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = Object.fromEntries(new FormData(e.currentTarget));
    await change("/consents", "POST", {
      doctorId: raw.doctorId,
      scope: raw.scope,
      expiresAt: new Date(String(raw.expiresAt)).toISOString(),
    });
  };
  const doctors = (d.data || []).filter(
    (x) => Boolean(x.isDemo) === Boolean(auth.user?.isDemo),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Privacy controls</span>
          <h1>Manage sharing permissions.</h1>
          <p>
            Choose a provider and expiry; revoke access whenever you choose.
            Only share information intentionally.
          </p>
        </div>
      </div>
      <Feedback error={error || l.error || d.error} success={success} />
      <div className="module-grid">
        <section className="panel">
          <h2>Grant time-limited access</h2>
          <form onSubmit={submit} className="form">
            <label>
              Provider
              <select name="doctorId" required>
                <option value="">Choose a provider</option>
                {doctors.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.displayName}
                    {x.isDemo ? " (Demo)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Scope
              <select name="scope">
                <option value="medical_records">Health notes</option>
              </select>
            </label>
            <label>
              Expires at (within 30 days)
              <input name="expiresAt" type="datetime-local" required />
            </label>
            <button
              className="button primary"
              disabled={busy || d.loading || !doctors.length}
            >
              Grant permission
            </button>
          </form>
          {!d.loading && !d.error && !doctors.length && (
            <p>No eligible providers available for sharing.</p>
          )}
        </section>
        <section className="panel">
          <h2>Sharing history</h2>
          {l.loading ? (
            <Waiting />
          ) : (
            (l.data || []).map((row) => (
              <div className="record-row" key={asText(row.id)}>
                <span className="glyph">
                  <ShieldCheck />
                </span>
                <div className="row-main">
                  <strong>{asText(row.granteeName)}</strong>
                  <small>
                    {statusLabel(row.scope)} · Expires{" "}
                    {localTime(row.expiresAt)}
                  </small>
                  <small>
                    {Boolean(row.revokedAt)
                      ? "Revoked"
                      : new Date(String(row.expiresAt)).getTime() <= Date.now()
                        ? "Expired"
                        : "Active"}
                  </small>
                </div>
                {!row.revokedAt &&
                  new Date(String(row.expiresAt)).getTime() > Date.now() && (
                    <button
                      className="button danger"
                      disabled={busy}
                      onClick={() =>
                        change("/consents/" + row.id + "/revoke", "PATCH")
                      }
                    >
                      Revoke
                    </button>
                  )}
              </div>
            ))
          )}
          {!l.loading && !l.error && l.data?.length === 0 && (
            <Empty
              title="No sharing permissions"
              body="Your active and revoked grants will appear here."
            />
          )}
        </section>
      </div>
    </>
  );
}
function ProviderRecords() {
  const [patient, setPatient] = useState(""),
    [reference, setReference] = useState("");
  const l = useLoad<Row[]>(
    reference
      ? "/medical-records?patientId=" + encodeURIComponent(reference)
      : null,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Consent-protected information</span>
          <h1>Consented health notes.</h1>
          <p>
            Enter the patient's account reference after they have explicitly
            granted your account access. The server checks active grants and
            access authorization before returning records.
          </p>
        </div>
      </div>
      <section className="panel">
        <form
          className="form narrow"
          onSubmit={(e) => {
            e.preventDefault();
            setReference(patient);
          }}
        >
          <label>
            Patient account reference
            <input
              type="number"
              min="1"
              step="1"
              required
              value={patient}
              onChange={(e) => setPatient(e.target.value)}
            />
          </label>
          <button className="button primary">Check authorized records</button>
        </form>
        <Feedback error={l.error} />
        {l.loading ? (
          <Waiting />
        ) : (
          (l.data || []).map((row) => (
            <div key={asText(row.id)} className="record-row">
              <span className="glyph">
                <FileText />
              </span>
              <div className="row-main">
                <strong>{asText(row.title)}</strong>
                <small>{localTime(row.createdAt)} · Personal note</small>
                <p>{asText(row.content, "")}</p>
              </div>
            </div>
          ))
        )}
        {reference && !l.loading && !l.error && l.data?.length === 0 && (
          <Empty
            title="No shared notes"
            body="The patient has no notes available under this grant."
          />
        )}
      </section>
    </>
  );
}
type CatalogKind = "pharmacy" | "laboratory";
type CatalogConfig = {
  organizationPath: string;
  itemPath: string;
  requestPath: string;
  organizationLabel: string;
  itemLabel: string;
  heading: string;
  description: string;
  route: string;
};
const careCatalog: Record<CatalogKind, CatalogConfig> = {
  pharmacy: {
    organizationPath: "/pharmacies",
    itemPath: "/medicines",
    requestPath: "/orders",
    organizationLabel: "Pharmacy",
    itemLabel: "Nonprescription item",
    heading: "Pharmacy requests.",
    description:
      "Browse listed nonprescription items and create a request. Request creation is demo only. No purchase, dispensing, prescription, delivery or payment is performed in MediSync.",
    route: "/dashboard/orders",
  },
  laboratory: {
    organizationPath: "/laboratories",
    itemPath: "/lab-tests",
    requestPath: "/lab-bookings",
    organizationLabel: "Laboratory",
    itemLabel: "Test",
    heading: "Laboratory requests.",
    description:
      "Browse available tests and request a date. Request creation is demo only. This is administrative coordination, not a referral, confirmed booking, payment or diagnostic service.",
    route: "/dashboard/lab-bookings",
  },
};
const rowId = (row: Row) => asText(row.id, "");
const rowName = (row: Row) =>
  asText(
    row.name ||
      row.medicineName ||
      row.testName ||
      row.pharmacyName ||
      row.labName,
    "Listed item",
  );
const isDemoRow = (row: Row) => Boolean(row.isDemo);
function CatalogCard({
  row,
  kind,
  item = false,
}: {
  row: Row;
  kind: CatalogKind;
  item?: boolean;
}) {
  const Icon = kind === "pharmacy" ? Pill : FlaskConical;
  return (
    <article className="doctor-card catalog-card">
      <span className="doctor-icon">
        <Icon />
      </span>
      <div className="doctor-info">
        <h3>{rowName(row)}</h3>
        {row.city != null && (
          <p>
            <MapPin size={16} />
            {asText(row.city)}
          </p>
        )}
        {Boolean(row.isDemo) && (
          <span className="badge warning">Demo — synthetic listing</span>
        )}
        {Boolean(row.category) && <p>{statusLabel(row.category)}</p>}
        {Boolean(row.description) && <p>{asText(row.description)}</p>}
        {item && row.pricePaise != null && (
          <p>
            Listed amount: {formatINR(Number(row.pricePaise))} (not checkout)
          </p>
        )}
        {item && kind === "pharmacy" && Boolean(row.prescriptionRequired) && (
          <span className="badge warning">
            Prescription item — unavailable for request
          </span>
        )}
      </div>
    </article>
  );
}
function PublicCatalog({ kind }: { kind: CatalogKind }) {
  const config = careCatalog[kind],
    orgs = useLoad<Row[]>(config.organizationPath),
    items = useLoad<Row[]>(config.itemPath);
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <div className="page-heading">
          <div>
            <span className="kicker">Verified and demonstration catalog</span>
            <h1>{config.heading}</h1>
            <p>{config.description}</p>
          </div>
          <Link className="button primary" to={config.route}>
            Open my requests <ArrowRight size={18} />
          </Link>
        </div>
        <Feedback error={orgs.error || items.error} />
        <section className="panel catalog-section">
          <h2>{config.organizationLabel} directory</h2>
          {orgs.loading ? (
            <Waiting />
          ) : (
            <div className="directory-grid">
              {(orgs.data || []).map((row) => (
                <CatalogCard key={rowId(row)} row={row} kind={kind} />
              ))}
            </div>
          )}
          {orgs.data?.some((row) => Boolean(row.isDemo)) && (
            <PublicTrainingDirectoryTools kind={kind} />
          )}
          {!orgs.loading && !orgs.error && orgs.data?.length === 0 && (
            <Empty
              title="No providers listed"
              body="Authorized listings will appear when available."
            />
          )}
        </section>
        <section className="panel catalog-section">
          <h2>{kind === "pharmacy" ? "Medicine" : "Test"} catalog</h2>
          {items.loading ? (
            <Waiting />
          ) : (
            <div className="directory-grid">
              {(items.data || []).map((row) => (
                <CatalogCard key={rowId(row)} row={row} kind={kind} item />
              ))}
            </div>
          )}
          {!items.loading && !items.error && items.data?.length === 0 && (
            <Empty
              title="No catalog items available"
              body="Check again once new authorized items are listed."
            />
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
function CareRequests({ kind }: { kind: CatalogKind }) {
  const { user } = useContext(Auth),
    config = careCatalog[kind],
    patient = user?.role === "patient",
    pharmacy = kind === "pharmacy";
  const [org, setOrg] = useState(""),
    [item, setItem] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const list = useLoad<Row[]>(user?.isDemo ? config.requestPath : null),
    orgs = useLoad<Row[]>(
      patient && user?.isDemo ? config.organizationPath : null,
    ),
    items = useLoad<Row[]>(
      patient && user?.isDemo && org
        ? config.itemPath +
            "?" +
            (pharmacy ? "pharmacyId" : "labId") +
            "=" +
            encodeURIComponent(org)
        : null,
    );
  const visibleOrganizations = (orgs.data || []).filter(
    (row) => isDemoRow(row) === Boolean(user?.isDemo),
  );
  const visibleItems = (items.data || []).filter(
    (row) =>
      isDemoRow(row) === Boolean(user?.isDemo) &&
      (!pharmacy || !Boolean(row.prescriptionRequired)) &&
      (!org ||
        row[pharmacy ? "pharmacyId" : "labId"] == null ||
        String(row[pharmacy ? "pharmacyId" : "labId"]) === org),
  );
  const action = async (
    path: string,
    method: string,
    data: unknown,
    ok: string,
  ) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(ok);
      await list.reload();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    if (!user?.isDemo) {
      setError("This workflow is available only with synthetic demo accounts.");
      return;
    }
    if (
      !visibleOrganizations.some((x) => rowId(x) === org) ||
      !visibleItems.some((x) => rowId(x) === item)
    ) {
      setError("Select an available provider and item.");
      return;
    }
    const ok = await action(
      config.requestPath,
      "POST",
      pharmacy
        ? { pharmacyId: org, medicineId: item, quantity: Number(d.quantity) }
        : { labId: org, testId: item, requestedDate: d.requestedDate },
      "Request saved. This is not a confirmed purchase, appointment or payment.",
    );
    if (ok) {
      setItem("");
      setOrg("");
      form.reset();
    }
  };
  const transitions = (status: unknown) => {
    const s = String(status || "").toUpperCase();
    return s === "REQUESTED"
      ? patient
        ? ["CANCELLED"]
        : ["REVIEWED", "DECLINED"]
      : [];
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">
            {patient ? "Care coordination" : "Provider request inbox"}
          </span>
          <h1>{config.heading}</h1>
          <p>{config.description}</p>
        </div>
      </div>
      {!user?.isDemo && (
        <p className="notice">
          This service workspace is disabled for real accounts. No clinical or
          commercial action is available.
        </p>
      )}
      <Feedback
        error={error || list.error || orgs.error || items.error}
        success={success}
      />
      <div className={patient ? "module-grid" : "request-history"}>
        {patient && (
          <section className="panel">
            <h2>Create request</h2>
            {!user?.isDemo && (
              <p className="notice">
                Request creation is enabled only for synthetic demo accounts.
                Real provider transactions are unavailable.
              </p>
            )}
            {orgs.loading ? (
              <Waiting />
            ) : (
              <form className="form" onSubmit={onSubmit}>
                <label>
                  {config.organizationLabel}
                  <select
                    value={org}
                    aria-label={config.organizationLabel}
                    onChange={(e) => {
                      setOrg(e.target.value);
                      setItem("");
                    }}
                    required
                  >
                    <option value="">
                      Choose {config.organizationLabel.toLowerCase()}
                    </option>
                    {visibleOrganizations.map((x) => (
                      <option value={rowId(x)} key={rowId(x)}>
                        {rowName(x)}
                        {x.isDemo ? " (Demo)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {config.itemLabel}
                  <select
                    value={item}
                    aria-label={config.itemLabel}
                    onChange={(e) => setItem(e.target.value)}
                    required
                    disabled={!org || items.loading}
                  >
                    <option value="">
                      {items.loading ? "Loading items…" : "Choose item"}
                    </option>
                    {visibleItems.map((x) => (
                      <option value={rowId(x)} key={rowId(x)}>
                        {rowName(x)}
                        {x.isDemo ? " (Demo)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {pharmacy ? (
                  <label>
                    Quantity
                    <input
                      name="quantity"
                      type="number"
                      min="1"
                      max="10"
                      step="1"
                      defaultValue="1"
                      required
                    />
                  </label>
                ) : (
                  <label>
                    Requested date
                    <input
                      name="requestedDate"
                      type="date"
                      min={new Date(Date.now() + 19800000)
                        .toISOString()
                        .slice(0, 10)}
                      max={new Date(Date.now() + 90 * 86400000 + 19800000)
                        .toISOString()
                        .slice(0, 10)}
                      required
                    />
                  </label>
                )}
                <button
                  type="submit"
                  className="button primary"
                  disabled={busy || !org || !item || !user?.isDemo}
                >
                  {busy ? "Saving…" : "Save request"}
                </button>
              </form>
            )}
            {!orgs.loading && !orgs.error && !visibleOrganizations.length && (
              <p className="notice">
                No eligible providers are available for your account.
              </p>
            )}
          </section>
        )}
        <section className="panel">
          <h2>
            {patient
              ? "Your requests"
              : "Requests assigned to your organization"}
          </h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((x) => (
              <div
                key={rowId(x)}
                className="record-row"
                data-testid={"care-request-" + rowId(x)}
              >
                <span className="glyph">
                  {pharmacy ? <Pill /> : <FlaskConical />}
                </span>
                <div className="row-main">
                  <strong>
                    {asText(
                      x.medicineName || x.testName || x.itemName,
                      "Request #" + rowId(x),
                    )}
                  </strong>
                  <small>
                    {asText(
                      x.pharmacyName || x.labName || x.organizationName,
                      "",
                    )}
                  </small>
                  {pharmacy && x.quantity != null && (
                    <small>Quantity: {asText(x.quantity)}</small>
                  )}
                  {!pharmacy && x.requestedDate != null && (
                    <small>Requested date: {asText(x.requestedDate)}</small>
                  )}
                  {x.createdAt != null && (
                    <small>Created {localTime(x.createdAt)}</small>
                  )}
                  {!pharmacy &&
                    user?.isDemo &&
                    String(x.status).toUpperCase() === "REVIEWED" && (
                      <Link
                        className="button outline"
                        to={"/dashboard/lab-bookings/" + rowId(x) + "/report"}
                      >
                        Demo report workspace
                      </Link>
                    )}
                  {Boolean(user?.isDemo) &&
                    transitions(x.status).length > 0 && (
                      <div className="row-actions">
                        {transitions(x.status).map((status) => (
                          <button
                            key={status}
                            className={
                              "button " +
                              (["DECLINED", "CANCELLED"].includes(status)
                                ? "outline"
                                : "primary")
                            }
                            disabled={busy}
                            onClick={() =>
                              action(
                                config.requestPath + "/" + rowId(x) + "/status",
                                "PATCH",
                                { status },
                                "Request status updated.",
                              )
                            }
                          >
                            {status === "CANCELLED"
                              ? "Cancel request"
                              : status === "REVIEWED"
                                ? "Mark reviewed"
                                : "Decline"}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
                <span className="badge">{statusLabel(x.status)}</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No requests yet"
              body="Requests associated with your account or authorized organization will appear here."
            />
          )}
        </section>
      </div>
      {user?.isDemo && user.role === "patient" && pharmacy && (
        <PharmacyCartTools api={api} onChanged={list.reload} />
      )}
      {user?.isDemo &&
        (user.role === "patient" || user.role === "lab_technician") &&
        !pharmacy && (
          <LabPackageTools
            api={api}
            patient={user.role === "patient"}
            download={downloadPackageCalendar}
          />
        )}
      {user?.isDemo && user.role === "pharmacist" && pharmacy && (
        <>
          <PharmacyInventoryTools api={api} />
          <PharmacySupplyTools api={api} />
        </>
      )}
      {user?.isDemo && user.role === "lab_technician" && !pharmacy && (
        <>
          <LabSampleTools
            api={api}
            refreshKey={JSON.stringify(list.data?.map((r) => [r.id, r.status]))}
          />
          <LabAssignmentTools
            api={api}
            refreshKey={JSON.stringify(list.data?.map((r) => [r.id, r.status]))}
          />
        </>
      )}
      {user?.isDemo &&
        (user.role === "pharmacist" || user.role === "lab_technician") && (
          <ProviderServiceFeedbackTools api={api} refreshKey={list.data} />
        )}
    </>
  );
}
function InsuranceRequests() {
  const { user } = useContext(Auth),
    patient = user?.role === "patient",
    list = useLoad<Row[]>(user?.isDemo ? "/insurance" : null),
    insurers = useLoad<Row[]>(patient && user?.isDemo ? "/insurers" : null),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const action = async (
    path: string,
    method: string,
    data: unknown,
    text: string,
  ) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(text);
      await list.reload();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    if (!user?.isDemo || !patient) return;
    const chosen = (insurers.data || []).find(
      (row) => Boolean(row.isDemo) && rowId(row) === String(d.insurerId),
    );
    if (!chosen) {
      setError("Select an available synthetic insurer.");
      return;
    }
    const ok = await action(
      "/insurance",
      "POST",
      {
        insurerId: rowId(chosen),
        providerName: rowName(chosen),
        policyReference: d.policyReference,
        description: d.description,
      },
      "Synthetic request saved. No claim was submitted.",
    );
    if (ok) form.reset();
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Administrative coordination</span>
          <h1>Insurance requests.</h1>
          <p>
            Record synthetic policy details or an administrative request. No
            insurer verification, eligibility, coverage decision, claim
            submission or payment is performed.
          </p>
        </div>
      </div>
      <Feedback
        error={error || list.error || insurers.error}
        success={success}
      />
      {!user?.isDemo && (
        <p className="notice">
          Synthetic demo accounts only. No real policy data may be entered.
        </p>
      )}
      <div className={patient ? "module-grid" : "request-history"}>
        {patient && (
          <section className="panel">
            <h2>Add request</h2>
            {!user?.isDemo && (
              <p className="notice">
                This workflow is available only for demo accounts. Do not
                provide real policy details.
              </p>
            )}
            <form className="form" onSubmit={submit}>
              <label>
                Insurer name
                <select
                  name="insurerId"
                  aria-label="Insurer name"
                  required
                  disabled={insurers.loading || !user?.isDemo}
                >
                  <option value="">
                    {insurers.loading
                      ? "Loading insurers…"
                      : "Select synthetic insurer"}
                  </option>
                  {(insurers.data || [])
                    .filter((row) => Boolean(row.isDemo))
                    .map((row) => (
                      <option value={rowId(row)} key={rowId(row)}>
                        {rowName(row)}
                      </option>
                    ))}
                </select>
                <small>
                  Choose a listed synthetic insurer. This routes only the demo
                  request to its assigned demo reviewer.
                </small>
              </label>
              <label>
                Synthetic policy reference
                <input
                  name="policyReference"
                  required
                  pattern="DEMO-(?:[A-Za-z0-9]|-){1,70}"
                  maxLength={75}
                  placeholder="DEMO-12345"
                />
                <small>
                  Start with DEMO- and use letters, numbers or hyphens only.
                </small>
              </label>
              <label>
                Request description
                <textarea name="description" required maxLength={1000} />
              </label>
              <button
                className="button primary"
                disabled={
                  busy ||
                  !user?.isDemo ||
                  insurers.loading ||
                  !(insurers.data || []).some((row) => Boolean(row.isDemo))
                }
              >
                Save request
              </button>
            </form>
          </section>
        )}
        <section className="panel">
          <h2>{patient ? "Your requests" : "Assigned insurer requests"}</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={rowId(row)}>
                <span className="glyph">
                  <ShieldCheck />
                </span>
                <div className="row-main">
                  <strong>{asText(row.providerName)}</strong>
                  <small>Reference: {asText(row.policyReference)}</small>
                  <p>{asText(row.description)}</p>
                  {user?.isDemo &&
                    String(row.status).toUpperCase() === "REQUESTED" && (
                      <div className="row-actions">
                        {(patient
                          ? ["CANCELLED"]
                          : ["REVIEWED", "DECLINED"]
                        ).map((status) => (
                          <button
                            className={
                              status === "REVIEWED"
                                ? "button primary"
                                : "button outline"
                            }
                            key={status}
                            disabled={busy}
                            onClick={() =>
                              action(
                                "/insurance/" + rowId(row) + "/status",
                                "PATCH",
                                { status },
                                "Request status updated.",
                              )
                            }
                          >
                            {status === "CANCELLED"
                              ? "Cancel request"
                              : status === "REVIEWED"
                                ? "Mark reviewed"
                                : "Decline"}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
                <span className="badge">{statusLabel(row.status)}</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No insurance requests"
              body="Your own synthetic requests will appear here."
            />
          )}
        </section>
      </div>
      {user?.isDemo && (
        <InsurancePolicyTools api={api} patient={user.role === "patient"} />
      )}
    </>
  );
}
const orgRoles: Record<string, string[]> = {
  hospital: ["hospital_admin", "receptionist", "doctor"],
  pharmacy: ["pharmacist"],
  laboratory: ["lab_technician"],
  ambulance: ["ambulance_operator"],
  insurer: ["insurance_manager"],
};
function OrganizationApplications() {
  const { user } = useContext(Auth),
    patient = user?.role === "patient",
    list = useLoad<Row[]>(user?.isDemo ? "/organizations/applications" : null);
  const [type, setType] = useState("hospital"),
    [role, setRole] = useState("hospital_admin"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user?.isDemo) return;
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/organizations/applications", "POST", {
        type,
        name: d.name,
        city: d.city,
        requestedRole: role,
        documentsNote: d.documentsNote,
      });
      setSuccess(
        "Application recorded for review. No role or professional verification was granted.",
      );
      form.reset();
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const review = async (id: string, status: string) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/organizations/applications/" + id + "/status", "PATCH", {
        status,
      });
      setSuccess(
        "Review status recorded. No professional or organization verification granted.",
      );
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">
            {patient ? "Organization onboarding" : "Application review"}
          </span>
          <h1>Organization applications.</h1>
          <p>
            {patient
              ? "Create a synthetic onboarding request. The request does not verify credentials or change your account permissions."
              : "Review submitted synthetic applications. This records review only and cannot verify or assign professional credentials."}
          </p>
        </div>
      </div>
      <Feedback error={error || list.error} success={success} />
      <div className={patient ? "module-grid" : "request-history"}>
        {patient && (
          <section className="panel">
            <h2>New organization request</h2>
            {!user?.isDemo && (
              <p className="notice">Organization onboarding is demo only.</p>
            )}
            <form className="form" onSubmit={submit}>
              <label>
                Organization type
                <select
                  value={type}
                  onChange={(e) => {
                    setType(e.target.value);
                    setRole(orgRoles[e.target.value][0]);
                  }}
                >
                  {Object.keys(orgRoles).map((x) => (
                    <option key={x} value={x}>
                      {statusLabel(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Organization name
                <input
                  name="name"
                  maxLength={160}
                  pattern="[Dd][Ee][Mm][Oo]( .*)?"
                  placeholder="Demo Healthcare"
                  required
                />
                <small>Fictional organization name beginning with Demo.</small>
              </label>
              <label>
                City
                <input name="city" maxLength={100} required />
              </label>
              <label>
                Requested role
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  {orgRoles[type].map((x) => (
                    <option key={x} value={x}>
                      {statusLabel(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Document note (metadata only)
                <textarea
                  name="documentsNote"
                  required
                  maxLength={1000}
                  placeholder="Describe documentation available for review; do not provide private IDs, documents, or credentials."
                />
              </label>
              <button
                type="submit"
                className="button primary"
                disabled={busy || !user?.isDemo}
              >
                {busy ? "Saving…" : "Submit application for review"}
              </button>
            </form>
          </section>
        )}
        <section className="panel">
          <h2>{patient ? "Your applications" : "Submitted applications"}</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((x) => (
              <div className="record-row" key={rowId(x)}>
                <span className="glyph">
                  <Building2 />
                </span>
                <div className="row-main">
                  <strong>{asText(x.name || x.organizationName)}</strong>
                  <small>
                    {statusLabel(x.type)} · {asText(x.city)}
                  </small>
                  <small>Requested role: {statusLabel(x.requestedRole)}</small>
                  {Boolean(x.documentsNote) && <p>{asText(x.documentsNote)}</p>}
                  {!patient &&
                    user?.isDemo &&
                    String(x.status).toUpperCase() === "REQUESTED" && (
                      <div className="row-actions">
                        <button
                          className="button primary"
                          disabled={busy}
                          onClick={() => review(rowId(x), "REVIEWED")}
                        >
                          Mark reviewed
                        </button>
                        <button
                          className="button outline"
                          disabled={busy}
                          onClick={() => review(rowId(x), "DECLINED")}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  {x.createdAt != null && (
                    <small>{localTime(x.createdAt)}</small>
                  )}
                </div>
                <span className="badge">{statusLabel(x.status)}</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No applications"
              body="New organization applications will appear here."
            />
          )}
        </section>
      </div>
    </>
  );
}
type WorkspaceInfo = {
  role: string;
  isDemo: boolean;
  organizations: Row[];
  counts: { label: string; value: number }[];
};
function WorkspaceSummary() {
  const l = useLoad<WorkspaceInfo>("/workspace");
  return (
    <section className="panel service-status">
      <h2>Workspace summary</h2>
      <Feedback error={l.error} />
      {l.loading ? (
        <Waiting />
      ) : l.data ? (
        <div className="workspace-summary">
          <div className="pill">
            <ShieldCheck size={18} />
            {statusLabel(l.data.role)} workspace
          </div>
          {l.data.isDemo && <span className="badge warning">Demo scope</span>}
          {l.data.organizations.map((row) => (
            <p key={rowId(row)}>
              Authorized organization: <strong>{rowName(row)}</strong> ·{" "}
              {statusLabel(row.type)} · {asText(row.city)}{" "}
              {row.isDemo ? "(Demo)" : ""}
            </p>
          ))}
          {!l.data.organizations.length && (
            <p>No organization membership is associated with this account.</p>
          )}
          {l.data.counts.map(({ label, value }) => (
            <div className="stat-card" key={label}>
              <p>{label}</p>
              <strong>{value}</strong>
            </div>
          ))}
          {!l.data.counts.length && <p>No scoped activity counts available.</p>}
        </div>
      ) : (
        !l.error && <p>No workspace summary available.</p>
      )}
    </section>
  );
}
function RescheduleAppointment({
  appointment,
  close,
  saved,
}: {
  appointment: Appt;
  close: () => void;
  saved: () => void;
}) {
  const { t, language } = useLocale();
  const slots = useLoad<Slot[]>(
    appointment.doctorId != null
      ? "/doctors/" + appointment.doctorId + "/slots"
      : null,
  );
  const [slot, setSlot] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!slots.data?.some((x) => String(x.id) === slot)) {
      setError("Choose a currently available time.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/appointments/" + appointment.id + "/reschedule", "PATCH", {
        slotId: slot,
      });
      saved();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="reschedule-box">
      <h3>{t("Reschedule with the same provider")}</h3>
      <Feedback error={error || slots.error} />
      {slots.loading ? (
        <Waiting />
      ) : (
        <form className="form compact-form" onSubmit={submit}>
          <label>
            {t("New date and time")}
            <select
              value={slot}
              aria-label={t("New date and time")}
              onChange={(e) => setSlot(e.target.value)}
              required
            >
              <option value="">{t("Choose a slot")}</option>
              {(slots.data || []).map((row) => (
                <option value={row.id} key={row.id}>
                  {localTime(row.startsAt, language)}
                </option>
              ))}
            </select>
          </label>
          {!slots.error && !slots.data?.length && (
            <p>{t("No alternative slots available.")}</p>
          )}
          <div className="row-actions">
            <button className="button primary" disabled={busy || !slot}>
              {busy ? t("Saving…") : t("Save new time")}
            </button>
            <button
              type="button"
              className="button outline"
              disabled={busy}
              onClick={close}
            >
              {t("Keep current booking")}
            </button>
          </div>
        </form>
      )}
      <small>
        {t(
          "Your original booking is preserved unless the server successfully reschedules it.",
        )}
      </small>
    </div>
  );
}
type FamilyRow = {
  id: number | string;
  name: string;
  relationship: string;
  ageBand: string;
  createdAt: string;
};
const relationships = ["partner", "child", "parent", "sibling", "other"];
const ageBands = ["child", "adolescent", "adult", "older_adult"];
function FamilyProfiles() {
  const { user } = useContext(Auth),
    list = useLoad<FamilyRow[]>(user?.isDemo ? "/family" : null);
  const [editing, setEditing] = useState<FamilyRow | null>(null),
    [name, setName] = useState(""),
    [relationship, setRelationship] = useState("partner"),
    [ageBand, setAgeBand] = useState("adult"),
    [remove, setRemove] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const reset = () => {
    setEditing(null);
    setName("");
    setRelationship("partner");
    setAgeBand("adult");
  };
  async function change(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, body);
      setSuccess(
        method === "DELETE"
          ? "Synthetic profile removed."
          : "Synthetic profile saved.",
      );
      setRemove("");
      reset();
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Family workspace</span>
          <h1>Family profiles.</h1>
          <p>
            Organize fictional family references for demonstration. These
            profiles do not create accounts, guardian consent, record access or
            treatment authority.
          </p>
        </div>
      </div>
      <Feedback error={error || list.error} success={success} />
      {!user?.isDemo && (
        <p className="notice">
          Family profiles are only enabled for demo accounts. Do not enter
          actual family information.
        </p>
      )}
      <div className="module-grid">
        <section className="panel">
          <h2>
            {editing ? "Edit synthetic profile" : "Add synthetic profile"}
          </h2>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (user?.isDemo)
                void change(
                  editing ? "/family/" + editing.id : "/family",
                  editing ? "PATCH" : "POST",
                  { name, relationship, ageBand },
                );
            }}
          >
            <label>
              Fictional name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Demo family member"
                minLength={5}
                pattern="[Dd][Ee][Mm][Oo]( .*)?"
                required
                maxLength={120}
              />
            </label>
            <label>
              Relationship
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
              >
                {relationships.map((x) => (
                  <option value={x} key={x}>
                    {statusLabel(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Age band
              <select
                value={ageBand}
                onChange={(e) => setAgeBand(e.target.value)}
              >
                {ageBands.map((x) => (
                  <option value={x} key={x}>
                    {statusLabel(x)}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" disabled={!user?.isDemo || busy}>
              Save profile
            </button>
            {editing && (
              <button type="button" className="button outline" onClick={reset}>
                Stop editing
              </button>
            )}
          </form>
        </section>
        <section className="panel">
          <h2>Your fictional profiles</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <Users />
                </span>
                <div className="row-main">
                  <strong>{row.name}</strong>
                  <small>
                    {statusLabel(row.relationship)} · {statusLabel(row.ageBand)}
                  </small>
                  <div className="row-actions">
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() => {
                        setEditing(row);
                        setName(row.name);
                        setRelationship(row.relationship);
                        setAgeBand(row.ageBand);
                      }}
                    >
                      Edit
                    </button>
                    {remove === String(row.id) ? (
                      <>
                        <button
                          className="button danger"
                          disabled={busy}
                          onClick={() => change("/family/" + row.id, "DELETE")}
                        >
                          Confirm removal
                        </button>
                        <button
                          className="button outline"
                          onClick={() => setRemove("")}
                        >
                          Keep profile
                        </button>
                      </>
                    ) : (
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() => setRemove(String(row.id))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <span className="badge warning">Demo</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No family profiles"
              body="Add a fictional profile for the educational demo."
            />
          )}
        </section>
      </div>
      {user?.isDemo && user.role === "patient" && (
        <FamilyScheduleTools api={api} refreshKey={list.data} />
      )}
    </>
  );
}
type PassportRow = {
  id: number | string;
  label: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
};
type ShareCreated = { id: number | string; token: string; expiresAt: string };
function HealthPassport() {
  const { user } = useContext(Auth),
    list = useLoad<PassportRow[]>(user?.isDemo ? "/health-passport" : null);
  const [issued, setIssued] = useState<ShareCreated | null>(null),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const shareUrl = issued
    ? new URL("/passport/shared#" + issued.token, window.location.origin).href
    : "";
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user?.isDemo) return;
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setSuccess("");
    setIssued(null);
    try {
      setIssued(
        await api<ShareCreated>("/health-passport", "POST", {
          label: d.label,
          expiresMinutes: Number(d.expiresMinutes),
        }),
      );
      setSuccess(
        "Temporary demonstration share created. The link is shown only once.",
      );
      form.reset();
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (row: PassportRow) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/health-passport/" + row.id + "/revoke", "PATCH");
      if (String(issued?.id) === String(row.id)) setIssued(null);
      setSuccess("Sharing link revoked.");
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Temporary sharing</span>
          <h1>Health passport.</h1>
          <p>
            Generate an expiring link that displays only a fictional label and
            expiry. It does not contain identity, health records, prescriptions
            or authorization to clinical care.
          </p>
        </div>
      </div>
      <Feedback error={error || list.error} success={success} />
      {!user?.isDemo && (
        <p className="notice">
          This educational workflow is only enabled in demo accounts.
        </p>
      )}
      <div className="module-grid">
        <section className="panel">
          <h2>Create temporary share</h2>
          <form className="form" onSubmit={submit}>
            <label>
              Fictional label
              <input
                name="label"
                placeholder="Demo health passport"
                minLength={5}
                pattern="[Dd][Ee][Mm][Oo]( .*)?"
                required
                maxLength={120}
              />
              <small>
                Start the fictional label with Demo. Do not add names,
                diagnoses, contact details or real medical information.
              </small>
            </label>
            <label>
              Expires in (minutes)
              <input
                name="expiresMinutes"
                type="number"
                min="5"
                max="60"
                step="1"
                defaultValue="15"
                required
              />
            </label>
            <button className="button primary" disabled={!user?.isDemo || busy}>
              Create sharing link
            </button>
          </form>
          {issued && (
            <div className="share-result">
              <h3>One-time share link</h3>
              <p>
                Only share with your intended recipient. Anyone holding it can
                access the limited demonstration label until expiry or
                revocation.
              </p>
              <label>
                Private share link
                <input
                  aria-label="Private share link"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <ShareQr url={shareUrl} />
              <DemoPassportPdf
                shareUrl={shareUrl}
                expiresAt={issued.expiresAt}
              />
              <div className="row-actions">
                <button
                  className="button primary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      setSuccess("Copied. Share privately.");
                    } catch {
                      setError("Copy the link manually from the field.");
                    }
                  }}
                >
                  Copy link
                </button>
                <a
                  className="button outline"
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Preview
                </a>
                <button
                  className="button outline"
                  onClick={() => setIssued(null)}
                >
                  Hide link
                </button>
              </div>
              <small>
                Expires {localTime(issued.expiresAt)}. This secret is not stored
                in the browser after you leave.
              </small>
            </div>
          )}
        </section>
        <section className="panel">
          <h2>Sharing history</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <Share2 />
                </span>
                <div className="row-main">
                  <strong>{row.label}</strong>
                  <small>Expires {localTime(row.expiresAt)}</small>
                  <small>
                    {row.revokedAt
                      ? "Revoked"
                      : new Date(row.expiresAt).getTime() <= Date.now()
                        ? "Expired"
                        : "Active"}
                  </small>
                </div>
                {!row.revokedAt &&
                  new Date(row.expiresAt).getTime() > Date.now() && (
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() => revoke(row)}
                    >
                      Revoke link
                    </button>
                  )}
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No sharing links"
              body="Create a temporary demo share when needed."
            />
          )}
        </section>
      </div>
      {user?.isDemo && user.role === "patient" && (
        <DemoReadinessTools api={api} download={downloadTrainingReport} />
      )}
    </>
  );
}
function ShareQr({ url }: { url: string }) {
  const [image, setImage] = useState(""),
    [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    setImage("");
    setError(false);
    void import("qrcode")
      .then(({ toDataURL }) =>
        toDataURL(url, { width: 240, margin: 4, errorCorrectionLevel: "M" }),
      )
      .then((data) => {
        if (mounted) setImage(data);
      })
      .catch(() => {
        if (mounted) setError(true);
      });
    return () => {
      mounted = false;
    };
  }, [url]);
  return image ? (
    <div className="share-qr">
      <img
        src={image}
        width="240"
        height="240"
        alt="QR code for the temporary demonstration link"
      />
      <small>
        Contains only the temporary opaque sharing URL. Keep this QR private.
      </small>
    </div>
  ) : error ? (
    <p role="status">
      QR could not be generated; use the sharing link instead.
    </p>
  ) : (
    <p role="status">Generating private QR…</p>
  );
}
function SharedPassport() {
  const [state, setState] = useState<{
    loading: boolean;
    error: string;
    data: null | { label: string; expiresAt: string; notice: string };
  }>({ loading: true, error: "", data: null });
  useEffect(() => {
    let request: AbortController | null = null;
    let active = true;
    const load = async () => {
      const token = window.location.hash.slice(1);
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
      request?.abort();
      const controller = new AbortController();
      request = controller;
      setState({ loading: true, error: "", data: null });
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        setState({
          loading: false,
          error: "No valid sharing link was provided.",
          data: null,
        });
        return;
      }
      try {
        const response = await fetch("/api/v1/health-passport/share", {
          headers: {
            Authorization: "Bearer " + token,
            Accept: "application/json",
          },
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
        });
        const body = await response.json();
        if (
          !response.ok ||
          !body.success ||
          typeof body.data?.label !== "string" ||
          typeof body.data?.expiresAt !== "string" ||
          typeof body.data?.notice !== "string"
        )
          throw Error("Unavailable share");
        if (active && !controller.signal.aborted)
          setState({
            loading: false,
            error: "",
            data: {
              label: body.data.label,
              expiresAt: body.data.expiresAt,
              notice: body.data.notice,
            },
          });
      } catch {
        if (active && !controller.signal.aborted)
          setState({
            loading: false,
            error:
              "This share has expired, was revoked or could not be loaded.",
            data: null,
          });
      }
    };
    void load();
    window.addEventListener("hashchange", load);
    return () => {
      active = false;
      request?.abort();
      window.removeEventListener("hashchange", load);
    };
  }, []);
  useEffect(() => {
    if (!state.data) return;
    const duration = new Date(state.data.expiresAt).getTime() - Date.now();
    const expire = () =>
      setState({
        loading: false,
        error: "This share has expired.",
        data: null,
      });
    if (duration <= 0) {
      expire();
      return;
    }
    const timer = window.setTimeout(expire, duration);
    return () => window.clearTimeout(timer);
  }, [state.data]);
  return (
    <main className="container public-page" id="main-content" tabIndex={-1}>
      <section className="panel narrow passport-public">
        <Logo />
        <span className="badge warning">Temporary demo share</span>
        <h1>Shared health passport.</h1>
        {state.loading ? (
          <Waiting />
        ) : state.error ? (
          <Feedback error={state.error} />
        ) : (
          state.data && (
            <>
              <h2>{state.data.label}</h2>
              <p>Expires {localTime(state.data.expiresAt)}</p>
              <p>{state.data.notice}</p>
              <p className="notice">
                No identity, health history or clinical authorization is
                provided by this link.
              </p>
            </>
          )
        )}
        <Link className="button outline" to="/">
          Return to MediSync
        </Link>
      </section>
    </main>
  );
}
function AccountData() {
  const { t } = useLocale();
  const auth = useContext(Auth),
    navigate = useNavigate(),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(""),
    [show, setShow] = useState(false);
  async function download() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const data = await api<{ limitedSections?: string[] }>(
        "/users/me/export",
      );
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download =
        "medisync-account-export-" +
        new Date().toISOString().slice(0, 10) +
        ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSuccess(
        "Your account export was downloaded locally. Keep it private." +
          (data.limitedSections?.length
            ? " Some sections exceed the current export limit; see limitedSections in the file."
            : ""),
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const deactivate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (confirm !== "DEACTIVATE" || auth.user?.role !== "patient") return;
    const form = e.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await rawApi("/users/me/deactivate", "POST", {
        password: d.get("password"),
        confirm: "DEACTIVATE",
      });
      form.reset();
      await auth.refresh();
      navigate("/login", { replace: true });
    } catch (e) {
      setError(message(e));
      form.reset();
      setConfirm("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">{t("Account and privacy")}</span>
          <h1>{t("Your data and account.")}</h1>
          <p>{t("Manage your own data export and account status.")}</p>
        </div>
        <Link className="button outline" to="/dashboard/security">
          <LockKeyhole size={18} /> {t("Security and sessions")}
        </Link>
      </div>
      <Feedback error={error} success={success} />
      <AccountVerification />
      <section className="panel narrow">
        <h2>{t("Download account information")}</h2>
        <p>
          {t(
            "Download a local JSON export of records scoped to your account. The export may contain private information; store it securely and do not share it publicly.",
          )}
        </p>
        <button
          className="button primary spaced-button"
          disabled={busy}
          onClick={download}
        >
          <Download size={18} /> {t("Download my data")}
        </button>
      </section>
      <section className="panel narrow service-status">
        <h2>Deactivate account</h2>
        <p>
          Deactivation disables your account and revokes sessions. It does not
          delete records. Active future requests may prevent deactivation;
          resolve those first.
        </p>
        {auth.user?.role !== "patient" ? (
          <p className="notice">
            Professional and administrator accounts require supervised
            deactivation review.
          </p>
        ) : !show ? (
          <button
            className="button danger spaced-button"
            onClick={() => setShow(true)}
          >
            Review deactivation
          </button>
        ) : (
          <form className="form" onSubmit={deactivate}>
            <p className="notice">
              This action will sign you out and disable access. It is not a
              deletion request.
            </p>
            <label>
              Account password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={72}
              />
            </label>
            <label>
              Type DEACTIVATE to confirm
              <input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="off"
                required
              />
            </label>
            <div className="row-actions">
              <button
                className="button danger"
                disabled={busy || confirm !== "DEACTIVATE"}
              >
                Deactivate account
              </button>
              <button
                className="button outline"
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirm("");
                  setShow(false);
                }}
              >
                Keep account
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
type IntakeRow = {
  id: number | string;
  hospitalName: string;
  bedLabel: string;
  requestedDate: string;
  notes: string;
  status: string;
  createdAt: string;
};
type BedRow = {
  id: number | string;
  hospitalId: number | string;
  wardName: string;
  bedLabel: string;
  bedType: string;
  status: string;
};
function HospitalIntake() {
  const { user } = useContext(Auth),
    patient = user?.role === "patient";
  const [hospital, setHospital] = useState(""),
    [bed, setBed] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const orgs = useLoad<Row[]>(patient && user?.isDemo ? "/hospitals" : null),
    beds = useLoad<BedRow[]>(
      patient && user?.isDemo && hospital
        ? "/hospital-beds?hospitalId=" + encodeURIComponent(hospital)
        : null,
    ),
    list = useLoad<IntakeRow[]>(user?.isDemo ? "/hospital-intake" : null);
  const available = (beds.data || []).filter(
    (x) => x.status === "AVAILABLE" && String(x.hospitalId) === hospital,
  );
  const change = async (
    path: string,
    method: string,
    data: unknown,
    messageText: string,
  ) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(messageText);
      await list.reload();
      void beds.reload();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user?.isDemo || !patient) return;
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    if (!available.some((x) => String(x.id) === bed)) {
      setError("Choose a currently available demonstration bed.");
      return;
    }
    const ok = await change(
      "/hospital-intake",
      "POST",
      {
        hospitalId: hospital,
        bedId: bed,
        requestedDate: d.requestedDate,
        notes: d.notes,
      },
      "Demo intake request saved. No clinical admission or actual bed reservation was made.",
    );
    if (ok) {
      setHospital("");
      setBed("");
      form.reset();
    }
  };
  const transitions = (status: string) =>
    status === "REQUESTED"
      ? patient
        ? ["CANCELLED"]
        : ["RESERVED", "DECLINED"]
      : status === "RESERVED" && !patient
        ? ["RELEASED"]
        : [];
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Synthetic hospital coordination</span>
          <h1>Hospital intake requests.</h1>
          <p>
            Educational bed reservation workflow only. No real admission,
            clinical triage, insurance or emergency services are provided.
          </p>
        </div>
      </div>
      <Feedback
        error={error || orgs.error || beds.error || list.error}
        success={success}
      />
      {!user?.isDemo && (
        <p className="notice">This service is disabled for real accounts.</p>
      )}
      <div className={patient ? "module-grid" : "request-history"}>
        {patient && (
          <section className="panel">
            <h2>Request demonstration bed</h2>
            <form className="form" onSubmit={submit}>
              <label>
                Hospital
                <select
                  value={hospital}
                  aria-label="Hospital"
                  onChange={(e) => {
                    setHospital(e.target.value);
                    setBed("");
                  }}
                  required
                  disabled={orgs.loading}
                >
                  <option value="">Choose demo hospital</option>
                  {(orgs.data || [])
                    .filter((row) => Boolean(row.isDemo))
                    .map((row) => (
                      <option value={rowId(row)} key={rowId(row)}>
                        {rowName(row)}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Available demo bed
                <select
                  value={bed}
                  aria-label="Available demo bed"
                  onChange={(e) => setBed(e.target.value)}
                  required
                  disabled={!hospital || beds.loading}
                >
                  <option value="">
                    {beds.loading ? "Loading beds…" : "Choose bed"}
                  </option>
                  {available.map((row) => (
                    <option value={row.id} key={row.id}>
                      {row.wardName} · {row.bedLabel} (
                      {statusLabel(row.bedType)})
                    </option>
                  ))}
                </select>
              </label>
              {hospital &&
                !beds.loading &&
                !beds.error &&
                !available.length && (
                  <p>No available demonstration beds are listed.</p>
                )}
              <label>
                Requested date
                <input
                  type="date"
                  name="requestedDate"
                  min={new Date(Date.now() + 19800000)
                    .toISOString()
                    .slice(0, 10)}
                  max={new Date(Date.now() + 90 * 86400000 + 19800000)
                    .toISOString()
                    .slice(0, 10)}
                  required
                />
              </label>
              <label>
                Fictional request note
                <textarea
                  name="notes"
                  required
                  maxLength={1000}
                  placeholder="Synthetic coordination request only; do not enter health or identity information."
                />
              </label>
              <button
                className="button primary"
                disabled={!user?.isDemo || busy || !hospital || !bed}
              >
                Submit demo request
              </button>
            </form>
          </section>
        )}
        <section className="panel">
          <h2>
            {patient ? "Your intake requests" : "Assigned hospital requests"}
          </h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <BedDouble />
                </span>
                <div className="row-main">
                  <strong>
                    {row.hospitalName} · {row.bedLabel}
                  </strong>
                  <small>Requested date: {row.requestedDate}</small>
                  <p>{row.notes}</p>
                  {user?.isDemo && (
                    <div className="row-actions">
                      {transitions(row.status).map((status) => (
                        <button
                          key={status}
                          className={
                            status === "RESERVED"
                              ? "button primary"
                              : "button outline"
                          }
                          disabled={busy}
                          onClick={() =>
                            change(
                              "/hospital-intake/" + row.id + "/status",
                              "PATCH",
                              { status },
                              "Synthetic intake status updated.",
                            )
                          }
                        >
                          {status === "RESERVED"
                            ? "Reserve demo bed"
                            : status === "DECLINED"
                              ? "Decline"
                              : status === "CANCELLED"
                                ? "Cancel request"
                                : "Release demo bed"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <span className="badge">{statusLabel(row.status)}</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No intake requests"
              body="Synthetic requests assigned to your account will appear here."
            />
          )}
        </section>
      </div>
      {user?.isDemo &&
        (user.role === "patient" ||
          user.role === "hospital_admin" ||
          user.role === "receptionist") && (
          <HospitalJourneyTools api={api} role={user.role} />
        )}
      {user?.isDemo && user.role === "hospital_admin" && (
        <>
          <HospitalOperationsTools api={api} />
          <HospitalAdministrationTools api={api} />
          <TheatreRehearsalTools api={api} />
          <BloodBankRehearsalTools api={api} />
          <OrganizationBranchReportTools
            api={api}
            download={downloadTrainingReport}
          />
          <ProviderServiceFeedbackTools api={api} refreshKey={list.data} />
        </>
      )}
    </>
  );
}
type MessageRow = {
  id: number | string;
  senderRole: string;
  senderName?: string;
  body: string;
  createdAt: string;
};
function MessageThread({
  path,
  title,
  notice,
  enabled = true,
  ownRole,
}: {
  path: string;
  title: string;
  notice: string;
  enabled?: boolean;
  ownRole?: string;
}) {
  const list = useLoad<MessageRow[]>(path),
    { user } = useContext(Auth);
  const [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [typingSignal, setTypingSignal] = useState(0);
  const currentThread =
    path.match(/^\/appointment-messages\/(\d+)$/) ||
    path.match(/^\/support\/(\d+)\/messages$/);
  const kind = path.startsWith("/support/") ? "support" : "appointment";
  const lastMessageId = Math.max(
    0,
    ...(list.error ? [] : list.data || []).map((row) => Number(row.id)),
  );
  const lastOwnMessageId = Math.max(
    0,
    ...(list.error ? [] : list.data || [])
      .filter((row) => row.senderRole === (ownRole || user?.role))
      .map((row) => Number(row.id)),
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enabled || !body.trim()) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, "POST", { message: body });
      setBody("");
      setTypingSignal(0);
      setSuccess("Message saved.");
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel conversation-panel">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <p>{notice}</p>
        </div>
        <button
          className="button outline"
          onClick={list.reload}
          disabled={list.loading}
        >
          Refresh
        </button>
      </div>
      {currentThread && (
        <RealtimeThreadTools
          api={api}
          enabled={Boolean(user?.isDemo)}
          kind={kind}
          threadId={Number(currentThread[1])}
          lastMessageId={lastMessageId || null}
          lastOwnMessageId={lastOwnMessageId || null}
          onUpdate={list.reload}
          typingSignal={typingSignal}
        />
      )}
      <Feedback error={error || list.error} success={success} />
      {list.loading ? (
        <Waiting />
      ) : (
        <div className="message-list" aria-label={title}>
          {(list.error ? [] : list.data || []).map((row) => (
            <div
              className={
                "message-bubble " +
                (row.senderRole === (ownRole || user?.role)
                  ? "message-self"
                  : "")
              }
              key={row.id}
            >
              <div>
                <strong>{row.senderName || statusLabel(row.senderRole)}</strong>
                <small>{localTime(row.createdAt)}</small>
              </div>
              <p>{row.body}</p>
            </div>
          ))}
          {!list.error && list.data?.length === 0 && (
            <Empty
              title="No messages yet"
              body="New authorized messages will appear here."
            />
          )}
        </div>
      )}
      {!enabled && (
        <p className="notice">Messages are read-only for the current status.</p>
      )}
      {enabled && !list.error && (
        <form className="form" onSubmit={submit}>
          <label>
            New message
            <textarea
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setTypingSignal(e.target.value.trim() ? Date.now() : 0);
              }}
              maxLength={2000}
              required
              placeholder={
                user?.isDemo
                  ? "Synthetic administrative text only."
                  : "Account support only, no sensitive information."
              }
            />
          </label>
          <button className="button primary" disabled={busy || !body.trim()}>
            Send message
          </button>
        </form>
      )}
    </section>
  );
}
type DocKind = "consultation" | "prescription" | "lab";
const docConfig = {
  consultation: {
    heading: "Demo consultation notes",
    field: "title",
    text: "summary",
  },
  prescription: {
    heading: "Demo prescription drafts",
    field: "label",
    text: "instructions",
  },
  lab: { heading: "Demo lab report drafts", field: "title", text: "summary" },
} as const;
function DemoClinicalDrafts({
  path,
  kind,
  writer,
}: {
  path: string;
  kind: DocKind;
  writer: boolean;
}) {
  const c = docConfig[kind],
    list = useLoad<Row[]>(path),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    if (!writer) return;
    if (
      kind === "prescription" &&
      !/^demo( |$)/i.test(String(d.instructions).trim())
    ) {
      setError("Fictional instruction text must begin with Demo.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, "POST", {
        [c.field]: d[c.field],
        [c.text]: d[c.text],
        ...(kind === "prescription" ? { demoItem: d.demoItem } : {}),
      });
      setSuccess("Synthetic draft saved; not yet shared.");
      form.reset();
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const share = async (row: Row) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(
        path + "/" + rowId(row) + "/share",
        "PATCH",
        kind === "lab"
          ? undefined
          : { expectedRevision: Number(row.revision ?? 1) },
      );
      setSuccess(
        "Demo draft shared with the authorized recipient. No clinical decision or order was issued.",
      );
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel service-status">
      <h2>{c.heading}</h2>
      <p>
        Educational workflow only. Do not include real identifiers, medication
        instructions, diagnosis, referral or clinical examination information.
        Shared items are not official medical documents.
      </p>
      <Feedback error={error || list.error} success={success} />
      {writer && !list.error && (
        <form className="form compact-form" onSubmit={submit}>
          <label>
            {kind === "prescription" ? "Fictional label" : "Fictional title"}
            <input
              name={c.field}
              required
              minLength={5}
              maxLength={160}
              placeholder="Demo example"
              pattern="[Dd][Ee][Mm][Oo]( .*)?"
            />
          </label>
          {kind === "prescription" && (
            <label>
              Demo item
              <input
                name="demoItem"
                required
                minLength={5}
                maxLength={160}
                placeholder="Demo item (not a real medicine)"
                pattern="[Dd][Ee][Mm][Oo]( .*)?"
              />
            </label>
          )}
          <label>
            {kind === "prescription"
              ? "Synthetic instruction text"
              : "Synthetic summary"}
            <textarea
              name={c.text}
              required
              maxLength={kind === "prescription" ? 1000 : 2000}
              placeholder={
                kind === "prescription"
                  ? "Demo educational text only, no actual dosing."
                  : "Educational text only; no actual diagnosis or medical data."
              }
            />
          </label>
          {kind === "prescription" && (
            <button
              type="button"
              className="button outline"
              onClick={(e) => {
                const f = e.currentTarget.form;
                const title = f?.elements.namedItem(c.field),
                  item = f?.elements.namedItem("demoItem"),
                  text = f?.elements.namedItem(c.text);
                if (title instanceof HTMLInputElement)
                  title.value = "Demo fictional reminder exercise";
                if (item instanceof HTMLInputElement)
                  item.value = "Demo training item A";
                if (text instanceof HTMLTextAreaElement)
                  text.value =
                    "Demo workflow instruction: record one fictional completion event in MediSync. No medication, dose, treatment or timing.";
              }}
            >
              Use fixed nonclinical reminder example
            </button>
          )}
          <button className="button primary" disabled={busy}>
            Save demo draft
          </button>
        </form>
      )}
      {list.loading ? (
        <Waiting />
      ) : (
        (list.data || []).map((row) => (
          <div className="record-row" key={rowId(row)}>
            <span className="glyph">
              <FileText />
            </span>
            <div className="row-main">
              <strong>{asText(row.title || row.label)}</strong>
              {row.demoItem != null && <small>{asText(row.demoItem)}</small>}
              <p>{asText(row.summary || row.instructions)}</p>
              <small>{localTime(row.createdAt)}</small>
            </div>
            <span className="badge">{statusLabel(row.status)}</span>
            {kind !== "lab" && (
              <EducationalDraftHistoryTools
                api={api}
                kind={kind}
                appointmentId={Number(path.split("/").at(-1))}
                draftId={Number(rowId(row))}
                writer={writer}
                status={String(row.status) as "DRAFT" | "SHARED"}
                download={downloadTrainingReport}
                onChanged={list.reload}
              />
            )}
            {writer && String(row.status).toUpperCase() === "DRAFT" && (
              <button
                className="button outline"
                disabled={busy}
                onClick={() => share(row)}
              >
                Share demo draft
              </button>
            )}
          </div>
        ))
      )}
      {!list.loading && !list.error && list.data?.length === 0 && (
        <Empty
          title="No visible drafts"
          body={
            writer
              ? "Create a synthetic draft, then share it intentionally."
              : "Only drafts deliberately shared with your account are shown."
          }
        />
      )}
    </section>
  );
}
const validRef = (value: string | undefined) =>
  typeof value === "string" && /^[1-9][0-9]{0,15}$/.test(value);
function AppointmentWorkspace() {
  const { appointmentId } = useParams(),
    { user } = useContext(Auth);
  const valid = Boolean(user?.isDemo) && validRef(appointmentId);
  const appointments = useLoad<Appt[]>(valid ? "/appointments" : null);
  if (!valid || !user) return <Unavailable />;
  if (appointments.loading) return <Waiting />;
  const appointment = appointments.data?.find(
    (x) => String(x.id) === appointmentId,
  );
  if (!appointment)
    return (
      <Empty
        title="Appointment not available"
        body={
          appointments.error ||
          "Choose an appointment from your authorized schedule."
        }
      >
        <Link className="button outline" to="/dashboard/appointments">
          Back to appointments
        </Link>
      </Empty>
    );
  const mayMessage = [
    "PENDING",
    "CONFIRMED",
    "CHECKED_IN",
    "IN_PROGRESS",
    "COMPLETED",
  ].includes(appointment.status);
  const mayWrite =
    user.role === "doctor" &&
    ["IN_PROGRESS", "COMPLETED"].includes(appointment.status);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Appointment demonstration</span>
          <h1>Demo consultation workspace.</h1>
          <p>
            Appointment reference {appointmentId}. This is an educational
            workflow, not telemedicine, live clinical messaging, examination or
            official prescribing.
          </p>
        </div>
        <div className="row-actions">
          <Link to="/dashboard/appointments" className="button outline">
            Back to appointments
          </Link>
          <button className="button outline" onClick={appointments.reload}>
            Refresh appointment status
          </button>
        </div>
      </div>
      <p className="notice">
        Appointment status: {statusLabel(appointment.status)}. Doctor drafts may
        be created/shared only in progress or completed.
      </p>
      {appointment.consultationType === "online" &&
        ["CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(
          appointment.status,
        ) && (
          <SyntheticMediaRehearsal
            key={String(user.id) + ":" + appointmentId}
            api={api}
            appointmentId={Number(appointmentId)}
          />
        )}
      <MessageThread
        enabled={mayMessage}
        path={"/appointment-messages/" + appointmentId}
        title="Demo appointment messages"
        notice="Visible only to authorized participants of the demo appointment. Not for clinical advice or emergencies."
      />
      <DemoClinicalDrafts
        path={"/consultation-notes/" + appointmentId}
        kind="consultation"
        writer={mayWrite}
      />
      <DemoClinicalDrafts
        path={"/prescription-drafts/" + appointmentId}
        kind="prescription"
        writer={mayWrite}
      />
    </>
  );
}
function LabReport() {
  const { bookingId } = useParams(),
    { user } = useContext(Auth);
  const valid = Boolean(user?.isDemo) && validRef(bookingId);
  const bookingList = useLoad<Row[]>(valid ? "/lab-bookings" : null);
  if (!valid || !user) return <Unavailable />;
  if (bookingList.loading) return <Waiting />;
  const booking = bookingList.data?.find((x) => rowId(x) === bookingId);
  if (!booking)
    return (
      <Empty
        title="Lab request unavailable"
        body={
          bookingList.error || "Choose a request from your authorized list."
        }
      >
        <Link className="button outline" to="/dashboard/lab-bookings">
          Back to lab requests
        </Link>
      </Empty>
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Educational lab workflow</span>
          <h1>Demo lab report workspace.</h1>
          <p>
            Request reference {bookingId}. Shared synthetic reports are not
            valid diagnostic results.
          </p>
        </div>
        <Link to="/dashboard/lab-bookings" className="button outline">
          Back to lab requests
        </Link>
      </div>
      <DemoClinicalDrafts
        path={"/lab-bookings/" + bookingId + "/report"}
        kind="lab"
        writer={
          user.role === "lab_technician" &&
          String(booking.status).toUpperCase() === "REVIEWED"
        }
      />
    </>
  );
}
function SupportTicketRow({
  row,
  queue = false,
  children,
  showConversation = true,
}: {
  row: Row;
  queue?: boolean;
  children?: ReactNode;
  showConversation?: boolean;
}) {
  return (
    <div className="record-row">
      <span className="glyph">
        <CircleHelp />
      </span>
      <div className="row-main">
        <strong>{asText(row.subject)}</strong>
        <p>{asText(row.message)}</p>
        <small>
          {localTime(row.createdAt)} ·{" "}
          {Boolean(row.sharedWithSupport)
            ? "Shared with demo support"
            : "Owner only"}
        </small>
        {children}
      </div>
      <span className="badge">{statusLabel(row.status)}</span>
      {showConversation && (
        <Link
          className="button outline"
          to={"/dashboard/support/" + rowId(row) + "/messages"}
        >
          {queue ? "Review conversation" : "Open conversation"}
        </Link>
      )}
    </div>
  );
}
function SupportQueue() {
  const { user } = useContext(Auth),
    list = useLoad<Row[]>(
      user?.isDemo && user.role === "support_executive"
        ? "/support/demo-queue"
        : null,
    ),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const workflow = useSupportWorkflowQueue(
    api,
    Boolean(user?.isDemo && user.role === "support_executive"),
  );
  async function refreshQueue() {
    await Promise.all([list.reload(), workflow.reload()]);
  }
  const change = async (row: Row, status: string) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/support/" + rowId(row) + "/status", "PATCH", { status });
      setSuccess("Demo support status updated.");
      await refreshQueue();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Explicitly shared tickets</span>
          <h1>Demo support queue.</h1>
          <p>
            Review only synthetic tickets whose owner opted in. No other account
            or clinical information is available.
          </p>
        </div>
      </div>
      <section className="panel">
        <h2>Opted-in inquiries</h2>
        <Feedback
          error={error || list.error || workflow.error}
          success={success}
        />
        {list.loading || workflow.loading ? (
          <Waiting />
        ) : (
          (workflow.data || []).map((meta) => {
            const row = (list.data || []).find(
              (item) => String(rowId(item)) === String(meta.ticketId),
            );
            if (meta.assignment === "OTHER" || !row)
              return (
                <div className="record-row" key={meta.ticketId}>
                  <div className="row-main">
                    <strong>Shared ticket #{meta.ticketId}</strong>
                    <p>
                      Assigned to another demo support worker; contents
                      restricted.
                    </p>
                    <SupportWorkflowControls
                      api={api}
                      row={meta}
                      onChanged={refreshQueue}
                    />
                  </div>
                </div>
              );
            return (
              <SupportTicketRow
                row={row}
                queue
                key={rowId(row)}
                showConversation={meta.assignment === "MINE"}
              >
                <SupportWorkflowControls
                  api={api}
                  row={meta}
                  onChanged={refreshQueue}
                />
                {meta.assignment === "MINE" && (
                  <div className="row-actions">
                    {String(row.status).toUpperCase() === "OPEN" && (
                      <button
                        className="button outline"
                        disabled={busy}
                        onClick={() => change(row, "IN_PROGRESS")}
                      >
                        Mark in progress
                      </button>
                    )}
                    {String(row.status).toUpperCase() === "IN_PROGRESS" && (
                      <button
                        className="button primary"
                        disabled={busy}
                        onClick={() => change(row, "RESOLVED")}
                      >
                        Mark resolved
                      </button>
                    )}
                  </div>
                )}
              </SupportTicketRow>
            );
          })
        )}
        {!list.loading &&
          !workflow.loading &&
          !workflow.error &&
          workflow.data?.length === 0 && (
            <Empty
              title="No shared tickets"
              body="Only volunteered demo tickets appear here."
            />
          )}
      </section>
      {user?.isDemo && user.role === "support_executive" && (
        <SupportAnalyticsTools
          api={api}
          refreshKey={JSON.stringify(
            workflow.data?.map((x) => [x.ticketId, x.status, x.assignment]) ||
              [],
          )}
        />
      )}
    </>
  );
}
function SupportConversation() {
  const { ticketId } = useParams(),
    { user } = useContext(Auth);
  const valid = validRef(ticketId);
  const worker = user?.role === "support_executive" && user.isDemo;
  const own = useLoad<Row[]>(valid ? "/support" : null),
    queue = useLoad<Row[]>(valid && worker ? "/support/demo-queue" : null);
  if (!valid) return <Unavailable />;
  if (own.loading || queue.loading) return <Waiting />;
  const ownTicket = own.data?.find((x) => rowId(x) === ticketId);
  const ticket = ownTicket || queue.data?.find((x) => rowId(x) === ticketId);
  if (!ticket)
    return (
      <Empty
        title="Support ticket unavailable"
        body={
          own.error ||
          queue.error ||
          "Choose a ticket from your authorized list."
        }
      >
        <Link to="/dashboard/support" className="button outline">
          Back to support
        </Link>
      </Empty>
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Support conversation</span>
          <h1>Inquiry messages.</h1>
          <p>
            Ticket reference {ticketId}. Authorized participants only. Do not
            send health details or passwords.
          </p>
        </div>
        <Link
          to={
            worker && !ownTicket
              ? "/dashboard/support-queue"
              : "/dashboard/support"
          }
          className="button outline"
        >
          Back to support
        </Link>
      </div>
      <p className="notice">
        Ticket status: {statusLabel(ticket.status)}.{" "}
        {ticket.sharedWithSupport
          ? "This synthetic ticket was explicitly shared with demo support."
          : "Owner-only ticket."}
      </p>
      <MessageThread
        enabled={String(ticket.status).toUpperCase() !== "RESOLVED"}
        ownRole={ownTicket ? "owner" : "support"}
        path={"/support/" + ticketId + "/messages"}
        title="Support messages"
        notice="Only the ticket owner and authorized opted-in demo support reviewers can access this conversation."
      />
    </>
  );
}
type Attachment = {
  id: number | string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
};
async function downloadText(path: string, filename: string) {
  const fetchText = () =>
    fetch("/api/v1" + path, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "text/plain" },
    });
  let response = await fetchText();
  if (response.status === 401) {
    await refreshSession();
    response = await fetchText();
  }
  if (!response.ok) {
    let error = "Attachment unavailable.";
    try {
      const data = await response.json();
      error = data.message || error;
    } catch {}
    throw Error(error);
  }
  if (
    !response.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("text/plain")
  )
    throw Error("Unexpected attachment format.");
  const blob = await response.blob();
  if (blob.size > 8192) throw Error("Attachment exceeds the demo size limit.");
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function RecordAttachments() {
  const { recordId } = useParams(),
    { user } = useContext(Auth),
    valid = validRef(recordId) && Boolean(user?.isDemo),
    path = "/medical-records/" + recordId + "/attachments",
    list = useLoad<Attachment[]>(valid ? path : null),
    [content, setContent] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const bytes = new TextEncoder().encode(content).length;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!valid || bytes > 8192 || !content.trim()) return;
    const form = e.currentTarget,
      d = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, "POST", { fileName: d.fileName, content });
      setContent("");
      form.reset();
      setSuccess("Synthetic text attachment saved.");
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  async function download(row: Attachment) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await downloadText(path + "/" + row.id + "/download", row.fileName);
      setSuccess("Text attachment downloaded.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (!valid) return <Unavailable />;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Educational text attachments</span>
          <h1>Demo note attachments.</h1>
          <p>
            Record reference {recordId}. No real documents, images, identifiers
            or health data are permitted.
          </p>
        </div>
        <Link to="/dashboard/records" className="button outline">
          Back to health notes
        </Link>
      </div>
      <Feedback error={error || list.error} success={success} />
      <div className="module-grid">
        <section className="panel">
          <h2>Add synthetic text</h2>
          <form className="form" onSubmit={submit}>
            <label>
              Demo text filename
              <input
                name="fileName"
                required
                placeholder="Demo-example.txt"
                pattern="Demo-(?:[A-Za-z0-9_]|-){1,80}[.]txt"
                maxLength={120}
              />
              <small>Demo- prefix, .txt extension only.</small>
            </label>
            <label>
              Synthetic text
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                maxLength={8192}
                placeholder="Synthetic educational text only."
              />
              <small>
                {bytes} / 8192 bytes. Text-only, no actual medical documents.
              </small>
            </label>
            <button
              className="button primary"
              disabled={busy || !content.trim() || bytes > 8192}
            >
              Save demo attachment
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>Saved attachments</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <Paperclip />
                </span>
                <div className="row-main">
                  <strong>{row.fileName}</strong>
                  <small>
                    {row.sizeBytes} bytes · {localTime(row.createdAt)}
                  </small>
                  <small>
                    SHA-256: <code className="file-hash">{row.sha256}</code>
                  </small>
                </div>
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => download(row)}
                >
                  <Download size={16} /> Download text
                </button>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No attachments"
              body="Only synthetic text attachments for this owner note appear here."
            />
          )}
        </section>
      </div>
    </>
  );
}
type HelpArticle = {
  id: number | string;
  title: string;
  summary: string;
  body?: string;
  contentHash?: string;
  category: string;
  status?: string;
  publishedAt?: string;
  createdAt?: string;
  isDemo: boolean;
  reviewedAt?: string | null;
  reviewedContentHash?: string | null;
  reviewMethod?: string | null;
};
const helpCategories = ["platform_help", "privacy", "account", "demo_workflow"];
const articlePath = (id: number | string) => "/help/" + id;
function PublicArticles() {
  const { t, language } = useLocale();
  const { user } = useContext(Auth);
  const [category, setCategory] = useState(""),
    list = useLoad<HelpArticle[]>(
      "/articles" +
        (category ? "?category=" + encodeURIComponent(category) : ""),
    );
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <div className="page-heading">
          <div>
            <span className="kicker">{t("MediSync platform resources")}</span>
            <h1>{t("Help center.")}</h1>
            <p>
              {t(
                "Published platform guidance, privacy and account instructions. Demonstration content only, not medical advice.",
              )}
            </p>
          </div>
        </div>
        {user?.isDemo && <ArticleLibrary api={api} />}
        <section className="panel">
          <div className="section-heading">
            <h2>{t("Published help articles")}</h2>
            <label className="filter-select">
              {t("Category")}{" "}
              <select
                aria-label={t("Article category")}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">{t("All categories")}</option>
                {helpCategories.map((x) => (
                  <option value={x} key={x}>
                    {statusLabel(x)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Feedback error={list.error} />
          {list.loading ? (
            <Waiting />
          ) : (
            <div className="article-grid">
              {(list.data || []).map((row) => (
                <article className="article-card" key={row.id}>
                  <span className="badge">{statusLabel(row.category)}</span>
                  <h3>{row.title}</h3>
                  <p>{row.summary}</p>
                  <small>
                    {row.publishedAt
                      ? t("Published") +
                        " " +
                        localTime(row.publishedAt, language)
                      : ""}
                    {row.isDemo ? " · Demo" : ""}
                  </small>
                  <Link className="inline-link" to={articlePath(row.id)}>
                    {t("Read article")} <ChevronRight size={18} />
                  </Link>
                </article>
              ))}
            </div>
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title={t("No help articles published yet")}
              body={t(
                "Published platform guides will appear here. We do not invent medical articles.",
              )}
            />
          )}
        </section>
        <section className="panel service-status">
          <h2>Need account support?</h2>
          <p>
            Use your private account support workspace for platform questions.
            For real emergencies use emergency services.
          </p>
          <div className="row-actions">
            <Link to="/dashboard/support" className="button primary">
              {t("Open support")}
            </Link>
            <Link to="/emergency" className="button outline">
              {t("Emergency information")}
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
function PublicArticle() {
  const { user } = useContext(Auth);
  const { articleId } = useParams(),
    list = useLoad<HelpArticle>(
      validRef(articleId) ? "/articles/" + articleId : null,
    );
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        {list.loading ? (
          <Waiting />
        ) : list.data ? (
          <article className="panel article-detail">
            <span className="badge warning">Platform guidance · Demo</span>
            <h1>{list.data.title}</h1>
            <p>{list.data.summary}</p>
            <small>
              {statusLabel(list.data.category)} ·{" "}
              {localTime(list.data.publishedAt)}
            </small>
            <StructuredArticleBody body={list.data.body} />
            {user?.isDemo && (
              <ArticleLibraryActions api={api} articleId={list.data.id} />
            )}
            <Link className="button outline" to="/help">
              Back to help center
            </Link>
          </article>
        ) : (
          <Empty
            title="Article unavailable"
            body={list.error || "Choose a currently published platform guide."}
          >
            <Link className="button outline" to="/help">
              Back to help center
            </Link>
          </Empty>
        )}
      </main>
      <Footer />
    </>
  );
}
function AdminArticles() {
  const list = useLoad<HelpArticle[]>("/admin/articles");
  const [reviewedHashes, setReviewedHashes] = useState<Record<string, string>>(
    {},
  );
  const [editing, setEditing] = useState<HelpArticle | null>(null),
    [title, setTitle] = useState(""),
    [summary, setSummary] = useState(""),
    [body, setBody] = useState(""),
    [category, setCategory] = useState("platform_help"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const clear = () => {
    setEditing(null);
    setTitle("");
    setSummary("");
    setBody("");
    setCategory("platform_help");
  };
  async function action(
    path: string,
    method: string,
    data: unknown,
    msg: string,
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(msg);
      await list.reload();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await action(
      editing ? "/admin/articles/" + editing.id : "/admin/articles",
      editing ? "PATCH" : "POST",
      { title, summary, body, category },
      "Platform-help draft saved.",
    );
    if (ok) clear();
  };
  const status = async (row: HelpArticle, next: string) => {
    const ok = await action(
      "/admin/articles/" + row.id + "/status",
      "PATCH",
      {
        status: next,
        ...(next === "PUBLISHED"
          ? { expectedContentHash: row.contentHash }
          : {}),
      },
      next === "PUBLISHED"
        ? "Demo help article published."
        : "Help article archived.",
    );
    if (ok && String(editing?.id) === String(row.id)) clear();
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Demo super administrator</span>
          <h1>Help article editor.</h1>
          <p>
            Write original platform-help text only. Do not publish clinical
            instructions, medical recommendations, treatment information, or
            health claims. Publishing makes the synthetic article publicly
            visible.
          </p>
        </div>
        <Link className="button outline" to="/help">
          View public help
        </Link>
      </div>
      <Feedback error={error || list.error} success={success} />
      <div className="module-grid">
        <section className="panel">
          <h2>{editing ? "Edit draft" : "Create draft"}</h2>
          <form className="form" onSubmit={submit}>
            <label>
              Article title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Demo how to use MediSync"
                pattern="[Dd][Ee][Mm][Oo]( .*)?"
                minLength={5}
                maxLength={160}
                required
              />
            </label>
            <label>
              Summary
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                maxLength={300}
                required
              />
            </label>
            <StructuredArticleEditor body={body} onChanged={setBody} />
            <label>
              Category
              <select
                aria-label="Article category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {helpCategories.map((x) => (
                  <option value={x} key={x}>
                    {statusLabel(x)}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" disabled={busy}>
              Save article draft
            </button>
            {editing && (
              <button className="button outline" type="button" onClick={clear}>
                Stop editing
              </button>
            )}
          </form>
        </section>
        <section className="panel">
          <h2>Articles and publication status</h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <BookOpen />
                </span>
                <div className="row-main">
                  <strong>{row.title}</strong>
                  <small>{statusLabel(row.category)}</small>
                  {row.reviewedAt && (
                    <small>
                      Exact content reviewed {localTime(row.reviewedAt)} ·{" "}
                      {statusLabel(row.reviewMethod)}
                    </small>
                  )}
                  <p>{row.summary}</p>
                  {row.status === "DRAFT" && (
                    <details>
                      <summary>Review full draft before publication</summary>
                      <StructuredArticleBody body={row.body} />
                      <small>
                        Only publish synthetic platform-help content. The exact
                        reviewed draft hash is required by the server.
                      </small>
                    </details>
                  )}
                  <div className="row-actions">
                    {row.status === "DRAFT" && (
                      <>
                        <label className="checkline">
                          <input
                            type="checkbox"
                            checked={Boolean(
                              row.contentHash &&
                              reviewedHashes[String(row.id)] ===
                                row.contentHash,
                            )}
                            onChange={(e) =>
                              setReviewedHashes((old) => ({
                                ...old,
                                [String(row.id)]: e.target.checked
                                  ? row.contentHash || ""
                                  : "",
                              }))
                            }
                          />{" "}
                          I reviewed this exact platform-help draft
                        </label>
                        <button
                          className="button outline"
                          disabled={busy}
                          onClick={() => {
                            setEditing(row);
                            setTitle(row.title);
                            setSummary(row.summary);
                            setBody(row.body || "");
                            setCategory(row.category);
                          }}
                        >
                          Edit draft
                        </button>
                        <button
                          className="button primary"
                          disabled={
                            busy ||
                            !row.contentHash ||
                            reviewedHashes[String(row.id)] !== row.contentHash
                          }
                          onClick={() => status(row, "PUBLISHED")}
                        >
                          Publish demo article
                        </button>
                      </>
                    )}
                    {["DRAFT", "PUBLISHED"].includes(String(row.status)) && (
                      <button
                        disabled={busy}
                        className="button outline"
                        onClick={() => status(row, "ARCHIVED")}
                      >
                        Archive
                      </button>
                    )}
                    {row.status === "PUBLISHED" && (
                      <Link className="inline-link" to={articlePath(row.id)}>
                        Open public article
                      </Link>
                    )}
                  </div>
                </div>
                <span className="badge">{statusLabel(row.status)}</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No articles yet"
              body="Create an original platform-help draft before publishing."
            />
          )}
        </section>
      </div>
      <ArticleScheduleTools
        api={api}
        articles={list.data || []}
        onChanged={() => void list.reload()}
      />
    </>
  );
}
type ReviewRow = {
  id: number | string;
  doctorId?: number | string;
  appointmentId?: number | string;
  doctorName?: string;
  rating: number;
  comment: string;
  createdAt: string;
  isDemo?: boolean;
  status?: string;
  revision?: number;
  providerReply?: string | null;
};
type ReviewSummary = { count: number; average: number | null };
function Rating({ rating }: { rating: number }) {
  const n = Math.max(0, Math.min(5, Math.round(Number(rating))));
  return (
    <span className="rating" aria-label={n + " out of 5 stars"}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star size={17} key={i} fill={i < n ? "currentColor" : "none"} />
      ))}
      <span>{n}/5</span>
    </span>
  );
}
function PublicReviews() {
  const { user } = useContext(Auth);
  const loc = useLocation(),
    nav = useNavigate(),
    selected = new URLSearchParams(loc.search).get("doctorId") || "";
  const doctors = useLoad<Doctor[]>("/doctors"),
    list = useLoad<ReviewRow[]>(
      "/reviews" +
        (selected ? "?doctorId=" + encodeURIComponent(selected) : ""),
    ),
    summary = useLoad<ReviewSummary>(
      "/reviews/summary" +
        (selected ? "?doctorId=" + encodeURIComponent(selected) : ""),
    );
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <div className="page-heading">
          <div>
            <span className="kicker">
              Moderated appointment-linked feedback
            </span>
            <h1>Demo reviews.</h1>
            <p>
              Only deliberately submitted, moderated synthetic appointment
              feedback is displayed. Review author account identifiers and names
              are omitted; free text still requires moderation and anonymity is
              not guaranteed. These are not real patient outcomes, clinical
              ratings or recommendations.
            </p>
          </div>
          <Link className="button outline" to="/dashboard/reviews">
            My demo feedback
          </Link>
        </div>
        <section className="panel">
          <div className="section-heading">
            <h2>Published demonstration feedback</h2>
            <label className="filter-select">
              Provider
              <select
                aria-label="Review provider"
                value={selected}
                onChange={(e) =>
                  nav(
                    e.target.value
                      ? "/reviews?doctorId=" +
                          encodeURIComponent(e.target.value)
                      : "/reviews",
                  )
                }
              >
                <option value="">All demo providers</option>
                {(doctors.data || [])
                  .filter((x) => Boolean(x.isDemo))
                  .map((x) => (
                    <option value={x.id} key={x.id}>
                      {x.displayName}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <Feedback error={doctors.error || list.error || summary.error} />
          {summary.data && (
            <div className="review-summary">
              <strong>
                {summary.data.count} published demo review
                {summary.data.count === 1 ? "" : "s"}
              </strong>
              {summary.data.count > 0 && summary.data.average != null && (
                <span>Average {Number(summary.data.average).toFixed(1)}/5</span>
              )}
            </div>
          )}
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <Star />
                </span>
                <div className="row-main">
                  <Rating rating={row.rating} />
                  <p>{row.comment}</p>
                  <small>
                    {doctors.data?.find(
                      (x) => String(x.id) === String(row.doctorId),
                    )?.displayName || "Demo provider"}{" "}
                    · {localTime(row.createdAt)} · Moderated demo feedback
                  </small>
                  <PublicReviewTools
                    api={api}
                    review={row}
                    reportEnabled={Boolean(user?.isDemo)}
                  />
                </div>
                <span className="badge warning">Synthetic</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No published demo reviews"
              body="No ratings or testimonials are fabricated. Moderated synthetic feedback will appear here."
            />
          )}
        </section>
        <PublicServiceFeedback api={api} canReport={Boolean(user?.isDemo)} />
      </main>
      <Footer />
    </>
  );
}
function MyReviews() {
  const { user } = useContext(Auth),
    mine = useLoad<ReviewRow[]>(user?.isDemo ? "/reviews/mine" : null),
    appointments = useLoad<Appt[]>(user?.isDemo ? "/appointments" : null),
    [appointment, setAppointment] = useState(""),
    [rating, setRating] = useState("5"),
    [comment, setComment] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const eligible = (appointments.data || []).filter(
    (x) =>
      x.status === "COMPLETED" &&
      !(mine.data || []).some((r) => String(r.appointmentId) === String(x.id)),
  );
  async function action(
    path: string,
    method: string,
    data?: unknown,
    msg = "",
  ) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(path, method, data);
      setSuccess(msg);
      await mine.reload();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.isDemo || !eligible.some((x) => String(x.id) === appointment))
      return;
    const ok = await action(
      "/reviews",
      "POST",
      { appointmentId: appointment, rating: Number(rating), comment },
      "Demo feedback submitted for moderation. It is not yet publicly visible.",
    );
    if (ok) {
      setAppointment("");
      setComment("");
      setRating("5");
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Optional synthetic feedback</span>
          <h1>My demo reviews.</h1>
          <p>
            Share feedback only on your own completed demo appointment.
            Moderators may publish the anonymous synthetic review; never include
            personal details, real health outcomes or actual patient experience.
          </p>
        </div>
        <Link className="button outline" to="/reviews">
          Public demo feedback
        </Link>
      </div>
      <Feedback
        error={error || mine.error || appointments.error}
        success={success}
      />
      {!user?.isDemo && (
        <p className="notice">
          Review creation is disabled for real accounts. This feature is a
          synthetic workflow demonstration only.
        </p>
      )}
      <div className="module-grid">
        <section className="panel">
          <h2>Leave a demo review</h2>
          <form className="form" onSubmit={submit}>
            <label>
              Completed demo appointment
              <select
                aria-label="Completed demo appointment"
                value={appointment}
                onChange={(e) => setAppointment(e.target.value)}
                required
                disabled={appointments.loading || mine.loading}
              >
                <option value="">Choose appointment</option>
                {eligible.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.doctorName} · {localTime(x.startsAt)}
                  </option>
                ))}
              </select>
            </label>
            {!appointments.loading && !mine.loading && !eligible.length && (
              <p>No eligible completed demo appointments without feedback.</p>
            )}
            <label>
              Rating
              <select
                aria-label="Rating"
                value={rating}
                onChange={(e) => setRating(e.target.value)}
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option value={n} key={n}>
                    {n} out of 5
                  </option>
                ))}
              </select>
            </label>
            <label>
              Synthetic comment
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
                maxLength={500}
                placeholder="Demo platform experience only; no real data."
              />
            </label>
            <button
              className="button primary"
              disabled={busy || !appointment || !user?.isDemo}
            >
              Submit for moderation
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>Your submitted feedback</h2>
          {mine.loading ? (
            <Waiting />
          ) : (
            (mine.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <Star />
                </span>
                <div className="row-main">
                  <Rating rating={row.rating} />
                  <p>{row.comment}</p>
                  <small>
                    {row.doctorName || "Demo provider"} ·{" "}
                    {localTime(row.createdAt)}
                  </small>
                  <ReviewEditTools
                    api={api}
                    review={row}
                    onChanged={() => void mine.reload()}
                  />
                  {["PENDING", "PUBLISHED"].includes(String(row.status)) && (
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() =>
                        action(
                          "/reviews/" + row.id + "/withdraw",
                          "PATCH",
                          undefined,
                          "Demo review withdrawn and hidden from public publication.",
                        )
                      }
                    >
                      Withdraw review
                    </button>
                  )}
                </div>
                <span className="badge">{statusLabel(row.status)}</span>
              </div>
            ))
          )}
          {!mine.loading && !mine.error && mine.data?.length === 0 && (
            <Empty
              title="No reviews submitted"
              body="Your own demo feedback will appear when you submit it."
            />
          )}
        </section>
      </div>
      {user?.isDemo && <PatientServiceFeedbackTools api={api} />}
    </>
  );
}
function AdminReviews() {
  const list = useLoad<ReviewRow[]>("/admin/reviews"),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const moderate = async (row: ReviewRow, status: string) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/admin/reviews/" + row.id + "/status", "PATCH", {
        status,
        revision: row.revision ?? 1,
      });
      setSuccess(
        status === "PUBLISHED"
          ? "Synthetic feedback published."
          : "Synthetic feedback rejected.",
      );
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Demo super administrator</span>
          <h1>Review moderation.</h1>
          <p>
            Moderate only deliberately submitted appointment-linked synthetic
            feedback. Reject any private identifiers, symptoms, diagnoses,
            third-party names, clinical claims, or actual patient information.
            Reviewer account identifiers are omitted, but free-text anonymity is
            not guaranteed.
          </p>
        </div>
        <Link to="/reviews" className="button outline">
          Public demo feedback
        </Link>
      </div>
      <section className="panel">
        <h2>Submitted feedback</h2>
        <Feedback error={error || list.error} success={success} />
        {list.loading ? (
          <Waiting />
        ) : (
          (list.data || []).map((row) => (
            <div className="record-row" key={row.id}>
              <span className="glyph">
                <Star />
              </span>
              <div className="row-main">
                <Rating rating={row.rating} />
                <p>{row.comment}</p>
                <small>
                  {localTime(row.createdAt)} · Synthetic feedback #{row.id}
                </small>
                {row.status === "PENDING" && (
                  <div className="row-actions">
                    <button
                      className="button primary"
                      disabled={busy}
                      onClick={() => moderate(row, "PUBLISHED")}
                    >
                      Publish demo review
                    </button>
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() => moderate(row, "REJECTED")}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
              <span className="badge">{statusLabel(row.status)}</span>
            </div>
          ))
        )}
        {!list.loading && !list.error && list.data?.length === 0 && (
          <Empty
            title="No demo feedback awaiting review"
            body="No ratings or testimonials are generated automatically."
          />
        )}
      </section>
      <AdminReviewModerationTools
        api={api}
        onChanged={() => void list.reload()}
      />
      <AdminServiceFeedbackTools api={api} />
      <ProviderProfileReviewTools api={api} />
    </>
  );
}
const officialEmergencySource =
  "https://www.mha.gov.in/emergency-response-support-system-erss/";
type EmergencyDetails = {
  country: string;
  number: string;
  officialSource: string;
  warning: string;
};
function EmergencyInfo() {
  const info = useLoad<EmergencyDetails>("/emergency/info");
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <div className="emergency-banner">
          <div>
            <span className="pill warning">
              <AlertTriangle size={18} /> Real emergency services
            </span>
            <h1>Call 112 in an emergency in India.</h1>
            <p>
              If someone is facing an immediate emergency, use the official
              Emergency Response Support System. MediSync cannot send an
              ambulance, alert responders, determine urgency, or provide urgent
              medical guidance.
            </p>
            <a className="button danger large" href="tel:112">
              <PhoneCall size={20} /> Call 112 (India)
            </a>
          </div>
          <div className="emergency-number" aria-hidden="true">
            112
          </div>
        </div>
        <section className="panel service-status">
          <h2>Official information</h2>
          <p>
            {info.data?.warning ||
              "For a real emergency in India, call 112. MediSync is not an emergency dispatch service."}
          </p>
          <a
            className="inline-link"
            href={officialEmergencySource}
            target="_blank"
            rel="noopener noreferrer"
          >
            Government of India Ministry of Home Affairs – official ERSS
            information <ChevronRight size={17} />
          </a>
        </section>
        <section className="panel service-status">
          <h2>Separate training demonstration</h2>
          <p>
            The educational workflow records only fixed, synthetic exercise
            scenarios. It does not contact any real emergency service and must
            never be used in an emergency.
          </p>
          <Link to="/dashboard/emergency-training" className="button outline">
            Open demo training workspace
          </Link>
        </section>
      </main>
      <Footer />
    </>
  );
}
type Exercise = {
  id: number | string;
  organizationId?: number | string;
  organizationName?: string;
  scenario: string;
  status: string;
  createdAt: string;
  isDemo?: boolean;
};
const exerciseLabels: Record<string, string> = {
  practice_navigation: "Practice navigation",
  practice_contact: "Practice contact information",
  practice_checklist: "Practice checklist",
};
function EmergencyTraining() {
  const { user } = useContext(Auth),
    patient = user?.role === "patient",
    centers = useLoad<Row[]>(
      user?.isDemo ? "/emergency/training-centers" : null,
    ),
    list = useLoad<Exercise[]>(user?.isDemo ? "/emergency/exercises" : null),
    [organizationId, setOrganizationId] = useState(""),
    [scenario, setScenario] = useState("practice_navigation"),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const options = (centers.data || []).filter((row) => Boolean(row.isDemo));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !user?.isDemo ||
      !confirmed ||
      !options.some((x) => rowId(x) === organizationId)
    )
      return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/emergency/exercises", "POST", {
        organizationId,
        scenario,
        trainingOnly: true,
      });
      setSuccess(
        "Synthetic exercise recorded. No emergency service was contacted.",
      );
      setConfirmed(false);
      setOrganizationId("");
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const change = async (row: Exercise, status: string) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/emergency/exercises/" + row.id + "/status", "PATCH", {
        status,
      });
      setSuccess("Training record updated. No external service contacted.");
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Educational training only</span>
          <h1>Emergency practice exercises.</h1>
          <p>
            No dispatch, tracking, geolocation, routing, phone call or real
            emergency contact is performed by this workflow. Only fixed practice
            scenarios are stored.
          </p>
        </div>
        <Link to="/emergency" className="button danger">
          Actual emergency information
        </Link>
      </div>
      <div className="notice">
        <strong>
          Real emergency in India? Call <a href="tel:112">112</a>.
        </strong>{" "}
        This is not an emergency response tool.
      </div>
      <Feedback
        error={error || list.error || centers.error}
        success={success}
      />
      {!user?.isDemo && (
        <p className="notice">
          Training exercises are demo-only and unavailable for real accounts.
        </p>
      )}
      <div className={patient ? "module-grid" : "request-history"}>
        {patient && (
          <section className="panel">
            <h2>Record a synthetic exercise</h2>
            <form className="form" onSubmit={submit}>
              <label>
                Demo training organization
                <select
                  aria-label="Demo training organization"
                  value={organizationId}
                  onChange={(e) => setOrganizationId(e.target.value)}
                  required
                >
                  <option value="">Choose demo organization</option>
                  {options.map((x) => (
                    <option key={rowId(x)} value={rowId(x)}>
                      {rowName(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Fixed practice scenario
                <select
                  aria-label="Fixed practice scenario"
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value)}
                >
                  {Object.entries(exerciseLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I understand this is synthetic training and does not contact
                emergency services.
              </label>
              <button
                className="button primary"
                disabled={
                  !user?.isDemo || busy || !organizationId || !confirmed
                }
              >
                Record training exercise
              </button>
            </form>
          </section>
        )}
        <section className="panel">
          <h2>
            {patient
              ? "Your training records"
              : "Assigned synthetic training records"}
          </h2>
          {list.loading ? (
            <Waiting />
          ) : (
            (list.data || []).map((row) => (
              <div
                className="record-row"
                key={row.id}
                data-testid={"emergency-exercise-" + row.id}
              >
                <span className="glyph">
                  <AlertTriangle />
                </span>
                <div className="row-main">
                  <strong>
                    {exerciseLabels[row.scenario] || statusLabel(row.scenario)}
                  </strong>
                  <small>
                    {row.organizationName || "Demo training organization"} ·{" "}
                    {localTime(row.createdAt)}
                  </small>
                  {row.status === "RECORDED" && user?.isDemo && (
                    <button
                      disabled={busy}
                      className="button outline"
                      onClick={() =>
                        change(row, patient ? "CANCELLED" : "REVIEWED")
                      }
                    >
                      {patient
                        ? "Cancel training record"
                        : "Mark training reviewed"}
                    </button>
                  )}
                </div>
                <span className="badge">{statusLabel(row.status)}</span>
              </div>
            ))
          )}
          {!list.loading && !list.error && list.data?.length === 0 && (
            <Empty
              title="No training records"
              body="Synthetic exercise records will appear here; no real dispatch activity is recorded."
            />
          )}
        </section>
      </div>
    </>
  );
}
type SessionInfo = {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string | null;
  isCurrent: boolean;
  deviceLabel: string;
  revokedAt: string | null;
};
type LoginEvent = {
  id: number | string;
  event: string;
  deviceLabel: string;
  createdAt: string;
};
const authEventLabels: Record<string, string> = {
  LOGIN_SUCCESS: "Successful sign-in",
  LOGIN_FAILED: "Failed sign-in attempt",
  PASSWORD_CHANGED: "Password changed",
  LOGOUT_ALL: "All sessions signed out",
  SESSION_REVOKED: "Session revoked",
};
function SecurityPage() {
  const auth = useContext(Auth),
    navigate = useNavigate(),
    sessions = useLoad<SessionInfo[]>("/auth/sessions"),
    history = useLoad<LoginEvent[]>("/auth/login-history");
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmSession, setConfirmSession] = useState(""),
    [showAll, setShowAll] = useState(false),
    [showPassword, setShowPassword] = useState(false),
    [confirmAll, setConfirmAll] = useState(false),
    [confirmPassword, setConfirmPassword] = useState(false);
  async function revoke(row: SessionInfo) {
    if (row.isCurrent || row.revokedAt || confirmSession !== row.id) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(
        "/auth/sessions/" + encodeURIComponent(row.id) + "/revoke",
        "PATCH",
      );
      setSuccess(
        "Selected session revoked. That session can no longer access your account.",
      );
      setConfirmSession("");
      await sessions.reload();
      void history.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function logoutAll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!confirmAll) return;
    const form = e.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await reauthApi("/auth/logout-all", { password: d.get("password") });
      form.reset();
      await auth.refresh();
      navigate("/login", {
        replace: true,
        state: {
          securityNotice: "Signed out of every session, including this one.",
        },
      });
    } catch (e) {
      setError(message(e));
      form.reset();
      setConfirmAll(false);
    } finally {
      setBusy(false);
    }
  }
  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!confirmPassword) return;
    const form = e.currentTarget,
      d = new FormData(form),
      current = String(d.get("currentPassword") || ""),
      next = String(d.get("newPassword") || ""),
      repeat = String(d.get("confirmPassword") || "");
    const size = new TextEncoder().encode(next).length;
    if (
      next !== repeat ||
      next === current ||
      size < 12 ||
      size > 72 ||
      next.length < 12
    ) {
      setError(
        "Use a new password with at least 12 characters and 12–72 UTF-8 bytes, different from your current password; re-enter it exactly.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await reauthApi("/auth/password/change", {
        currentPassword: current,
        newPassword: next,
      });
      form.reset();
      await auth.refresh();
      navigate("/login", {
        replace: true,
        state: {
          securityNotice:
            "Password changed. Sign in again with your new password.",
        },
      });
    } catch (e) {
      setError(message(e));
      form.reset();
      setConfirmPassword(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Account protection</span>
          <h1>Security and sessions.</h1>
          <p>
            Review only your own sessions and sign-in events. Device labels are
            approximate; no raw session identifiers or network addresses are
            displayed.
          </p>
        </div>
        <Link to="/dashboard/account" className="button outline">
          Account and data
        </Link>
      </div>
      <Feedback
        error={error || sessions.error || history.error}
        success={success}
      />
      <section className="panel narrow">
        <h2>Two-factor authentication</h2>
        <p>
          Manage local authenticator enrollment and backup codes in the
          synthetic account security workflow.
        </p>
        <Link
          className="button outline spaced-button"
          to="/dashboard/security/mfa"
        >
          Manage two-factor authentication
        </Link>
      </section>
      <div className="module-grid">
        <section className="panel">
          <div className="section-heading">
            <h2>Device sessions</h2>
            <button
              className="button outline"
              disabled={sessions.loading}
              onClick={() => {
                void sessions.reload();
                void history.reload();
              }}
            >
              Refresh
            </button>
          </div>
          {sessions.loading ? (
            <Waiting />
          ) : (
            (sessions.data || []).map((row, i) => (
              <div className="record-row" key={row.id}>
                <span className="glyph blue">
                  <MonitorSmartphone />
                </span>
                <div className="row-main">
                  <strong>{row.deviceLabel || "Unknown device"}</strong>
                  <small>Started {localTime(row.createdAt)}</small>
                  <small>Last activity {localTime(row.lastSeenAt)}</small>
                  <small>Expires {localTime(row.expiresAt)}</small>
                  {row.revokedAt && (
                    <small>Revoked {localTime(row.revokedAt)}</small>
                  )}
                  {!row.isCurrent &&
                    !row.revokedAt &&
                    new Date(row.expiresAt).getTime() > Date.now() && (
                      <div className="row-actions">
                        {confirmSession === row.id ? (
                          <>
                            <button
                              className="button danger"
                              disabled={busy}
                              onClick={() => revoke(row)}
                            >
                              Confirm revoke session
                            </button>
                            <button
                              className="button outline"
                              onClick={() => setConfirmSession("")}
                            >
                              Keep session
                            </button>
                          </>
                        ) : (
                          <button
                            className="button outline"
                            aria-label={
                              "Revoke session " +
                              (i + 1) +
                              " on " +
                              (row.deviceLabel || "Unknown device")
                            }
                            disabled={busy}
                            onClick={() => setConfirmSession(row.id)}
                          >
                            Revoke session
                          </button>
                        )}
                      </div>
                    )}
                </div>
                <span className={"badge " + (row.isCurrent ? "good" : "")}>
                  {row.isCurrent
                    ? "Current session"
                    : row.revokedAt
                      ? "Revoked"
                      : new Date(row.expiresAt).getTime() <= Date.now()
                        ? "Expired"
                        : "Active"}
                </span>
              </div>
            ))
          )}
          {!sessions.loading &&
            !sessions.error &&
            sessions.data?.length === 0 && (
              <Empty
                title="No sessions listed"
                body="Account sessions will appear when available."
              />
            )}
        </section>
        <section className="panel">
          <h2>Sign-in history</h2>
          {history.loading ? (
            <Waiting />
          ) : (
            (history.data || []).map((row) => (
              <div className="record-row" key={row.id}>
                <span className="glyph">
                  <LockKeyhole />
                </span>
                <div className="row-main">
                  <strong>
                    {authEventLabels[row.event] || statusLabel(row.event)}
                  </strong>
                  <small>
                    {row.deviceLabel || "Unknown device"} ·{" "}
                    {localTime(row.createdAt)}
                  </small>
                </div>
              </div>
            ))
          )}
          {!history.loading && !history.error && history.data?.length === 0 && (
            <Empty
              title="No recorded sign-in events"
              body="Security events will appear when available."
            />
          )}
        </section>
      </div>
      <section className="panel narrow service-status">
        <h2>Sign out of all sessions</h2>
        <p>
          This revokes access across every device, including this one. You will
          need to sign in again.
        </p>
        {showAll ? (
          <form className="form" onSubmit={logoutAll}>
            <label>
              Current password
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                maxLength={72}
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={confirmAll}
                onChange={(e) => setConfirmAll(e.target.checked)}
              />
              I understand this signs out every session, including mine.
            </label>
            <div className="row-actions">
              <button className="button danger" disabled={busy || !confirmAll}>
                Sign out everywhere
              </button>
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() => {
                  setShowAll(false);
                  setConfirmAll(false);
                }}
              >
                Keep sessions
              </button>
            </div>
          </form>
        ) : (
          <button
            className="button outline spaced-button"
            onClick={() => {
              setShowPassword(false);
              setConfirmPassword(false);
              setShowAll(true);
            }}
          >
            Review all-session sign-out
          </button>
        )}
      </section>
      <section className="panel narrow service-status">
        <h2>Change password</h2>
        <p>
          A successful password change revokes every session. Create a new
          strong password and sign in again afterward.
        </p>
        {showPassword ? (
          <form className="form" onSubmit={changePassword}>
            <label>
              Current password
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                required
                maxLength={72}
              />
            </label>
            <label>
              New password
              <input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={72}
              />
              <small>
                At least 12 characters, at most 72 UTF-8 bytes; use a unique
                password.
              </small>
            </label>
            <label>
              Repeat new password
              <input
                type="password"
                name="confirmPassword"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={72}
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.checked)}
              />
              I understand changing my password signs out every session.
            </label>
            <div className="row-actions">
              <button
                className="button primary"
                disabled={busy || !confirmPassword}
              >
                Change password and sign out
              </button>
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() => {
                  setShowPassword(false);
                  setConfirmPassword(false);
                }}
              >
                Cancel password change
              </button>
            </div>
          </form>
        ) : (
          <button
            className="button primary spaced-button"
            onClick={() => {
              setShowAll(false);
              setConfirmAll(false);
              setShowPassword(true);
            }}
          >
            Review password change
          </button>
        )}
      </section>
      {auth.user?.isDemo && <DemoSecurityAlerts api={api} />}
    </>
  );
}
type Favorite = {
  entityType: "doctor" | "hospital";
  entityId: number | string;
  name: string;
  city: string;
  specialty?: string;
  isDemo: boolean;
};
function useFavorites(enabled: boolean) {
  const list = useLoad<Favorite[]>(enabled ? "/favorites" : null),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState("");
  const has = (entityType: Favorite["entityType"], entityId: number | string) =>
    (list.data || []).some(
      (row) =>
        row.entityType === entityType &&
        String(row.entityId) === String(entityId),
    );
  const toggle = async (
    entityType: Favorite["entityType"],
    entityId: number | string,
  ) => {
    if (!enabled || busy || list.loading || list.error) return;
    const key = entityType + ":" + entityId;
    setBusy(key);
    setError("");
    setSuccess("");
    try {
      if (has(entityType, entityId)) {
        await api(
          "/favorites/" +
            entityType +
            "/" +
            encodeURIComponent(String(entityId)),
          "DELETE",
        );
        setSuccess("Removed from your saved providers.");
      } else {
        await api("/favorites", "POST", { entityType, entityId });
        setSuccess("Added to your saved providers.");
      }
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  };
  return {
    ...list,
    has,
    toggle,
    busy,
    loadError: list.error,
    error: error || list.error,
    success,
  };
}
function FavoriteButton({
  favorites,
  entityType,
  entityId,
  name,
}: {
  favorites: ReturnType<typeof useFavorites>;
  entityType: Favorite["entityType"];
  entityId: number | string;
  name: string;
}) {
  const saved = favorites.has(entityType, entityId);
  return (
    <button
      type="button"
      className="button outline"
      aria-label={
        (saved ? "Remove " : "Save ") +
        name +
        (saved ? " from saved providers" : " to saved providers")
      }
      aria-pressed={saved}
      disabled={
        Boolean(favorites.busy) ||
        favorites.loading ||
        Boolean(favorites.loadError)
      }
      onClick={() => favorites.toggle(entityType, entityId)}
    >
      <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
      {saved ? "Saved" : "Save"}
    </button>
  );
}
function FavoritesPage() {
  const favorites = useFavorites(true);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Your saved care directory</span>
          <h1>Saved providers.</h1>
          <p>
            Keep a private list of directory entries. A saved provider is
            neither a medical recommendation nor a confirmed appointment.
          </p>
        </div>
        <div className="row-actions">
          <Link to="/dashboard/doctors" className="button primary">
            Find doctors
          </Link>
          <Link to="/hospitals" className="button outline">
            Explore hospitals
          </Link>
        </div>
      </div>
      <Feedback error={favorites.error} success={favorites.success} />
      {favorites.loadError && (
        <button className="button outline" onClick={favorites.reload}>
          Retry saved providers
        </button>
      )}
      <section className="panel">
        <h2>Your favorites</h2>
        {favorites.loading ? (
          <Waiting />
        ) : (
          (favorites.data || []).map((row) => (
            <div
              className="record-row"
              key={row.entityType + ":" + row.entityId}
            >
              <span className="glyph">
                {row.entityType === "doctor" ? <Stethoscope /> : <HeartPulse />}
              </span>
              <div className="row-main">
                <strong>{row.name}</strong>
                <small>
                  {statusLabel(row.entityType)} ·{" "}
                  {row.specialty ? row.specialty + " · " : ""}
                  {row.city}
                </small>
                {row.isDemo && (
                  <span className="badge warning">Demo listing</span>
                )}
              </div>
              <FavoriteButton
                favorites={favorites}
                entityType={row.entityType}
                entityId={row.entityId}
                name={row.name}
              />
            </div>
          ))
        )}
        {!favorites.loading &&
          !favorites.error &&
          favorites.data?.length === 0 && (
            <Empty
              title="No saved providers"
              body="Save available doctors or hospitals from their directory."
            />
          )}
      </section>
    </>
  );
}
type TrendPoint = {
  date: string;
  average: number;
  min: number;
  max: number;
  count: number;
  unit: string;
};
type TrendResponse = {
  metric: string;
  periodDays: number;
  source: string;
  points: TrendPoint[];
};
function HealthTrends() {
  const [metric, setMetric] = useState("weight"),
    [period, setPeriod] = useState("7");
  const list = useLoad<TrendResponse>(
    "/health-tracking/trends?metric=" +
      encodeURIComponent(metric) +
      "&periodDays=" +
      period,
  );
  const points = (list.data?.points || []).filter((p) =>
    [p.average, p.min, p.max, p.count].every(Number.isFinite),
  );
  const fmt = (n: number) =>
    new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
  const low = points.length ? Math.min(...points.map((x) => x.min)) : 0,
    high = points.length ? Math.max(...points.map((x) => x.max)) : 0,
    pad =
      high === low ? Math.max(Math.abs(high) * 0.05, 1) : (high - low) * 0.08,
    domainLow = low - pad,
    domainHigh = high + pad;
  const start = points.length ? Date.parse(points[0].date + "T00:00:00Z") : 0,
    end = points.length
      ? Date.parse(points[points.length - 1].date + "T00:00:00Z")
      : 0;
  const x = (date: string) =>
    start === end
      ? 310
      : 56 + ((Date.parse(date + "T00:00:00Z") - start) / (end - start)) * 510;
  const y = (value: number) =>
    188 - ((value - domainLow) / (domainHigh - domainLow)) * 148;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Patient-entered measurements</span>
          <h1>Health trends.</h1>
          <p>
            Review descriptive summaries of your own recorded values using
            calendar dates in India Standard Time. No diagnosis, normal range,
            clinical interpretation or predicted value is provided.
          </p>
        </div>
        <Link to="/dashboard/health" className="button outline">
          Record a measurement
        </Link>
      </div>
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Daily recorded measurements</h2>
            <p>
              Points represent actual days with entries. Missing days are not
              invented.
            </p>
          </div>
          <div className="trend-filters">
            <label>
              Measurement
              <select
                aria-label="Trend measurement"
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
              >
                {Object.entries(metricUnits).map(([key, unit]) => (
                  <option value={key} key={key}>
                    {statusLabel(key)} ({unit})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Period
              <select
                aria-label="Trend period"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                {[7, 30, 90].map((n) => (
                  <option key={n} value={n}>
                    Last {n} days
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <Feedback error={list.error} />
        {list.loading ? (
          <Waiting />
        ) : points.length ? (
          <>
            <div className="trend-summary">
              <strong>
                {points.length} recorded day{points.length === 1 ? "" : "s"}
              </strong>
              <span>
                {points.reduce((sum, p) => sum + p.count, 0)} patient-entered
                measurement(s)
              </span>
              <span>Unit: {points[0].unit}</span>
            </div>
            <figure className="trend-figure">
              <svg
                viewBox="0 0 620 240"
                role="img"
                aria-label={
                  "Daily average and observed minimum and maximum for " +
                  statusLabel(metric) +
                  ", " +
                  points.length +
                  " recorded days"
                }
              >
                <line
                  x1="56"
                  y1="188"
                  x2="566"
                  y2="188"
                  className="chart-axis"
                />
                <line x1="56" y1="40" x2="56" y2="188" className="chart-axis" />
                {[domainLow, (domainLow + domainHigh) / 2, domainHigh].map(
                  (n) => (
                    <g key={n}>
                      <line
                        x1="56"
                        y1={y(n)}
                        x2="566"
                        y2={y(n)}
                        className="chart-grid"
                      />
                      <text x="49" y={y(n) + 4} textAnchor="end">
                        {fmt(n)}
                      </text>
                    </g>
                  ),
                )}
                {points.map((p, i) => (
                  <g key={p.date}>
                    {i > 0 &&
                      Date.parse(p.date + "T00:00:00Z") -
                        Date.parse(points[i - 1].date + "T00:00:00Z") ===
                        86400000 && (
                        <line
                          className="chart-connection"
                          x1={x(points[i - 1].date)}
                          y1={y(points[i - 1].average)}
                          x2={x(p.date)}
                          y2={y(p.average)}
                        />
                      )}
                    <line
                      className="chart-range"
                      x1={x(p.date)}
                      x2={x(p.date)}
                      y1={y(p.min)}
                      y2={y(p.max)}
                    />
                    <circle
                      className="chart-point"
                      cx={x(p.date)}
                      cy={y(p.average)}
                      r="4"
                    >
                      <title>
                        {p.date}: average {fmt(p.average)} {p.unit}; min{" "}
                        {fmt(p.min)}, max {fmt(p.max)}
                      </title>
                    </circle>
                    {(i === 0 || i === points.length - 1) && (
                      <text x={x(p.date)} y="212" textAnchor="middle">
                        {p.date}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
              <figcaption>
                Dots show each recorded day's average; vertical bars show
                observed minimum and maximum. Consecutive measured days may be
                connected; gaps remain empty.
              </figcaption>
            </figure>
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Detailed daily measurements table"
            >
              <table className="trend-table">
                <caption>Actual patient-entered measurements by date</caption>
                <thead>
                  <tr>
                    <th scope="col">Date (IST)</th>
                    <th scope="col">Average</th>
                    <th scope="col">Min</th>
                    <th scope="col">Max</th>
                    <th scope="col">Count</th>
                    <th scope="col">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p) => (
                    <tr key={p.date}>
                      <th scope="row">{p.date}</th>
                      <td>{fmt(p.average)}</td>
                      <td>{fmt(p.min)}</td>
                      <td>{fmt(p.max)}</td>
                      <td>{p.count}</td>
                      <td>{p.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          !list.error && (
            <Empty
              title="No recorded measurements in this period"
              body="Add your own readings first. MediSync does not generate substitute values."
            >
              <Link className="button outline" to="/dashboard/health">
                Record a measurement
              </Link>
            </Empty>
          )
        )}
      </section>
    </>
  );
}
type CoordinationRecord = {
  id: string;
  doctorId: string;
  doctorName: string;
  requestedDate?: string;
  appointmentId?: string;
  startsAt?: string;
  status: string;
  createdAt: string;
};
function indiaDate(offset = 0) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offset * 86400000));
}
function CoordinationRequests({ type }: { type: "waitlist" | "queue" }) {
  const { user } = useContext(Auth),
    patient = user?.role === "patient",
    waitlist = type === "waitlist";
  const path = waitlist ? "/appointment-waitlist" : "/appointment-queue";
  const list = useLoad<CoordinationRecord[]>(path);
  const doctors = useLoad<Doctor[]>(patient && waitlist ? "/doctors" : null);
  const appts = useLoad<Appt[]>(patient && !waitlist ? "/appointments" : null);
  const [selected, setSelected] = useState(""),
    [date, setDate] = useState(indiaDate());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const candidates = waitlist
    ? (doctors.data || [])
        .filter((d) => d.isDemo)
        .map((d) => ({
          id: String(d.id),
          name: d.displayName + " · " + d.specialty,
        }))
    : (appts.data || [])
        .filter(
          (x) =>
            ["CONFIRMED", "CHECKED_IN"].includes(x.status) &&
            !list.data?.some(
              (q) =>
                String(q.appointmentId) === String(x.id) &&
                q.status !== "CANCELLED",
            ),
        )
        .map((x) => ({
          id: String(x.id),
          name: x.doctorName + " · " + localTime(x.startsAt),
        }));
  async function change(id?: string, status?: string) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (id) await api(path + "/" + id + "/status", "PATCH", { status });
      else {
        await api(
          path,
          "POST",
          waitlist
            ? { doctorId: selected, requestedDate: date }
            : { appointmentId: selected },
        );
        setSelected("");
      }
      setSuccess(
        id ? "Training request status updated." : "Training request saved.",
      );
      await list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function actions(row: CoordinationRecord): Array<[string, string]> {
    if (patient)
      return (
        waitlist
          ? ["WAITING", "REVIEWED"].includes(row.status)
          : row.status === "WAITING"
      )
        ? [["CANCELLED", "Cancel request"]]
        : [];
    if (waitlist && row.status === "WAITING")
      return [
        ["REVIEWED", "Review request"],
        ["DECLINED", "Decline request"],
      ];
    if (!waitlist && row.status === "WAITING")
      return [
        ["CALLED", "Mark called"],
        ["CANCELLED", "Cancel request"],
      ];
    if (!waitlist && row.status === "CALLED")
      return [
        ["COMPLETED", "Complete training queue"],
        ["CANCELLED", "Cancel request"],
      ];
    return [];
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Care coordination · Demo only</span>
          <h1>
            {waitlist ? "Appointment waitlist." : "Appointment training queue."}
          </h1>
          <p>
            {waitlist
              ? "Record a preferred date for review, not a real slot or booking."
              : "Practice administrative queue transitions without changing the appointment record."}
          </p>
        </div>
        <button
          type="button"
          className="button outline"
          disabled={busy || list.loading}
          onClick={() => {
            void list.reload();
            if (patient) void (waitlist ? doctors.reload() : appts.reload());
          }}
        >
          Refresh training requests
        </button>
      </div>
      <div className="notice">
        <strong>Educational simulation only.</strong>{" "}
        {waitlist
          ? "Review does not allocate an appointment, guarantee availability or automatically book any slot."
          : "Queue states do not represent clinical attendance, care delivery, actual waiting time or a guaranteed appointment."}{" "}
        Do not enter real patient information.
      </div>
      <Feedback
        error={error || list.error || doctors.error || appts.error}
        success={success}
      />
      {patient && (
        <section className="panel">
          <h2>
            {waitlist ? "Request a preferred date" : "Join a training queue"}
          </h2>
          {doctors.loading || appts.loading || list.loading ? (
            <Waiting />
          ) : doctors.error || appts.error || list.error ? (
            <button
              className="button outline"
              onClick={() => {
                void (waitlist ? doctors.reload() : appts.reload());
                void list.reload();
              }}
            >
              Retry available choices
            </button>
          ) : candidates.length === 0 ? (
            <Empty
              title="No eligible choices"
              body={
                waitlist
                  ? "No demo doctors are available."
                  : "An eligible confirmed or checked-in appointment without an active or completed queue record is required."
              }
            />
          ) : (
            <form
              className="coordination-form"
              onSubmit={(e) => {
                e.preventDefault();
                void change();
              }}
            >
              <label>
                {waitlist ? "Demo doctor" : "Eligible appointment"}
                <select
                  aria-label={waitlist ? "Demo doctor" : "Eligible appointment"}
                  required
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="">Choose an option</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {waitlist && (
                <label>
                  Preferred date (IST)
                  <input
                    type="date"
                    min={indiaDate()}
                    max={indiaDate(90)}
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              )}
              <button className="button primary" disabled={busy || !selected}>
                {waitlist ? "Request demo waitlist" : "Join demo queue"}
              </button>
            </form>
          )}
        </section>
      )}
      <section className="panel">
        <h2>{waitlist ? "Waitlist requests" : "Queue records"}</h2>
        {list.loading ? (
          <Waiting />
        ) : list.error ? (
          <button className="button outline" onClick={list.reload}>
            Retry records
          </button>
        ) : list.data?.length === 0 ? (
          <Empty
            title="Nothing recorded yet"
            body="Scoped training requests appear here."
          />
        ) : (
          (list.data || []).map((row) => (
            <div
              key={row.id}
              className="record-row"
              data-testid={type + "-record-" + row.id}
            >
              <div className="row-main">
                <strong>{row.doctorName}</strong>
                <p>{waitlist ? row.requestedDate : localTime(row.startsAt)}</p>
                <small>Recorded {localTime(row.createdAt)}</small>
              </div>
              <span className="badge">{statusLabel(row.status)}</span>
              {actions(row).map(([status, label]) => (
                <button
                  key={status}
                  className="button outline"
                  disabled={busy}
                  onClick={() => change(row.id, status)}
                >
                  {label}
                </button>
              ))}
            </div>
          ))
        )}
      </section>
      {!waitlist && user?.isDemo && patient && (
        <QueueEstimateTools
          api={api}
          refreshKey={JSON.stringify(
            list.data?.map((x) => [x.id, x.status]) || [],
          )}
        />
      )}
      {!waitlist && user?.isDemo && user.role === "receptionist" && (
        <DemoCheckInStaff api={api} onChanged={() => void list.reload()} />
      )}
    </>
  );
}
type AuditStats = {
  periodDays: number;
  groups: Array<{ resourceType: string; action: string; count: number }>;
  daily: Array<{ date: string; count: number }>;
  loginEvents: Array<{ event: string; count: number }>;
};
function AuditSummary() {
  const { user } = useContext(Auth);
  const [period, setPeriod] = useState(7),
    l = useLoad<AuditStats>("/admin/audit/summary?periodDays=" + period);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Operations · Demo only</span>
          <h1>Redacted audit summary.</h1>
          <p>
            Aggregated scoped event counts, not individual identities, logs or
            patient records.
          </p>
        </div>
      </div>
      <section className="panel audit-panel">
        <label>
          Reporting period
          <select
            aria-label="Reporting period"
            value={period}
            onChange={(e) => setPeriod(Number(e.target.value))}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n} days
              </option>
            ))}
          </select>
        </label>
        <Feedback error={l.error} />
        {l.loading ? (
          <Waiting />
        ) : l.error ? (
          <button className="button outline" onClick={l.reload}>
            Retry audit summary
          </button>
        ) : (
          l.data && (
            <>
              <h2>Resource activity</h2>
              {l.data.groups.length === 0 ? (
                <Empty
                  title="No resource activity"
                  body="No matching events were recorded for this period."
                />
              ) : (
                <div className="table-scroll">
                  <table className="trend-table">
                    <caption>Event count by resource and action</caption>
                    <thead>
                      <tr>
                        <th scope="col">Resource</th>
                        <th scope="col">Action</th>
                        <th scope="col">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {l.data.groups.map((g) => (
                        <tr key={g.resourceType + ":" + g.action}>
                          <td>{g.resourceType}</td>
                          <td>{g.action}</td>
                          <td>{g.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <h2>Daily activity</h2>
              <div className="table-scroll">
                <table className="trend-table">
                  <caption>Daily aggregate counts</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {l.data.daily.map((g) => (
                      <tr key={g.date}>
                        <th scope="row">{g.date}</th>
                        <td>{g.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h2>Login activity</h2>
              {l.data.loginEvents.length === 0 ? (
                <Empty
                  title="No login activity"
                  body="No matching login events."
                />
              ) : (
                <div className="table-scroll">
                  <table className="trend-table">
                    <caption>Aggregated login event counts</caption>
                    <thead>
                      <tr>
                        <th scope="col">Event</th>
                        <th scope="col">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {l.data.loginEvents.map((g) => (
                        <tr key={g.event}>
                          <th scope="row">{statusLabel(g.event)}</th>
                          <td>{g.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )
        )}
      </section>
      {user?.isDemo && user.role === "super_admin" && (
        <>
          <AdminOperationsTools api={api} />
          <DemoEventStatusTools api={api} />
          <AdminOperationsControlTools api={api} />
          <AdminAccountGovernanceTools api={api} />
          <AdminReportTools api={api} download={downloadTrainingReport} />
        </>
      )}
    </>
  );
}
type IntegrationAvailability = {
  gemini: {
    configured: boolean;
    enabled: boolean;
    available: boolean;
    mode: "platform_help_topic";
    message: string;
  };
  payments: { available: boolean; mode: "local_simulation"; message: string };
};
type PaymentPractice = {
  id: string | number;
  reference: string;
  amountPaise: number;
  currency: "INR";
  status: "SIMULATED_SUCCESS" | "SIMULATED_DECLINED";
  createdAt: string;
  simulationOnly: true;
};
type AiHelpPreview = {
  topic: string;
  title: string;
  body: string;
  provider: "gemini";
  notice: string;
};
function IntegrationStatus() {
  const { user } = useContext(Auth),
    status = useLoad<IntegrationAvailability>("/integrations/status");
  const patient = user?.isDemo && user.role === "patient",
    admin = user?.isDemo && user.role === "super_admin";
  const records = useLoad<PaymentPractice[]>(
    patient ? "/integrations/payments/demo" : null,
  );
  const [payConfirmed, setPayConfirmed] = useState(false),
    [aiConfirmed, setAiConfirmed] = useState(false);
  const [topic, setTopic] = useState<"appointments" | "privacy" | "navigation">(
    "appointments",
  );
  const [preview, setPreview] = useState<AiHelpPreview | null>(null);
  const [payBusy, setPayBusy] = useState(false),
    [aiBusy, setAiBusy] = useState(false);
  const [payError, setPayError] = useState(""),
    [paySuccess, setPaySuccess] = useState(""),
    [aiError, setAiError] = useState("");
  async function simulate(e: FormEvent) {
    e.preventDefault();
    if (!payConfirmed || !status.data?.payments.available || payBusy) return;
    setPayBusy(true);
    setPayError("");
    setPaySuccess("");
    try {
      const result = await api<PaymentPractice>(
        "/integrations/payments/demo",
        "POST",
        { confirmDemo: true },
      );
      setPaySuccess(
        result.status === "SIMULATED_SUCCESS"
          ? "Simulated successful outcome recorded — no money moved."
          : "Simulated declined outcome recorded — no money moved.",
      );
      setPayConfirmed(false);
      await records.reload();
    } catch (e) {
      setPayError(message(e));
    } finally {
      setPayBusy(false);
    }
  }
  async function generate(e: FormEvent) {
    e.preventDefault();
    if (!aiConfirmed || !status.data?.gemini.available || aiBusy) return;
    setAiBusy(true);
    setAiError("");
    setPreview(null);
    setAiConfirmed(false);
    try {
      setPreview(
        await api<AiHelpPreview>("/integrations/ai/help-preview", "POST", {
          topic,
          confirmProviderRequest: true,
        }),
      );
    } catch (e) {
      setAiError(message(e));
    } finally {
      setAiBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Account · Integration status</span>
          <h1>Integration demonstrations.</h1>
          <p>
            These educational workflows do not replace clinical care, real
            transactions or a verified provider service.
          </p>
        </div>
      </div>
      {status.loading ? (
        <Waiting />
      ) : status.error ? (
        <section className="panel">
          <Feedback error={status.error} />
          <button className="button outline" onClick={status.reload}>
            Retry integration status
          </button>
        </section>
      ) : (
        status.data && (
          <>
            <div className="dashboard-grid integration-grid">
              <section className="panel">
                <span className="glyph">
                  <Sparkles />
                </span>
                <h2>Gemini platform-help preview</h2>
                <span className="badge">
                  {status.data.gemini.available
                    ? "Configured and available"
                    : "Unavailable"}
                </span>
                <p>{status.data.gemini.message}</p>
                <p>
                  Optional external Gemini request for a predefined
                  platform-help topic only. Enabled requests may consume
                  provider quota. No medical advice, diagnosis, personal
                  records, user-entered prompt or clinical data is sent. An
                  available integration is not an endorsement of generated
                  content.
                </p>
                {admin ? (
                  <form className="integration-form" onSubmit={generate}>
                    <label>
                      Platform-help topic
                      <select
                        value={topic}
                        disabled={aiBusy || !status.data.gemini.available}
                        onChange={(e) => {
                          setTopic(e.target.value as typeof topic);
                          setAiConfirmed(false);
                          setPreview(null);
                        }}
                      >
                        <option value="appointments">
                          Appointment navigation
                        </option>
                        <option value="privacy">
                          Privacy and account controls
                        </option>
                        <option value="navigation">Workspace navigation</option>
                      </select>
                    </label>
                    <label className="integration-confirm">
                      <input
                        type="checkbox"
                        checked={aiConfirmed}
                        disabled={aiBusy || !status.data.gemini.available}
                        onChange={(e) => setAiConfirmed(e.target.checked)}
                      />{" "}
                      I authorize one external Gemini request for this fixed
                      topic only.
                    </label>
                    <button
                      className="button primary"
                      disabled={
                        !aiConfirmed || aiBusy || !status.data.gemini.available
                      }
                    >
                      {aiBusy
                        ? "Requesting preview…"
                        : "Request Gemini help preview"}
                    </button>
                    {!status.data.gemini.available && (
                      <p className="fine-print">
                        No external request will be made unless the server is
                        configured and explicitly enabled.
                      </p>
                    )}
                  </form>
                ) : (
                  <p className="fine-print">
                    Only a demo administrator can request a preview.
                  </p>
                )}
                <Feedback error={aiError} />
                {preview && (
                  <div className="integration-preview">
                    <span className="badge warning">
                      Gemini-selected · approved local help
                    </span>
                    <h3>{preview.title}</h3>
                    <p className="plain-text">{preview.body}</p>
                    <p>{preview.notice}</p>
                    <p>
                      <strong>Review before reusing:</strong> do not rely on
                      this as official platform policy or clinical guidance. No
                      automatic publication.
                    </p>
                  </div>
                )}
              </section>
              <section className="panel">
                <span className="glyph">
                  <ClipboardList />
                </span>
                <h2>Local payment simulation</h2>
                <span className="badge">
                  {status.data.payments.available
                    ? "Simulation available"
                    : "Unavailable"}
                </span>
                <p>{status.data.payments.message}</p>
                <div className="notice">
                  <strong>Training only — no charge.</strong> No payment
                  provider, bank account, card, UPI, funds, actual receipt or
                  appointment linkage. Randomized outcomes are fictional
                  exercise records.
                </div>
                {patient ? (
                  <form className="integration-form" onSubmit={simulate}>
                    <p>
                      <strong>Fixed illustrative amount: ₹100.00</strong>
                    </p>
                    <label className="integration-confirm">
                      <input
                        type="checkbox"
                        checked={payConfirmed}
                        disabled={payBusy || !status.data.payments.available}
                        onChange={(e) => setPayConfirmed(e.target.checked)}
                      />{" "}
                      I understand this is a randomized local practice outcome
                      and no money will move.
                    </label>
                    <button
                      className="button primary"
                      disabled={
                        payBusy ||
                        !payConfirmed ||
                        !status.data.payments.available
                      }
                    >
                      {payBusy ? "Simulating…" : "Run payment simulation"}
                    </button>
                  </form>
                ) : (
                  <p className="fine-print">
                    Only a demo patient can create a simulated outcome.
                  </p>
                )}
                <Feedback error={payError} success={paySuccess} />
              </section>
            </div>
            {patient && (
              <section className="panel">
                <h2>Your simulation history</h2>
                <p>
                  Private educational outcomes only; not transactions or
                  evidence of payment.
                </p>
                <Feedback error={records.error} />
                {records.loading ? (
                  <Waiting />
                ) : records.error ? (
                  <button className="button outline" onClick={records.reload}>
                    Retry simulation history
                  </button>
                ) : records.data?.length === 0 ? (
                  <Empty
                    title="No simulation outcomes"
                    body="Your practice runs will appear here."
                  />
                ) : (
                  (records.data || []).map((item) => (
                    <div className="record-row" key={item.id}>
                      <div className="row-main">
                        <strong>{item.reference}</strong>
                        <p>
                          {new Intl.NumberFormat("en-IN", {
                            style: "currency",
                            currency: item.currency,
                          }).format(item.amountPaise / 100)}{" "}
                          · illustrative amount only
                        </p>
                        <small>{localTime(item.createdAt)}</small>
                      </div>
                      <span className="badge">
                        {item.status === "SIMULATED_SUCCESS"
                          ? "Simulated success"
                          : "Simulated decline"}
                      </span>
                    </div>
                  ))
                )}
              </section>
            )}
          </>
        )
      )}
      {user?.isDemo && (
        <NavigationHelpTools key={"help:" + user.id} api={api} />
      )}
      {patient && (
        <>
          <DemoBillingTools
            api={api}
            download={downloadTrainingReport}
            refreshKey={records.data?.length}
          />
          <TrainingInvoiceTools
            api={api}
            download={downloadTrainingReport}
            onChanged={records.reload}
          />
          <DemoCouponTools api={api} />
        </>
      )}
    </>
  );
}
type AuthActionAvailability = {
  available: boolean;
  mode: "disabled" | "local_demo_smtp" | "isolated_test_transport";
  message: string;
};
type ActionMode = "recovery" | "verify" | "reset";
function AuthAction({ mode }: { mode: ActionMode }) {
  const status = useLoad<AuthActionAvailability>("/auth/action-status"),
    auth = useContext(Auth);
  const tokenRef = useRef<string | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [err, setErr] = useState("");
  useEffect(() => {
    const token = takeActionToken(mode);
    if (token) {
      tokenRef.current = token;
      setHasToken(true);
    }
    return () => {
      tokenRef.current = null;
    };
  }, [mode]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!status.data?.available || busy) return;
    const f = e.currentTarget,
      d = new FormData(f);
    setBusy(true);
    setErr("");
    try {
      if (mode === "recovery") {
        await rawApi("/auth/password-recovery/request", "POST", {
          email: String(d.get("email") || "").trim(),
        });
      } else {
        const token = tokenRef.current;
        if (!token)
          throw Error("Open a fresh one-use link from the sandbox mail.");
        if (mode === "reset") {
          const newPassword = String(d.get("password") || "");
          if (
            new TextEncoder().encode(newPassword).length > 72 ||
            new TextEncoder().encode(newPassword).length < 12 ||
            newPassword !== String(d.get("confirmPassword"))
          ) {
            setErr("Passwords must match and contain 12–72 UTF-8 bytes.");
            setBusy(false);
            return;
          }
          await rawApi("/auth/password-recovery/confirm", "POST", {
            token,
            newPassword,
          });
        } else
          await rawApi("/auth/email-verification/confirm", "POST", { token });
        tokenRef.current = null;
        setHasToken(false);
        await auth.refresh();
      }
      f.reset();
      setDone(true);
    } catch {
      // Never reflect untrusted token validation details or account-specific existence.
      setErr(
        mode === "recovery"
          ? "The sandbox service could not accept this request. Try again later."
          : "This link could not be confirmed. Request a new sandbox email link.",
      );
      if (mode !== "recovery") {
        tokenRef.current = null;
        setHasToken(false);
      }
      f.reset();
    } finally {
      setBusy(false);
    }
  }
  const title =
    mode === "recovery"
      ? "Recover a demo password."
      : mode === "verify"
        ? "Verify a demo email."
        : "Reset a demo password.";
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <section className="panel narrow">
          <span className="kicker">Account actions · Sandbox only</span>
          <h1>{title}</h1>
          <p>
            This feature is limited to synthetic demo accounts and a local mail
            sandbox. No messages are sent to real email addresses. Do not enter
            real personal data.
          </p>
          <Feedback
            error={err || status.error}
            success={
              done
                ? mode === "recovery"
                  ? "If the address is eligible, the request has been accepted by the sandbox."
                  : mode === "verify"
                    ? "Demo email verification confirmed."
                    : "Demo password reset confirmed. Previous sessions have been revoked."
                : undefined
            }
          />
          {status.loading ? (
            <Waiting />
          ) : status.error ? (
            <button className="button outline" onClick={status.reload}>
              Retry service status
            </button>
          ) : (
            status.data && (
              <>
                <div className="notice">
                  {status.data.available
                    ? "Sandbox mail enabled."
                    : "Sandbox mail unavailable."}{" "}
                  {status.data.message}
                </div>
                {!done && mode !== "recovery" && !hasToken && (
                  <p>
                    Open the one-use link from the sandbox email to continue. No
                    token can be entered manually.
                  </p>
                )}
                {!done && (mode === "recovery" || hasToken) && (
                  <form className="form" onSubmit={submit}>
                    {mode === "recovery" && (
                      <label>
                        Demo email address
                        <input
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          placeholder="account@demo.invalid"
                        />
                      </label>
                    )}
                    {mode === "reset" && (
                      <>
                        <label>
                          New password
                          <input
                            name="password"
                            type="password"
                            autoComplete="new-password"
                            minLength={12}
                            maxLength={72}
                            required
                          />
                        </label>
                        <label>
                          Confirm new password
                          <input
                            name="confirmPassword"
                            type="password"
                            autoComplete="new-password"
                            minLength={12}
                            maxLength={72}
                            required
                          />
                        </label>
                      </>
                    )}
                    <button
                      className="button primary"
                      disabled={busy || !status.data.available}
                    >
                      {busy
                        ? "Working…"
                        : mode === "recovery"
                          ? "Request sandbox recovery link"
                          : mode === "verify"
                            ? "Confirm demo email"
                            : "Reset demo password"}
                    </button>
                  </form>
                )}
              </>
            )
          )}
          <p>
            <Link className="inline-link" to="/login">
              Return to sign in
            </Link>{" "}
            {mode === "reset" && (
              <Link className="inline-link" to="/recover-password">
                Request another link
              </Link>
            )}
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
function AccountVerification() {
  const { user } = useContext(Auth),
    status = useLoad<AuthActionAvailability>("/auth/action-status");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function request() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/auth/email-verification/request", "POST", {});
      setSuccess(
        "Sandbox verification request accepted. Check the local mail sandbox for a one-use link.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel narrow">
      <h2>Email verification</h2>
      <p>
        {user?.emailVerified ? "Email verified." : "Email not verified."} This
        workflow is only for synthetic demo accounts; no real email service is
        enabled.
      </p>
      <Feedback error={error || status.error} success={success} />
      {status.loading ? (
        <Waiting />
      ) : status.error ? (
        <button className="button outline" onClick={status.reload}>
          Retry service status
        </button>
      ) : (
        status.data && (
          <>
            <p className="notice">
              {status.data.available
                ? "Sandbox mail enabled."
                : "Sandbox mail unavailable."}{" "}
              {status.data.message}
            </p>
            {user?.isDemo && !user.emailVerified && (
              <button
                className="button primary spaced-button"
                disabled={busy || !status.data.available}
                onClick={request}
              >
                {busy ? "Requesting…" : "Request demo verification link"}
              </button>
            )}
          </>
        )
      )}
    </section>
  );
}
async function downloadPackageCalendar(path: string) {
  if (!/^\/demo-lab-packages\/bookings\/\d+\/calendar\.ics$/.test(path))
    throw Error("Invalid local package calendar path.");
  const get = () =>
    fetch("/api/v1" + path, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "text/calendar" },
    });
  let r = await get();
  if (r.status === 401) {
    await refreshSession();
    r = await get();
  }
  if (
    !r.ok ||
    !r.headers.get("content-type")?.toLowerCase().startsWith("text/calendar")
  )
    throw Error("Private fictional calendar unavailable.");
  const blob = await r.blob();
  if (blob.size > 32768) throw Error("Calendar exceeds expected size.");
  const url = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "medisync-demo-lab-package.ics";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function downloadCalendar(id: number | string) {
  const get = () =>
    fetch(
      "/api/v1/appointments/" +
        encodeURIComponent(String(id)) +
        "/calendar.ics",
      {
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "text/calendar" },
      },
    );
  let response = await get();
  if (response.status === 401) {
    await refreshSession();
    response = await get();
  }
  if (!response.ok)
    throw Error("Calendar file unavailable for this appointment.");
  if (
    !response.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("text/calendar")
  )
    throw Error("Unexpected calendar file format.");
  const blob = await response.blob();
  if (blob.size > 32768) throw Error("Calendar file exceeds expected size.");
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "medisync-appointment.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type LeaveRow = {
  id: string | number;
  startDate: string;
  endDate: string;
  status: string;
  createdAt: string;
};
function DoctorLeave() {
  const l = useLoad<LeaveRow[]>("/availability/leave");
  const [startDate, setStart] = useState(indiaDate()),
    [endDate, setEnd] = useState(indiaDate());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function change(id?: string | number) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (id != null)
        await api("/availability/leave/" + id + "/cancel", "PATCH", {});
      else await api("/availability/leave", "POST", { startDate, endDate });
      setSuccess(id != null ? "Demo leave cancelled." : "Demo leave recorded.");
      await l.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Provider schedule · Demo only</span>
          <h1>Provider leave.</h1>
          <p>
            Practice blocking future appointment availability for dates up to 90
            days ahead, no more than 30 consecutive days.
          </p>
        </div>
        <Link className="button outline" to="/dashboard/availability">
          Manage availability
        </Link>
      </div>
      <div className="notice">
        Leave cannot overlap active appointments or existing leave. It blocks
        new availability, bookings and rescheduling on these dates. Existing
        appointments are not automatically cancelled.
      </div>
      <Feedback error={error || l.error} success={success} />
      <section className="panel">
        <h2>Record leave (IST)</h2>
        <form
          className="coordination-form"
          onSubmit={(e) => {
            e.preventDefault();
            void change();
          }}
        >
          <label>
            Start date (IST)
            <input
              type="date"
              required
              min={indiaDate()}
              max={indiaDate(90)}
              value={startDate}
              onChange={(e) => {
                setStart(e.target.value);
                if (endDate < e.target.value) setEnd(e.target.value);
              }}
            />
          </label>
          <label>
            End date (IST)
            <input
              type="date"
              required
              min={startDate}
              max={indiaDate(90)}
              value={endDate}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <button
            className="button primary"
            disabled={busy || l.loading || !!l.error}
          >
            Record demo leave
          </button>
        </form>
      </section>
      <section className="panel">
        <h2>Leave history</h2>
        {l.loading ? (
          <Waiting />
        ) : l.error ? (
          <button className="button outline" onClick={l.reload}>
            Retry leave history
          </button>
        ) : l.data?.length === 0 ? (
          <Empty
            title="No leave recorded"
            body="Your synthetic provider leave records appear here."
          />
        ) : (
          (l.data || []).map((x) => (
            <div
              className="record-row"
              data-testid={"leave-record-" + x.id}
              key={x.id}
            >
              <div className="row-main">
                <strong>
                  {x.startDate} — {x.endDate}
                </strong>
                <small>Recorded {localTime(x.createdAt)}</small>
              </div>
              <span className="badge">{statusLabel(x.status)}</span>
              {x.status === "ACTIVE" && (
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => change(x.id)}
                >
                  Cancel demo leave
                </button>
              )}
            </div>
          ))
        )}
      </section>
    </>
  );
}
type MfaStatus = {
  available: boolean;
  enabled: boolean;
  enrollmentPending: boolean;
  backupCodesRemaining: number;
};
type MfaEnrollment = { otpauthUri: string; expiresAt: string };
function MfaQr({ uri }: { uri: string }) {
  const [image, setImage] = useState(""),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let mounted = true;
    void import("qrcode")
      .then(({ toDataURL }) =>
        toDataURL(uri, { width: 240, margin: 4, errorCorrectionLevel: "M" }),
      )
      .then((data) => {
        if (mounted) setImage(data);
      })
      .catch(() => {
        if (mounted) setFailed(true);
      });
    return () => {
      mounted = false;
    };
  }, [uri]);
  return image ? (
    <div className="share-qr">
      <img
        width={240}
        height={240}
        src={image}
        alt="Private authenticator enrollment QR code"
      />
      <small>
        Scan using your authenticator. Keep this QR private; it contains the
        enrollment secret.
      </small>
    </div>
  ) : failed ? (
    <p role="alert">
      Could not generate the local QR. Cancel enrollment and try again.
    </p>
  ) : (
    <Waiting />
  );
}
function MfaPage() {
  const auth = useContext(Auth),
    navigate = useNavigate(),
    status = useLoad<MfaStatus>("/auth/mfa/status");
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [backup, setBackup] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [saved, setSaved] = useState(false),
    [confirmed, setConfirmed] = useState(false);
  const revoked = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (revoked.current) void auth.refresh();
    };
  }, [auth.refresh]);
  useEffect(() => {
    if (!enrollment) return;
    const remaining = new Date(enrollment.expiresAt).getTime() - Date.now();
    const timer = window.setTimeout(
      () => {
        setEnrollment(null);
        setError(
          "Enrollment expired. Cancel the pending setup and start again.",
        );
        void status.reload();
      },
      Math.max(0, remaining),
    );
    return () => clearTimeout(timer);
  }, [enrollment, status.reload]);
  async function signInAgain(notice: string) {
    setBackup(null);
    setEnrollment(null);
    revoked.current = false;
    await auth.refresh();
    navigate("/login", { replace: true, state: { securityNotice: notice } });
  }
  async function enroll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !status.data?.available || !confirmed) return;
    const form = e.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const info = await api<MfaEnrollment>("/auth/mfa/enroll", "POST", {
        password: d.get("password"),
      });
      if (mounted.current) {
        setEnrollment(info);
        setConfirmed(false);
        form.reset();
      }
    } catch (e) {
      if (mounted.current) {
        setError(message(e));
        form.reset();
        setConfirmed(false);
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function cancel() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/auth/mfa/cancel", "POST", {});
      setEnrollment(null);
      setSuccess("Pending enrollment cancelled.");
      await status.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function enable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enrollment || busy) return;
    const f = e.currentTarget,
      d = new FormData(f);
    setBusy(true);
    setError("");
    try {
      const result = await api<{ backupCodes: string[] }>(
        "/auth/mfa/enable",
        "POST",
        { code: d.get("code") },
      );
      revoked.current = true;
      setEnrollment(null);
      if (mounted.current) {
        setBackup(result.backupCodes);
        setSaved(false);
        f.reset();
      } else void auth.refresh();
    } catch (e) {
      if (mounted.current) {
        setError(message(e));
        f.reset();
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function disable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !confirmed) return;
    const f = e.currentTarget,
      d = new FormData(f);
    setBusy(true);
    setError("");
    try {
      await api("/auth/mfa/disable", "POST", {
        password: d.get("password"),
        code: d.get("code"),
      });
      revoked.current = true;
      f.reset();
      await signInAgain(
        "Two-factor authentication disabled. All sessions were revoked; sign in again.",
      );
    } catch (e) {
      setError(message(e));
      f.reset();
      setConfirmed(false);
    } finally {
      setBusy(false);
    }
  }
  if (backup)
    return (
      <section className="panel narrow">
        <span className="kicker">Two-factor enrollment complete</span>
        <h1>Save your one-time backup codes.</h1>
        <div className="notice">
          All sessions have been revoked. Each backup code can be used once.
          These codes are displayed only once; do not screenshot or share
          publicly. Save them somewhere secure before leaving this page. Leaving
          or refreshing clears this view.
        </div>
        <ul className="backup-codes" aria-label="One-time backup codes">
          {backup.map((code, i) => (
            <li key={i}>
              <code>{code}</code>
            </li>
          ))}
        </ul>
        <label className="check-row">
          <input
            type="checkbox"
            checked={saved}
            onChange={(e) => setSaved(e.target.checked)}
          />{" "}
          I have securely saved these codes and understand they will not be
          displayed again.
        </label>
        <button
          className="button primary spaced-button"
          disabled={!saved}
          onClick={() =>
            signInAgain(
              "Two-factor authentication enabled. Sign in with your authenticator or a backup code.",
            )
          }
        >
          Continue to sign in
        </button>
      </section>
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="kicker">Account protection · Demo</span>
          <h1>Two-factor authentication.</h1>
          <p>
            Use a local authenticator app or a single-use backup code. No
            external QR service is used.
          </p>
        </div>
        <Link className="button outline" to="/dashboard/security">
          Back to security
        </Link>
      </div>
      <section className="panel narrow">
        <Feedback error={error || status.error} success={success} />
        {status.loading ? (
          <Waiting />
        ) : status.error ? (
          <button className="button outline" onClick={status.reload}>
            Retry two-factor status
          </button>
        ) : (
          status.data && (
            <>
              <h2>
                {status.data.enabled
                  ? "Two-factor enabled"
                  : "Two-factor not enabled"}
              </h2>
              {!status.data.available ? (
                <div className="notice">
                  Two-factor enrollment is unavailable. This synthetic feature
                  needs the server-side demo MFA configuration.
                </div>
              ) : status.data.enabled ? (
                <>
                  <p>
                    Unused backup codes remaining:{" "}
                    {status.data.backupCodesRemaining}.
                  </p>
                  <form className="form" onSubmit={disable}>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />{" "}
                      I understand disabling two-factor reduces account
                      protection and revokes every session.
                    </label>
                    <label>
                      Current password
                      <input
                        type="password"
                        name="password"
                        autoComplete="current-password"
                        required
                        maxLength={72}
                      />
                    </label>
                    <label>
                      Authenticator or backup code
                      <input
                        type="password"
                        name="code"
                        autoComplete="one-time-code"
                        required
                        maxLength={24}
                      />
                    </label>
                    <button
                      className="button danger"
                      disabled={busy || !confirmed}
                    >
                      Disable two-factor and sign out
                    </button>
                  </form>
                </>
              ) : enrollment ? (
                <>
                  <div className="notice">
                    Private setup expires at {localTime(enrollment.expiresAt)}.
                    Do not share the QR or code. Scan it with an authenticator
                    and enter the current six-digit code.
                  </div>
                  <MfaQr uri={enrollment.otpauthUri} />
                  <form className="form" onSubmit={enable}>
                    <label>
                      Current authenticator code
                      <input
                        name="code"
                        type="password"
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                      />
                    </label>
                    <button className="button primary" disabled={busy}>
                      Enable two-factor authentication
                    </button>
                    <button
                      type="button"
                      className="button outline"
                      onClick={cancel}
                      disabled={busy}
                    >
                      Cancel pending enrollment
                    </button>
                  </form>
                </>
              ) : status.data.enrollmentPending ? (
                <>
                  <p>
                    A pending setup exists. For safety its enrollment secret
                    cannot be shown again; cancel it before restarting.
                  </p>
                  <button
                    className="button outline"
                    onClick={cancel}
                    disabled={busy}
                  >
                    Cancel pending enrollment
                  </button>
                </>
              ) : (
                <form className="form" onSubmit={enroll}>
                  <p>
                    Enrollment requires your current password. A successful
                    activation revokes all existing sessions and provides
                    one-time backup codes.
                  </p>
                  <label>
                    Current password
                    <input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      maxLength={72}
                    />
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />{" "}
                    I want to start a private authenticator enrollment.
                  </label>
                  <button
                    className="button primary"
                    disabled={busy || !confirmed}
                  >
                    Start two-factor enrollment
                  </button>
                </form>
              )}
            </>
          )
        )}
      </section>
    </>
  );
}
function LegacyRouteBridge({ route }: { route: LegacyRoute }) {
  const { user, loading } = useContext(Auth);
  if (route.scope === "public") return <Navigate to={route.target} replace />;
  if (loading) return <Waiting />;
  if (!user)
    return <Navigate to="/login" state={{ from: route.path }} replace />;
  if (
    (route.scope === "patient" && user.role.toLowerCase() !== "patient") ||
    (route.scope === "admin" &&
      (user.role.toLowerCase() !== "super_admin" || !user.isDemo))
  )
    return <LegacyUnavailable />;
  return <Navigate to={route.target} replace />;
}
function LegacyUnavailable() {
  const { t } = useLocale();
  return (
    <>
      <Header />
      <main className="container public-page" id="main-content" tabIndex={-1}>
        <Empty
          title={t("Legacy service unavailable")}
          body={t(
            "This older page is not available in the current workspace. No previous clinical or administrative access is transferred.",
          )}
        >
          <Link to="/help" className="button primary">
            {t("View platform help")}
          </Link>
          <Link to="/dashboard" className="button outline">
            {t("Open your workspace")}
          </Link>
        </Empty>
      </main>
      <Footer />
    </>
  );
}
function RouteMetadata({ publicDemo }: { publicDemo: boolean }) {
  const location = useLocation();
  useEffect(() => {
    applyMetadata(location.pathname, publicDemo);
  }, [location.pathname, publicDemo]);
  return null;
}
export default function DemoApp({ publicDemo }: { publicDemo: boolean }) {
  return (
    <BrowserRouter>
      <RouteMetadata publicDemo={publicDemo} />
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Home publicDemo={publicDemo} />} />
          <Route
            path="/doctors"
            element={<Doctors advancedEnabled={publicDemo} />}
          />
          <Route path="/hospitals" element={<Hospitals />} />
          <Route path="/pharmacy" element={<PublicCatalog kind="pharmacy" />} />
          <Route
            path="/laboratory"
            element={<PublicCatalog kind="laboratory" />}
          />
          <Route path="/help" element={<PublicArticles />} />
          <Route path="/help/:articleId" element={<PublicArticle />} />
          <Route path="/reviews" element={<PublicReviews />} />
          <Route path="/emergency" element={<EmergencyInfo />} />
          <Route path="/passport/shared" element={<SharedPassport />} />
          <Route path="/login" element={<Login />} />
          <Route
            path="/recover-password"
            element={<AuthAction key="recovery" mode="recovery" />}
          />
          <Route
            path="/verify-email"
            element={<AuthAction key="verify" mode="verify" />}
          />
          <Route
            path="/reset-password"
            element={<AuthAction key="reset" mode="reset" />}
          />
          <Route path="/register" element={<Login register />} />
          <Route path="/dashboard/*" element={<DashboardShell />} />
          {legacyRouteMappings.map((route) => (
            <Route
              key={route.path}
              path={route.path}
              element={<LegacyRouteBridge route={route} />}
            />
          ))}
          {retiredLegacyRoutes.map((path) => (
            <Route key={path} path={path} element={<LegacyUnavailable />} />
          ))}

          <Route
            path="*"
            element={
              <>
                <Header />
                <main
                  className="container public-page"
                  id="main-content"
                  tabIndex={-1}
                >
                  <Empty
                    title="Page not found"
                    body="This page is not available."
                  >
                    <Link to="/" className="button primary">
                      Return home
                    </Link>
                  </Empty>
                </main>
                <Footer />
              </>
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
