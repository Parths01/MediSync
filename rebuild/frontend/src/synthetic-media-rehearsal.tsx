import { useEffect, useRef, useState } from "react";
import "./synthetic-media-rehearsal.css";
type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
type Signal =
  | { kind: "offer" | "answer"; sdp: string }
  | { kind: "ice"; candidate: string; sdpMid: "0"; sdpMLineIndex: 0 };
type Room = {
  rehearsalId: string;
  state: "WAITING" | "READY";
  side: "initiator" | "responder";
  expiresAt: string;
};
type Poll = Room & { signals: Signal[] };
type Phase =
  | "idle"
  | "joining"
  | "waiting"
  | "connecting"
  | "connected"
  | "ended"
  | "unavailable";
type Session = {
  room: Room;
  closed: boolean;
  pc: RTCPeerConnection | null;
  local: MediaStream | null;
  remote: MediaStream | null;
  drawTimer: ReturnType<typeof setInterval> | null;
  pollTimer: ReturnType<typeof setTimeout> | null;
  expiryTimer: ReturnType<typeof setTimeout> | null;
  watchdogTimer: ReturnType<typeof setTimeout> | null;
  watchdogDeadline: number | null;
  localDescriptionSent: boolean;
  remoteDescriptionSet: boolean;
  localIce: Signal[];
  remoteIce: Signal[];
  sendChain: Promise<void>;
  offerStarted: boolean;
};
const base = "/demo-webrtc";
const supported = () =>
  typeof RTCPeerConnection === "function" &&
  typeof HTMLCanvasElement !== "undefined" &&
  typeof HTMLCanvasElement.prototype.captureStream === "function";
const safeHost = (candidate: string) => {
  const parts = candidate.trim().split(/\s+/);
  const address = parts[4] || "";
  return (
    /^candidate:/i.test(candidate) &&
    parts[6] === "typ" &&
    parts[7] === "host" &&
    (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.local$/i.test(
      address,
    ) ||
      address === "127.0.0.1" ||
      address === "::1")
  );
};
function generatedVideo() {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 270;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  let tick = 0;
  const draw = () => {
    tick++;
    ctx.fillStyle = "#103e46";
    ctx.fillRect(0, 0, 480, 270);
    ctx.fillStyle = "#e9f8f2";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("MediSync training pattern", 24, 36);
    ctx.font = "14px sans-serif";
    ctx.fillText("Generated video only · no camera or audio", 24, 60);
    ctx.fillStyle = "#276b73";
    ctx.fillRect(24, 91, 432, 130);
    ctx.fillStyle = tick % 2 === 0 ? "#ffca70" : "#93dada";
    ctx.fillRect(28 + ((tick * 17) % 365), 104, 56, 102);
    ctx.fillStyle = "#f5faf9";
    ctx.font = "16px monospace";
    ctx.fillText("Synthetic frame " + tick, 24, 248);
  };
  draw();
  const stream = canvas.captureStream(8);
  const track = stream.getVideoTracks()[0];
  if (!track || stream.getAudioTracks().length) {
    stream.getTracks().forEach((t) => t.stop());
    throw Error("Generated video unavailable");
  }
  const timer = setInterval(draw, 125);
  return { stream, timer };
}
function destroy(session: Session) {
  if (session.closed) return;
  session.closed = true;
  if (session.pollTimer) clearTimeout(session.pollTimer);
  if (session.expiryTimer) clearTimeout(session.expiryTimer);
  if (session.watchdogTimer) clearTimeout(session.watchdogTimer);
  session.watchdogDeadline = null;
  if (session.drawTimer) clearInterval(session.drawTimer);
  session.pc?.close();
  session.local?.getTracks().forEach((t) => t.stop());
  session.remote?.getTracks().forEach((t) => t.stop());
  session.localIce = [];
  session.remoteIce = [];
  session.pc = null;
  session.local = null;
  session.remote = null;
}
export function SyntheticMediaRehearsal({
  api,
  appointmentId,
}: {
  api: Api;
  appointmentId: number | string;
}) {
  const endpoint = base + "/" + encodeURIComponent(String(appointmentId));
  const [available, setAvailable] = useState<boolean | null>(null),
    [phase, setPhase] = useState<Phase>("idle"),
    [confirmed, setConfirmed] = useState(false),
    [paused, setPaused] = useState(false),
    [notice, setNotice] = useState(""),
    [leaving, setLeaving] = useState(false);
  const current = useRef<Session | null>(null),
    [statusVersion, refreshStatus] = useState(0),
    gen = useRef(0),
    mounted = useRef(false),
    lastRoom = useRef<string | null>(null);
  const localVideo = useRef<HTMLVideoElement>(null),
    remoteVideo = useRef<HTMLVideoElement>(null);
  function clearVideos() {
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
  }
  function active(s: Session) {
    return mounted.current && current.current === s && !s.closed;
  }
  function leaveServer(s: Session) {
    return api(endpoint + "/leave", "POST", {
      rehearsalId: s.room.rehearsalId,
    }).catch(() => {});
  }
  function stop(s: Session, reason: string, notify = true) {
    if (current.current !== s) return;
    lastRoom.current = s.room.rehearsalId;
    current.current = null;
    destroy(s);
    clearVideos();
    if (mounted.current) {
      setPaused(false);
      setConfirmed(false);
      setPhase("ended");
      setNotice(reason);
      if (notify) {
        setLeaving(true);
        // A hung network request must not keep the local UI indefinitely locked.
        const generation = gen.current;
        let timer: ReturnType<typeof setTimeout>;
        const release = () => {
          if (mounted.current && gen.current === generation) setLeaving(false);
        };
        timer = setTimeout(release, 4000);
        void leaveServer(s).finally(() => {
          clearTimeout(timer);
          release();
        });
      }
    } else if (notify) void leaveServer(s);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      gen.current++;
      const s = current.current;
      if (s) {
        current.current = null;
        lastRoom.current = s.room.rehearsalId;
        destroy(s);
        void leaveServer(s);
      }
      clearVideos();
    };
  }, [endpoint, api]);
  useEffect(() => {
    let alive = true;
    setAvailable(null);
    api<{ enabled: boolean }>(base + "/status")
      .then((v) => {
        if (alive) setAvailable(v.enabled === true);
      })
      .catch(() => {
        if (alive) setAvailable(false);
      });
    return () => {
      alive = false;
    };
  }, [api, statusVersion]);
  useEffect(() => {
    const hide = () => {
      const s = current.current;
      if (s)
        stop(
          s,
          "The previous rehearsal ended. Both participants must consent again.",
        );
    };
    window.addEventListener("pagehide", hide);
    return () => window.removeEventListener("pagehide", hide);
  }, [api, endpoint]);
  function fail(
    s: Session,
    reason = "The synthetic peer connection ended or could not be established. Both participants must consent again.",
  ) {
    if (active(s)) stop(s, reason);
  }
  function transmit(s: Session, signal: Signal) {
    if (!active(s)) return Promise.resolve();
    s.sendChain = s.sendChain.then(async () => {
      if (active(s)) {
        const result = await api<{ accepted: boolean }>(
          endpoint + "/signal",
          "POST",
          { rehearsalId: s.room.rehearsalId, signal },
        );
        if (!result.accepted) throw Error("Signal rejected");
      }
    });
    s.sendChain.catch(() => fail(s));
    return s.sendChain;
  }
  async function description(
    s: Session,
    kind: "offer" | "answer",
    desc: RTCSessionDescriptionInit,
  ) {
    if (!active(s) || !s.pc || !desc.sdp)
      throw Error("Description unavailable");
    await s.pc.setLocalDescription(desc);
    if (!active(s)) return;
    await transmit(s, { kind, sdp: desc.sdp });
    if (!active(s)) return;
    s.localDescriptionSent = true;
    const waiting = s.localIce.splice(0);
    for (const ice of waiting) {
      if (!active(s)) return;
      await transmit(s, ice);
    }
  }
  function attachVideo(video: HTMLVideoElement | null, stream: MediaStream) {
    if (!video) return;
    video.srcObject = stream;
    void video.play().catch(() => {
      /* native muted autoplay may wait for frames */
    });
  }
  function updateConnection(s: Session) {
    if (!active(s) || !s.pc) return;
    if (
      s.pc.connectionState === "connected" &&
      s.remote?.getVideoTracks().some((t) => t.readyState === "live")
    ) {
      setPhase("connected");
      setNotice(
        "Both consented participants are connected through local generated video only.",
      );
    } else if (
      s.pc.connectionState === "failed" ||
      s.pc.connectionState === "closed" ||
      s.pc.connectionState === "disconnected"
    )
      fail(s);
  }
  function preferVideoCodec(transceiver: RTCRtpTransceiver) {
    // Prefer one ordinary video codec when supported; never add audio/data.
    const vp8 =
      RTCRtpSender.getCapabilities?.("video")?.codecs.filter(
        (codec) => codec.mimeType.toLowerCase() === "video/vp8",
      ) || [];
    if (vp8.length && typeof transceiver.setCodecPreferences === "function")
      transceiver.setCodecPreferences(vp8);
  }
  function createPeer(s: Session) {
    if (s.pc || !active(s)) return;
    const own = generatedVideo();
    s.local = own.stream;
    s.drawTimer = own.timer;
    const pc = new RTCPeerConnection({ iceServers: [] });
    s.pc = pc;
    // Only the offerer creates the video media section. The responder must
    // attach its generated track to the exact offered video transceiver.
    if (s.room.side === "initiator") {
      const transceiver = pc.addTransceiver(own.stream.getVideoTracks()[0], {
        direction: "sendrecv",
        streams: [own.stream],
      });
      preferVideoCodec(transceiver);
    }

    attachVideo(localVideo.current, own.stream);
    pc.onconnectionstatechange = () => updateConnection(s);
    pc.onicecandidate = (event) => {
      const ice = event.candidate;
      if (
        !ice ||
        !active(s) ||
        !safeHost(ice.candidate) ||
        ice.sdpMid !== "0" ||
        ice.sdpMLineIndex !== 0
      )
        return;
      const signal: Signal = {
        kind: "ice",
        candidate: ice.candidate,
        sdpMid: "0",
        sdpMLineIndex: 0,
      };
      if (!s.localDescriptionSent) {
        if (s.localIce.length < 32) s.localIce.push(signal);
        else fail(s);
      } else void transmit(s, signal);
    };
    pc.ontrack = (event) => {
      if (!active(s)) return;
      if (event.track.kind !== "video" || s.remote) {
        event.track.stop();
        fail(s);
        return;
      }
      const stream = new MediaStream([event.track]);
      s.remote = stream;
      event.track.onended = () => fail(s);
      attachVideo(remoteVideo.current, stream);
      updateConnection(s);
    };
    pc.ondatachannel = () => fail(s);
    setPhase("connecting");
    setNotice(
      "Both participants consented. Establishing the local video rehearsal…",
    );
  }
  async function remoteSignal(s: Session, signal: Signal) {
    if (!active(s) || !s.pc) return;
    if (signal.kind === "ice") {
      if (
        !safeHost(signal.candidate) ||
        signal.sdpMid !== "0" ||
        signal.sdpMLineIndex !== 0
      )
        throw Error("Unsupported candidate");
      if (!s.remoteDescriptionSet) {
        if (s.remoteIce.length >= 32) throw Error("Candidate limit");
        s.remoteIce.push(signal);
        return;
      }
      await s.pc.addIceCandidate({
        candidate: signal.candidate,
        sdpMid: signal.sdpMid,
        sdpMLineIndex: signal.sdpMLineIndex,
      });
      return;
    }
    const expected = s.room.side === "initiator" ? "answer" : "offer";
    if (signal.kind !== expected || s.remoteDescriptionSet)
      throw Error("Unexpected description");
    await s.pc.setRemoteDescription({ type: signal.kind, sdp: signal.sdp });
    if (!active(s)) return;
    if (signal.kind === "offer") {
      const offered = s.pc.getTransceivers();
      const transceiver = offered[0],
        track = s.local?.getVideoTracks()[0];
      if (
        offered.length !== 1 ||
        !transceiver ||
        transceiver.receiver.track.kind !== "video" ||
        !track ||
        transceiver.sender.track
      )
        throw Error("Expected one offered video section");
      await transceiver.sender.replaceTrack(track);
      if (!active(s)) return;
      // Keep the track in the offered MID instead of adding a second media section.
      if (s.local && typeof transceiver.sender.setStreams === "function")
        transceiver.sender.setStreams(s.local);
      transceiver.direction = "sendrecv";
      preferVideoCodec(transceiver);
    }
    s.remoteDescriptionSet = true;
    const pending = s.remoteIce.splice(0);
    for (const ice of pending) {
      if (ice.kind === "ice" && active(s))
        await s.pc.addIceCandidate({
          candidate: ice.candidate,
          sdpMid: ice.sdpMid,
          sdpMLineIndex: ice.sdpMLineIndex,
        });
    }
    if (signal.kind === "offer" && active(s))
      await description(s, "answer", await s.pc.createAnswer());
  }
  function renewReadyWatchdog(s: Session) {
    if (!active(s)) return;
    if (s.watchdogTimer) clearTimeout(s.watchdogTimer);
    s.watchdogDeadline = Date.now() + 6000;
    s.watchdogTimer = setTimeout(() => {
      if (active(s))
        stop(
          s,
          "Consent could not be reconfirmed. Local generated video stopped; both participants must consent again.",
        );
    }, 6000);
  }
  async function tick(s: Session) {
    if (!active(s)) return;
    if (Date.parse(s.room.expiresAt) <= Date.now()) {
      stop(
        s,
        "The training consent expired. Both participants must consent again.",
      );
      return;
    }
    try {
      const next = await api<Poll>(endpoint + "/poll", "POST", {
        rehearsalId: s.room.rehearsalId,
      });
      if (!active(s)) return;
      // A late completion must not revive an expired consent lease, even if
      // the independent timer has been throttled by the browser.
      if (s.watchdogDeadline !== null && Date.now() >= s.watchdogDeadline) {
        stop(
          s,
          "Consent could not be reconfirmed. Local generated video stopped; both participants must consent again.",
        );
        return;
      }
      if (
        next.rehearsalId !== s.room.rehearsalId ||
        next.side !== s.room.side ||
        Date.parse(next.expiresAt) <= Date.now()
      )
        throw Error("Stale rehearsal");
      if (next.state === "READY") {
        // Renew only on the server's successful current room, dual-consent READY response.
        renewReadyWatchdog(s);
        createPeer(s);
        if (s.room.side === "initiator" && !s.offerStarted && s.pc) {
          s.offerStarted = true;
          await description(s, "offer", await s.pc.createOffer());
        }
        for (const signal of next.signals) {
          if (!active(s)) return;
          await remoteSignal(s, signal);
        }
      } else if (s.pc || next.signals.length) throw Error("Consent changed");
      if (active(s)) s.pollTimer = setTimeout(() => void tick(s), 1000);
    } catch {
      if (active(s))
        stop(
          s,
          "The rehearsal ended, access changed, or a signaling request failed. Both participants must consent again.",
        );
    }
  }
  async function join() {
    if (!confirmed || !available || !supported() || current.current || leaving)
      return;
    const n = ++gen.current;
    setPhase("joining");
    setNotice("");
    setConfirmed(false);
    try {
      const room = await api<Room>(endpoint + "/join", "POST", {
        confirmedTraining: true,
      });
      if (!mounted.current || gen.current !== n) {
        void api(endpoint + "/leave", "POST", {
          rehearsalId: room.rehearsalId,
        }).catch(() => {});
        return;
      }
      if (room.rehearsalId === lastRoom.current) {
        void api(endpoint + "/leave", "POST", {
          rehearsalId: room.rehearsalId,
        }).catch(() => {});
        throw Error("Previous generation");
      }
      const s: Session = {
        room,
        closed: false,
        pc: null,
        local: null,
        remote: null,
        drawTimer: null,
        pollTimer: null,
        expiryTimer: null,
        watchdogTimer: null,
        watchdogDeadline: null,
        localDescriptionSent: false,
        remoteDescriptionSet: false,
        localIce: [],
        remoteIce: [],
        sendChain: Promise.resolve(),
        offerStarted: false,
      };
      current.current = s;
      setPhase("waiting");
      setPaused(false);
      setNotice("Waiting for the other authorized participant to consent.");
      const ttl = Date.parse(room.expiresAt) - Date.now();
      if (!Number.isFinite(ttl) || ttl <= 0) {
        stop(s, "Training consent expired.");
        return;
      }
      s.expiryTimer = setTimeout(
        () =>
          stop(
            s,
            "The training consent expired. Both participants must consent again.",
          ),
        Math.min(ttl, 5 * 60000),
      );
      void tick(s);
    } catch {
      if (mounted.current && gen.current === n) {
        setPhase("ended");
        setNotice(
          "Unable to join this private training rehearsal. Review your authorized appointment and try fresh consent.",
        );
      }
    }
  }
  function toggle() {
    const s = current.current;
    if (!s || !active(s) || !s.local) return;
    const track = s.local.getVideoTracks()[0];
    track.enabled = paused;
    setPaused(!paused);
  }
  const joined =
    phase === "waiting" || phase === "connecting" || phase === "connected";
  return (
    <section className="panel smr-panel" aria-labelledby="smr-heading">
      <div>
        <span className="kicker">Local synthetic technology exercise</span>
        <h2 id="smr-heading">Generated video rehearsal</h2>
      </div>
      <p>
        Demonstrates two consenting demo participants using generated video
        only. No camera, microphone, audio track, recording, medical
        consultation, remote care, or internet relay. Peer connectivity is
        limited to compatible local browser networking; it may be unavailable.
        The standard interface stops generated video when consent checks fail;
        it cannot attest or forcibly stop a modified peer client.
      </p>
      {available === null ? (
        <p role="status">Checking rehearsal availability…</p>
      ) : !available || !supported() ? (
        <>
          <p role="status">
            Generated video rehearsal unavailable in this environment.
          </p>
          <button
            type="button"
            className="button outline"
            onClick={() => refreshStatus((x) => x + 1)}
          >
            Recheck rehearsal availability
          </button>
        </>
      ) : (
        <>
          <p role="status" className="smr-status">
            {phase === "connected"
              ? "Local video peer connected"
              : phase === "connecting"
                ? "Connecting local generated video"
                : phase === "waiting"
                  ? "Waiting for the other participant"
                  : phase === "joining"
                    ? "Requesting your consented rehearsal"
                    : phase === "ended"
                      ? "Rehearsal ended"
                      : "Not joined"}
          </p>
          {notice && <p>{notice}</p>}
          {!joined && phase !== "joining" ? (
            <div className="smr-consent">
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={leaving}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I consent only to exchange generated fictional video with the
                authorized demo participant.
              </label>
              <button
                type="button"
                className="button primary"
                disabled={!confirmed || leaving}
                onClick={() => void join()}
              >
                Join generated video rehearsal
              </button>
            </div>
          ) : null}
          <div className="smr-videos" hidden={!joined}>
            <div>
              <h3>Local generated pattern</h3>
              <video
                data-testid="rehearsal-local-video"
                ref={localVideo}
                aria-label="Local generated video"
                autoPlay
                playsInline
                muted
              />
            </div>
            <div>
              <h3>Other participant’s generated pattern</h3>
              <video
                data-testid="rehearsal-remote-video"
                ref={remoteVideo}
                aria-label="Remote generated video"
                autoPlay
                playsInline
                muted
              />
            </div>
          </div>
          {joined && (
            <div className="smr-actions">
              <button
                type="button"
                className="button outline"
                disabled={phase === "waiting"}
                onClick={toggle}
              >
                {paused ? "Resume generated video" : "Pause generated video"}
              </button>
              <button
                type="button"
                className="button danger"
                onClick={() => {
                  const s = current.current;
                  if (s)
                    stop(
                      s,
                      "You left the rehearsal. Both participants must consent again.",
                    );
                }}
              >
                Leave generated video rehearsal
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
