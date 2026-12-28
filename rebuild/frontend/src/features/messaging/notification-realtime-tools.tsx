import { useLocale, dateLocale } from "../../i18n/locale-tools";
import { roleInboxText } from "../../i18n/role-inbox-locale";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import "./notification-realtime-tools.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Preference = { enabled: boolean; available: boolean };
type Update = { unreadCount: number; latestNotificationId: number | null };
type Ack = { ok: boolean; code?: "DENIED" | "INVALID" | "RATE_LIMITED" };
type Events = { "notifications:update": (metadata: Update) => void };
type Client = {
  "notifications:watch": (
    data: Record<string, never>,
    ack: (value: Ack) => void,
  ) => void;
  "notifications:unwatch": (
    data: Record<string, never>,
    ack: (value: Ack) => void,
  ) => void;
};
type Status =
  | "checking"
  | "disabled"
  | "connecting"
  | "live"
  | "reconnecting"
  | "unavailable";
const labels: Record<Status, string> = {
  checking: "Checking live inbox preference…",
  disabled: "Live inbox updates are off.",
  connecting: "Connecting private live inbox updates…",
  live: "Live notification metadata connected",
  reconnecting: "Live inbox reconnecting…",
  unavailable: "Live inbox unavailable; use Refresh.",
};
const path = "/demo-realtime/notification-preference";
export function NotificationRealtimeTools({
  api,
  enabled,
  onChanged,
}: {
  api: Api;
  enabled: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { language, t: baseT } = useLocale();
  const t = (key: string) => roleInboxText(language, key, baseT);
  const [pref, setPref] = useState<Preference | null>(null),
    [status, setStatus] = useState<Status>("checking"),
    [metadata, setMetadata] = useState<Update | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [retry, setRetry] = useState(0);
  const update = useRef(onChanged),
    sequence = useRef(0);
  update.current = onChanged;
  const load = useCallback(async () => {
    if (!enabled) return;
    const n = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const v = await api<Preference>(path);
      if (n === sequence.current) {
        setPref(v);
        if (!v.enabled) setStatus("disabled");
        else if (!v.available) setStatus("unavailable");
      }
    } catch {
      if (n === sequence.current) {
        setPref(null);
        setStatus("unavailable");
        setError("Unable to load private live inbox preference.");
      }
    } finally {
      if (n === sequence.current) setLoading(false);
    }
  }, [api, enabled]);
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
    };
  }, [load]);
  async function change(value: boolean) {
    setBusy(true);
    setError("");
    setSuccess("");
    if (!value) {
      setPref((p) => (p ? { ...p, enabled: false } : p));
      setMetadata(null);
      setStatus("disabled");
    }
    try {
      const next = await api<Preference>(path, "PATCH", { enabled: value });
      setPref(next);
      setSuccess(
        value
          ? "Private live inbox updates opted in."
          : "Private live inbox updates opted out.",
      );
      if (!value) void Promise.resolve(update.current()).catch(() => {});
    } catch {
      setError(
        "Unable to save live inbox preference. Refresh before retrying.",
      );
      await load();
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setMetadata(null);
    if (!enabled || !pref?.enabled || !pref.available) {
      if (pref && !pref.enabled) setStatus("disabled");
      else if (pref && !pref.available) setStatus("unavailable");
      return;
    }
    let disposed = false,
      socket: Socket<Events, Client> | null = null,
      watched = false,
      refreshTimer: ReturnType<typeof setTimeout> | null = null,
      retryTimer: ReturnType<typeof setTimeout> | null = null;
    setStatus("connecting");
    const refresh = () => {
      if (disposed) return;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (!disposed) void Promise.resolve(update.current()).catch(() => {});
      }, 100);
    };
    const stop = (reload = false) => {
      if (disposed) return;
      watched = false;
      setMetadata(null);
      setStatus("unavailable");
      socket?.disconnect();
      if (reload) refresh();
    };
    async function connect() {
      try {
        const { io } = await import("socket.io-client");
        if (disposed) return;
        socket = io(window.location.origin, {
          path: "/api/v1/demo-realtime/socket.io",
          transports: ["websocket"],
          withCredentials: true,
          forceNew: true,
          reconnection: true,
          reconnectionAttempts: 3,
          reconnectionDelay: 750,
          reconnectionDelayMax: 2500,
          timeout: 5000,
          autoConnect: false,
        });
        const watch = (attempt = 0) => {
          if (disposed || !socket?.connected) return;
          socket.timeout(4000).emit("notifications:watch", {}, (error, ack) => {
            if (disposed) return;
            if (!error && ack?.ok === true) {
              watched = true;
              setStatus("live");
              refresh();
            } else if ((error || ack?.code === "RATE_LIMITED") && attempt < 1) {
              retryTimer = setTimeout(() => watch(attempt + 1), 750);
            } else stop(true);
          });
        };
        socket.on("connect", () => {
          watched = false;
          watch();
        });
        socket.on("notifications:update", (value) => {
          if (
            disposed ||
            !Number.isSafeInteger(value?.unreadCount) ||
            value.unreadCount < 0 ||
            !(
              value.latestNotificationId === null ||
              (Number.isSafeInteger(value.latestNotificationId) &&
                value.latestNotificationId > 0)
            )
          )
            return;
          setMetadata(value);
          refresh();
        });
        socket.on("disconnect", (reason) => {
          if (disposed) return;
          watched = false;
          setMetadata(null);
          if (reason === "io server disconnect") {
            stop(true);
            void load();
          } else if (socket?.active) setStatus("reconnecting");
          else setStatus("unavailable");
        });
        socket.on("connect_error", () => {
          if (!disposed)
            setStatus(socket?.active ? "reconnecting" : "unavailable");
        });
        socket.io.on("reconnect_failed", () => {
          if (!disposed) stop(true);
        });
        socket.connect();
      } catch {
        stop();
      }
    }
    void connect();
    const hide = () => {
      if (socket?.connected && watched)
        socket.emit("notifications:unwatch", {}, () => {});
      socket?.disconnect();
    };
    window.addEventListener("pagehide", hide);
    return () => {
      disposed = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (socket?.connected && watched)
        socket.emit("notifications:unwatch", {}, () => {});
      socket?.disconnect();
      window.removeEventListener("pagehide", hide);
    };
  }, [pref?.enabled, pref?.available, enabled, retry, load]);
  if (!enabled) return null;
  return (
    <section
      className="panel nr-panel"
      aria-labelledby="nr-title"
      aria-busy={loading || busy}
      style={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      <div className="nr-heading">
        <div>
          <span className="kicker">{t("Private metadata only")}</span>
          <h2 id="nr-title">{t("Optional live inbox updates")}</h2>
        </div>
        <button
          className="button outline"
          disabled={busy || loading}
          onClick={() => {
            void load();
            void Promise.resolve(update.current()).catch(() => {});
          }}
        >
          {t("Refresh live inbox preference")}
        </button>
      </div>
      <p>
        {t(
          "Opt in to receive only your own unread count and latest notification reference through the authenticated local socket. Message content remains in the authorized REST inbox; no external notifications, background push or cross-account information.",
        )}
      </p>
      <p role="status">{t(labels[status])}</p>
      {metadata && status === "live" && (
        <p>
          {t("Live unread count:")}{" "}
          <strong>
            {language === "en"
              ? metadata.unreadCount
              : new Intl.NumberFormat(dateLocale(language)).format(
                  metadata.unreadCount,
                )}
          </strong>
        </p>
      )}
      {error && (
        <p className="nr-error" role="alert">
          {t(error)}
        </p>
      )}
      {success && (
        <p className="nr-success" role="status">
          {t(success)}
        </p>
      )}
      {pref && (
        <div className="nr-actions">
          {pref.enabled ? (
            <button
              className="button outline"
              disabled={busy || loading}
              onClick={() => void change(false)}
            >
              {t("Turn off live inbox updates")}
            </button>
          ) : (
            <button
              className="button primary"
              disabled={busy || loading || !pref.available}
              onClick={() => void change(true)}
            >
              {t("Turn on live inbox updates")}
            </button>
          )}
          {pref.enabled && pref.available && status === "unavailable" && (
            <button
              className="button outline"
              disabled={busy || loading}
              onClick={() => setRetry((n) => n + 1)}
            >
              {t("Retry live inbox connection")}
            </button>
          )}
        </div>
      )}
      {pref && !pref.available && (
        <p>
          {t(
            "Live delivery is unavailable in this environment. Refresh the ordinary inbox to see authorized notifications.",
          )}
        </p>
      )}
    </section>
  );
}
