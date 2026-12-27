import { test } from "node:test";
import assert from "node:assert/strict";
import { rehearsalConfig, stats } from "../../scripts/demo-load-rehearsal.mjs";
const env = {
  NODE_ENV: "test",
  DB_NAME: "medisync_rebuild_test",
  ENABLE_DEMO_DATA: "true",
  GITHUB_ACTIONS: "true",
  DEMO_LOAD_ACK: "ISOLATED_SYNTHETIC_LOAD_REHEARSAL",
  DB_HOST: "127.0.0.1",
  DEMO_LOAD_BASE_URL: "http://localhost:5000",
  CLIENT_URL: "http://localhost:5173",
  DEMO_LOAD_EMAIL: "fixture@demo.invalid",
  DEMO_LOAD_PASSWORD: "fictional-test-only",
};
test("strict CI, test database, local URL and demo credential guards", () => {
  assert.equal(rehearsalConfig(env).base, "http://127.0.0.1:5000");
  for (const change of [
    { NODE_ENV: "production" },
    { DB_NAME: "medisync_production" },
    { ENABLE_DEMO_DATA: "false" },
    { GITHUB_ACTIONS: "false" },
    { DEMO_LOAD_ACK: "" },
    { DB_HOST: "example.invalid" },
    { PRODUCTION_PROFILE: "restricted_account" },
    { DEMO_LOAD_BASE_URL: "https://localhost:5000" },
    { DEMO_LOAD_BASE_URL: "http://example.invalid:5000" },
    { DEMO_LOAD_BASE_URL: "http://127.0.0.1:5000/path" },
    { DEMO_LOAD_BASE_URL: "http://127.0.0.1:5000/?query=x" },
    { DEMO_LOAD_BASE_URL: "http://user@127.0.0.1:5000" },
    { DEMO_LOAD_BASE_URL: "http://localhost" },
    { DEMO_LOAD_BASE_URL: "http://2130706433:5000" },
    { CLIENT_URL: "http://example.invalid:5173" },
    { DEMO_LOAD_EMAIL: "unverified@example.invalid" },
    { DEMO_LOAD_PASSWORD: "" },
  ])
    assert.throws(() => rehearsalConfig({ ...env, ...change }));
});
test("actual sample summary nearest-rank percentiles and failure categories", () => {
  const out = stats([
    { ms: 10, status: 200, error: null },
    { ms: 20, status: 200, error: null },
    { ms: 30, status: 500, error: "HTTP_STATUS" },
    { ms: 40, status: null, error: "TIMEOUT" },
  ]);
  assert.deepEqual(out, {
    requests: 4,
    successes: 2,
    failures: 2,
    p50Ms: 20,
    p95Ms: 40,
    maxMs: 40,
    statusCounts: { 200: 2, 500: 1, none: 1 },
    errors: { HTTP_STATUS: 1, TIMEOUT: 1 },
  });
  assert.equal(stats([]).p95Ms, null);
});
