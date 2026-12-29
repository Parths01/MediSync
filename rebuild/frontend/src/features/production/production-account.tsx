import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowDownToLine,
  Check,
  CircleAlert,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  MonitorSmartphone,
  Clock3,
} from "lucide-react";

import { SchedulingPortal } from "./production-scheduling";
import { ClientOverview, type ClientView } from "./production-overview";
import "./production-scheduling.css";

import type { Capabilities } from "../../platform/capabilities";
import "./production-account.css";
class PortalError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const response = await fetch("/api/v1" + path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  }).catch(() => {
    throw new PortalError(
      0,
      "Cannot connect to MediSync. Check your connection and try again.",
    );
  });
  let result: { success: boolean; message: string; data: T };
  try {
    result = await response.json();
  } catch {
    throw new PortalError(
      response.status,
      "MediSync is temporarily unavailable.",
    );
  }
  if (!response.ok || result.success !== true)
    throw new PortalError(
      response.status,
      typeof result.message === "string"
        ? result.message
        : "Request unavailable.",
    );
  return result.data;
}

function ClientGeminiHelp({ api }: { api: typeof request }) {
  const [topic, setTopic] = useState("navigation");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ title: string; body: string } | null>(
    null,
  );
  const [error, setError] = useState("");
  async function run(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const value = await api<{
        title: string;
        body: string;
        provider: string;
        topic: string;
      }>("/platform-help/gemini", "POST", {
        topic,
        confirmProviderRequest: true,
      });
      if (
        value.provider !== "gemini" ||
        value.topic !== topic ||
        typeof value.title !== "string" ||
        typeof value.body !== "string"
      )
        throw Error("Unverified help response");
      setResult(value);
    } catch {
      setError("Platform help is unavailable. Please try again later.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="restricted-card client-gemini-help"
      aria-labelledby="client-help-title"
    >
      <span className="v2-eyebrow">Gemini / platform help</span>
      <h2 id="client-help-title">Need help finding something?</h2>
      <p>
        Choose a fixed help topic. No patient records, account information or
        free text are sent to Gemini. Each request may consume the configured
        provider quota.
      </p>
      <form className="restricted-form" onSubmit={run}>
        <label>
          Help topic
          <select
            value={topic}
            disabled={busy}
            onChange={(e) => {
              setTopic(e.target.value);
              setResult(null);
              setError("");
            }}
          >
            <option value="navigation">Portal navigation</option>
            <option value="appointments">Appointment scheduling</option>
            <option value="privacy">Account security</option>
          </select>
        </label>
        <button type="submit" className="button primary" disabled={busy}>
          {busy ? "Requesting help…" : "Request Gemini help"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div role="status">
          <h3>{result.title}</h3>
          <p>{result.body}</p>
          <p>Reviewed platform instructions, not medical advice.</p>
        </div>
      )}
    </section>
  );
}

type Account = {
  id: number;
  email: string;
  displayName: string;
  role: string;
  isDemo: boolean;
  emailVerified: boolean;
  mustRotatePassword: boolean;
};
type Session = {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
};
type LoginEvent = {
  id: number | string;
  event: string;
  deviceLabel: string;
  createdAt: string;
};
type SecurityData = { sessions: Session[]; events: LoginEvent[] };
let refreshFlight: Promise<unknown> | null = null;
function refreshSession() {
  if (!refreshFlight)
    refreshFlight = request("/auth/refresh", "POST").finally(() => {
      refreshFlight = null;
    });
  return refreshFlight;
}
async function authorized<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  try {
    return await request<T>(path, method, data);
  } catch (e) {
    if (
      e instanceof PortalError &&
      e.status === 401 &&
      e.message === "Authentication required"
    ) {
      try {
        await refreshSession();
      } catch (refreshError) {
        if (
          refreshError instanceof PortalError &&
          [401, 403].includes(refreshError.status)
        )
          throw new PortalError(401, "Authentication required");
        throw refreshError;
      }
      return request<T>(path, method, data);
    }
    throw e;
  }
}
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Request unavailable.";
const time = (v: string | null) =>
  v
    ? new Date(v).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
const eventNames: Record<string, string> = {
  LOGIN_SUCCESS: "Successful sign-in",
  LOGIN_FAILED: "Failed sign-in attempt",
  PASSWORD_CHANGED: "Password changed",
  LOGOUT_ALL: "All sessions signed out",
  SESSION_REVOKED: "Session revoked",
};

function Brand({ flat = false }: { flat?: boolean }) {
  return (
    <div className="restricted-brand">
      {flat ? (
        <span className="v2-mark" aria-hidden="true">
          M
        </span>
      ) : (
        <img alt="" src="/assets/medisync-mark.svg" width={42} height={42} />
      )}
      <div>
        <strong>
          Medi<span>Sync</span>
        </strong>
        <small>{flat ? "Care coordination" : "Account portal"}</small>
      </div>
    </div>
  );
}
function Feedback({ error, success }: { error?: string; success?: string }) {
  return (
    <>
      {error && (
        <p className="restricted-feedback restricted-error" role="alert">
          <CircleAlert size={18} />
          {error}
        </p>
      )}
      {success && (
        <p className="restricted-feedback restricted-success" role="status">
          <Check size={18} />
          {success}
        </p>
      )}
    </>
  );
}
export function CapabilityUnavailable({ retry }: { retry: () => void }) {
  return (
    <main className="restricted-shell restricted-unknown">
      <Brand />
      <section className="restricted-card">
        <h1>Service unavailable</h1>
        <p>
          We could not verify the active service configuration. For your
          protection, both account access and other workflows are unavailable.
        </p>
        <button className="button primary" onClick={retry}>
          Retry service status
        </button>
      </section>
    </main>
  );
}

function validateAccount(data: Account): Account {
  if (
    !data ||
    data.isDemo !== false ||
    data.emailVerified !== true ||
    typeof data.mustRotatePassword !== "boolean" ||
    !data.email ||
    !data.displayName ||
    !Number.isFinite(data.id)
  )
    throw new PortalError(
      403,
      "This portal requires a provisioned, verified account.",
    );
  return data;
}
function saveFile(data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "medisync-account-export.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RestrictedAccountPortal({
  capabilities,
}: {
  capabilities: Capabilities;
}) {
  const [account, setAccount] = useState<Account | null>(null),
    [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const scheduling =
    capabilities.mode === "restricted_scheduling" &&
    capabilities.schedulingEnabled === true;
  const [view, setView] = useState<ClientView>("overview");
  const dashboard =
    scheduling &&
    (account?.role === "patient" || account?.role === "super_admin");
  const activeView: ClientView =
    !dashboard && view === "overview" ? "account" : view;
  const setArea = (v: "account" | "scheduling") =>
    setView(v === "account" ? "account" : "directory");
  const [challenge, setChallenge] = useState(false),
    codeInput = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const readAccount = useCallback(async () => {
    const seq = ++generation.current;
    setLoading(true);
    try {
      const data = validateAccount(await authorized<Account>("/auth/me"));
      if (seq === generation.current) setAccount(data);
    } catch (e) {
      if (seq === generation.current) {
        setAccount(null);
        if (!(e instanceof PortalError && e.status === 401))
          setError(errorText(e));
      }
    } finally {
      if (seq === generation.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void readAccount();
    return () => {
      generation.current++;
    };
  }, [readAccount]);
  useEffect(() => {
    if (challenge) codeInput.current?.focus();
  }, [challenge]);
  const endSession = useCallback((message: string) => {
    generation.current++;
    setAccount(null);
    setView("overview");
    setChallenge(false);
    setLoading(false);
    setBusy(false);
    setError("");
    setSuccess(message);
  }, []);
  const scopedSchedulingApi = useCallback(
    async <T,>(path: string, method = "GET", payload?: unknown): Promise<T> => {
      try {
        return await authorized<T>(path, method, payload);
      } catch (e) {
        if (
          e instanceof PortalError &&
          e.status === 401 &&
          e.message === "Authentication required"
        )
          endSession("Your session has ended. Sign in again.");
        if (
          e instanceof PortalError &&
          e.status === 403 &&
          e.message === "Initial password rotation required"
        )
          void readAccount();
        throw e;
      }
    },
    [endSession, readAccount],
  );
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      d = new FormData(form);
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await request("/auth/login", "POST", {
        email: d.get("email"),
        password: d.get("password"),
        ...(challenge
          ? { mfaCode: String(d.get("mfaCode") || "").trim() }
          : {}),
      });
      form.reset();
      setChallenge(false);
      await readAccount();
    } catch (e) {
      if (
        e instanceof PortalError &&
        e.status === 428 &&
        e.message === "Two-factor authentication required"
      ) {
        setChallenge(true);
      } else {
        setError(errorText(e));
        if (codeInput.current) codeInput.current.value = "";
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={"restricted-shell" + (scheduling ? " client-v2" : "")}>
      <a
        className="skip-link"
        href="#restricted-main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("restricted-main")?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="restricted-header">
        <Brand flat={scheduling} />
        {dashboard && account && !account.mustRotatePassword ? (
          <>
            <nav aria-label="Account portal navigation">
              {(
                [
                  ["overview", "Overview"],
                  ...(account.role === "super_admin"
                    ? [
                        ["review", "Provider review"],
                        ["directory", "Scheduling"],
                        ["audit", "Audit summary"],
                      ]
                    : [
                        ["directory", "Find providers"],
                        ["bookings", "Appointments"],
                      ]),
                  ["account", "Account security"],
                ] as [ClientView, string][]
              ).map(([target, label]) => (
                <button
                  type="button"
                  key={target}
                  className="v2-nav-button"
                  aria-label={label}
                  aria-current={activeView === target ? "page" : undefined}
                  onClick={() => setView(target)}
                >
                  {label}
                </button>
              ))}
            </nav>
            <div className="v2-header-profile">
              <span className="v2-avatar" aria-hidden="true">
                {account.displayName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((n) => n[0]?.toUpperCase())
                  .join("") || "MS"}
              </span>
              <span>
                {account.role === "super_admin"
                  ? "Administrator"
                  : account.displayName}
              </span>
            </div>
          </>
        ) : (
          <span className="restricted-mode">
            <ShieldCheck size={18} />{" "}
            {scheduling ? "Restricted scheduling" : "Restricted production"}
          </span>
        )}
      </header>
      <main id="restricted-main" className="restricted-main" tabIndex={-1}>
        {loading ? (
          <section className="restricted-card" role="status">
            Checking account access…
          </section>
        ) : account?.mustRotatePassword ? (
          <ForcedRotation key={account.id} endSession={endSession} />
        ) : account ? (
          <>
            {scheduling && !dashboard && (
              <nav
                className="scheduling-top-nav"
                aria-label="Account portal navigation"
              >
                <button
                  className={
                    activeView === "account"
                      ? "button primary"
                      : "button outline"
                  }
                  aria-pressed={activeView === "account"}
                  onClick={() => setArea("account")}
                >
                  Account security
                </button>
                <button
                  className={
                    activeView !== "account"
                      ? "button primary"
                      : "button outline"
                  }
                  aria-pressed={activeView !== "account"}
                  onClick={() => setArea("scheduling")}
                >
                  Scheduling
                </button>
              </nav>
            )}
            {dashboard && activeView === "overview" ? (
              <ClientOverview
                key={account.id}
                name={account.displayName}
                role={account.role}
                api={scopedSchedulingApi}
                navigate={setView}
                help={
                  capabilities.clientGeminiHelpEnabled &&
                  account.role === "super_admin" ? (
                    <ClientGeminiHelp
                      api={scopedSchedulingApi}
                      key={account.id}
                    />
                  ) : undefined
                }
              />
            ) : scheduling &&
              activeView !== "account" &&
              activeView !== "overview" ? (
              <SchedulingPortal
                key={account.id + ":" + activeView}
                viewer={account}
                publicApi={request}
                privateApi={scopedSchedulingApi}
                initialSection={activeView}
                onSectionChange={dashboard ? setView : undefined}
              />
            ) : (
              <AccountSecurity
                key={account.id}
                account={account}
                endSession={endSession}
                onRotationRequired={readAccount}
              />
            )}
          </>
        ) : (
          <>
            <div className="restricted-signin">
              <section className="restricted-intro">
                <span className="restricted-eyebrow">
                  Your private workspace
                </span>
                <h1>
                  Account access.
                  <br />
                  <span>In your control.</span>
                </h1>
                <p>
                  Sign in to your provisioned account to review active sessions,
                  protect access and export your own account metadata.
                </p>
                <div className="restricted-scope">
                  <ShieldCheck size={24} />
                  <div>
                    <strong>
                      {scheduling
                        ? "Restricted account access and administrative scheduling"
                        : "Restricted account access only"}
                    </strong>
                    <p>
                      {scheduling
                        ? "Account creation, clinical AI, healthcare delivery, emergency services and payments are unavailable."
                        : "Account creation, clinical services, AI and payments are unavailable."}
                    </p>
                  </div>
                </div>
                <p className="restricted-small">{capabilities.message}</p>
              </section>
              <section className="restricted-card restricted-login">
                <span className="restricted-eyebrow">
                  Existing verified accounts
                </span>
                <h2>Sign in</h2>
                <p>
                  Only accounts provisioned by an authorized administrator can
                  sign in.
                </p>
                <Feedback error={error} success={success} />
                <form className="restricted-form" onSubmit={login}>
                  <label>
                    Email address
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      onChange={() => setChallenge(false)}
                    />
                  </label>
                  <label>
                    Password
                    <input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      maxLength={72}
                      onChange={() => setChallenge(false)}
                    />
                  </label>
                  {challenge && (
                    <label>
                      Two-factor code
                      <input
                        ref={codeInput}
                        name="mfaCode"
                        type="password"
                        autoComplete="one-time-code"
                        maxLength={24}
                        required
                      />
                    </label>
                  )}
                  <button className="button primary" disabled={busy}>
                    {busy ? "Signing in…" : "Sign in"}
                  </button>
                </form>
              </section>
            </div>
            {scheduling && (
              <div className="scheduling-public">
                <SchedulingPortal
                  viewer={null}
                  publicApi={request}
                  privateApi={scopedSchedulingApi}
                />
              </div>
            )}
          </>
        )}
      </main>
      <footer className="restricted-footer">
        MediSync · Restricted account portal{" "}
        <span>
          Clinical services, public signup, clinical AI and payments
          unavailable.
        </span>
      </footer>
    </div>
  );
}

function ForcedRotation({
  endSession,
}: {
  endSession: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  function handleError(e: unknown) {
    if (
      e instanceof PortalError &&
      e.status === 401 &&
      e.message === "Authentication required"
    )
      endSession("Your session has ended. Sign in again.");
    else setError(errorText(e));
  }
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await authorized("/auth/logout", "POST");
      endSession("Signed out. Password rotation is still required.");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function rotate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !confirmed) return;
    const form = e.currentTarget,
      d = new FormData(form),
      current = String(d.get("currentPassword") || ""),
      next = String(d.get("newPassword") || "");
    setError("");
    if (
      next === current ||
      next.length < 12 ||
      new TextEncoder().encode(next).length > 72 ||
      next !== d.get("repeatPassword")
    ) {
      setError(
        "Choose a different password of at least 12 characters and at most 72 UTF-8 bytes, and repeat it exactly.",
      );
      return;
    }
    setBusy(true);
    try {
      await authorized("/auth/password/change", "POST", {
        currentPassword: current,
        newPassword: next,
      });
      form.reset();
      endSession(
        "Initial password changed. All sessions were revoked. Sign in with your new password.",
      );
    } catch (e) {
      form.reset();
      setConfirmed(false);
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="restricted-card restricted-rotation">
      <span className="restricted-eyebrow">Provisioned account protection</span>
      <h1>Password change required</h1>
      <p>
        Your provisioned account uses an initial password that must be replaced
        before you can access account information or scheduling. Other features
        remain locked.
      </p>
      <div className="restricted-scope">
        <LockKeyhole size={23} />
        <div>
          <strong>Protect your account</strong>
          <p>
            Choose a unique password. All existing sessions will be revoked,
            including this one, and you will sign in again.
          </p>
        </div>
      </div>
      <Feedback error={error} />
      <form className="restricted-form" onSubmit={rotate}>
        <label>
          Current password
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            maxLength={72}
          />
        </label>
        <label>
          New password
          <input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={72}
          />
        </label>
        <label>
          Repeat new password
          <input
            name="repeatPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={72}
          />
        </label>
        <label className="restricted-check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />{" "}
          I understand this revokes every session and requires signing in again.
        </label>
        <div className="restricted-actions">
          <button className="button primary" disabled={busy || !confirmed}>
            {busy
              ? "Changing password…"
              : "Change initial password and sign out"}
          </button>
          <button
            type="button"
            className="button outline"
            disabled={busy}
            onClick={logout}
          >
            Sign out
          </button>
        </div>
      </form>
    </section>
  );
}
function AccountSecurity({
  account,
  endSession,
  onRotationRequired,
}: {
  account: Account;
  endSession: (message: string) => void;
  onRotationRequired: () => Promise<void>;
}) {
  const [data, setData] = useState<SecurityData | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [confirmId, setConfirmId] = useState("");
  const [action, setAction] = useState<"password" | "logout-all" | null>(null),
    [confirmed, setConfirmed] = useState(false);
  const seq = useRef(0);
  const handleError = useCallback(
    (e: unknown) => {
      if (
        e instanceof PortalError &&
        e.status === 401 &&
        e.message === "Authentication required"
      ) {
        endSession("Your session has ended. Sign in again.");
        return;
      }
      if (
        e instanceof PortalError &&
        e.status === 403 &&
        e.message === "Initial password rotation required"
      ) {
        void onRotationRequired();
        return;
      }
      setError(errorText(e));
    },
    [endSession, onRotationRequired],
  );
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    setData(null);
    try {
      const [sessions, events] = await Promise.all([
        authorized<Session[]>("/auth/sessions"),
        authorized<LoginEvent[]>("/auth/login-history"),
      ]);
      if (n === seq.current) setData({ sessions, events });
    } catch (e) {
      if (n === seq.current) handleError(e);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [handleError]);
  useEffect(() => {
    void reload();
    return () => {
      seq.current++;
    };
  }, [reload]);
  async function revoke(id: string) {
    if (confirmId !== id || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await authorized(
        "/auth/sessions/" + encodeURIComponent(id) + "/revoke",
        "PATCH",
      );
      setConfirmId("");
      setSuccess("Selected session revoked.");
      await reload();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function exportAccount() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await authorized<{
        account: Account;
        exportedAt: string;
        scope: string;
        sessionMetadata: Omit<Session, "id" | "isCurrent">[];
        loginHistory: Omit<LoginEvent, "id">[];
      }>("/users/me/account-export");
      if (
        result.scope !== "account-only" ||
        !result.account ||
        result.account.id !== account.id ||
        result.account.isDemo !== false ||
        result.account.emailVerified !== true ||
        !Array.isArray(result.sessionMetadata) ||
        !Array.isArray(result.loginHistory)
      )
        throw new PortalError(0, "Account export scope could not be verified.");
      // Export the intentional allowlist only. Never pass arbitrary response fields through.
      saveFile({
        account: {
          id: result.account.id,
          email: result.account.email,
          displayName: result.account.displayName,
          role: result.account.role,
          isDemo: false,
          emailVerified: true,
        },
        exportedAt: result.exportedAt,
        scope: "account-only",
        sessionMetadata: result.sessionMetadata.map(
          ({ deviceLabel, createdAt, lastSeenAt, expiresAt, revokedAt }) => ({
            deviceLabel,
            createdAt,
            lastSeenAt,
            expiresAt,
            revokedAt,
          }),
        ),
        loginHistory: result.loginHistory.map(
          ({ event, deviceLabel, createdAt }) => ({
            event,
            deviceLabel,
            createdAt,
          }),
        ),
      });
      setSuccess("Account export downloaded locally. Keep it private.");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await authorized("/auth/logout", "POST");
      endSession("Signed out.");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function reauth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!action || !confirmed || busy) return;
    const f = e.currentTarget,
      d = new FormData(f),
      password = String(d.get("password") || "");
    let payload: unknown = { password };
    if (action === "password") {
      const next = String(d.get("newPassword") || "");
      if (
        next.length < 12 ||
        new TextEncoder().encode(next).length > 72 ||
        next === password ||
        next !== d.get("repeatPassword")
      ) {
        setError(
          "Choose a different password of at least 12 characters and no more than 72 UTF-8 bytes, and repeat it exactly.",
        );
        return;
      }
      payload = { currentPassword: password, newPassword: next };
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await authorized(
        action === "password" ? "/auth/password/change" : "/auth/logout-all",
        "POST",
        payload,
      );
      f.reset();
      endSession(
        action === "password"
          ? "Password changed. Sign in with your new password."
          : "All sessions signed out.",
      );
    } catch (e) {
      f.reset();
      setConfirmed(false);
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="restricted-workspace">
      <div className="restricted-work-heading">
        <div>
          <span className="restricted-eyebrow">Private account access</span>
          <h1>Account security</h1>
          <p>
            Manage your own verified account, active sessions and access
            history.
          </p>
        </div>
        <button className="button outline" onClick={logout} disabled={busy}>
          <LogOut size={18} /> Sign out
        </button>
      </div>
      <div className="restricted-identity">
        <ShieldCheck size={24} />
        <div>
          <strong>{account.displayName}</strong>
          <p>{account.email}</p>
        </div>
        <span className="restricted-verified">Verified account</span>
      </div>
      <Feedback error={error} success={success} />
      <div className="restricted-grid">
        <section className="restricted-card">
          <div className="restricted-section-title">
            <MonitorSmartphone size={23} />
            <h2>Device sessions</h2>
            <button
              className="button outline"
              disabled={busy || loading}
              onClick={reload}
            >
              Refresh
            </button>
          </div>
          <p>
            Review or revoke other sessions. Device labels are approximate; raw
            IDs and addresses are not displayed.
          </p>
          {loading ? (
            <p role="status">Loading sessions…</p>
          ) : data?.sessions.length ? (
            data.sessions.map((s, i) => (
              <div className="restricted-session" key={s.id}>
                <div>
                  <strong>{s.deviceLabel || "Unknown device"}</strong>
                  <small>Started {time(s.createdAt)}</small>
                  <small>Last activity {time(s.lastSeenAt)}</small>
                  <small>Expires {time(s.expiresAt)}</small>
                  <small>
                    {s.revokedAt
                      ? "Revoked"
                      : s.isCurrent
                        ? "Current session"
                        : new Date(s.expiresAt).getTime() <= Date.now()
                          ? "Expired"
                          : "Active"}
                  </small>
                </div>
                {!s.isCurrent &&
                  !s.revokedAt &&
                  new Date(s.expiresAt).getTime() > Date.now() &&
                  (confirmId === s.id ? (
                    <div className="restricted-actions">
                      <button
                        className="button danger"
                        disabled={busy}
                        onClick={() => revoke(s.id)}
                      >
                        Confirm revoke session
                      </button>
                      <button
                        className="button outline"
                        onClick={() => setConfirmId("")}
                        disabled={busy}
                      >
                        Keep session
                      </button>
                    </div>
                  ) : (
                    <button
                      className="button outline"
                      disabled={busy}
                      aria-label={"Revoke session " + (i + 1)}
                      onClick={() => setConfirmId(s.id)}
                    >
                      Revoke session
                    </button>
                  ))}
              </div>
            ))
          ) : data ? (
            <p>No listed sessions.</p>
          ) : (
            <p>Session information unavailable.</p>
          )}
        </section>
        <section className="restricted-card">
          <div className="restricted-section-title">
            <Clock3 size={23} />
            <h2>Sign-in history</h2>
          </div>
          <p>Recent activity recorded for your account only.</p>
          {loading ? (
            <p role="status">Loading history…</p>
          ) : data?.events.length ? (
            data.events.map((event) => (
              <div className="restricted-session" key={event.id}>
                <div>
                  <strong>
                    {eventNames[event.event] || event.event.replace(/_/g, " ")}
                  </strong>
                  <small>{event.deviceLabel || "Unknown device"}</small>
                  <small>{time(event.createdAt)}</small>
                </div>
              </div>
            ))
          ) : data ? (
            <p>No recorded events.</p>
          ) : (
            <p>Sign-in history unavailable.</p>
          )}
        </section>
        <section className="restricted-card">
          <div className="restricted-section-title">
            <LockKeyhole size={23} />
            <h2>Protect account access</h2>
          </div>
          <p>
            Changing your password or signing out everywhere revokes all
            existing sessions.
          </p>
          {action ? (
            <form className="restricted-form" onSubmit={reauth}>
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
              {action === "password" && (
                <>
                  <label>
                    New password
                    <input
                      name="newPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={72}
                      required
                    />
                  </label>
                  <label>
                    Repeat new password
                    <input
                      name="repeatPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={72}
                      required
                    />
                  </label>
                </>
              )}
              <label className="restricted-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />{" "}
                I understand every session will be signed out.
              </label>
              <div className="restricted-actions">
                <button
                  className={
                    action === "password" ? "button primary" : "button danger"
                  }
                  disabled={busy || !confirmed}
                >
                  {action === "password"
                    ? "Change password and sign out"
                    : "Sign out everywhere"}
                </button>
                <button
                  type="button"
                  className="button outline"
                  disabled={busy}
                  onClick={() => {
                    setAction(null);
                    setConfirmed(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="restricted-actions">
              <button
                className="button primary"
                disabled={busy}
                onClick={() => {
                  setAction("password");
                  setConfirmed(false);
                }}
              >
                Review password change
              </button>
              <button
                className="button outline"
                disabled={busy}
                onClick={() => {
                  setAction("logout-all");
                  setConfirmed(false);
                }}
              >
                Review all-session sign-out
              </button>
            </div>
          )}
        </section>
        <section className="restricted-card">
          <div className="restricted-section-title">
            <ArrowDownToLine size={23} />
            <h2>Private account export</h2>
          </div>
          <p>
            Download a local JSON file containing only the account and session
            metadata authorized for you. Keep it secure; no clinical records are
            included.
          </p>
          <button
            className="button outline"
            disabled={busy}
            onClick={exportAccount}
          >
            Download my account data
          </button>
        </section>
      </div>
      <aside className="restricted-scope">
        <ShieldCheck size={24} />
        <div>
          <strong>Restricted production scope</strong>
          <p>
            Public signup, clinical services, clinical AI and payment workflows
            are unavailable. No healthcare, emergency or clinical advice is
            provided.
          </p>
        </div>
      </aside>
    </div>
  );
}
