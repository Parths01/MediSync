import { test } from "node:test";
import assert from "node:assert/strict";
const base = process.env.PROD_TEST_URL;
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.PROD_CI_FIXTURE_ACK !== "ISOLATED_DISPOSABLE_CI_DATABASE" ||
  base !== "https://localhost:5443" ||
  !process.env.NODE_EXTRA_CA_CERTS
)
  throw new Error(
    "Restricted production tests require isolated loopback HTTPS CI fixture",
  );
const email = process.env.PROD_TEST_EMAIL_2,
  pw = process.env.PROD_TEST_PASSWORD_2;
let cookies = "",
  firstCookies = "";
function cookieHeader(response) {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}
async function request(
  path,
  method = "GET",
  body,
  credential = cookies,
  origin = base,
) {
  const headers = { Accept: "application/json", Origin: origin };
  if (credential) headers.Cookie = credential;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(base + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: "manual",
  });
  const data = await response.json();
  return { response, data };
}
test("trusted HTTPS restricted capability and all clinical/demo/signup endpoints fail closed", async () => {
  const { response, data } = await request(
    "/api/v1/system/capabilities",
    "GET",
    undefined,
    "",
  );
  assert.equal(response.status, 200);
  assert.equal(data.data.mode, "restricted_account");
  assert.equal(data.data.production, true);
  assert.equal(data.data.clinicalEnabled, false);
  assert.equal(data.data.demoEnabled, false);
  assert.equal(data.data.signupEnabled, false);
  assert.equal(data.data.schedulingEnabled, false);
  assert.equal(
    (await request("/api/v1/scheduling/providers", "GET", undefined, ""))
      .response.status,
    503,
  );
  assert.match(
    response.headers.get("strict-transport-security") || "",
    /max-age=/,
  );
  assert.equal(
    (await request("/health/ready", "GET", undefined, "")).response.status,
    200,
  );
  for (const [path, method] of [
    ["/api/v1/auth/register", "POST"],
    ["/api/v1/appointments", "GET"],
    ["/api/v1/medical-records", "GET"],
    ["/api/v1/integrations/status", "GET"],
    ["/api/v1/emergency/info", "GET"],
    ["/api/v1/auth/mfa/status", "GET"],
    ["/api/v1/users/me/export", "GET"],
    ["/API/v1/doctors", "GET"],
    ["/openapi.json", "GET"],
  ]) {
    assert.equal(
      (await request(path, method, method === "POST" ? {} : undefined, ""))
        .response.status,
      503,
      path,
    );
  }
  assert.equal(
    (
      await request(
        "/api/v1/auth/login",
        "POST",
        { email, password: pw },
        "",
        "https://wrong.invalid",
      )
    ).response.status,
    403,
  );
});
test("verified non-demo account sign-in, secure cookies, owner private export and rotation", async () => {
  const invalid = await request(
    "/api/v1/auth/login",
    "POST",
    {
      email: "unverified@example.invalid",
      password: process.env.PROD_TEST_PASSWORD,
    },
    "",
  );
  assert.equal(invalid.response.status, 401);
  assert.equal(invalid.response.headers.getSetCookie().length, 0);
  const result = await request(
    "/api/v1/auth/login",
    "POST",
    { email, password: pw },
    "",
  );
  assert.equal(result.response.status, 200);
  assert.equal(result.data.data.isDemo, false);
  assert.equal(result.data.data.emailVerified, true);
  const set = result.response.headers.getSetCookie();
  assert.equal(set.length, 2);
  for (const c of set) {
    assert.ok(
      /;\s*Secure/i.test(c) &&
        /;\s*HttpOnly/i.test(c) &&
        /;\s*SameSite=Lax/i.test(c),
      "Required secure cookie flags missing",
    );
  }
  cookies = cookieHeader(result.response);
  const first = await request(
    "/api/v1/auth/login",
    "POST",
    {
      email: process.env.PROD_TEST_EMAIL,
      password: process.env.PROD_TEST_PASSWORD,
    },
    "",
  );
  assert.equal(first.response.status, 200);
  firstCookies = cookieHeader(first.response);
  const sessions = await request(
    "/api/v1/auth/sessions",
    "GET",
    undefined,
    firstCookies,
  );
  const target = sessions.data.data.find((x) => x.isCurrent);
  assert.ok(target);
  assert.equal(
    (
      await request(
        "/api/v1/auth/sessions/" + target.id + "/revoke",
        "PATCH",
        {},
      )
    ).response.status,
    404,
  );
  const exported = await request("/api/v1/users/me/account-export");
  assert.equal(exported.response.status, 200);
  assert.equal(exported.data.data.account.email, email);
  assert.equal(exported.data.data.scope, "account-only");
  assert.ok(
    !JSON.stringify(exported.data).includes(process.env.PROD_TEST_EMAIL),
  );
  assert.ok(
    Object.keys(exported.data.data).every((x) =>
      [
        "account",
        "scope",
        "exportedAt",
        "sessionMetadata",
        "loginHistory",
      ].includes(x),
    ),
  );
  assert.ok(!JSON.stringify(exported.data).includes("password_hash"));
  const refreshed = await request("/api/v1/auth/refresh", "POST", {});
  assert.equal(refreshed.response.status, 200);
  const old = cookies;
  cookies = cookieHeader(refreshed.response);
  assert.equal(
    (await request("/api/v1/auth/me", "GET", undefined, old)).response.status,
    401,
  );
  assert.equal((await request("/api/v1/auth/me")).response.status, 200);
  assert.equal(
    (await request("/api/v1/auth/logout-all", "POST", { password: pw }))
      .response.status,
    200,
  );
  assert.equal((await request("/api/v1/auth/me")).response.status, 401);
  assert.equal(
    (await request("/api/v1/auth/logout", "POST", {}, firstCookies)).response
      .status,
    200,
  );
});
