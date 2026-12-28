import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { crc32 } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { reportCsv, reportXlsx } from "../src/admin/report-exports.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic reporting test database required");
const app = createApp(),
  admin = request.agent(app),
  worker = request.agent(app),
  otherWorker = request.agent(app),
  owner = request.agent(app),
  ordinary = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "synthetic-reporting-test-only!",
  tag = randomUUID().slice(0, 8);
const reports = "/api/v1/admin/reports",
  analytics = "/api/v1/support-workflow/analytics",
  support = "/api/v1/support",
  assignments = "/api/v1/admin/operations/support";
const range = { from: "2020-02-29", to: "2020-02-29" };
const cohort = "2020-02-28 18:30:00",
  next = "2020-02-29 18:30:00";
let workerId: number, otherWorkerId: number, ordinaryId: number;
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, actor, role, demo] of [
    [1, admin, "super_admin", true],
    [2, worker, "support_executive", true],
    [3, otherWorker, "support_executive", true],
    [4, owner, "patient", true],
    [5, ordinary, "patient", false],
  ] as const) {
    const email = `reports-${tag}-${i}@demo.invalid`;
    const inserted = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at,created_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP(),?)",
      [
        email,
        hash,
        `Demo ${role === "patient" ? "confidential patient" : "reporting staff"} ${tag}`,
        role,
        demo,
        cohort,
      ],
    );
    if (i === 2) workerId = inserted.insertId;
    if (i === 3) otherWorkerId = inserted.insertId;
    if (i === 5) ordinaryId = inserted.insertId;
    assert.equal(
      (
        await actor
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  }
});
after(async () => pool.end());
async function ticket(shared: boolean, createdAt = cohort) {
  const r = await owner.post(support).set("Origin", origin).send({
    subject: "Demo confidential reporting subject",
    message: "Demo confidential reporting body",
    shareWithSupport: shared,
  });
  assert.equal(r.status, 201);
  const tid = Number(r.body.data.id);
  await execute(pool, "UPDATE support_tickets SET created_at=? WHERE id=?", [
    createdAt,
    tid,
  ]);
  return tid;
}
const binary = (res: any, cb: (err: Error | null, data?: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
  res.on("error", (err: Error) => cb(err));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
};
function parseStoredZip(zip: Buffer) {
  const files = new Map<string, Buffer>(),
    entries: { name: string; offset: number; crc: number; length: number }[] =
      [];
  let offset = 0;
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const localOffset = offset,
      method = zip.readUInt16LE(offset + 8),
      crc = zip.readUInt32LE(offset + 14),
      length = zip.readUInt32LE(offset + 18),
      uncompressed = zip.readUInt32LE(offset + 22),
      nameLength = zip.readUInt16LE(offset + 26),
      extra = zip.readUInt16LE(offset + 28);
    assert.equal(method, 0);
    assert.equal(length, uncompressed);
    const name = zip.subarray(offset + 30, offset + 30 + nameLength).toString();
    const begin = offset + 30 + nameLength + extra,
      data = zip.subarray(begin, begin + length);
    assert.equal(crc32(data), crc);
    assert.ok(!files.has(name));
    files.set(name, data);
    entries.push({ name, offset: localOffset, crc, length });
    offset = begin + length;
  }
  const centralStart = offset;
  for (const e of entries) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50);
    assert.equal(zip.readUInt32LE(offset + 16), e.crc);
    assert.equal(zip.readUInt32LE(offset + 20), e.length);
    assert.equal(zip.readUInt32LE(offset + 42), e.offset);
    const n = zip.readUInt16LE(offset + 28),
      x = zip.readUInt16LE(offset + 30),
      c = zip.readUInt16LE(offset + 32);
    assert.equal(zip.subarray(offset + 46, offset + 46 + n).toString(), e.name);
    offset += 46 + n + x + c;
  }
  assert.equal(zip.readUInt32LE(offset), 0x06054b50);
  assert.equal(zip.readUInt16LE(offset + 10), entries.length);
  assert.equal(zip.readUInt32LE(offset + 12), offset - centralStart);
  assert.equal(zip.readUInt32LE(offset + 16), centralStart);
  assert.equal(offset + 22, zip.length);
  return files;
}
test("real bounded aggregate cohorts, support resolution transition and consent/assignment privacy, real CSV PDF XLSX", async () => {
  const resolved = await ticket(true),
    legacy = await ticket(true),
    assignedOther = await ticket(true);
  await ticket(false);
  await ticket(true, next);
  // Test fixture only. Other non-demo and unshared records must never enter report.
  await execute(
    pool,
    "INSERT INTO support_tickets(user_id,subject,message,created_at) VALUES(?,'not shared','not shared',?)",
    [ordinaryId, cohort],
  );
  await execute(
    pool,
    "UPDATE support_tickets SET status='RESOLVED' WHERE id=?",
    [legacy],
  );
  assert.equal(
    (
      await admin
        .patch(assignments + "/" + resolved + "/assignment")
        .set("Origin", origin)
        .send({ workerId })
    ).status,
    200,
  );
  assert.equal(
    (
      await admin
        .patch(assignments + "/" + assignedOther + "/assignment")
        .set("Origin", origin)
        .send({ workerId: otherWorkerId })
    ).status,
    200,
  );
  assert.equal(
    (
      await worker
        .patch("/api/v1/support-workflow/" + resolved)
        .set("Origin", origin)
        .send({ action: "set_priority", priority: "HIGH" })
    ).status,
    200,
  );
  assert.equal(
    (
      await worker
        .patch("/api/v1/support-workflow/" + resolved)
        .set("Origin", origin)
        .send({ action: "escalate", escalation: "account_access" })
    ).status,
    200,
  );
  assert.equal(
    (
      await worker
        .patch(support + "/" + resolved + "/status")
        .set("Origin", origin)
        .send({ status: "IN_PROGRESS" })
    ).status,
    200,
  );
  assert.equal(
    (
      await worker
        .patch(support + "/" + resolved + "/status")
        .set("Origin", origin)
        .send({ status: "RESOLVED" })
    ).status,
    200,
  );
  const [timing] = await rows<{ seconds: number }>(
    pool,
    "SELECT TIMESTAMPDIFF(SECOND,t.created_at,r.resolved_at) AS seconds FROM demo_support_ticket_resolutions r JOIN support_tickets t ON t.id=r.ticket_id WHERE r.ticket_id=?",
    [resolved],
  );
  assert.ok(timing && Number(timing.seconds) > 0);
  const [missing] = await rows(
    pool,
    "SELECT ticket_id FROM demo_support_ticket_resolutions WHERE ticket_id=?",
    [legacy],
  );
  assert.equal(missing, undefined);
  const qa = await admin.get(reports).query(range);
  assert.equal(qa.status, 200);
  const data = qa.body.data;
  assert.equal(data.timezone, "Asia/Kolkata");
  assert.equal(data.basis, "createdAt_currentStatus");
  assert.equal(data.support.total, 3);
  assert.equal(data.support.open, 1);
  assert.equal(data.support.resolved, 2);
  assert.equal(data.support.resolvedWithTimestamp, 1);
  assert.equal(data.support.resolvedWithoutTimestamp, 1);
  assert.equal(data.support.averageResolutionSeconds, Number(timing.seconds));
  assert.equal(data.support.minResolutionSeconds, Number(timing.seconds));
  assert.equal(data.support.maxResolutionSeconds, Number(timing.seconds));
  const acc = data.domains.find((x: any) => x.domain === "accounts");
  assert.equal(acc.total, 4);
  assert.ok(
    acc.breakdown.some(
      (x: any) => x.status === "patient:ACTIVE" && x.count === 1,
    ),
  );
  assert.equal(
    data.domains.find((x: any) => x.domain === "sharedSupport").total,
    3,
  );
  assert.ok(data.domains.some((x: any) => x.domain === "appointments"));
  assert.ok(
    data.domains.every(
      (x: any) =>
        x.breakdown.reduce((n: number, b: any) => n + b.count, 0) === x.total,
    ),
  );
  assert.ok(!JSON.stringify(data).includes("confidential"));
  const canonical = await admin.get("/api/v1/analytics").query(range);
  assert.equal(canonical.status, 200);
  assert.deepEqual(canonical.body.data.domains, data.domains);
  assert.deepEqual(canonical.body.data.support, data.support);
  assert.equal((await owner.get("/api/v1/analytics").query(range)).status, 403);
  assert.equal(
    (await ordinary.get("/api/v1/analytics").query(range)).status,
    403,
  );
  assert.equal(
    (await admin.get("/api/v1/analytics").query({ ...range, disallowed: "x" }))
      .status,
    400,
  );

  const a = await worker.get(analytics).query(range);
  assert.equal(a.status, 200);
  assert.equal(a.body.data.total, 2);
  assert.equal(a.body.data.resolved, 2);
  assert.equal(
    a.body.data.byPriority.find((x: any) => x.priority === "HIGH").count,
    1,
  );
  const b = await otherWorker.get(analytics).query(range);
  assert.equal(b.status, 200);
  assert.equal(b.body.data.total, 2);
  assert.equal(b.body.data.resolved, 1);
  assert.equal(b.body.data.resolvedWithTimestamp, 0);
  assert.equal(b.body.data.averageResolutionSeconds, null);
  assert.equal((await worker.get(reports).query(range)).status, 403);
  assert.equal((await owner.get(analytics).query(range)).status, 403);
  assert.equal((await ordinary.get(reports).query(range)).status, 403);
  assert.equal(
    (await admin.get(reports).query({ from: "2020-02-01", to: "2020-03-03" }))
      .status,
    400,
  );
  assert.equal(
    (await admin.get(reports).query({ ...range, disallowed: "x" })).status,
    400,
  );
  assert.equal(
    (await admin.get(reports + "/download").query({ ...range, format: "html" }))
      .status,
    400,
  );
  const csv = await admin
    .get(reports + "/download")
    .query({ ...range, format: "csv" });
  assert.equal(csv.status, 200);
  assert.ok(csv.headers["content-type"].startsWith("text/csv"));
  assert.equal(csv.headers["cache-control"], "no-store");
  assert.ok(csv.text.includes('"sharedSupport","TOTAL",3'));
  assert.ok(!csv.text.includes("confidential"));
  const pdf = await admin
    .get(reports + "/download")
    .query({ ...range, format: "pdf" })
    .buffer(true)
    .parse(binary);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers["content-type"], "application/pdf");
  assert.equal(pdf.body.subarray(0, 4).toString(), "%PDF");
  assert.ok((await PDFDocument.load(pdf.body)).getPageCount() > 0);
  const workbook = await admin
    .get(reports + "/download")
    .query({ ...range, format: "xlsx" })
    .buffer(true)
    .parse(binary);
  assert.equal(workbook.status, 200);
  assert.equal(
    workbook.headers["content-type"],
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  const zip = parseStoredZip(workbook.body);
  assert.deepEqual(
    [...zip.keys()],
    [
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/worksheets/sheet1.xml",
    ],
  );
  const sheet = zip.get("xl/worksheets/sheet1.xml")!.toString();
  assert.ok(sheet.includes('t="n"><v>3</v>'));
  assert.ok(sheet.includes('t="inlineStr"'));
  assert.ok(sheet.includes("sharedSupport"));
  assert.ok(!sheet.includes("confidential"));
  assert.ok(!/<f(?:\s|>)/.test(sheet));
  assert.throws(() => reportCsv([["=formula"]]));
  assert.throws(() => reportXlsx([["@formula"]]));
  assert.equal(
    (
      await owner
        .patch(support + "/" + resolved + "/revoke-share")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal(
    (
      await rows(
        pool,
        "SELECT ticket_id FROM demo_support_ticket_resolutions WHERE ticket_id=?",
        [resolved],
      )
    ).length,
    0,
  );
  const after = await worker.get(analytics).query(range);
  assert.equal(after.status, 200);
  assert.equal(after.body.data.total, 1);
  assert.equal(after.body.data.resolvedWithTimestamp, 0);
  assert.equal(after.body.data.averageResolutionSeconds, null);
  assert.equal(
    (await admin.get(reports).query(range)).body.data.support.total,
    2,
  );
});
