import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { db } from "../../scripts/db.mjs";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.NODE_ENV !== "development" ||
  process.env.DB_NAME !== "medisync_rebuild" ||
  process.env.DB_HOST !== "localhost" ||
  process.env.ENABLE_DEMO_DATA !== "true"
)
  throw Error("Disposable sample CI only");
const data = JSON.parse(
  await readFile(
    new URL(
      "../../database/examples/fictional-demo-dataset.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const base = "http://127.0.0.1:5000/api/v1";
async function call(path, method = "GET", body, cookies = "") {
  const r = await fetch(base + path, {
    method,
    headers: {
      Accept: "application/json",
      Origin: "http://localhost:5173",
      ...(cookies ? { Cookie: cookies } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  assert.equal(r.status, 200);
  return {
    data: (await r.json()).data,
    cookies: r.headers
      .getSetCookie()
      .map((x) => x.split(";")[0])
      .join("; "),
  };
}
async function login(email) {
  const r = await call("/auth/login", "POST", {
    email,
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.data.isDemo, true);
  return r.cookies;
}
test("real Express API reads exact imported MySQL directory, catalogs and private patient records; drafts/reviews not public", async () => {
  const c = await db();
  let map;
  try {
    const [rows] = await c.execute(
      "SELECT external_id AS externalId,internal_id AS localId FROM demo_dataset_entities WHERE dataset_id=?",
      [data.datasetId],
    );
    map = new Map(rows.map((x) => [x.externalId, Number(x.localId)]));
    assert.equal(map.size, 267);
  } finally {
    await c.end();
  }
  const compare = (actual, expected) =>
    assert.deepEqual(
      actual.map((x) => Number(x.id)).sort((a, b) => a - b),
      expected.map((x) => map.get(x.id)).sort((a, b) => a - b),
    );
  const contains = (actual, expected) => {
    const ids = new Set(actual.map((x) => Number(x.id)));
    assert.ok(expected.every((x) => ids.has(map.get(x.id))));
  };
  const doctors = (await call("/doctors")).data;
  contains(doctors, data.doctors);
  assert.ok(
    doctors
      .filter((x) => data.doctors.some((d) => map.get(d.id) === Number(x.id)))
      .every((x) => Boolean(x.isDemo) && !Boolean(x.verified)),
  );
  for (const [route, kind] of [
    ["/hospitals", "hospitals"],
    ["/pharmacies", "pharmacies"],
    ["/laboratories", "laboratories"],
    ["/insurers", "insurers"],
    ["/medicines", "medicine_catalog"],
    ["/lab-tests", "lab_test_catalog"],
  ]) {
    const visible = (await call(route)).data;
    contains(visible, data[kind]);
    assert.ok(
      visible
        .filter((x) => data[kind].some((d) => map.get(d.id) === Number(x.id)))
        .every((x) => Boolean(x.isDemo)),
    );
  }
  const p = data.patients.find(
    (p) =>
      data.appointments.some((a) => a.patientId === p.id) &&
      data.health_logs.some((h) => h.patientId === p.id),
  );
  assert.ok(p);
  const patient = await login(p.email);
  const profile = (await call("/patients/profile", "GET", undefined, patient))
    .data;
  assert.equal(profile.city, p.city);
  compare(
    (await call("/appointments", "GET", undefined, patient)).data,
    data.appointments.filter((x) => x.patientId === p.id),
  );
  const logs = (await call("/health-tracking", "GET", undefined, patient)).data;
  compare(
    logs,
    data.health_logs.filter((x) => x.patientId === p.id),
  );
  assert.ok(logs.every((x) => x.source === "patient_entered"));
  const other = data.patients.find((x) => x.id !== p.id);
  const second = await login(other.email);
  compare(
    (await call("/appointments", "GET", undefined, second)).data,
    data.appointments.filter((x) => x.patientId === other.id),
  );
  const ticketOwner = data.patients.find((p) =>
    data.support_tickets.some((t) => t.patientId === p.id),
  );
  const owner = await login(ticketOwner.email);
  const support = (await call("/support", "GET", undefined, owner)).data;
  compare(
    support,
    data.support_tickets.filter((x) => x.patientId === ticketOwner.id),
  );
  assert.ok(support.every((x) => !Boolean(x.sharedWithSupport)));
  const published = (await call("/articles")).data,
    publicReviews = (await call("/reviews")).data;
  assert.ok(
    data.help_articles.every(
      (x) => !published.some((p) => Number(p.id) === map.get(x.id)),
    ),
  );
  assert.ok(
    data.reviews.every(
      (x) => !publicReviews.some((r) => Number(r.id) === map.get(x.id)),
    ),
  );
  const admin = await login("super_admin@demo.invalid");
  const articles = (await call("/admin/articles", "GET", undefined, admin))
      .data,
    reviews = (await call("/admin/reviews", "GET", undefined, admin)).data;
  contains(articles, data.help_articles);
  contains(reviews, data.reviews);
  assert.ok(
    articles
      .filter((a) =>
        data.help_articles.some((x) => map.get(x.id) === Number(a.id)),
      )
      .every((x) => x.status === "DRAFT"),
  );
  assert.ok(
    reviews
      .filter((a) => data.reviews.some((x) => map.get(x.id) === Number(a.id)))
      .every((x) => x.status === "PENDING"),
  );
});
