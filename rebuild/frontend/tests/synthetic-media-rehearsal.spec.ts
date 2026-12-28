import {
  test,
  expect,
  type Page,
  type BrowserContext,
  type Route,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin };
const root = "/api/v1/demo-webrtc";
// Use Chromium's native loopback host ICE candidates in this isolated
// local browser test. No STUN/TURN or raw LAN candidate is enabled by this.
test.use({
  trace: "off",
  video: "off",
  screenshot: "off",
  launchOptions: {
    args: [
      "--allow-loopback-in-peer-connection",
      "--enable-features=WebRtcHideLocalIpsWithMdns",
    ],
  },
});
async function guardDevices(context: BrowserContext) {
  await context.addInitScript(() => {
    const w = window as Window & {
      __deviceCaptureAttempts: number;
      __actualPeers: RTCPeerConnection[];
      __candidateKinds: {
        host: number;
        mdns: number;
        loopback: number;
        other: number;
      };
    };
    w.__deviceCaptureAttempts = 0;
    w.__actualPeers = [];
    w.__candidateKinds = { host: 0, mdns: 0, loopback: 0, other: 0 };
    const NativePeer = window.RTCPeerConnection;
    // Observe actual native peer lifecycle. No mock transport or connection result.
    window.RTCPeerConnection = class ObservedPeer extends NativePeer {
      constructor(configuration?: RTCConfiguration) {
        super(configuration);
        w.__actualPeers.push(this);
        this.addEventListener("icecandidate", (event) => {
          const candidate = event.candidate?.candidate;
          if (!candidate) return;
          const fields = candidate.split(/\s+/),
            address = fields[4] || "";
          if (fields[6] === "typ" && fields[7] === "host")
            w.__candidateKinds.host++;
          if (/\.local$/i.test(address)) w.__candidateKinds.mdns++;
          else if (address === "127.0.0.1" || address === "::1")
            w.__candidateKinds.loopback++;
          else w.__candidateKinds.other++;
        });
      }
    };
    if (navigator.mediaDevices) {
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: () => {
          w.__deviceCaptureAttempts++;
          throw Error("Device access forbidden in synthetic rehearsal test");
        },
      });
      Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
        value: () => {
          w.__deviceCaptureAttempts++;
          throw Error("Display capture forbidden in synthetic rehearsal test");
        },
      });
    }
  });
}
async function login(page: Page, email: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic WebRTC fixture");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
const date = (d: number) =>
  new Date(Date.now() + 19800000 + d * 86400000).toISOString().slice(0, 10);
async function fixture(patient: Page, doctor: Page) {
  const r = await doctor.request.get(
    base + "/api/v1/provider-calendar?from=" + date(65) + "&to=" + date(75),
  );
  expect(r.ok()).toBeTruthy();
  const state = (await r.json()).data;
  let slot: number | null = null;
  for (let d = 65; d <= 75 && !slot; d++) {
    const day = date(d);
    if (state.leaveDates.includes(day)) continue;
    const start = Date.parse(day + "T11:17:00+05:30"),
      end = start + 20 * 60000;
    if (
      state.slots.some(
        (s: { enabled: boolean; startsAt: string; endsAt: string }) =>
          s.enabled &&
          Date.parse(s.startsAt) < end &&
          Date.parse(s.endsAt) > start,
      )
    )
      continue;
    const made = await doctor.request.post(base + "/api/v1/availability", {
      headers,
      data: {
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(end).toISOString(),
      },
    });
    expect(made.ok()).toBeTruthy();
    slot = Number((await made.json()).data.id);
  }
  expect(slot).toBeTruthy();
  const booked = await patient.request.post(base + "/api/v1/appointments", {
    headers,
    data: {
      slotId: String(slot),
      consultationType: "online",
      reason: "Fictional local generated video rehearsal fixture",
    },
  });
  expect(booked.ok()).toBeTruthy();
  const aid = Number((await booked.json()).data.id);
  const confirmed = await doctor.request.patch(
    base + "/api/v1/appointments/" + aid + "/status",
    { headers, data: { status: "CONFIRMED" } },
  );
  expect(confirmed.ok()).toBeTruthy();
  return aid;
}
const panel = (page: Page) =>
  page.getByRole("region", { name: "Generated video rehearsal", exact: true });
async function consent(page: Page, aid: number) {
  const area = panel(page),
    join = area.getByRole("button", {
      name: "Join generated video rehearsal",
      exact: true,
    });
  await expect(join).toBeDisabled();
  await area
    .getByRole("checkbox", {
      name: /I consent only to exchange generated fictional video/,
    })
    .check();
  const waiting = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === root + "/" + aid + "/join" &&
      r.request().method() === "POST",
  );
  await join.click();
  const response = await waiting;
  expect(response.ok()).toBeTruthy();
  expect(response.request().postDataJSON()).toEqual({
    confirmedTraining: true,
  });
  return (await response.json()).data;
}
async function connected(page: Page) {
  await expect(
    panel(page)
      .getByRole("status")
      .filter({ hasText: "Local video peer connected" }),
  ).toBeVisible({ timeout: 30000 });
  const properties = await page.waitForFunction(
    () => {
      const v = document.querySelector<HTMLVideoElement>(
        '[data-testid="rehearsal-remote-video"]',
      );
      const s = v?.srcObject;
      return (
        v &&
        s instanceof MediaStream &&
        s.active &&
        s.getVideoTracks().length === 1 &&
        s.getAudioTracks().length === 0 &&
        s.getVideoTracks()[0].readyState === "live" &&
        v.readyState >= 2 &&
        v.videoWidth > 0 &&
        v.currentTime > 0
      );
    },
    null,
    { timeout: 15000 },
  );
  expect(await properties.jsonValue()).toBe(true);
  const local = await page
    .getByTestId("rehearsal-local-video")
    .evaluate((v) => {
      const s = (v as HTMLVideoElement).srcObject as MediaStream;
      return {
        video: s.getVideoTracks().length,
        audio: s.getAudioTracks().length,
        active: s.active,
      };
    });
  expect(local).toEqual({ video: 1, audio: 0, active: true });
  // Compare actual decoded remote frame pixels. No mock RTC, synthetic substitute network or screenshot artifact.
  const moving = await page.evaluate(async () => {
    const v = document.querySelector<HTMLVideoElement>(
      '[data-testid="rehearsal-remote-video"]',
    )!;
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 27;
    const ctx = c.getContext("2d")!;
    const sample = () => {
      ctx.drawImage(v, 0, 0, 48, 27);
      return Array.from(ctx.getImageData(0, 0, 48, 27).data);
    };
    const first = sample(),
      time = v.currentTime;
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 350));
      const next = sample();
      if (
        v.currentTime > time &&
        next.some((n, j) => Math.abs(n - first[j]) > 25)
      )
        return true;
    }
    return false;
  });
  expect(moving).toBe(true);
}
async function ended(page: Page) {
  await expect(
    panel(page).getByRole("status").filter({ hasText: "Rehearsal ended" }),
  ).toBeVisible({ timeout: 15000 });
  expect(
    await page
      .getByTestId("rehearsal-remote-video")
      .evaluate((el) => (el as HTMLVideoElement).srcObject === null),
  ).toBe(true);
  expect(
    await page
      .getByTestId("rehearsal-local-video")
      .evaluate((el) => (el as HTMLVideoElement).srcObject === null),
  ).toBe(true);
  expect(
    await page.evaluate(() => {
      const peers = (window as Window & { __actualPeers: RTCPeerConnection[] })
        .__actualPeers;
      return (
        peers.length > 0 && peers.every((p) => p.connectionState === "closed")
      );
    }),
  ).toBe(true);
}
/** Fixed category names only. Never return an SDP line, credential, identifier,
 * network address, extension URI, fingerprint or numeric media metadata. */
function describeRejectedSdp(value: unknown) {
  if (typeof value !== "string") return undefined;
  const counts: Record<string, number> = {};
  const knownAttrs = new Set([
    "group",
    "extmap-allow-mixed",
    "ice-options",
    "msid-semantic",
    "rtcp",
    "ice-ufrag",
    "ice-pwd",
    "fingerprint",
    "setup",
    "mid",
    "extmap",
    "sendrecv",
    "sendonly",
    "recvonly",
    "rtcp-mux",
    "rtcp-rsize",
    "rtpmap",
    "rtcp-fb",
    "fmtp",
    "ssrc-group",
    "ssrc",
    "msid",
    "candidate",
    "end-of-candidates",
  ]);
  for (const line of value.split(/\r?\n/).filter(Boolean)) {
    let category = "unknown";
    if (/^[vostmc]=/.test(line))
      category =
        line[0] === "m"
          ? line.startsWith("m=video ")
            ? "video-media"
            : "other-media"
          : line[0];
    else if (line.startsWith("a=")) {
      const attr = line.slice(2).split(":", 1)[0];
      category = knownAttrs.has(attr) ? attr : "unknown-attribute";
      // Exact fixed attributes documented in the Chromium video SDP serializer.
      if (line === "a=rtcp-xr:rcvr-rtt=all") category = "rtcp-xr-fixed";
      if (line === "a=remote-net-estimate")
        category = "remote-net-estimate-fixed";
      if (line === "a=x-google-flag:conference")
        category = "conference-flag-fixed";
      if (attr === "extmap") {
        if (
          line.includes(
            "https://aomediacodec.github.io/av1-rtp-spec/#dependency-descriptor-rtp-header-extension",
          )
        )
          category = "extmap-fixed-dependency-descriptor";
        else if (
          / (?:urn:|https?:\/\/(?:www\.)?(?:webrtc\.org|ietf\.org|aomedia\.org)\/)/.test(
            line,
          )
        )
          category = "extmap-known-domain-or-urn";
        else category = "extmap-other";
      } else if (attr === "rtcp-fb")
        category = /^a=rtcp-fb:\d+ lntf$/.test(line)
          ? "rtcp-fb-lntf"
          : /^a=rtcp-fb:\d+ (?:goog-remb|transport-cc|ccm fir|nack(?: pli)?)$/.test(
                line,
              )
            ? "rtcp-fb-known"
            : "rtcp-fb-other";
    }
    counts[category] = (counts[category] || 0) + 1;
  }
  return counts;
}
function observeSignals(page: Page) {
  const events: {
    action: string;
    status: number;
    kind?: string;
    rejectedSdpCategories?: Record<string, number>;
    validatorCategory?: string;
  }[] = [];
  page.on("response", async (response) => {
    const pathname = new URL(response.url()).pathname;
    if (!pathname.startsWith(root + "/")) return;
    const action = pathname.split("/").at(-1) || "";
    if (!["join", "poll", "signal", "leave"].includes(action)) return;
    let kind: string | undefined,
      rejectedSdpCategories: Record<string, number> | undefined,
      validatorCategory: string | undefined;
    if (action === "signal") {
      try {
        const signal = response.request().postDataJSON()?.signal;
        if (["offer", "answer", "ice"].includes(signal?.kind))
          kind = signal.kind;
        if (
          response.status() === 400 &&
          (kind === "offer" || kind === "answer")
        )
          rejectedSdpCategories = describeRejectedSdp(signal.sdp);
      } catch {}
    }
    if (action === "signal" && response.status() === 400) {
      try {
        const json = await response.json();
        const category =
          typeof json?.message === "string"
            ? json.message.match(/\bSDP_[A-Z_]{1,45}\b/)?.[0]
            : undefined;
        if (category) validatorCategory = category;
      } catch {}
    }
    if (events.length < 200)
      events.push({
        action,
        status: response.status(),
        ...(kind ? { kind } : {}),
        ...(rejectedSdpCategories ? { rejectedSdpCategories } : {}),
        ...(validatorCategory ? { validatorCategory } : {}),
      });
  });
  return events;
}
async function diagnostics(
  page: Page,
  events: ReturnType<typeof observeSignals>,
) {
  const native = await page
    .evaluate(() => {
      const w = window as Window & {
        __actualPeers?: RTCPeerConnection[];
        __candidateKinds?: object;
      };
      return {
        peers: (w.__actualPeers || []).map((p) => ({
          connection: p.connectionState,
          ice: p.iceConnectionState,
          signaling: p.signalingState,
          gathering: p.iceGatheringState,
        })),
        candidateKinds: w.__candidateKinds ?? {},
        local: !!document.querySelector<HTMLVideoElement>(
          '[data-testid="rehearsal-local-video"]',
        )?.srcObject,
        remote: !!document.querySelector<HTMLVideoElement>(
          '[data-testid="rehearsal-remote-video"]',
        )?.srcObject,
      };
    })
    .catch(() => ({ unavailable: true }));
  return { events, native };
}
test("two authorized real Chromium peers exchange only moving generated video, leave, reconsent, and revoke", async ({
  browser,
}) => {
  test.setTimeout(150000);
  const pc = await browser.newContext(),
    dc = await browser.newContext(),
    other = await browser.newContext();
  let patient: Page | undefined, doctor: Page | undefined;
  let patientSignals: ReturnType<typeof observeSignals> = [],
    doctorSignals: ReturnType<typeof observeSignals> = [];
  try {
    await guardDevices(pc);
    await guardDevices(dc);
    await guardDevices(other);
    patient = await pc.newPage();
    doctor = await dc.newPage();
    const outsider = await other.newPage();
    patientSignals = observeSignals(patient);
    doctorSignals = observeSignals(doctor);
    await login(patient, "patient@demo.invalid");
    await login(doctor, "doctor@demo.invalid");
    await login(outsider, "verification_patient@demo.invalid");
    const state = await patient.request.get(base + root + "/status");
    expect(state.ok()).toBeTruthy();
    expect((await state.json()).data.enabled).toBe(true);
    const aid = await fixture(patient, doctor);
    const path = "/dashboard/appointments/" + aid + "/workspace";
    await patient.goto(base + path);
    await doctor.goto(base + path);
    const first = await consent(patient, aid);
    expect(first.state).toBe("WAITING");
    expect(first.side).toBe("initiator");
    await expect(
      panel(patient)
        .getByRole("status")
        .filter({ hasText: "Waiting for the other participant" }),
    ).toBeVisible();
    expect(
      await patient
        .getByTestId("rehearsal-local-video")
        .evaluate((el) => (el as HTMLVideoElement).srcObject === null),
    ).toBe(true);
    const denied = await outsider.request.post(
      base + root + "/" + aid + "/join",
      { headers, data: { confirmedTraining: true } },
    );
    expect(denied.status()).toBe(404);
    const second = await consent(doctor, aid);
    expect(second).toMatchObject({
      rehearsalId: first.rehearsalId,
      state: "READY",
      side: "responder",
    });
    await Promise.all([connected(patient), connected(doctor)]);
    const p = panel(patient);
    await p
      .getByRole("button", { name: "Pause generated video", exact: true })
      .click();
    expect(
      await patient
        .getByTestId("rehearsal-local-video")
        .evaluate(
          (el) =>
            (
              (el as HTMLVideoElement).srcObject as MediaStream
            ).getVideoTracks()[0].enabled,
        ),
    ).toBe(false);
    await p
      .getByRole("button", { name: "Resume generated video", exact: true })
      .click();
    expect(
      await patient
        .getByTestId("rehearsal-local-video")
        .evaluate(
          (el) =>
            (
              (el as HTMLVideoElement).srcObject as MediaStream
            ).getVideoTracks()[0].enabled,
        ),
    ).toBe(true);
    await p
      .getByRole("button", {
        name: "Leave generated video rehearsal",
        exact: true,
      })
      .click();
    await Promise.all([ended(patient), ended(doctor)]);
    // No stale connection can reconnect silently. Both must explicitly consent in a fresh room.
    const fresh = await consent(patient, aid);
    expect(fresh.rehearsalId).not.toBe(first.rehearsalId);
    expect(fresh.state).toBe("WAITING");
    const joinedAgain = await consent(doctor, aid);
    expect(joinedAgain.rehearsalId).toBe(fresh.rehearsalId);
    await Promise.all([connected(patient), connected(doctor)]);
    // Interrupt an actual poll after connection. The fetch remains unresolved,
    // not a simulated success or fast HTTP failure; independent watchdog must close.
    const pollUrl = "**" + root + "/" + aid + "/poll";
    let hung = false,
      release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const handler = async (route: Route) => {
      hung = true;
      await blocked;
      await route.abort().catch(() => {});
    };
    await patient.route(pollUrl, handler);
    try {
      await expect.poll(() => hung, { timeout: 5000 }).toBe(true);
      const start = Date.now();
      await ended(patient);
      expect(Date.now() - start).toBeLessThan(8500);
      await expect(
        panel(patient).getByText(/Consent could not be reconfirmed/),
      ).toBeVisible();
      await ended(doctor);
    } finally {
      release();
      await patient.unroute(pollUrl, handler);
    }
    // Late completion of the interrupted request must not restore the native peer.
    await ended(patient);
    const afterWatchdog = await consent(patient, aid);
    expect(afterWatchdog.rehearsalId).not.toBe(fresh.rehearsalId);
    expect(afterWatchdog.state).toBe("WAITING");
    expect((await consent(doctor, aid)).rehearsalId).toBe(
      afterWatchdog.rehearsalId,
    );
    await Promise.all([connected(patient), connected(doctor)]);
    const cancel = await patient.request.patch(
      base + "/api/v1/appointments/" + aid + "/cancel",
      { headers, data: {} },
    );
    expect(cancel.ok()).toBeTruthy();
    await Promise.all([ended(patient), ended(doctor)]);
    for (const p of [patient, doctor, outsider])
      expect(
        await p.evaluate(
          () =>
            (window as Window & { __deviceCaptureAttempts: number })
              .__deviceCaptureAttempts,
        ),
      ).toBe(0);
  } catch (error) {
    // No SDP, ICE address, credentials, room IDs or raw response bodies.
    if (patient && doctor)
      console.log(
        "Sanitized native rehearsal diagnostics",
        JSON.stringify({
          patient: await diagnostics(patient, patientSignals),
          doctor: await diagnostics(doctor, doctorSignals),
        }),
      );
    throw error;
  } finally {
    await Promise.all([
      pc.close().catch(() => {}),
      dc.close().catch(() => {}),
      other.close().catch(() => {}),
    ]);
  }
});
