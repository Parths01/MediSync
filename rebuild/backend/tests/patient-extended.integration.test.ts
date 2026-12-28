import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute } from "../src/db/database.js";
import { todayIST, occurrenceStatus } from "../src/patients/patient-extended.js";
import { deliverDueReminders, quietAt } from "../src/messaging/inapp-delivery.js";
import { escapedSearch } from "../src/search/search.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  a = request.agent(app),
  b = request.agent(app),
  ordinary = request.agent(app),
  tag = randomUUID().slice(0, 8),
  pw = "synthetic-test-password-only!";
const origin = config.CLIENT_URL,
  day = 86400000;
let patientId: number;
let uppercaseAccessCookie = "";
const today = todayIST(),
  yesterday = todayIST(Date.now() - day),
  tomorrow = todayIST(Date.now() + day);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, actor, demo] of [
    [1, a, true],
    [2, b, true],
    [3, ordinary, false],
  ] as const) {
    const email = `extended-${tag}-${i}@demo.invalid`;
    const inserted = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',?,UTC_TIMESTAMP())",
      [email, hash, "Synthetic extended patient", demo],
    );
    if (i === 1) patientId = inserted.insertId;
    const login = await actor
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email, password: pw });
    assert.equal(login.status, 200);
    if (i === 1) {
      const cookieHeaders = login.headers["set-cookie"] as unknown as string[];
      uppercaseAccessCookie =
        cookieHeaders
          .find((value) => value.startsWith("ms_access="))
          ?.split(";")[0] || "";
      assert.ok(
        uppercaseAccessCookie.length > 0,
        "Expected synthetic access cookie",
      );
    }
  }
});
after(async () => pool.end());
test("goal CRUD and overlap/owner guards, actual custom report, CSV and private PDF", async () => {
  const base = "/api/v1/health-tracking",
    payload = {
      metric: "steps",
      value: 1234,
      unit: "steps",
      measuredAt: new Date(Date.now() - day).toISOString(),
    };
  assert.equal(
    (await a.post(base).set("Origin", origin).send(payload)).status,
    201,
  );
  const goal = {
    metric: "steps",
    target: 1000,
    unit: "steps",
    direction: "at_least",
    startDate: yesterday,
    endDate: tomorrow,
  };
  const created = await a
    .post(base + "/goals")
    .set("Origin", origin)
    .send(goal);
  assert.equal(created.status, 201);
  const id = created.body.data.id;
  assert.equal(
    (
      await a
        .post(base + "/goals")
        .set("Origin", origin)
        .send(goal)
    ).status,
    409,
  );
  assert.equal(
    (
      await a
        .post(base + "/goals")
        .set("Origin", origin)
        .send({ ...goal, unit: "kg" })
    ).status,
    400,
  );
  assert.equal(
    (
      await a
        .post(base + "/goals")
        .set("Origin", origin)
        .send({ ...goal, target: null })
    ).status,
    400,
  );
  assert.equal((await ordinary.get(base + "/goals")).status, 403);
  const goals = (await a.get(base + "/goals")).body.data;
  const g = goals.find((x: any) => x.id === id);
  assert.equal(g.latestValue, 1234);
  assert.equal(g.targetMet, true);
  assert.equal(g.target, 1000);
  assert.equal((await b.get(base + "/goals")).body.data.length, 0);
  assert.equal(
    (
      await b
        .patch(base + "/goals/" + id)
        .set("Origin", origin)
        .send({ action: "archive" })
    ).status,
    404,
  );
  assert.equal(
    (
      await a
        .patch(base + "/goals/" + id)
        .set("Origin", origin)
        .send({ action: "edit", ...goal, target: 2000 })
    ).status,
    200,
  );
  assert.equal(
    (await a.get(base + "/goals")).body.data.find((x: any) => x.id === id)
      .targetMet,
    false,
  );
  const query = `?from=${yesterday}&to=${today}&metric=steps`,
    rep = await a.get(base + "/report" + query);
  assert.equal(rep.status, 200);
  assert.equal(rep.body.data.measurements.length, 1);
  assert.equal(rep.body.data.measurements[0].value, 1234);
  assert.equal(
    (await b.get(base + "/report" + query)).body.data.measurements.length,
    0,
  );
  assert.equal((await ordinary.get(base + "/report" + query)).status, 403);
  assert.equal(
    (await a.get(base + `/report?from=${today}&to=${tomorrow}`)).status,
    400,
  );
  const csv = await a.get(base + "/export.csv" + query);
  assert.equal(csv.status, 200);
  assert.match(csv.headers["content-type"], /text\/csv/);
  assert.match(csv.text, /steps,1234,steps,patient_entered/);
  assert.match(csv.headers["cache-control"], /no-store/);
  assert.ok(!csv.text.includes("@demo.invalid"));
  const pdf = await a
    .get(base + "/export.pdf" + query)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers["content-type"], /application\/pdf/);
  assert.ok(Buffer.isBuffer(pdf.body));
  assert.ok((await PDFDocument.load(pdf.body)).getPageCount() > 0);
  assert.equal(
    (
      await a
        .patch(base + "/goals/" + id)
        .set("Origin", origin)
        .send({ action: "archive" })
    ).status,
    200,
  );
  assert.equal(
    (
      await a
        .patch(base + "/goals/" + id)
        .set("Origin", origin)
        .send({ action: "edit", ...goal })
    ).status,
    409,
  );
  assert.equal(
    (await a.get(base + "/goals")).body.data.find((x: any) => x.id === id)
      .status,
    "ARCHIVED",
  );
});
test("adherence IST day, missed and snoozed metadata, recorded skip wins, private refill", async () => {
  const base = "/api/v1/reminders",
    r = await a.post(base).set("Origin", origin).send({
      medicineName: "Demo reminder example",
      doseText: "Previously instructed synthetic schedule",
      reminderTime: "00:00",
      startDate: yesterday,
      endDate: today,
    });
  assert.equal(r.status, 201);
  const key = r.body.data.id,
    query = `?from=${yesterday}&to=${today}`;
  const get = async () => (await a.get(base + "/adherence" + query)).body.data;
  let report = await get();
  assert.equal(
    report.occurrences.find(
      (x: any) => x.reminderId === key && x.date === yesterday,
    ).status,
    "MISSED",
  );
  assert.equal(
    report.occurrences.find(
      (x: any) => x.reminderId === key && x.date === today,
    ).status,
    "DUE",
  );
  assert.equal(
    (
      await b
        .post(base + "/" + key + "/snooze")
        .set("Origin", origin)
        .send({ date: today, timespanMinutes: 5 })
    ).status,
    404,
  );
  assert.equal((await ordinary.get(base + "/adherence" + query)).status, 403);
  assert.equal(
    (
      await a
        .post(base + "/" + key + "/snooze")
        .set("Origin", origin)
        .send({ date: yesterday, timespanMinutes: 5 })
    ).status,
    400,
  );
  const snooze = await a
    .post(base + "/" + key + "/snooze")
    .set("Origin", origin)
    .send({ date: today, timespanMinutes: 5 });
  if (todayIST(Date.now() + 5 * 60000) === todayIST()) {
    assert.equal(snooze.status, 200);
    assert.equal(
      (await get()).occurrences.find(
        (x: any) => x.reminderId === key && x.date === today,
      ).status,
      "SNOOZED",
    );
  } else assert.equal(snooze.status, 400);
  assert.equal(
    (
      await a
        .post(base + "/" + key + "/log")
        .set("Origin", origin)
        .send({ date: today, status: "skipped" })
    ).status,
    200,
  );
  report = await get();
  assert.equal(
    report.occurrences.find(
      (x: any) => x.reminderId === key && x.date === today,
    ).status,
    "SKIPPED",
  );
  assert.ok(report.summary.SKIPPED >= 1);
  assert.equal(
    (
      await a
        .patch(base + "/" + key + "/refill")
        .set("Origin", origin)
        .send({ refillDueDate: tomorrow })
    ).status,
    200,
  );
  assert.equal(
    (await get()).reminders.find((x: any) => x.id === key).refillDueDate,
    tomorrow,
  );
  assert.equal(
    (
      await b
        .patch(base + "/" + key + "/refill")
        .set("Origin", origin)
        .send({ refillDueDate: null })
    ).status,
    404,
  );
  assert.equal(
    (
      await a
        .patch(base + "/" + key + "/refill")
        .set("Origin", origin)
        .send({ refillDueDate: null })
    ).status,
    200,
  );
  assert.equal(
    (await get()).reminders.find((x: any) => x.id === key).refillDueDate,
    null,
  );
});

test("typed global search literal escaping, pagination and private owner isolation", async () => {
  assert.equal(escapedSearch("A!%_"), " %A!!!%!_%".trim());
  const publicResult = await request(app)
    .get("/api/v1/search")
    .query({ q: "Demo", category: "doctor", limit: 5 });
  assert.equal(publicResult.status, 200);
  assert.ok(publicResult.body.data.items.length > 0);
  assert.ok(
    publicResult.body.data.items.every(
      (x: any) => x.category === "doctor" && x.href === "/doctors",
    ),
  );
  const escaped = await request(app)
    .get("/api/v1/search")
    .query({ q: "%%", category: "doctor" });
  assert.equal(escaped.status, 200);
  assert.equal(escaped.body.data.items.length, 0);
  const title = "Demo private search " + tag;
  for (let i = 1; i <= 3; i++)
    assert.equal(
      (
        await a
          .post("/api/v1/medical-records")
          .set("Origin", origin)
          .send({
            title: title + " " + i,
            content: "Synthetic private text never in search result",
            category: "patient_note",
          })
      ).status,
      201,
    );
  const q = { q: tag, category: "record", limit: 1, page: 1 };
  const first = await a.get("/api/v1/search/private").query(q);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.items.length, 1);
  assert.equal(first.body.data.hasMore, true);
  assert.equal(first.body.data.items[0].category, "record");
  // Browser cookie path is case-sensitive, but a direct client can explicitly send the
  // authenticated cookie to the case-insensitive development route. Both must be no-store.
  const browserUppercase = await a.get("/API/V1/SEARCH/PRIVATE").query(q);
  assert.equal(browserUppercase.status, 401);
  assert.match(browserUppercase.headers["cache-control"], /no-store/);
  const uppercase = await request(app)
    .get("/API/V1/SEARCH/PRIVATE")
    .set("Cookie", uppercaseAccessCookie)
    .query(q);
  assert.equal(uppercase.status, 200);
  assert.match(uppercase.headers["cache-control"], /no-store/);
  assert.ok(!JSON.stringify(first.body).includes("Synthetic private text"));
  const next = await a.get("/api/v1/search/private").query({ ...q, page: 2 });
  assert.notEqual(next.body.data.items[0].id, first.body.data.items[0].id);
  assert.equal(
    (await b.get("/api/v1/search/private").query(q)).body.data.items.length,
    0,
  );
  assert.equal(
    (await ordinary.get("/api/v1/search/private").query(q)).status,
    403,
  );
  assert.equal(
    (await request(app).get("/api/v1/search/private").query(q)).status,
    401,
  );
  assert.equal(
    (await request(app).get("/api/v1/search").query({ q: tag })).body.data.items
      .length,
    0,
  );
});
test("local in-app delivery opt-in, quiet hours, concurrent idempotence, category inbox and read ownership", async () => {
  assert.equal(quietAt("23:40", "22:00", "06:00"), true);
  assert.equal(quietAt("06:00", "22:00", "06:00"), false);
  assert.equal(
    occurrenceStatus(
      "2020-01-01",
      "08:00",
      null,
      null,
      Date.parse("2020-01-02T00:00:00Z"),
    ),
    "MISSED",
  );
  const base = "/api/v1/notifications";
  const r = await a
    .post("/api/v1/reminders")
    .set("Origin", origin)
    .send({
      medicineName: "Demo delivery exercise " + tag,
      doseText: "Synthetic schedule",
      reminderTime: "00:00",
      startDate: today,
      endDate: today,
    });
  assert.equal(r.status, 201);
  const check = () =>
    a
      .post(base + "/check-reminders")
      .set("Origin", origin)
      .send({});
  assert.equal((await check()).body.data.createdCount, 0);
  assert.equal(
    (
      await a
        .patch(base + "/delivery-preferences")
        .set("Origin", origin)
        .send({ reminderDelivery: true, quietStart: "09:00", quietEnd: null })
    ).status,
    400,
  );
  const now = Date.now() + 19800000,
    fmt = (n: number) => new Date(n).toISOString().slice(11, 16),
    start = fmt(now - 60000),
    end = fmt(now + 120000);
  assert.equal(
    (
      await a
        .patch(base + "/delivery-preferences")
        .set("Origin", origin)
        .send({ reminderDelivery: true, quietStart: start, quietEnd: end })
    ).status,
    200,
  );
  assert.equal((await check()).body.data.createdCount, 0);
  assert.equal(
    (
      await a
        .patch(base + "/delivery-preferences")
        .set("Origin", origin)
        .send({ reminderDelivery: true, quietStart: null, quietEnd: null })
    ).status,
    200,
  );
  const [one, two] = await Promise.all([check(), check()]);
  assert.equal(one.status, 200);
  assert.equal(two.status, 200);
  assert.equal(one.body.data.createdCount + two.body.data.createdCount, 1);
  assert.equal((await check()).body.data.createdCount, 0);
  const q = { category: "reminder", unreadOnly: "true", page: 1, limit: 25 },
    inbox = (await a.get(base + "/inbox").query(q)).body.data;
  assert.equal(inbox.items.length, 1);
  assert.equal(inbox.items[0].category, "reminder");
  assert.ok(!JSON.stringify(inbox).includes(tag));
  assert.equal(
    (await b.get(base + "/inbox").query(q)).body.data.items.length,
    0,
  );
  assert.equal((await ordinary.get(base + "/inbox").query(q)).status, 403);
  const notice = inbox.items[0].id;
  assert.equal(
    (
      await b
        .patch(base + "/" + notice + "/read")
        .set("Origin", origin)
        .send({})
    ).status,
    404,
  );
  assert.equal(
    (
      await a
        .patch(base + "/" + notice + "/read")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal(
    (await a.get(base + "/inbox").query(q)).body.data.items.length,
    0,
  );
  // A due reminder snoozed by the patient must not notify until the local snooze expires.
  if (todayIST(Date.now() + 7 * 60000) === todayIST()) {
    const pending = await a
      .post("/api/v1/reminders")
      .set("Origin", origin)
      .send({
        medicineName: "Demo snoozed delivery exercise",
        doseText: "Synthetic schedule",
        reminderTime: "00:00",
        startDate: today,
        endDate: today,
      });
    assert.equal(pending.status, 201);
    const k = pending.body.data.id;
    assert.equal(
      (
        await a
          .post("/api/v1/reminders/" + k + "/snooze")
          .set("Origin", origin)
          .send({ date: today, timespanMinutes: 5 })
      ).status,
      200,
    );
    assert.equal((await check()).body.data.createdCount, 0);
    assert.equal(
      await deliverDueReminders(patientId, Date.now() + 6 * 60000),
      1,
    );
    assert.equal(
      await deliverDueReminders(patientId, Date.now() + 6 * 60000),
      0,
    );
  }
});

test("new private tracking and delivery metadata included in own bounded export", async () => {
  const own = await a.get("/api/v1/users/me/export"),
    other = await b.get("/api/v1/users/me/export");
  assert.equal(own.status, 200);
  assert.equal(other.status, 200);
  assert.ok(own.body.data.demoHealthGoals.length >= 1);
  assert.ok(own.body.data.demoReminderRefills.length >= 1);
  assert.ok(own.body.data.demoNotificationDeliveryPreferences.length === 1);
  assert.ok(own.body.data.demoReminderDeliveryReceipts.length >= 1);
  assert.equal(other.body.data.demoHealthGoals.length, 0);
  assert.equal(other.body.data.demoReminderDeliveryReceipts.length, 0);
});
