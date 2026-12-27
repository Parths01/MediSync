import { test } from "node:test";
import assert from "node:assert/strict";
import { canTransition, timestamp, id, unitFor } from "../src/validation.js";
test("appointment transitions prevent reopening closed statuses", () => {
  assert.equal(canTransition("PENDING", "CONFIRMED"), true);
  assert.equal(canTransition("COMPLETED", "CONFIRMED"), false);
  assert.equal(canTransition("CANCELLED", "PENDING"), false);
  assert.equal(canTransition("PENDING", "COMPLETED"), false);
});
test("timestamp normalizes to UTC", () => {
  assert.equal(
    timestamp.parse("2027-01-01T10:00:00+05:30"),
    "2027-01-01 04:30:00",
  );
  assert.equal(timestamp.safeParse("2027-02-30").success, false);
});
test("resource ids reject negative and decimal", () => {
  assert.equal(id.safeParse(-1).success, false);
  assert.equal(id.safeParse("1.5").success, false);
  assert.equal(id.parse("10"), 10);
});
test("measurement units are explicit", () => {
  assert.equal(unitFor.weight, "kg");
  assert.equal(unitFor.systolic_bp, "mmHg");
});

import { canReviewRequest } from "../src/validation.js";
test("service request review cannot imply fulfillment or reopen a completed request", () => {
  assert.equal(canReviewRequest("REQUESTED", "REVIEWED", "reviewer"), true);
  assert.equal(canReviewRequest("REQUESTED", "REVIEWED", "patient"), false);
  assert.equal(canReviewRequest("REQUESTED", "CANCELLED", "patient"), true);
  assert.equal(canReviewRequest("REVIEWED", "REQUESTED", "reviewer"), false);
  assert.equal(canReviewRequest("DECLINED", "REVIEWED", "reviewer"), false);
});

import { canIntakeTransition } from "../src/validation.js";
test("demo hospital reserved bed only released by reviewer and request never admits patient", () => {
  assert.equal(canIntakeTransition("REQUESTED", "RESERVED", true), true);
  assert.equal(canIntakeTransition("REQUESTED", "RESERVED", false), false);
  assert.equal(canIntakeTransition("REQUESTED", "CANCELLED", false), true);
  assert.equal(canIntakeTransition("RESERVED", "RELEASED", false), false);
  assert.equal(canIntakeTransition("RESERVED", "RELEASED", true), true);
  assert.equal(canIntakeTransition("RELEASED", "RESERVED", true), false);
});

import { geminiHelpPreview, validGeminiModel } from "../src/gemini-help.js";
const fixtureSettings = {
  apiKey: "fixture-not-a-real-api-key",
  model: "gemini-fixture",
};
function fixtureProvider(text: string, finishReason = "STOP"): typeof fetch {
  return async () =>
    new Response(
      JSON.stringify({
        candidates: [{ finishReason, content: { parts: [{ text }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
}
test("Gemini adapter sends only fixed public platform topic to official HTTPS API", async () => {
  let invocations = 0;
  const fake: typeof fetch = async (input, init) => {
    invocations++;
    assert.equal(
      String(input),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:generateContent",
    );
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.equal(
      new Headers(init?.headers).get("x-goog-api-key"),
      fixtureSettings.apiKey,
    );
    const request = JSON.parse(String(init?.body));
    assert.equal(request.contents.length, 1);
    assert.ok(
      request.contents[0].parts[0].text.includes("Return privacy only"),
    );
    assert.ok(!JSON.stringify(request).includes(fixtureSettings.apiKey));
    assert.equal(request.generationConfig.maxOutputTokens, 128);
    return fixtureProvider("privacy")(input, init);
  };
  const result = await geminiHelpPreview("privacy", fixtureSettings, fake);
  assert.equal(invocations, 1);
  assert.equal(result.provider, "gemini");
  assert.equal(result.topic, "privacy");
  assert.match(result.body, /Never enter actual patient information/);
  assert.ok(!JSON.stringify(result).includes(fixtureSettings.apiKey));
});
test("Gemini adapter rejects unapproved provider text, blocked or unexpected output and HTTP failure", async () => {
  for (const fake of [
    fixtureProvider("unapproved text"),
    fixtureProvider("appointments"),
    fixtureProvider("privacy", "MAX_TOKENS"),
    async () => new Response("unavailable", { status: 429 }),
  ]) {
    await assert.rejects(
      geminiHelpPreview("privacy", fixtureSettings, fake as typeof fetch),
      (e: any) => e.status === 502,
    );
  }
});
test("Gemini adapter rejects unsafe model paths or absent key before any call", async () => {
  let calls = 0;
  const never: typeof fetch = async () => {
    calls++;
    throw new Error("No call expected");
  };
  assert.equal(validGeminiModel("gemini-fixture"), true);
  assert.equal(validGeminiModel("../gemini-fixture"), false);
  await assert.rejects(
    geminiHelpPreview(
      "appointments",
      { apiKey: "", model: "gemini-fixture" },
      never,
    ),
    (e: any) => e.status === 503,
  );
  await assert.rejects(
    geminiHelpPreview(
      "appointments",
      { apiKey: fixtureSettings.apiKey, model: "gemini-fixture/other" },
      never,
    ),
    (e: any) => e.status === 503,
  );
  assert.equal(calls, 0);
});

import {
  acceptedStep,
  backupDigest,
  createBackupCodes,
  newSecret,
  openSecret,
  sealSecret,
  totp,
} from "../src/mfa-crypto.js";
test("MFA encrypted secret is authenticated and bound to account, never interchangeable", () => {
  const seed = newSecret(),
    key = Buffer.alloc(32, 7).toString("hex");
  const sealed = sealSecret(seed, key, 12);
  assert.ok(!sealed.encryptedSecret.equals(Buffer.from(seed)));
  assert.equal(sealed.iv.length, 12);
  assert.equal(sealed.authTag.length, 16);
  assert.ok(openSecret(sealed, key, 12) === seed);
  assert.throws(() => openSecret(sealed, key, 13));
  const changed = Buffer.from(sealed.authTag);
  changed[0] ^= 1;
  assert.throws(() => openSecret({ ...sealed, authTag: changed }, key, 12));
});
test("TOTP replay window and account-specific hashed backup codes", () => {
  const seed = newSecret(),
    now = 1_800_000_000_000,
    otp = totp(seed);
  const code = otp.generate({ timestamp: now }),
    step = acceptedStep(seed, code, null, now);
  assert.ok(step !== null);
  assert.equal(acceptedStep(seed, code, step, now), null);
  const future = otp.generate({ timestamp: now + 30_000 });
  // A rare neighbouring code collision is permitted to be rejected safely.
  if (future !== code)
    assert.ok(acceptedStep(seed, future, step, now)! > step!);
  assert.equal(acceptedStep(seed, "not-code", null, now), null);
  const values = createBackupCodes(),
    key = Buffer.alloc(32, 8).toString("hex");
  assert.equal(values.length, 8);
  assert.equal(new Set(values).size, 8);
  assert.ok(values.every((c) => /^[A-F0-9]{5}(?:-[A-F0-9]{5}){3}$/.test(c)));
  const first = values[0]!;
  assert.ok(
    backupDigest(first, key, 1) ===
      backupDigest(first.replace(/-/g, "").toLowerCase(), key, 1),
  );
  assert.ok(backupDigest(first, key, 1) !== backupDigest(first, key, 2));
});
