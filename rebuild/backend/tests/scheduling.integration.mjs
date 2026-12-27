import { test } from "node:test";
import assert from "node:assert/strict";
const base = process.env.SCHED_TEST_URL;
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.PROD_CI_FIXTURE_ACK !== "ISOLATED_DISPOSABLE_CI_DATABASE" ||
  base !== "https://localhost:5443" ||
  !process.env.NODE_EXTRA_CA_CERTS
)
  throw Error("Isolated scheduling CI only");
const pw = process.env.SCHED_TEST_PASSWORD;
async function request(path, method = "GET", body, credential = "") {
  const headers = {
    Accept: "application/json",
    Origin: base,
    ...(credential ? { Cookie: credential } : {}),
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
  };
  const response = await fetch(base + path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookies: response.headers
      .getSetCookie()
      .map((x) => x.split(";")[0])
      .join("; "),
  };
}
const api = "/api/v1/scheduling";
const call = (path, method = "GET", body, actor = "") =>
  request(api + path, method, body, actor);
async function login(key) {
  const email = process.env[key];
  assert.ok(email.endsWith("@example.invalid"));
  const r = await request("/api/v1/auth/login", "POST", {
    email,
    password: pw,
  });
  assert.equal(r.status, 200);
  return r.cookies;
}
const dateAt = (hours) =>
  new Date(
    Math.ceil((Date.now() + hours * 3600000) / 1800000) * 1800000,
  ).toISOString();
test("opt-in scheduling real TLS, provider review, exact ownership, concurrent booking and mutation guards", async () => {
  const cap = (await request("/api/v1/system/capabilities")).data.data;
  assert.equal(cap.mode, "restricted_scheduling");
  assert.equal(cap.schedulingEnabled, true);
  assert.equal(cap.clinicalEnabled, false);
  assert.equal(cap.demoEnabled, false);
  assert.equal(cap.signupEnabled, false);
  assert.equal((await request("/api/v1/medical-records")).status, 503);
  assert.equal((await request("/api/v1/integrations/status")).status, 503);
  assert.equal(
    (await request("/api/v1/auth/register", "POST", {})).status,
    503,
  );
  assert.equal((await call("/providers")).status, 200);
  assert.equal((await call("/me/bookings")).status, 401);
  const bootstrap = await request("/api/v1/auth/login", "POST", {
    email: process.env.PROD_BOOTSTRAP_API_EMAIL,
    password: process.env.PROD_BOOTSTRAP_API_PASSWORD,
  });
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.data.data.mustRotatePassword, true);
  const locked = await call(
    "/me/bookings",
    "GET",
    undefined,
    bootstrap.cookies,
  );
  assert.equal(locked.status, 403);
  assert.equal(locked.data.message, "Initial password rotation required");
  const [patient, other, doctor, doctor2, admin] = await Promise.all(
    [
      "SCHED_API_PATIENT_EMAIL",
      "SCHED_API_PATIENT_2_EMAIL",
      "SCHED_API_DOCTOR_EMAIL",
      "SCHED_API_DOCTOR_2_EMAIL",
      "SCHED_API_ADMIN_EMAIL",
    ].map(login),
  );
  assert.equal(
    (await call("/admin/providers", "GET", undefined, patient)).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/me/provider",
        "POST",
        { publicName: "Invalid", city: "Test" },
        patient,
      )
    ).status,
    403,
  );
  const r1 = await call(
      "/me/provider",
      "POST",
      { publicName: "CI API Provider One", city: "Test City" },
      doctor,
    ),
    r2 = await call(
      "/me/provider",
      "POST",
      { publicName: "CI API Provider Two", city: "Test City" },
      doctor2,
    );
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  const p1 = r1.data.data.id,
    p2 = r2.data.data.id;
  assert.equal(
    (await call("/providers")).data.data.some((x) => x.id === p1),
    false,
  );
  assert.equal(
    (await call("/me/slots", "POST", { startsAt: dateAt(48) }, doctor)).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/admin/providers/" + p1,
        "PATCH",
        { decision: "APPROVE", evidenceRef: "CI-REVIEW-001" },
        doctor,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/admin/providers/" + p1,
        "PATCH",
        { decision: "APPROVE", evidenceRef: "invalid text" },
        admin,
      )
    ).status,
    400,
  );
  for (const [p, ref] of [
    [p1, "CI-REVIEW-001"],
    [p2, "CI-REVIEW-002"],
  ])
    assert.equal(
      (
        await call(
          "/admin/providers/" + p,
          "PATCH",
          { decision: "APPROVE", evidenceRef: ref },
          admin,
        )
      ).status,
      200,
    );
  const publicList = (await call("/providers")).data.data;
  assert.equal(publicList.filter((x) => x.id === p1 || x.id === p2).length, 2);
  assert.ok(
    publicList.every(
      (x) => Object.keys(x).sort().join(",") === "city,id,publicName",
    ),
  );
  const slot = async (actor, start) => {
    const r = await call("/me/slots", "POST", { startsAt: start }, actor);
    assert.equal(r.status, 201);
    return r.data.data.id;
  };
  const a = await slot(doctor, dateAt(48)),
    b = await slot(doctor, dateAt(49)),
    c = await slot(doctor, dateAt(50)),
    d = await slot(doctor2, dateAt(48)),
    e = await slot(doctor2, dateAt(51));
  assert.equal(
    (await call("/me/slots", "POST", { startsAt: dateAt(48) }, doctor)).status,
    409,
  );
  assert.equal(
    (await call("/me/slots/" + a, "PATCH", { enabled: false }, doctor2)).status,
    404,
  );
  const double = await Promise.all([
    call("/me/bookings", "POST", { slotId: a }, patient),
    call("/me/bookings", "POST", { slotId: a }, other),
  ]);
  assert.deepEqual(double.map((x) => x.status).sort(), [201, 409]);
  const i = double.findIndex((x) => x.status === 201),
    owner = i === 0 ? patient : other,
    outsider = i === 0 ? other : patient,
    booking = double[i].data.data.id;
  assert.equal(
    (await call("/me/bookings", "POST", { slotId: d }, owner)).status,
    409,
  );
  assert.equal(
    (await call("/me/bookings", "GET", undefined, outsider)).data.data.some(
      (x) => x.id === booking,
    ),
    false,
  );
  assert.equal(
    (await call("/me/bookings/" + booking + "/cancel", "PATCH", {}, outsider))
      .status,
    404,
  );
  assert.equal(
    (await call("/me/bookings/" + booking + "/cancel", "PATCH", {}, doctor2))
      .status,
    404,
  );
  assert.equal(
    (await call("/me/slots/" + a, "PATCH", { enabled: false }, doctor)).status,
    409,
  );
  assert.equal(
    (
      await call(
        "/me/bookings/" + booking + "/reschedule",
        "PATCH",
        { slotId: e },
        owner,
      )
    ).status,
    409,
  );
  assert.equal(
    (await call("/me/bookings", "GET", undefined, owner)).data.data.find(
      (x) => x.id === booking,
    ).slotId,
    a,
  );
  assert.equal(
    (
      await call(
        "/me/bookings/" + booking + "/reschedule",
        "PATCH",
        { slotId: b },
        owner,
      )
    ).status,
    200,
  );
  const own = (
    await call("/me/bookings", "GET", undefined, owner)
  ).data.data.find((x) => x.id === booking);
  assert.equal(own.slotId, b);
  assert.equal(own.status, "BOOKED");
  const dr = (
    await call("/me/bookings", "GET", undefined, doctor)
  ).data.data.find((x) => x.id === booking);
  assert.deepEqual(
    Object.keys(dr).sort(),
    [
      "city",
      "createdAt",
      "endsAt",
      "id",
      "providerId",
      "providerAvailable",
      "publicName",
      "slotId",
      "startsAt",
      "status",
    ].sort(),
  );
  assert.equal(
    (await call("/me/bookings", "GET", undefined, doctor2)).data.data.some(
      (x) => x.id === booking,
    ),
    false,
  );
  assert.equal(
    (await call("/providers/" + p1 + "/slots")).data.data.some(
      (x) => x.id === a,
    ),
    true,
  );
  assert.equal(
    (
      await call(
        "/admin/providers/" + p1,
        "PATCH",
        { decision: "SUSPEND", evidenceRef: "CI-REVIEW-003" },
        admin,
      )
    ).status,
    200,
  );
  assert.equal(
    (await call("/providers")).data.data.some((x) => x.id === p1),
    false,
  );
  assert.equal((await call("/providers/" + p1 + "/slots")).status, 404);
  assert.equal(
    (await call("/me/bookings", "GET", undefined, owner)).data.data.find(
      (x) => x.id === booking,
    ).providerAvailable,
    false,
  );
  assert.equal(
    (await call("/me/bookings", "POST", { slotId: c }, outsider)).status,
    409,
  );
  assert.equal(
    (await call("/me/bookings/" + booking + "/cancel", "PATCH", {}, doctor))
      .status,
    200,
  );
  assert.equal(
    (await call("/me/slots/" + b, "PATCH", { enabled: false }, doctor)).status,
    200,
  );
  const totals = (await call("/admin/audit-summary", "GET", undefined, admin))
    .data.data;
  assert.ok(totals.some((x) => x.action === "BOOKING_RESCHEDULED"));
  assert.ok(
    totals.every((x) => Object.keys(x).sort().join(",") === "action,count"),
  );
  assert.equal(
    (await call("/admin/audit-summary", "GET", undefined, doctor)).status,
    403,
  );
});
