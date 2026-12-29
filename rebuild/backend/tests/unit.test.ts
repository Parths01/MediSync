import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canTransition,
  timestamp,
  id,
  unitFor,
} from "../src/http/validation.js";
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

import { canReviewRequest } from "../src/http/validation.js";
test("service request review cannot imply fulfillment or reopen a completed request", () => {
  assert.equal(canReviewRequest("REQUESTED", "REVIEWED", "reviewer"), true);
  assert.equal(canReviewRequest("REQUESTED", "REVIEWED", "patient"), false);
  assert.equal(canReviewRequest("REQUESTED", "CANCELLED", "patient"), true);
  assert.equal(canReviewRequest("REVIEWED", "REQUESTED", "reviewer"), false);
  assert.equal(canReviewRequest("DECLINED", "REVIEWED", "reviewer"), false);
});

import { canIntakeTransition } from "../src/http/validation.js";
test("demo hospital reserved bed only released by reviewer and request never admits patient", () => {
  assert.equal(canIntakeTransition("REQUESTED", "RESERVED", true), true);
  assert.equal(canIntakeTransition("REQUESTED", "RESERVED", false), false);
  assert.equal(canIntakeTransition("REQUESTED", "CANCELLED", false), true);
  assert.equal(canIntakeTransition("RESERVED", "RELEASED", false), false);
  assert.equal(canIntakeTransition("RESERVED", "RELEASED", true), true);
  assert.equal(canIntakeTransition("RELEASED", "RESERVED", true), false);
});

import {
  geminiHelpPreview,
  validGeminiModel,
} from "../src/integrations/gemini-help.js";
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
} from "../src/accounts/mfa-crypto.js";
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

import {
  configuration,
  privateSecretFile,
} from "../src/config/configuration.js";
import {
  isApiLike,
  productionApiAllowed,
  validateRuntimeGrants,
} from "../src/production/production-policy.js";
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const productionFixture = {
  NODE_ENV: "production",
  PRODUCTION_PROFILE: "restricted_account",
  PRODUCTION_SINGLE_INSTANCE: "true",
  CLIENT_URL: "https://localhost:5443",
  PORT: "5443",
  DB_NAME: "medisync_production",
  DB_HOST: "localhost",
  DB_USER: "medisync_account_app",
  DB_PASSWORD: "test-fixture-not-real-long-password",
  DB_TLS_CA_PATH: "/private/test-ca.pem",
  HTTPS_CERT_PATH: "/private/test-cert.pem",
  HTTPS_KEY_PATH: "/private/test-key.pem",
  JWT_ACCESS_SECRET: "a".repeat(64),
  JWT_REFRESH_SECRET: "b".repeat(64),
  ENABLE_DEMO_DATA: "false",
};
test("restricted production configuration requires exact HTTPS, separate schema, secrets and demo/external flags off", () => {
  const cfg = configuration(productionFixture);
  assert.equal(cfg.PRODUCTION_PROFILE, "restricted_account");
  for (const invalid of [
    { PRODUCTION_PROFILE: "disabled" },
    { DB_NAME: "medisync_rebuild" },
    { DB_HOST: "127.0.0.1" },
    { DB_USER: "root" },
    { DB_TLS_CA_PATH: "" },
    { CLIENT_URL: "http://localhost:5443" },
    { CLIENT_URL: "https://localhost:5443/path" },
    { HTTPS_KEY_PATH: "" },
    { ENABLE_DEMO_DATA: "true" },
    { ENABLE_DEMO_SMTP: "true" },
    { ENABLE_DEMO_REALTIME: "true" },
    { ENABLE_GEMINI_PLATFORM_HELP: "true" },
    { ENABLE_PAYMENTS: "true" },
    { JWT_ACCESS_SECRET: "short" },
    { JWT_REFRESH_SECRET: "a".repeat(64) },
    { DB_PASSWORD: "short" },
    { PRODUCTION_SINGLE_INSTANCE: "false" },
    { BIND_HOST: "0.0.0.0" },
    { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
  ])
    assert.throws(() => configuration({ ...productionFixture, ...invalid }));
  assert.throws(() =>
    configuration({ ...productionFixture, NODE_ENV: "development" }),
  );
  assert.doesNotThrow(() =>
    configuration({
      ...productionFixture,
      BIND_HOST: "0.0.0.0",
      PRODUCTION_PRIVATE_CONTAINER: "true",
    }),
  );
});
test("private secret file support validates permissions and disallows ambiguous sources", () => {
  const dir = mkdtempSync(join(tmpdir(), "medisync-fixtures-")),
    file = join(dir, "fixture.txt");
  try {
    const fake = "fixture-not-a-real-password-1234";
    writeFileSync(file, fake + "\n", { mode: 0o600 });
    assert.ok(privateSecretFile(file, "fixture") === fake);
    assert.doesNotThrow(() =>
      configuration({
        ...productionFixture,
        DB_PASSWORD: undefined,
        DB_PASSWORD_FILE: file,
      }),
    );
    assert.throws(() =>
      configuration({ ...productionFixture, DB_PASSWORD_FILE: file }),
    );
    chmodSync(file, 0o644);
    assert.throws(() => privateSecretFile(file, "fixture"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("production API allowlist excludes clinical, demo, signup and alternate path tricks", () => {
  for (const [method, path] of [
    ["GET", "/health/ready"],
    ["GET", "/api/v1/system/capabilities"],
    ["POST", "/api/v1/auth/login"],
    ["GET", "/api/v1/users/me/account-export"],
    [
      "PATCH",
      "/api/v1/auth/sessions/12345678-1234-1234-1234-123456789abc/revoke",
    ],
  ])
    assert.ok(productionApiAllowed(method!, path!));
  for (const [method, path] of [
    ["POST", "/api/v1/auth/register"],
    ["GET", "/api/v1/appointments"],
    ["GET", "/API/v1/auth/me"],
    ["GET", "/api/v1/users/me/export"],
    ["POST", "/api/v1/integrations/ai/help-preview"],
    ["GET", "/openapi.json"],
    ["GET", "/api/v1/auth/me/"],
    ["GET", "/api/v1/auth/mfa/status"],
  ])
    assert.ok(isApiLike(path!) && !productionApiAllowed(method!, path!));
});
test("least-privilege grant check accepts exact account tables and rejects global/schema/clinical/write escalation", () => {
  const grants = [
    "GRANT USAGE ON *.* TO `medisync_account_app`@`%`",
    "GRANT SELECT ON `medisync_production`.`schema_migrations` TO `medisync_account_app`@`%`",
    "GRANT SELECT, UPDATE (`password_hash`) ON `medisync_production`.`users` TO `medisync_account_app`@`%`",
    "GRANT SELECT, INSERT, UPDATE ON `medisync_production`.`sessions` TO `medisync_account_app`@`%`",
    "GRANT SELECT, INSERT ON `medisync_production`.`login_history` TO `medisync_account_app`@`%`",
    "GRANT SELECT ON `medisync_production`.`demo_mfa_credentials` TO `medisync_account_app`@`%`",
    "GRANT SELECT, UPDATE (`revoked_at`) ON `medisync_production`.`account_action_tokens` TO `medisync_account_app`@`%`",
    "GRANT SELECT, UPDATE (must_rotate,rotated_at) ON medisync_production.production_account_provisioning TO user",
  ];
  const scheduling = [
    ...grants,
    "GRANT SELECT, INSERT, UPDATE (status,evidence_ref,reviewed_by,reviewed_at) ON medisync_production.scheduling_providers TO user",
    "GRANT SELECT, INSERT, UPDATE (enabled) ON medisync_production.scheduling_slots TO user",
    "GRANT SELECT, INSERT, UPDATE (slot_id,status) ON medisync_production.scheduling_bookings TO user",
    "GRANT SELECT, INSERT ON medisync_production.scheduling_audit TO user",
  ];
  assert.equal(validateRuntimeGrants(scheduling, true), true);
  assert.equal(validateRuntimeGrants(scheduling), false);
  assert.equal(validateRuntimeGrants(grants, true), false);
  assert.equal(
    validateRuntimeGrants(
      [
        ...scheduling,
        "GRANT DELETE ON medisync_production.scheduling_bookings TO user",
      ],
      true,
    ),
    false,
  );
  assert.equal(
    validateRuntimeGrants(
      [
        ...scheduling,
        "GRANT SELECT ON medisync_production.medical_records TO user",
      ],
      true,
    ),
    false,
  );
  assert.equal(validateRuntimeGrants(grants), true);
  assert.equal(validateRuntimeGrants(grants.slice(0, -1)), false);
  for (const extra of [
    "GRANT ALL PRIVILEGES ON *.* TO user",
    "GRANT SELECT ON medisync_production.* TO user",
    "GRANT SELECT ON medisync_production.medical_records TO user",
    "GRANT UPDATE ON medisync_production.users TO user",
    "GRANT SELECT ON medisync_production.sessions TO user WITH GRANT OPTION",
    "GRANT account_admin TO user",
  ]) {
    assert.equal(validateRuntimeGrants([...grants, extra]), false);
  }
});

test("optional scheduling profile preserves account-only defaults and exact scoped grants", () => {
  const cfg = {
    ...productionFixture,
    PRODUCTION_PROFILE: "restricted_scheduling",
    DB_USER: "medisync_schedule_app",
    PRODUCTION_SCHEDULING_ACK: "APPROVED_NONCLINICAL_SCHEDULING",
  };
  assert.equal(configuration(cfg).PRODUCTION_PROFILE, "restricted_scheduling");
  assert.throws(() =>
    configuration({ ...cfg, PRODUCTION_SCHEDULING_ACK: undefined }),
  );
  assert.throws(() =>
    configuration({ ...cfg, DB_USER: "medisync_account_app" }),
  );
  assert.throws(() =>
    configuration({
      ...productionFixture,
      PRODUCTION_SCHEDULING_ACK: "APPROVED_NONCLINICAL_SCHEDULING",
    }),
  );
  const route = "/api/v1/scheduling/providers";
  assert.equal(productionApiAllowed("GET", route), false);
  assert.equal(productionApiAllowed("GET", route, true), true);
  assert.equal(productionApiAllowed("POST", route, true), false);
  assert.equal(
    productionApiAllowed("GET", "/api/v1/medical-records", true),
    false,
  );
  assert.equal(
    productionApiAllowed("GET", "/api/v1/scheduling/admin/providers", true),
    true,
  );
  assert.equal(
    productionApiAllowed("GET", "/api/v1/scheduling/providers/", true),
    false,
  );
});

import { QueryObservation, observeQuery } from "../src/db/query-observation.js";
test("query timing uses a bounded rotating sample without any identifying metadata", () => {
  const observation = new QueryObservation(3, 250);
  assert.equal(observation.snapshot().p95Ms, null);
  observation.record(1000, true);
  observation.record(10, false);
  observation.record(300, false);
  observation.record(25, true);
  observation.record(NaN, false);
  assert.deepEqual(observation.snapshot(), {
    sampleCount: 3,
    windowCapacity: 3,
    slowThresholdMs: 250,
    slowCount: 1,
    failedCount: 1,
    p95Ms: 300,
  });
});
test("query instrumentation preserves resolved values and original rejection", async () => {
  assert.equal(await observeQuery(async () => 42), 42);
  const failure = new Error("private fixture");
  await assert.rejects(
    observeQuery(async () => {
      throw failure;
    }),
    (e) => e === failure,
  );
});

import {
  parseOwnerListQuery,
  literalSearch,
} from "../src/owner-lists/query.js";
test("owner list service validation rejects unknown filters, invalid domain status and partial ranges", () => {
  assert.equal(
    parseOwnerListQuery({ kind: "vaccinations", status: "RECORDED" }).limit,
    20,
  );
  assert.throws(() =>
    parseOwnerListQuery({ kind: "policies", status: "RECORDED" }),
  );
  assert.throws(() => parseOwnerListQuery({ kind: "claims", ownerId: "2" }));
  assert.throws(() =>
    parseOwnerListQuery({ kind: "records", from: "2026-12-27" }),
  );
  assert.throws(() => parseOwnerListQuery({ kind: "records", page: "101" }));
  assert.equal(literalSearch("literal %_!"), "%literal !%!_!!%");
});

test("new owner metadata domains enforce the exact status vocabulary", () => {
  for (const [kind, status] of [
    ["healthgoals", "ACTIVE"],
    ["descriptivegoals", "ARCHIVED"],
    ["measurementreminders", "DISABLED"],
    ["measurements", "RECORDED"],
  ]) {
    assert.equal(parseOwnerListQuery({ kind, status }).kind, kind);
    assert.throws(() => parseOwnerListQuery({ kind, status: "NO_SHOW" }));
  }
});

import { publicOptionCache } from "../src/search/public-option-cache.js";
test("public taxonomy cache deduplicates concurrent loads and never caches a failed result", async () => {
  let now = 0,
    calls = 0,
    fail = false;
  const cache = publicOptionCache(
    15,
    async () => {
      calls++;
      if (fail) throw Error("test failure");
      return { cities: ["Pune"] };
    },
    () => now,
  );
  const [first, second] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(calls, 1);
  first.cities.push("Mutation");
  assert.deepEqual(second.cities, ["Pune"]);
  assert.deepEqual((await cache.get()).cities, ["Pune"]);
  now = 15;
  fail = true;
  await assert.rejects(cache.get(), /test failure/);
  assert.equal(calls, 2);
  fail = false;
  await cache.get();
  assert.equal(calls, 3);
  assert.throws(() => publicOptionCache(61_000, async () => null));
});

import { legacyApiHint } from "../src/http/legacy-compatibility.js";
test("legacy API hints match fixed paths and never transfer arbitrary identifiers or methods", () => {
  assert.equal(
    legacyApiHint("GET", "/api/v1/patient/appointments")?.successor,
    "GET /api/v1/appointments",
  );
  assert.equal(
    legacyApiHint("POST", "/api/v1/patient/appointments/120/cancel")?.successor,
    "GET /api/v1/appointments",
  );
  assert.equal(
    legacyApiHint("POST", "/api/v1/patient/symptom-check")?.successor,
    null,
  );
  for (const path of [
    "/api/v1/patient/appointments/0/cancel",
    "/api/v1/patient/appointments/xyz/cancel",
    "/api/v1/patient/appointments/1/cancel/extra",
    "/API/v1/patient/appointments",
  ])
    assert.equal(legacyApiHint("POST", path), undefined);
  assert.equal(
    legacyApiHint("DELETE", "/api/v1/patient/appointments"),
    undefined,
  );
});

import { makeReadinessProbe } from "../src/db/readiness-probe.js";
test("readiness coalesces a stalled database and fails closed within a bound, then rechecks recovery", async () => {
  let count = 0,
    resolve!: (value: boolean) => void;
  const stuck = new Promise<boolean>((r) => {
    resolve = r;
  });
  const probe = makeReadinessProbe(async () => {
    count++;
    return count === 1 ? stuck : true;
  }, 20);
  const pair = await Promise.all([probe(), probe()]);
  assert.deepEqual(pair, ["unavailable", "unavailable"]);
  assert.equal(count, 1);
  assert.equal(await probe(), "unavailable");
  assert.equal(count, 1);
  resolve(true);
  await stuck;
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await probe(), "ready");
  assert.equal(count, 2);
});
test("database rejection and account-schema ineligibility never report ready", async () => {
  assert.equal(
    await makeReadinessProbe(async () => {
      throw Error("private DB failure");
    }, 100)(),
    "unavailable",
  );
  assert.equal(
    await makeReadinessProbe(async () => false, 100)(),
    "ineligible",
  );
});

import { validJob } from "../src/jobs/local-job-policy.js";
test("isolated queue policy accepts only bounded, payload-free local job IDs", () => {
  const now = 123456;
  assert.equal(
    validJob(
      { name: "event_delivery", id: "event_delivery-123456", data: {} },
      now,
    ),
    true,
  );
  assert.equal(
    validJob(
      { name: "reminder_delivery", id: "reminder_delivery-122016", data: {} },
      now,
    ),
    true,
  );
  for (const job of [
    { name: "event_delivery", id: "event_delivery-123457", data: {} },
    { name: "reminder_delivery", id: "reminder_delivery-122015", data: {} },
    { name: "event_delivery", id: "event_delivery-123456", data: { owner: 7 } },
    { name: "event_delivery", id: "article_publication-123456", data: {} },
    { name: "event_delivery", id: "event_delivery-01x", data: {} },
    { name: "external_dispatch", id: "external_dispatch-123456", data: {} },
  ])
    assert.equal(validJob(job, now), false);
});

import { trainingPin } from "../src/patients/training-pin.js";
test("localized synthetic PIN syntax normalizes canonical storage and rejects confusables", () => {
  for (const pin of ["380000", "३८००००", "૩૮૦૦૦૦", "3८૦०૦0"]) {
    assert.equal(trainingPin.parse(pin), "380000");
  }
  for (const pin of [
    "૦૮૦૦૦૦",
    "３８００００",
    "૩૮૦૦૦A",
    " 380000",
    "3800000",
    380000,
  ]) {
    assert.equal(trainingPin.safeParse(pin).success, false);
  }
});

test("client Gemini help is opt-in, mounted secret only, and limited to its exact route", () => {
  const dir = mkdtempSync(join(tmpdir(), "medisync-client-help-"));
  try {
    const file = join(dir, "fixture-key");
    writeFileSync(file, "fixture-not-real", { mode: 0o600 });
    const cfg = {
      ...productionFixture,
      PRODUCTION_PROFILE: "restricted_scheduling",
      DB_USER: "medisync_schedule_app",
      PRODUCTION_SCHEDULING_ACK: "APPROVED_NONCLINICAL_SCHEDULING",
      ENABLE_CLIENT_GEMINI_HELP: "true",
      CLIENT_GEMINI_HELP_ACK: "APPROVED_FIXED_PUBLIC_HELP",
      GEMINI_MODEL: "gemini-fixture",
      GEMINI_API_KEY_FILE: file,
    };
    assert.equal(configuration(cfg).ENABLE_CLIENT_GEMINI_HELP, true);
    assert.throws(() =>
      configuration({
        ...cfg,
        GEMINI_API_KEY_FILE: undefined,
        GEMINI_API_KEY: "fixture-not-real",
      }),
    );
    assert.throws(() =>
      configuration({ ...cfg, CLIENT_GEMINI_HELP_ACK: undefined }),
    );
    assert.throws(() =>
      configuration({ ...cfg, ENABLE_CLIENT_GEMINI_HELP: "false" }),
    );
    assert.throws(() =>
      configuration({
        ...cfg,
        PRODUCTION_PROFILE: "restricted_account",
        DB_USER: "medisync_account_app",
        PRODUCTION_SCHEDULING_ACK: undefined,
      }),
    );
    assert.throws(() => configuration({ ...cfg, GEMINI_MODEL: "../invalid" }));
    const route = "/api/v1/platform-help/gemini";
    assert.equal(productionApiAllowed("POST", route, true, true), true);
    assert.equal(productionApiAllowed("POST", route, true), false);
    assert.equal(productionApiAllowed("POST", route, false, true), false);
    assert.equal(productionApiAllowed("GET", route, true, true), false);
    assert.equal(productionApiAllowed("POST", route + "/", true, true), false);
    assert.equal(
      productionApiAllowed("POST", "/api/v1/ai/help-preview", true, true),
      false,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("client Gemini help requests contain only public instructions and render client-specific reviewed copy", async () => {
  const result = await geminiHelpPreview(
    "appointments",
    { ...fixtureSettings, client: true },
    async (input, init) => {
      const text = JSON.parse(String(init?.body)).contents[0].parts[0].text;
      assert.match(text, /administrative scheduling portal/);
      assert.doesNotMatch(text, /synthetic software demo/);
      assert.doesNotMatch(text, /fixture-not-a-real-api-key/);
      return fixtureProvider("appointments")(input, init);
    },
  );
  assert.match(result.body, /reviewed provider/);
  assert.doesNotMatch(result.body, /demo/);
});
