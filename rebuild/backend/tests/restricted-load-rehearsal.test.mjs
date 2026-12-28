import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fixtureConfig,
  percentile,
  ownerExport,
} from "../../scripts/restricted-load-rehearsal.mjs";
const fixture = {
  GITHUB_ACTIONS: "true",
  PROD_CI_FIXTURE_ACK: "ISOLATED_DISPOSABLE_CI_DATABASE",
  PROD_RESTRICTED_LOAD_ACK: "ISOLATED_LOOPBACK_RESTRICTED_ACCOUNT_LOAD",
  PROD_FIXTURE_PROFILE: "restricted_account",
  PROD_TEST_URL: "https://localhost:5443",
  RUNNER_TEMP: "/fixture",
  GITHUB_RUN_ID: "99",
  GITHUB_RUN_ATTEMPT: "1",
  NODE_EXTRA_CA_CERTS: "/fixture/medisync-prod-99-1/ca.pem",
  PROD_TEST_EMAIL: "first-account@example.invalid",
  PROD_TEST_EMAIL_2: "second-account@example.invalid",
  PROD_TEST_PASSWORD: "a".repeat(48),
  PROD_TEST_PASSWORD_2: "b".repeat(48),
};
test("restricted load refuses non-isolated or altered fixture settings", () => {
  assert.equal(fixtureConfig(fixture).caPath, fixture.NODE_EXTRA_CA_CERTS);
  for (const [key, value] of Object.entries({
    GITHUB_ACTIONS: "false",
    PROD_CI_FIXTURE_ACK: "",
    PROD_RESTRICTED_LOAD_ACK: "",
    PROD_FIXTURE_PROFILE: "restricted_scheduling",
    PROD_TEST_URL: "https://example.invalid",
    RUNNER_TEMP: "relative",
    GITHUB_RUN_ID: "../bad",
    NODE_EXTRA_CA_CERTS: "/other.pem",
    NODE_TLS_REJECT_UNAUTHORIZED: "0",
    PROD_TEST_EMAIL: "live@example.invalid",
    PROD_TEST_PASSWORD: "not-a-fixture-secret",
    PROD_TEST_PASSWORD_2: fixture.PROD_TEST_PASSWORD,
  })) {
    assert.throws(() => fixtureConfig({ ...fixture, [key]: value }));
  }
});
test("nearest-rank latency and owner-only export validation", () => {
  assert.equal(percentile([5, 1, 4, 3, 2], 50), 3);
  assert.equal(percentile([5, 1, 4, 3, 2], 95), 5);
  assert.throws(() => percentile([], 50));
  const own = { id: 1, email: "own@example.invalid" },
    other = { id: 2, email: "other@example.invalid" };
  const body = {
    success: true,
    data: {
      account: { ...own, isDemo: false, emailVerified: true },
      scope: "account-only",
      sessionMetadata: [],
      loginHistory: [],
    },
  };
  assert.equal(ownerExport(body, own, other), true);
  assert.equal(ownerExport(body, other, own), false);
  assert.equal(
    ownerExport(
      {
        ...body,
        data: { ...body.data, loginHistory: [{ email: other.email }] },
      },
      own,
      other,
    ),
    false,
  );
  assert.equal(
    ownerExport(
      {
        ...body,
        data: {
          ...body.data,
          account: { ...body.data.account, passwordHash: "x" },
        },
      },
      own,
      other,
    ),
    false,
  );
});
