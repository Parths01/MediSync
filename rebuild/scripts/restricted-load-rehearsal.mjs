import https from "node:https";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const BASE = "https://localhost:5443";
const COUNT = 120,
  CONCURRENCY = 5,
  TIMEOUT = 5000,
  MAX_BYTES = 1024 * 1024;
const ACK = "ISOLATED_LOOPBACK_RESTRICTED_ACCOUNT_LOAD";
const EMAILS = [
  "first-account@example.invalid",
  "second-account@example.invalid",
];
const denied = (body) => body?.success === false && !("data" in body);
function requireCondition(condition) {
  if (!condition) throw new Error("Restricted load verification failed");
}
export function fixtureConfig(env) {
  requireCondition(
    env.GITHUB_ACTIONS === "true" &&
      env.PROD_CI_FIXTURE_ACK === "ISOLATED_DISPOSABLE_CI_DATABASE" &&
      env.PROD_RESTRICTED_LOAD_ACK === ACK &&
      env.PROD_FIXTURE_PROFILE === "restricted_account" &&
      env.PROD_TEST_URL === BASE &&
      isAbsolute(env.RUNNER_TEMP || "") &&
      /^\d+$/.test(env.GITHUB_RUN_ID || "") &&
      /^\d+$/.test(env.GITHUB_RUN_ATTEMPT || "") &&
      env.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
  );
  const caPath = join(
    env.RUNNER_TEMP,
    `medisync-prod-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`,
    "ca.pem",
  );
  requireCondition(
    env.NODE_EXTRA_CA_CERTS === caPath &&
      env.PROD_TEST_EMAIL === EMAILS[0] &&
      env.PROD_TEST_EMAIL_2 === EMAILS[1] &&
      /^[0-9a-f]{48}$/.test(env.PROD_TEST_PASSWORD || "") &&
      /^[0-9a-f]{48}$/.test(env.PROD_TEST_PASSWORD_2 || "") &&
      env.PROD_TEST_PASSWORD !== env.PROD_TEST_PASSWORD_2,
  );
  return {
    caPath,
    passwords: [env.PROD_TEST_PASSWORD, env.PROD_TEST_PASSWORD_2],
  };
}
export function percentile(values, pct) {
  requireCondition(values.length > 0 && pct > 0 && pct <= 100);
  return (
    Math.round(
      [...values].sort((a, b) => a - b)[
        Math.ceil((values.length * pct) / 100) - 1
      ] * 100,
    ) / 100
  );
}
export function ownerExport(body, own, other) {
  const d = body?.data;
  return (
    body?.success === true &&
    d?.scope === "account-only" &&
    d.account?.id === own.id &&
    d.account?.email === own.email &&
    d.account?.isDemo === false &&
    d.account?.emailVerified === true &&
    Array.isArray(d.sessionMetadata) &&
    Array.isArray(d.loginHistory) &&
    Object.keys(d).every((k) =>
      [
        "account",
        "scope",
        "exportedAt",
        "sessionMetadata",
        "loginHistory",
      ].includes(k),
    ) &&
    !JSON.stringify(body).includes(other.email) &&
    !/password_hash|passwordHash|refresh_token|refreshHash/i.test(
      JSON.stringify(body),
    )
  );
}
function request(ca, path, { method = "GET", cookie, body } = {}) {
  // No configurable endpoint, redirects, proxy, untrusted certificates, or TLS bypass.
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = {
      Accept: "application/json",
      Origin: BASE,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(payload
        ? {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(payload),
          }
        : {}),
    };
    const req = https.request(
      BASE + path,
      {
        method,
        headers,
        ca,
        rejectUnauthorized: true,
        family: 4,
        signal: AbortSignal.timeout(TIMEOUT),
      },
      (res) => {
        let size = 0;
        const chunks = [];
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            res.destroy();
            reject(new Error("Response bounded limit exceeded"));
          } else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          try {
            resolve({
              status: res.statusCode,
              data: JSON.parse(Buffer.concat(chunks)),
              cookies: res.headers["set-cookie"] || [],
            });
          } catch {
            reject(new Error("Invalid response"));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(payload);
  });
}
async function run() {
  const { caPath, passwords } = fixtureConfig(process.env);
  requireCondition(realpathSync(caPath) === caPath);
  const ca = readFileSync(caPath);
  const capabilities = await request(ca, "/api/v1/system/capabilities");
  requireCondition(
    capabilities.status === 200 &&
      capabilities.data?.data?.mode === "restricted_account" &&
      capabilities.data.data.production === true &&
      capabilities.data.data.clinicalEnabled === false &&
      capabilities.data.data.demoEnabled === false &&
      capabilities.data.data.signupEnabled === false &&
      capabilities.data.data.schedulingEnabled === false,
  );
  const accounts = [];
  let failed = false,
    logoutVerified = false;
  const timings = [];
  try {
    for (let i = 0; i < EMAILS.length; i++) {
      const login = await request(ca, "/api/v1/auth/login", {
        method: "POST",
        body: { email: EMAILS[i], password: passwords[i] },
      });
      // Retain cookies for cleanup even if a later login assertion fails.
      const cookie = login.cookies.map((c) => c.split(";")[0]).join("; ");
      if (cookie)
        accounts.push({ cookie, id: login.data?.data?.id, email: EMAILS[i] });
      requireCondition(
        login.status === 200 &&
          login.data?.data?.email === EMAILS[i] &&
          login.data.data.isDemo === false &&
          login.data.data.emailVerified === true &&
          Number.isSafeInteger(login.data.data.id) &&
          login.cookies.length === 2 &&
          login.cookies.every(
            (c) => /;\s*Secure/i.test(c) && /;\s*HttpOnly/i.test(c),
          ),
      );
    }
    const [a, b] = accounts;
    requireCondition(a.id !== b.id);
    const health = {
      path: "/health/ready",
      status: 200,
      valid: (d) => d?.success === true && d.data?.status === "ready",
    };
    const exportFor = (own, other, query = "") => ({
      path: "/api/v1/users/me/account-export" + query,
      cookie: own.cookie,
      status: 200,
      valid: (d) => ownerExport(d, own, other),
    });
    const workload = [
      health,
      health,
      exportFor(a, b),
      exportFor(b, a),
      exportFor(a, b, `?userId=${b.id}`),
      exportFor(b, a, `?userId=${a.id}`),
      {
        path: `/api/v1/users/${b.id}/account-export`,
        cookie: a.cookie,
        status: 503,
        valid: denied,
      },
      { path: "/api/v1/users/me/account-export", status: 401, valid: denied },
    ];
    let next = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next < COUNT) {
          const task = workload[next++ % workload.length];
          const started = performance.now();
          try {
            const result = await request(ca, task.path, {
              cookie: task.cookie,
            });
            requireCondition(
              result.status === task.status && task.valid(result.data),
            );
            timings.push(performance.now() - started);
          } catch {
            failed = true;
          }
        }
      }),
    );
  } finally {
    logoutVerified = accounts.length === 2;
    for (const a of accounts) {
      try {
        const logout = await request(ca, "/api/v1/auth/logout", {
          method: "POST",
          cookie: a.cookie,
          body: {},
        });
        const after = await request(ca, "/api/v1/auth/me", {
          cookie: a.cookie,
        });
        requireCondition(
          logout.status === 200 && after.status === 401 && denied(after.data),
        );
      } catch {
        failed = true;
        logoutVerified = false;
      }
    }
  }
  console.log(
    JSON.stringify({
      profile: "restricted_account",
      transport: "trusted-loopback-HTTPS",
      requests: COUNT,
      concurrency: CONCURRENCY,
      successfulChecks: timings.length,
      failedChecks: COUNT - timings.length,
      p50Ms: timings.length ? percentile(timings, 50) : null,
      p95Ms: timings.length ? percentile(timings, 95) : null,
      logoutVerified,
      scope:
        "bounded disposable CI rehearsal only; not capacity or SLA evidence",
    }),
  );
  requireCondition(!failed && timings.length === COUNT);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run().catch(() => {
    console.error(
      "Restricted load rehearsal failed or fixture guard rejected execution",
    );
    process.exitCode = 1;
  });
