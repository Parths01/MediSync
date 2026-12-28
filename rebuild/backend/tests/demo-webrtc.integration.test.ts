import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import {
  validLocalCandidate,
  validLocalVideoSdp,
  localVideoSdpProblem,
} from "../src/messaging/demo-webrtc.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA ||
  !config.ENABLE_DEMO_WEBRTC
)
  throw Error("Explicit isolated synthetic video rehearsal test required");
const app = createApp(),
  origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8),
  base = "/api/v1/demo-webrtc",
  pw = "synthetic-webrtc-regression!";
const patient = request.agent(app),
  doctor = request.agent(app),
  other = request.agent(app),
  secondPatient = request.agent(app);
let pid: number,
  duid: number,
  aid: number,
  offlineId: number,
  patientEmail: string;
async function user(role: string, name: string, a: typeof patient) {
  const email = `webrtc-${tag}-${name}@demo.invalid`;
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(pw, 10), "Demo media rehearsal", role],
    )
  ).insertId;
  assert.equal(
    (
      await a
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return { id, email };
}
before(async () => {
  const p = await user("patient", "owner", patient);
  pid = p.id;
  patientEmail = p.email;
  duid = (await user("doctor", "doctor", doctor)).id;
  await user("patient", "other", other);
  const [sp] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(sp);
  const did = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [duid, sp.id],
    )
  ).insertId;
  const slot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY)+INTERVAL 30 MINUTE)",
      [did],
    )
  ).insertId;
  const otherSlot = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 2 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 2 DAY)+INTERVAL 30 MINUTE)",
      [did],
    )
  ).insertId;
  aid = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'online','Demo canvas-only exercise','CONFIRMED')",
      [pid, slot],
    )
  ).insertId;
  offlineId = (
    await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo non-online fixture','CONFIRMED')",
      [pid, otherSlot],
    )
  ).insertId;
});
after(async () => pool.end());
const call = (
  agent: typeof patient,
  appointment: number,
  action: string,
  b: object,
) =>
  agent
    .post(base + "/" + appointment + "/" + action)
    .set("Origin", origin)
    .send(b);
const join = (agent: typeof patient, appointment = aid) =>
  call(agent, appointment, "join", { confirmedTraining: true });
const sdp = (setup: string) =>
  [
    "v=0",
    "o=- 123456789 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "a=msid-semantic: WMS fixture",
    "m=video 9 UDP/TLS/RTP/SAVPF 96",
    "c=IN IP4 0.0.0.0",
    "a=rtcp:9 IN IP4 0.0.0.0",
    "a=ice-ufrag:abcd",
    "a=ice-pwd:abcdefghijklmnopqrstuvwx",
    "a=fingerprint:sha-256 " + Array.from({ length: 32 }, () => "AA").join(":"),
    "a=setup:" + setup,
    "a=mid:0",
    "a=sendrecv",
    "a=rtcp-mux",
    "a=rtcp-rsize",
    "a=rtcp-xr:rcvr-rtt=all",
    "a=x-google-flag:conference",
    "a=remote-net-estimate",
    "a=extmap:11 https://aomediacodec.github.io/av1-rtp-spec/#dependency-descriptor-rtp-header-extension",
    "a=rtcp-fb:* ack ccfb",
    "a=rtpmap:96 VP8/90000",
    "a=rtcp-fb:96 nack pli",
  ].join("\r\n") + "\r\n";
const ice = {
  kind: "ice",
  candidate:
    "candidate:1 1 udp 2122260223 12345678-1234-1234-1234-123456789abc.local 55555 typ host generation 0 ufrag abcd network-cost 999",
  sdpMid: "0",
  sdpMLineIndex: 0,
};
test("strict SDP and ICE reject audio/data channels, external addresses and remote relay", () => {
  assert.ok(validLocalVideoSdp(sdp("actpass")));
  for (const [allowed, altered, problem] of [
    [
      "a=rtcp-xr:rcvr-rtt=all",
      "a=rtcp-xr:rcvr-rtt=sender",
      "SDP_RTCP_XR_UNSUPPORTED",
    ],
    [
      "a=x-google-flag:conference",
      "a=x-google-flag:other",
      "SDP_CONFERENCE_FLAG_UNSUPPORTED",
    ],
    [
      "a=remote-net-estimate",
      "a=remote-net-estimate:other",
      "SDP_REMOTE_ESTIMATE_UNSUPPORTED",
    ],
  ])
    assert.equal(
      localVideoSdpProblem(sdp("actpass").replace(allowed, altered)),
      problem,
    );
  assert.equal(
    localVideoSdpProblem(sdp("actpass") + "a=sframe\r\n"),
    "SDP_ATTRIBUTE_UNSUPPORTED",
  );

  assert.equal(
    localVideoSdpProblem(
      sdp("actpass").replace(
        "https://aomediacodec.github.io/av1-rtp-spec/#dependency-descriptor-rtp-header-extension",
        "https://unknown.invalid/raw-identifier",
      ),
    ),
    "SDP_EXTMAP_UNSUPPORTED",
  );
  assert.equal(
    localVideoSdpProblem(sdp("actpass").replace("m=video", "m=audio")),
    "SDP_MEDIA_UNSUPPORTED",
  );
  assert.equal(
    localVideoSdpProblem(sdp("actpass") + "a=arbitrary-raw-token:secret\r\n"),
    "SDP_ATTRIBUTE_UNSUPPORTED",
  );

  assert.ok(validLocalCandidate(ice.candidate));
  assert.ok(
    validLocalCandidate(
      ice.candidate.replace(
        "12345678-1234-1234-1234-123456789abc.local",
        "127.0.0.1",
      ),
    ),
  );
  assert.ok(!validLocalVideoSdp(sdp("actpass").replace("m=video", "m=audio")));
  assert.ok(
    !validLocalVideoSdp(
      sdp("actpass") + "m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n",
    ),
  );
  assert.ok(
    !validLocalVideoSdp(
      sdp("actpass").replace("c=IN IP4 0.0.0.0", "c=IN IP4 192.168.1.3"),
    ),
  );
  assert.ok(
    !validLocalVideoSdp(
      sdp("actpass") +
        "a=" +
        ice.candidate.replace("typ host", "typ relay") +
        "\r\n",
    ),
  );
  assert.ok(
    !validLocalCandidate(ice.candidate.replace("typ host", "typ srflx")),
  );
  assert.ok(
    !validLocalCandidate(
      ice.candidate.replace(
        "12345678-1234-1234-1234-123456789abc.local",
        "192.168.0.1",
      ),
    ),
  );
});
test("actual participant scope, dual consent, ephemeral ordered signals and session/appointment revocation", async (t) => {
  assert.deepEqual((await patient.get(base + "/status")).body.data, {
    enabled: true,
  });
  assert.equal((await join(other)).status, 404);
  assert.equal((await join(patient, offlineId)).status, 404);
  const first = await join(patient);
  assert.equal(first.status, 200);
  const room = first.body.data.rehearsalId;
  assert.equal(first.body.data.side, "initiator");
  assert.equal(first.body.data.state, "WAITING");
  const signal = (a: typeof patient, signal: object, r = room) =>
    call(a, aid, "signal", { rehearsalId: r, signal });
  const poll = (a: typeof patient, r = room) =>
    call(a, aid, "poll", { rehearsalId: r });
  assert.equal(
    (await signal(patient, { kind: "offer", sdp: sdp("actpass") })).status,
    409,
  );
  assert.equal(
    (
      await signal(patient, {
        kind: "offer",
        sdp: sdp("actpass").replace("m=video", "m=audio"),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await signal(patient, {
        ...ice,
        candidate: ice.candidate.replace("typ host", "typ relay"),
      })
    ).status,
    400,
  );
  const second = await join(doctor);
  assert.equal(second.status, 200);
  assert.equal(second.body.data.state, "READY");
  assert.equal(second.body.data.rehearsalId, room);
  assert.equal(
    (await signal(doctor, { kind: "answer", sdp: sdp("active") })).status,
    409,
  );
  assert.equal(
    (await signal(patient, { kind: "offer", sdp: sdp("actpass") })).status,
    200,
  );
  assert.equal((await signal(patient, ice)).status, 200);
  assert.equal(
    (await signal(patient, { kind: "offer", sdp: sdp("actpass") })).status,
    409,
  );
  assert.deepEqual((await poll(doctor)).body.data.signals, [
    { kind: "offer", sdp: sdp("actpass") },
    ice,
  ]);
  assert.deepEqual((await poll(doctor)).body.data.signals, []);
  assert.deepEqual((await poll(patient)).body.data.signals, []);
  assert.equal(
    (await signal(doctor, { kind: "answer", sdp: sdp("active") })).status,
    200,
  );
  assert.equal((await signal(doctor, ice)).status, 200);
  assert.deepEqual((await poll(patient)).body.data.signals, [
    { kind: "answer", sdp: sdp("active") },
    ice,
  ]);
  assert.equal((await poll(other)).status, 404);
  assert.equal(
    (
      await secondPatient
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email: patientEmail, password: pw })
    ).status,
    200,
  );
  assert.equal((await join(secondPatient)).status, 409);
  assert.equal(
    (await patient.post("/api/v1/auth/logout").set("Origin", origin).send({}))
      .status,
    200,
  );
  assert.equal((await poll(doctor)).status, 409);
  const fresh = await join(secondPatient);
  assert.equal(fresh.status, 200);
  assert.notEqual(fresh.body.data.rehearsalId, room);
  const freshId = fresh.body.data.rehearsalId;
  assert.equal((await join(doctor)).body.data.rehearsalId, freshId);
  assert.equal(
    (await call(doctor, aid, "leave", { rehearsalId: freshId })).status,
    200,
  );
  assert.equal((await poll(secondPatient, freshId)).status, 409);
  const third = await join(secondPatient),
    thirdId = third.body.data.rehearsalId;
  assert.equal((await join(doctor)).status, 200);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    t.mock.timers.tick(31000);
    assert.equal((await poll(secondPatient, thirdId)).status, 409);
  } finally {
    t.mock.timers.reset();
  }
  const fourth = await join(secondPatient),
    fourthId = fourth.body.data.rehearsalId;
  assert.equal((await join(doctor)).status, 200);
  await execute(
    pool,
    "UPDATE sessions SET expiry=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE user_id=? AND revoked_at IS NULL",
    [duid],
  );
  assert.equal((await poll(secondPatient, fourthId)).status, 409);
  await execute(pool, "UPDATE appointments SET status='CANCELLED' WHERE id=?", [
    aid,
  ]);
  assert.equal((await join(secondPatient)).status, 404);
});
