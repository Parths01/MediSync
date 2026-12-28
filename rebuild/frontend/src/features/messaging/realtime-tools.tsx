import React, { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import "./realtime-tools.css";

type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Kind = "appointment" | "support";
type Ack = { ok: boolean; code?: "DENIED" | "INVALID" | "RATE_LIMITED" };
type Update = {
  kind: Kind;
  threadId: number;
  latestMessageId: number | null;
  otherReadThrough: number | null;
};
type Typing = { kind: Kind; threadId: number; typing: boolean };
type Presence = { kind: Kind; threadId: number; otherOnline: boolean };
type ServerEvents = {
  "thread:update": (value: Update) => void;
  "thread:typing": (value: Typing) => void;
  "thread:presence": (value: Presence) => void;
};
type ClientEvents = {
  watch: (
    value: { kind: Kind; threadId: number },
    ack: (value: Ack) => void,
  ) => void;
  typing: (value: { typing: boolean }, ack: (value: Ack) => void) => void;
  read: (value: { messageId: number }, ack: (value: Ack) => void) => void;
};
type ThreadSocket = Socket<ServerEvents, ClientEvents>;
type Status =
  | "checking"
  | "connecting"
  | "live"
  | "reconnecting"
  | "disabled"
  | "unavailable";
const safeId = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const labels: Record<Status, string> = {
  checking: "Checking live update availability…",
  connecting: "Connecting to live updates…",
  live: "Live updates connected",
  reconnecting: "Live updates reconnecting…",
  disabled: "Live updates disabled; use Refresh.",
  unavailable: "Live updates unavailable; use Refresh.",
};
export function RealtimeThreadTools({
  api,
  enabled,
  kind,
  threadId,
  lastMessageId,
  lastOwnMessageId,
  onUpdate,
  typingSignal,
}: {
  api: Api;
  enabled: boolean;
  kind: Kind;
  threadId: number;
  lastMessageId: number | null;
  lastOwnMessageId: number | null;
  onUpdate: () => void | Promise<void>;
  typingSignal: number;
}) {
  const [status, setStatus] = useState<Status>("checking");
  const [otherTyping, setOtherTyping] = useState(false);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [readThrough, setReadThrough] = useState<number | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const latest = useRef(lastMessageId);
  const update = useRef(onUpdate);
  const sendReadRef = useRef<() => void>(() => {});
  const sendTypingRef = useRef<(signal: number) => void>(() => {});
  latest.current = lastMessageId;
  update.current = onUpdate;
  useEffect(() => {
    if (!enabled || !safeId(threadId)) return;
    let disposed = false;
    let watched = false;
    let socket: ThreadSocket | null = null;
    let lastSentRead: number | null = null;
    let readPending: number | null = null;
    let sentTypingAt = 0,
      ownTyping = false;
    let remoteTimer: ReturnType<typeof setTimeout> | null = null;
    let typingEnd: ReturnType<typeof setTimeout> | null = null;
    let typingRetry: ReturnType<typeof setTimeout> | null = null;
    let readRetry: ReturnType<typeof setTimeout> | null = null;
    let watchRetry: ReturnType<typeof setTimeout> | null = null;
    let updateTimer: ReturnType<typeof setTimeout> | null = null;
    let quietTimer: ReturnType<typeof setTimeout> | null = null;
    const stopTyping = () => {
      if (remoteTimer) clearTimeout(remoteTimer);
      remoteTimer = null;
      if (!disposed) setOtherTyping(false);
    };
    const clearTimers = () => {
      for (const t of [
        remoteTimer,
        typingEnd,
        typingRetry,
        readRetry,
        watchRetry,
        updateTimer,
        quietTimer,
      ])
        if (t) clearTimeout(t);
      remoteTimer =
        typingEnd =
        typingRetry =
        readRetry =
        watchRetry =
        updateTimer =
        quietTimer =
          null;
    };
    const refresh = () => {
      if (disposed) return;
      if (updateTimer) clearTimeout(updateTimer);
      updateTimer = setTimeout(() => {
        updateTimer = null;
        if (!disposed) void Promise.resolve(update.current()).catch(() => {});
      }, 70);
    };
    const hardUnavailable = (refreshRest = false) => {
      if (disposed) return;
      watched = false;
      ownTyping = false;
      lastSentRead = null;
      readPending = null;
      stopTyping();
      clearTimers();
      setReadThrough(null);
      setPresence(null);
      setStatus("unavailable");
      if (socket?.connected || socket?.active) socket.disconnect();
      if (refreshRest) refresh();
    };
    const sendRead = (attempt = 0) => {
      const id = latest.current;
      if (
        disposed ||
        !socket?.connected ||
        !watched ||
        document.visibilityState !== "visible" ||
        !safeId(id) ||
        (lastSentRead !== null && id <= lastSentRead) ||
        readPending !== null
      )
        return;
      readPending = id;
      socket.timeout(4000).emit("read", { messageId: id }, (error, ack) => {
        if (disposed) return;
        readPending = null;
        if (!error && ack?.ok === true) {
          lastSentRead =
            lastSentRead === null ? id : Math.max(lastSentRead, id);
          if (latest.current !== id) sendRead();
        } else if (ack?.code === "DENIED") {
          hardUnavailable(true);
        } else if (
          (error || ack?.code === "RATE_LIMITED") &&
          attempt < 2 &&
          watched
        ) {
          if (readRetry) clearTimeout(readRetry);
          readRetry = setTimeout(
            () => sendRead(attempt + 1),
            430 + 150 * attempt,
          );
        }
      });
    };
    function emitTyping(typing: boolean, attempt = 0) {
      if (disposed || !socket?.connected || !watched) return;
      socket.timeout(3500).emit("typing", { typing }, (_error, ack) => {
        if (disposed) return;
        if (ack?.code === "DENIED") hardUnavailable(true);
        else if (
          ack?.code === "RATE_LIMITED" &&
          attempt === 0 &&
          watched &&
          ownTyping === typing
        ) {
          if (typingRetry) clearTimeout(typingRetry);
          typingRetry = setTimeout(() => {
            if (ownTyping === typing) emitTyping(typing, 1);
          }, 450);
        }
      });
    }
    const typeSignal = (signal: number) => {
      if (typingEnd) {
        clearTimeout(typingEnd);
        typingEnd = null;
      }
      const isCurrent =
        safeId(signal) &&
        Date.now() - signal >= 0 &&
        Date.now() - signal < 2500 &&
        document.visibilityState === "visible";
      if (!isCurrent) {
        if (typingRetry) {
          clearTimeout(typingRetry);
          typingRetry = null;
        }
        if (ownTyping) {
          ownTyping = false;
          emitTyping(false);
        }
        return;
      }
      if (!socket?.connected || !watched) return;
      const now = Date.now();
      if (!ownTyping || now - sentTypingAt >= 1200) {
        ownTyping = true;
        sentTypingAt = now;
        emitTyping(true);
      }
      typingEnd = setTimeout(() => {
        typingEnd = null;
        if (ownTyping) {
          ownTyping = false;
          emitTyping(false);
        }
      }, 2300);
    };
    sendReadRef.current = () => sendRead();
    sendTypingRef.current = typeSignal;
    function visibility() {
      if (document.visibilityState === "visible") sendRead();
      else {
        typeSignal(0);
        stopTyping();
      }
    }
    function pageHide() {
      hardUnavailable();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pageHide);
    setStatus("checking");
    setOtherTyping(false);
    setPresence(null);
    setReadThrough(null);
    void (async () => {
      try {
        const result = await api<{ enabled: boolean }>("/demo-realtime/status");
        if (disposed) return;
        if (!result.enabled) {
          setStatus("disabled");
          return;
        }
        const { io } = await import("socket.io-client");
        if (disposed) return;
        socket = io(window.location.origin, {
          path: "/api/v1/demo-realtime/socket.io",
          transports: ["websocket"],
          withCredentials: true,
          forceNew: true,
          autoConnect: false,
          reconnection: true,
          reconnectionAttempts: 3,
          reconnectionDelay: 700,
          reconnectionDelayMax: 2200,
          timeout: 5000,
        });
        const client = socket;
        const watch = (attempt = 0) => {
          if (disposed || !client.connected) return;
          client
            .timeout(5000)
            .emit("watch", { kind, threadId }, (error, ack) => {
              if (disposed || !client.connected) return;
              if (!error && ack?.ok === true) {
                watched = true;
                setStatus("live");
                sendRead();
              } else if (ack?.code === "RATE_LIMITED" && attempt < 3) {
                if (watchRetry) clearTimeout(watchRetry);
                watchRetry = setTimeout(
                  () => watch(attempt + 1),
                  500 + attempt * 200,
                );
              } else {
                hardUnavailable(ack?.code === "DENIED");
              }
            });
        };
        setStatus("connecting");
        client.on("connect", () => {
          if (disposed) return;
          watched = false;
          lastSentRead = null;
          readPending = null;
          ownTyping = false;
          setPresence(null);
          setStatus("connecting");
          watch();
        });
        client.on("thread:update", (data) => {
          if (disposed || data.kind !== kind || data.threadId !== threadId)
            return;
          if (data.latestMessageId !== null && !safeId(data.latestMessageId))
            return;
          if (data.otherReadThrough !== null && !safeId(data.otherReadThrough))
            return;
          setReadThrough(data.otherReadThrough);
          // Socket metadata is an invalidation only. Read/display only authorized REST results.
          if (data.latestMessageId !== latest.current) refresh();
        });
        client.on("thread:typing", (data) => {
          if (
            disposed ||
            data.kind !== kind ||
            data.threadId !== threadId ||
            typeof data.typing !== "boolean"
          )
            return;
          stopTyping();
          if (data.typing && document.visibilityState === "visible") {
            setOtherTyping(true);
            remoteTimer = setTimeout(stopTyping, 3000);
          }
        });
        client.on("thread:presence", (data) => {
          if (
            disposed ||
            !data ||
            data.kind !== kind ||
            data.threadId !== threadId ||
            typeof data.otherOnline !== "boolean"
          )
            return;
          setPresence({ kind, threadId, otherOnline: data.otherOnline });
        });
        client.on("disconnect", (reason) => {
          if (disposed) return;
          watched = false;
          ownTyping = false;
          readPending = null;
          lastSentRead = null;
          stopTyping();
          if (typingEnd) {
            clearTimeout(typingEnd);
            typingEnd = null;
          }
          setReadThrough(null);
          setPresence(null);
          if (reason === "io server disconnect") hardUnavailable(true);
          else if (client.active) setStatus("reconnecting");
          else setStatus("unavailable");
        });
        client.on("connect_error", () => {
          if (disposed) return;
          if (client.active) setStatus("reconnecting");
          else hardUnavailable(false);
        });
        client.io.on("reconnect_failed", () => hardUnavailable(false));
        // Explicit fallback if initial status/connection never becomes live.
        quietTimer = setTimeout(() => {
          if (!watched) hardUnavailable(false);
        }, 18000);
        client.connect();
      } catch {
        if (!disposed) hardUnavailable(false);
      }
    })();
    return () => {
      disposed = true;
      sendReadRef.current = () => {};
      sendTypingRef.current = () => {};
      clearTimers();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pageHide);
      socket?.io.removeAllListeners();
      socket?.removeAllListeners();
      socket?.disconnect();
    };
  }, [api, enabled, kind, threadId, retryKey]);
  useEffect(() => {
    if (enabled && status === "live") sendReadRef.current();
  }, [enabled, lastMessageId, status]);
  useEffect(() => {
    if (enabled && status === "live") sendTypingRef.current(typingSignal);
  }, [enabled, typingSignal, status]);
  if (!enabled || !safeId(threadId)) return null;
  const ownRead =
    status === "live" &&
    safeId(lastOwnMessageId) &&
    safeId(readThrough) &&
    readThrough >= lastOwnMessageId;
  return (
    <div
      className="realtime-tools"
      role="group"
      aria-label="Live thread updates"
    >
      <div className="realtime-heading">
        <span className="realtime-status" role="status">
          {labels[status]}
        </span>
        {(status === "unavailable" || status === "disabled") && (
          <button
            type="button"
            className="button outline"
            onClick={() => setRetryKey((x) => x + 1)}
          >
            Retry live updates
          </button>
        )}
      </div>
      {status === "live" &&
        presence?.kind === kind &&
        presence.threadId === threadId && (
          <small role="status" className="realtime-presence">
            {presence.otherOnline
              ? "Other participant is online in this thread."
              : "Other participant is not currently connected to this thread."}
          </small>
        )}
      {status === "live" && otherTyping && (
        <small className="realtime-typing" role="status">
          Other participant is typing…
        </small>
      )}
      {ownRead && (
        <small className="realtime-read" role="status">
          Other participant read your latest sent message.
        </small>
      )}
      <small>
        Messages are saved and loaded through private REST requests. Live
        updates send only generic thread presence, activity and read metadata;
        use Refresh whenever needed.
      </small>
    </div>
  );
}
