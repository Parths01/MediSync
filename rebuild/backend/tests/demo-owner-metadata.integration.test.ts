import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { auth } from "../src/accounts/auth.js";
import { demoOwnerMetadata } from "../src/patients/demo-owner-metadata.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
import { errorHandler } from "../src/http/errors.js";

if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic MySQL test only");
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/v1/auth", auth);
app.use("/api/v1", demoOwnerMetadata);
app.use(errorHandler);
const owner = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  ordinary = request.agent(app);
const tag = randomUUID().slice(0, 8),
  base = "/api/v1";
async function user(
  role: string,
  label: string,
  a?: typeof owner,
  demo = true,
) {
  const email = `owner-metadata-${tag}-${label}@demo.invalid`,
    password = "synthetic-owner-metadata!";
  const uid = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, await bcrypt.hash(password, 10), "Demo fixture", role, demo],
    )
  ).insertId;
  if (a)
    assert.equal(
      (
        await a
          .post(base + "/auth/login")
          .set("Origin", config.CLIENT_URL)
          .send({ email, password })
      ).status,
      200,
    );
  return uid;
}
after(() => pool.end());
test("canonical owner metadata paginates real records without bodies, private drafts, cross-owner records or revoked support scope", async () => {
  const uid = await user("patient", "owner", owner),
    oid = await user("patient", "other", other),
    duid = await user("doctor", "doctor", doctor);
  await user("patient", "ordinary", ordinary, false);
  const supporter = await user("support_executive", "support");
  const [specialty] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(specialty);
  const did = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [duid, specialty.id],
    )
  ).insertId;
  async function appointment(patientId: number, n: number) {
    const sl = (
      await execute(
        pool,
        "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? DAY),DATE_ADD(DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? DAY),INTERVAL 30 MINUTE))",
        [did, n, n],
      )
    ).insertId;
    return (
      await execute(
        pool,
        "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','SECRET-DEMO-BODY','COMPLETED')",
        [patientId, sl],
      )
    ).insertId;
  }
  const aid = await appointment(uid, 1),
    otherAid = await appointment(oid, 2);
  for (const path of [
    "/consultations",
    "/prescriptions",
    "/documents",
    "/messages",
  ]) {
    assert.equal((await request(app).get(base + path)).status, 401);
    assert.equal((await doctor.get(base + path)).status, 403);
    assert.equal((await ordinary.get(base + path)).status, 403);
    assert.equal(
      (await owner.get(base + path).query({ patientId: oid })).status,
      400,
    );
    assert.equal(
      (await owner.get(base + path).query({ limit: 51 })).status,
      400,
    );
    const empty = await other.get(base + path);
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body.data.items, []);
  }
  for (const [path, statement] of [
    [
      "/consultations",
      "INSERT INTO consultation_demo_notes(appointment_id,author_id,title,summary,status,shared_at) VALUES(?,?,'Demo SECRET-DEMO-BODY','SECRET-DEMO-BODY',?,IF(?='SHARED',UTC_TIMESTAMP(),NULL))",
    ],
    [
      "/prescriptions",
      "INSERT INTO prescription_demo_drafts(appointment_id,author_id,label,demo_item,instructions,status,shared_at) VALUES(?,?,'Demo SECRET-DEMO-BODY','Demo SECRET-DEMO-BODY','Demo SECRET-DEMO-BODY',?,IF(?='SHARED',UTC_TIMESTAMP(),NULL))",
    ],
  ] as const) {
    const make = async (a: number, status: string) =>
      (await execute(pool, statement, [a, duid, status, status])).insertId;
    const first = await make(aid, "SHARED"),
      second = await make(aid, "SHARED");
    await make(aid, "DRAFT");
    await make(otherAid, "SHARED");
    const firstPage = await owner
      .get(base + path)
      .query({ limit: 1, sort: "oldest" });
    assert.equal(firstPage.status, 200, JSON.stringify(firstPage.body));
    assert.equal(firstPage.body.data.items[0].id, first);
    assert.deepEqual(firstPage.body.data.meta, {
      page: 1,
      limit: 1,
      total: 2,
      hasMore: true,
    });
    assert.equal(firstPage.body.data.items[0].status, "SHARED");
    assert.equal(firstPage.body.data.simulationOnly, true);
    assert.ok(!JSON.stringify(firstPage.body).includes("SECRET-DEMO-BODY"));
    const page2 = await owner
      .get(base + path)
      .query({ limit: 1, page: 2, sort: "oldest" });
    assert.equal(page2.body.data.items[0].id, second);
    assert.equal(page2.body.data.meta.hasMore, false);
    const denied = await owner
      .get(base + path)
      .query({ appointmentId: otherAid });
    assert.deepEqual(denied.body.data.items, []);
  }
  async function document(patientId: number) {
    const rid = (
      await execute(
        pool,
        "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,?,'Demo SECRET-DEMO-BODY','patient_note','SECRET-DEMO-BODY')",
        [patientId, patientId],
      )
    ).insertId;
    const id = (
      await execute(
        pool,
        "INSERT INTO record_demo_attachments(record_id,owner_id,file_name,content_text,size_bytes,sha256) VALUES(?,?,'Demo-SECRET-DEMO-BODY.txt','SECRET-DEMO-BODY',16,SHA2('SECRET-DEMO-BODY',256))",
        [rid, patientId],
      )
    ).insertId;
    return { rid, id };
  }
  const doc = await document(uid),
    otherDoc = await document(oid);
  const docs = await owner.get(base + "/documents");
  assert.equal(docs.status, 200, JSON.stringify(docs.body));
  assert.deepEqual(
    docs.body.data.items.map((r: { id: number }) => r.id),
    [doc.id],
  );
  assert.ok(!JSON.stringify(docs.body).includes("SECRET-DEMO-BODY"));
  assert.equal(
    (await owner.get(base + "/documents").query({ recordId: otherDoc.rid }))
      .body.data.meta.total,
    0,
  );
  for (const [ap, sender, role] of [
    [aid, uid, "patient"],
    [aid, duid, "doctor"],
    [otherAid, duid, "doctor"],
  ] as const)
    await execute(
      pool,
      "INSERT INTO appointment_messages(appointment_id,sender_id,sender_role,body) VALUES(?,?,?,'SECRET-DEMO-BODY')",
      [ap, sender, role],
    );
  const messages = await owner.get(base + "/messages");
  assert.equal(messages.status, 200, JSON.stringify(messages.body));
  assert.equal(messages.body.data.meta.total, 2);
  assert.ok(!JSON.stringify(messages.body).includes("SECRET-DEMO-BODY"));
  const received = await owner
    .get(base + "/messages")
    .query({ direction: "received" });
  assert.equal(received.body.data.meta.total, 1);
  assert.equal(received.body.data.items[0].direction, "received");
  assert.equal(
    (await owner.get(base + "/messages").query({ threadId: otherAid })).body
      .data.meta.total,
    0,
  );
  const ticket = (
    await execute(
      pool,
      "INSERT INTO support_tickets(user_id,subject,message) VALUES(?,'SECRET-DEMO-BODY','SECRET-DEMO-BODY')",
      [uid],
    )
  ).insertId;
  await execute(pool, "INSERT INTO support_demo_scope(ticket_id) VALUES(?)", [
    ticket,
  ]);
  await execute(
    pool,
    "INSERT INTO support_messages(ticket_id,sender_id,sender_role,body) VALUES(?,?,'support','SECRET-DEMO-BODY')",
    [ticket, supporter],
  );
  const support = await owner
    .get(base + "/messages")
    .query({ kind: "support" });
  assert.equal(support.status, 200, JSON.stringify(support.body));
  assert.equal(support.body.data.meta.total, 1);
  assert.equal(support.body.data.items[0].threadId, ticket);
  assert.ok(!JSON.stringify(support.body).includes("SECRET-DEMO-BODY"));
  await execute(pool, "DELETE FROM support_demo_scope WHERE ticket_id=?", [
    ticket,
  ]);
  assert.equal(
    (await owner.get(base + "/messages").query({ kind: "support" })).body.data
      .meta.total,
    0,
  );
});
