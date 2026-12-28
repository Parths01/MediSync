import { performance } from "node:perf_hooks";
import { mkdir, lstat, open } from "node:fs/promises";
import { constants } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const CONCURRENCY = 6,
  REPEATS = 30,
  TIMEOUT_MS = 5000,
  MAX_BYTES = 1024 * 1024;
const workload = [
  {
    key: "health_ready",
    path: "/health/ready",
    valid: (d) => d?.status === "ready",
  },
  {
    key: "indexed_search_first",
    path: "/api/v1/demo-advanced-search/public?q=Demo&category=doctor&page=1&limit=10",
    valid: (d) => page(d, 1, 10),
  },
  {
    key: "indexed_search_second",
    path: "/api/v1/demo-advanced-search/public?q=Demo&category=doctor&page=2&limit=10",
    valid: (d) => page(d, 2, 10),
  },
  {
    key: "doctor_directory",
    path: "/api/v1/doctors?city=Pune",
    valid: (d) => Array.isArray(d) && d.length <= 100,
  },
  {
    key: "own_inbox_page",
    path: "/api/v1/notifications/inbox?page=1&limit=25&unreadOnly=false",
    private: true,
    valid: (d) => page(d, 1, 25),
  },
  {
    key: "own_help_history_page",
    path: "/api/v1/demo-navigation-help?page=1&limit=25",
    private: true,
    valid: (d) => page(d, 1, 25),
  },
  {
    key: "own_long_list_first",
    path: "/api/v1/demo-owner-lists?kind=records&q=Demo%20load%20row&sort=title&page=1&limit=10",
    private: true,
    valid: (d) => longList(d, 1, "Demo load row 001"),
  },
  {
    key: "own_long_list_deep",
    path: "/api/v1/demo-owner-lists?kind=records&q=Demo%20load%20row&sort=title&page=19&limit=10",
    private: true,
    valid: (d) => longList(d, 19, "Demo load row 181"),
  },
  {
    key: "own_measurement_list_first",
    path: "/api/v1/demo-owner-lists?kind=measurements&sort=oldest&page=1&limit=10",
    private: true,
    valid: (d) => measurementList(d, 1),
  },
  {
    key: "own_measurement_list_deep",
    path: "/api/v1/demo-owner-lists?kind=measurements&sort=oldest&page=19&limit=10",
    private: true,
    valid: (d) => measurementList(d, 19),
  },
];
export function measurementList(d, expectedPage) {
  const start = (expectedPage - 1) * 10 + 1;
  return (
    d?.kind === "measurements" &&
    d.meta?.page === expectedPage &&
    d.meta?.limit === 10 &&
    d.meta?.total === 240 &&
    d.meta?.hasMore === true &&
    Array.isArray(d.items) &&
    d.items.length === 10 &&
    d.items.every(
      (x, i) =>
        x &&
        Object.keys(x).sort().join(",") === "id,observedAt,status,title" &&
        x.status === "RECORDED" &&
        x.title === "Fictional patient-entered measurement" &&
        x.observedAt ===
          new Date(Date.UTC(2026, 11, 1, 0, 0, start + i))
            .toISOString()
            .replace(".000Z", "Z"),
    )
  );
}
function longList(d, expectedPage, firstTitle) {
  return (
    d?.kind === "records" &&
    d.meta?.page === expectedPage &&
    d.meta?.limit === 10 &&
    d.meta?.total === 240 &&
    d.meta?.hasMore === true &&
    Array.isArray(d.items) &&
    d.items.length === 10 &&
    d.items[0]?.title === firstTitle &&
    d.items.every(
      (x) => x.status === "patient_note" && !Object.hasOwn(x, "content"),
    )
  );
}
function page(d, p, l) {
  return (
    d?.page === p &&
    d?.limit === l &&
    Array.isArray(d.items) &&
    d.items.length <= l &&
    typeof d.hasMore === "boolean"
  );
}
function loopbackOrigin(value) {
  if (
    typeof value !== "string" ||
    !/^http:\/\/(?:localhost|127\.0\.0\.1):[1-9]\d{0,4}\/?$/.test(value)
  )
    throw Error("EXACT_LOOPBACK_ORIGIN_REQUIRED");
  const u = new URL(value);
  if (
    u.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(u.hostname) ||
    !u.port ||
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash
  )
    throw Error("EXACT_LOOPBACK_ORIGIN_REQUIRED");
  return u.origin;
}
export function rehearsalConfig(env) {
  if (
    env.NODE_ENV !== "test" ||
    env.DB_NAME !== "medisync_rebuild_test" ||
    env.ENABLE_DEMO_DATA !== "true" ||
    env.GITHUB_ACTIONS !== "true" ||
    env.DEMO_LOAD_ACK !== "ISOLATED_SYNTHETIC_LOAD_REHEARSAL" ||
    !["localhost", "127.0.0.1"].includes(env.DB_HOST) ||
    (env.PRODUCTION_PROFILE && env.PRODUCTION_PROFILE !== "disabled")
  )
    throw Error("ISOLATED_TEST_ACK_REQUIRED");
  const raw = loopbackOrigin(env.DEMO_LOAD_BASE_URL),
    origin = loopbackOrigin(env.CLIENT_URL);
  const server = new URL(raw);
  server.hostname = "127.0.0.1"; // never DNS-resolve an arbitrary hostname
  if (
    !/^[a-z0-9._+-]+@demo\.invalid$/i.test(env.DEMO_LOAD_EMAIL ?? "") ||
    typeof env.DEMO_LOAD_PASSWORD !== "string" ||
    env.DEMO_LOAD_PASSWORD.length < 1 ||
    env.DEMO_LOAD_PASSWORD.length > 72
  )
    throw Error("SYNTHETIC_TEST_LOGIN_REQUIRED");
  return {
    base: server.origin,
    origin,
    email: env.DEMO_LOAD_EMAIL,
    password: env.DEMO_LOAD_PASSWORD,
  };
}
function percentile(sorted, p) {
  return sorted.length
    ? Math.round(sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] * 100) /
        100
    : null;
}
export function stats(results) {
  const ms = results.map((x) => x.ms).sort((a, b) => a - b),
    statusCounts = {},
    errors = {};
  for (const r of results) {
    const key = r.status === null ? "none" : String(r.status);
    statusCounts[key] = (statusCounts[key] ?? 0) + 1;
    if (r.error) errors[r.error] = (errors[r.error] ?? 0) + 1;
  }
  return {
    requests: results.length,
    successes: results.filter((r) => !r.error).length,
    failures: results.filter((r) => r.error).length,
    p50Ms: percentile(ms, 0.5),
    p95Ms: percentile(ms, 0.95),
    maxMs: percentile(ms, 1),
    statusCounts,
    errors,
  };
}
async function readJson(response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("RESPONSE_INVALID");
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw Error("RESPONSE_OVERSIZE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function headers(cfg, cookie = "") {
  return {
    Origin: cfg.origin,
    Accept: "application/json",
    ...(cookie ? { Cookie: cookie } : {}),
  };
}
async function fetchJson(cfg, path, options = {}) {
  const response = await fetch(cfg.base + path, {
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...options,
  });
  const data = await readJson(response);
  return { response, data };
}
function validEnvelope(data) {
  return data?.success === true && Object.hasOwn(data, "data");
}
async function one(cfg, item, cookie) {
  const start = performance.now();
  let status = null,
    error = null;
  try {
    const response = await fetch(cfg.base + item.path, {
      method: "GET",
      redirect: "error",
      headers: headers(cfg, item.private ? cookie : ""),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    if (status !== 200) {
      await response.body?.cancel();
      error = "HTTP_STATUS";
    } else if (
      item.private &&
      !/\bno-store\b/i.test(response.headers.get("cache-control") ?? "")
    ) {
      await response.body?.cancel();
      error = "PRIVATE_CACHE_HEADER";
    } else {
      const json = await readJson(response);
      if (!validEnvelope(json) || !item.valid(json.data))
        error = "RESPONSE_SHAPE";
    }
  } catch (e) {
    error =
      e?.name === "TimeoutError" || e?.name === "AbortError"
        ? "TIMEOUT"
        : e?.message === "RESPONSE_OVERSIZE"
          ? "RESPONSE_OVERSIZE"
          : "TRANSPORT_OR_PARSE";
  }
  return { key: item.key, ms: performance.now() - start, status, error };
}
async function save(report) {
  const root = dirname(dirname(fileURLToPath(import.meta.url))),
    directory = join(root, "ci-previews");
  await mkdir(directory, { mode: 0o700, recursive: true });
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink())
    throw Error("ARTIFACT_DIRECTORY_INVALID");
  const f = await open(
    join(directory, "demo-load-rehearsal.json"),
    constants.O_CREAT |
      constants.O_TRUNC |
      constants.O_WRONLY |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await f.writeFile(JSON.stringify(report, null, 2) + "\n", "utf8");
  } finally {
    await f.close();
  }
}
async function run() {
  const cfg = rehearsalConfig(process.env);
  const pre = await fetchJson(cfg, "/api/v1/system/capabilities", {
    headers: headers(cfg),
  });
  if (
    pre.response.status !== 200 ||
    !validEnvelope(pre.data) ||
    pre.data.data?.mode !== "educational_demo" ||
    pre.data.data?.production !== false ||
    pre.data.data?.demoEnabled !== true ||
    pre.data.data?.clinicalEnabled !== false
  )
    throw Error("SYNTHETIC_SERVER_PREFLIGHT_FAILED");
  const ready = await fetchJson(cfg, "/health/ready", {
    headers: headers(cfg),
  });
  if (
    ready.response.status !== 200 ||
    !validEnvelope(ready.data) ||
    ready.data.data?.status !== "ready"
  )
    throw Error("SERVER_NOT_READY");
  let cookie = "",
    logoutOk = false;
  const results = [],
    started = performance.now();
  try {
    const login = await fetchJson(cfg, "/api/v1/auth/login", {
      method: "POST",
      headers: { ...headers(cfg), "Content-Type": "application/json" },
      body: JSON.stringify({ email: cfg.email, password: cfg.password }),
    });
    const access = login.response.headers
      .getSetCookie()
      .filter((x) => x.startsWith("ms_access="));
    const candidate = access.length === 1 ? access[0].split(";")[0] : "";
    if (
      /^ms_access=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(
        candidate,
      )
    )
      cookie = candidate;
    if (
      login.response.status !== 200 ||
      !validEnvelope(login.data) ||
      login.data.data?.isDemo !== true ||
      login.data.data?.role !== "patient"
    )
      throw Error("SYNTHETIC_LOGIN_FAILED");
    if (!cookie) throw Error("ACCESS_COOKIE_INVALID");
    const jobs = Array.from({ length: REPEATS }, () => workload).flat();
    let i = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (i < jobs.length) {
          const item = jobs[i++];
          results.push(await one(cfg, item, cookie));
        }
      }),
    );
  } finally {
    if (cookie) {
      try {
        const r = await fetchJson(cfg, "/api/v1/auth/logout", {
          method: "POST",
          headers: {
            ...headers(cfg, cookie),
            "Content-Type": "application/json",
          },
          body: "{}",
        });
        if (r.response.status === 200 && validEnvelope(r.data)) {
          const check = await fetch(cfg.base + "/api/v1/auth/me", {
            headers: headers(cfg, cookie),
            redirect: "error",
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          await check.body?.cancel();
          logoutOk = check.status === 401;
        }
      } catch {
        logoutOk = false;
      }
      cookie = "";
    }
  }
  const measuredMs = Math.round(performance.now() - started);
  const report = {
    scope:
      "Isolated synthetic CI loopback API rehearsal; not production capacity or clinical service",
    concurrency: CONCURRENCY,
    requestTimeoutMs: TIMEOUT_MS,
    configuredRequests: REPEATS * workload.length,
    measuredWallMs: measuredMs,
    logoutOk,
    overall: stats(results),
    workloads: Object.fromEntries(
      workload.map((w) => [
        w.key,
        stats(results.filter((r) => r.key === w.key)),
      ]),
    ),
  };
  await save(report);
  console.log(
    JSON.stringify({
      configuredRequests: report.configuredRequests,
      concurrency: CONCURRENCY,
      overall: report.overall,
      logoutOk,
    }),
  );
  assert.equal(results.length, REPEATS * workload.length);
  assert.equal(report.overall.failures, 0);
  assert.equal(logoutOk, true);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  run().catch(() => {
    console.error(
      "Synthetic load rehearsal failed; inspect sanitized report if generated.",
    );
    process.exitCode = 1;
  });
}
