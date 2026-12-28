import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Fictional isolated DB only");
const app = createApp(),
  base = "/api/v1/demo-role-dashboard",
  origin = config.CLIENT_URL;
const roles = [
  "patient",
  "doctor",
  "hospital_admin",
  "receptionist",
  "pharmacist",
  "lab_technician",
  "ambulance_operator",
  "insurance_manager",
  "support_executive",
  "super_admin",
];
after(async () => {
  await pool.end();
});
test("every actual fictional role dashboard scoped metrics and own activity only", async () => {
  assert.equal((await request(app).get(base)).status, 401);
  for (const role of roles) {
    const a = request.agent(app),
      email = role + "@demo.invalid";
    const login = await a
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email, password: process.env.DEMO_PASSWORD });
    assert.equal(login.status, 200, role);
    const result = await a.get(base);
    assert.equal(result.status, 200, role);
    assert.equal(result.body.data.role, role);
    assert.ok(result.body.data.metrics.length > 0, role);
    for (const m of result.body.data.metrics) {
      assert.ok(m.href.startsWith("/dashboard/"));
      assert.ok(m.value === null || Number.isFinite(m.value));
      assert.notEqual(
        m.scope,
        role === "super_admin" ? "organization" : "synthetic_admin",
      );
    }
    assert.ok(
      result.body.data.activity.every(
        (x: Record<string, unknown>) =>
          !("resourceId" in x) && !("patientId" in x) && !("actorId" in x),
      ),
    );
    const [u] = await rows<{ id: number }>(
      pool,
      "SELECT id FROM users WHERE email=?",
      [email],
    );
    assert.ok(u);
    const [unread] = await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM notification_events WHERE user_id=? AND read_at IS NULL",
      [u.id],
    );
    assert.equal(result.body.data.unreadCount, Number(unread?.n ?? 0));
    if (role !== "patient")
      assert.equal(result.body.data.nextAppointment, null);
    if (role === "pharmacist") {
      const [count] = await rows<{ n: number }>(
        pool,
        "SELECT COUNT(*) AS n FROM pharmacy_requests r JOIN organization_members m ON m.organization_id=r.pharmacy_id JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='pharmacy' WHERE m.user_id=? AND r.is_demo=TRUE AND r.status='REQUESTED'",
        [u.id],
      );
      assert.equal(
        result.body.data.metrics.find(
          (x: { key: string }) => x.key === "pharmacy_open",
        ).value,
        Number(count?.n ?? 0),
      );
    }
  }
});
test("patient dashboard actual owned synthetic changes never appear in another patient's scope", async () => {
  const hash = await bcrypt.hash("fictional-dashboard-only!", 10),
    tag = randomUUID().slice(0, 8),
    agents = [request.agent(app), request.agent(app)],
    ids: number[] = [];
  for (const [i, a] of agents.entries()) {
    const email = "dashboard-" + tag + i + "@demo.invalid";
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
      [email, hash, "Demo dashboard exercise " + i],
    );
    ids.push(u.insertId);
    assert.equal(
      (
        await a
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: "fictional-dashboard-only!" })
      ).status,
      200,
    );
  }
  const [one, two] = agents;
  assert.ok(one && two);
  const notes = (x: {
    body: { data: { metrics: { key: string; value: number }[] } };
  }) => x.body.data.metrics.find((m) => m.key === "owned_notes")?.value;
  assert.equal(notes(await one.get(base)), 0);
  assert.equal(notes(await two.get(base)), 0);
  await execute(
    pool,
    "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,?,'Demo private test note','patient_note','Fictional internal test only')",
    [ids[0], ids[0]],
  );
  await execute(
    pool,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'fictional_dashboard_own','synthetic_dashboard','private-fixture-reference')",
    [ids[0]],
  );
  const actual = await one.get(base);
  assert.equal(notes(actual), 1);
  assert.equal(notes(await two.get(base)), 0);
  assert.ok(
    actual.body.data.activity.some(
      (x: { action: string }) => x.action === "fictional_dashboard_own",
    ),
  );
  assert.equal(
    JSON.stringify(actual.body.data).includes("private-fixture-reference"),
    false,
  );
  assert.equal(
    JSON.stringify((await two.get(base)).body.data).includes(
      "fictional_dashboard_own",
    ),
    false,
  );
});
