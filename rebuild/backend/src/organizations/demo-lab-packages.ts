import { Router } from "express";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import {
  id,
  date,
  canReviewRequest,
  type RequestStatus,
} from "../http/validation.js";
import { todayIST } from "../patients/patient-extended.js";
export const demoLabPackages = Router();
demoLabPackages.use(requireAuth);
const UNIT = 5000,
  PREPARATION =
    "Review the fictional request date and training status. Never enter real health information; no clinical preparation instructions or specimen collection are provided.";
const numericId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const label = z.enum(["DEMO-PACKAGE-A", "DEMO-PACKAGE-B", "DEMO-PACKAGE-C"]);
const pkgInput = z
  .object({
    labId: numericId,
    label,
    testIds: z
      .array(numericId)
      .min(2)
      .max(6)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Choose distinct catalog items",
      ),
    confirmedTraining: z.literal(true),
  })
  .strict();
const bookingInput = z
  .object({
    packageId: numericId,
    requestedDate: date,
    confirmedTraining: z.literal(true),
  })
  .strict();
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic lab package exercise only");
}
async function active(tx: Sql, u: User, write = false) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_active=TRUE AND is_demo=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Demo account unavailable");
}
async function scope(tx: Sql, u: User, labId: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.type='laboratory' AND o.is_demo=TRUE WHERE m.organization_id=? AND m.user_id=? FOR SHARE",
        [labId, u.id],
      )
    ).length
  )
    fail(404, "Synthetic laboratory membership unavailable");
}
async function audit(
  tx: Sql,
  u: User,
  action: string,
  resource: string,
  rid: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, action, resource, String(rid)],
  );
}
type Package = {
  id: number;
  labId: number;
  labName: string;
  label: z.infer<typeof label>;
  enabled: number;
  illustrativePricePaise: number;
};
type Booking = {
  id: number;
  packageId: number;
  labId: number;
  patientId: number;
  label: z.infer<typeof label>;
  requestedDate: string;
  status: RequestStatus;
  illustrativePricePaise: number;
  createdAt: string;
  updatedAt: string;
};
const packageSelect =
  "SELECT p.id,p.lab_id AS labId,o.name AS labName,p.label,p.enabled,p.illustrative_price_paise AS illustrativePricePaise FROM demo_lab_packages p JOIN organizations o ON o.id=p.lab_id AND o.type='laboratory' AND o.is_demo=TRUE";
const bookingSelect = `SELECT b.id,b.package_id AS packageId,b.lab_id AS labId,b.patient_id AS patientId,p.label,DATE_FORMAT(b.requested_date,'%Y-%m-%d') AS requestedDate,b.status,b.illustrative_price_paise AS illustrativePricePaise,${stamp("b.created_at")} AS createdAt,${stamp("b.updated_at")} AS updatedAt FROM demo_lab_package_bookings b JOIN demo_lab_packages p ON p.id=b.package_id AND p.lab_id=b.lab_id JOIN organizations o ON o.id=b.lab_id AND o.type='laboratory' AND o.is_demo=TRUE JOIN users owner ON owner.id=b.patient_id AND owner.is_demo=TRUE AND owner.is_active=TRUE AND owner.role='patient'`;
async function packageView(tx: Sql, p: Package, locked = false) {
  const items = await rows<{ testId: number; name: string | null }>(
    tx,
    "SELECT i.test_id AS testId,t.name FROM demo_lab_package_items i LEFT JOIN lab_catalog c ON c.lab_id=i.lab_id AND c.test_id=i.test_id LEFT JOIN lab_tests t ON t.id=c.test_id AND t.is_demo=TRUE WHERE i.package_id=? AND i.lab_id=? ORDER BY i.test_id LIMIT 7" +
      (locked ? " FOR SHARE" : ""),
    [p.id, p.labId],
  );
  const eligible =
    items.length >= 2 &&
    items.length <= 6 &&
    Number(p.illustrativePricePaise) === items.length * UNIT &&
    items.every((i) => i.name !== null);
  return {
    id: Number(p.id),
    labId: Number(p.labId),
    labName: p.labName,
    label: p.label,
    enabled: Boolean(p.enabled),
    eligible,
    illustrativePricePaise: Number(p.illustrativePricePaise),
    preparation: PREPARATION,
    items: items.map((i) => ({
      testId: Number(i.testId),
      name: i.name ?? "Unavailable demo catalog item",
    })),
  };
}
const bookingView = (b: Booking) => ({
  id: Number(b.id),
  packageId: Number(b.packageId),
  labId: Number(b.labId),
  label: b.label,
  requestedDate: b.requestedDate,
  status: b.status,
  illustrativePricePaise: Number(b.illustrativePricePaise),
  createdAt: b.createdAt,
  updatedAt: b.updatedAt,
});
async function pkg(tx: Sql, pid: number) {
  const [p] = await rows<Package>(
    tx,
    packageSelect + " WHERE p.id=? FOR UPDATE",
    [pid],
  );
  if (!p) fail(404, "Synthetic lab package unavailable");
  return p;
}
async function booking(tx: Sql, u: User, bid: number) {
  const [b] = await rows<Booking>(
    tx,
    bookingSelect +
      " WHERE b.id=?" +
      (u.role === "patient" ? " AND b.patient_id=?" : "") +
      " FOR UPDATE",
    u.role === "patient" ? [bid, u.id] : [bid],
  );
  if (!b) fail(404, "Synthetic package request unavailable");
  if (u.role === "lab_technician") await scope(tx, u, Number(b.labId));
  return b;
}
demoLabPackages.get("/", async (req, res) => {
  const u = current(req, "patient", "lab_technician");
  demo(u);
  z.object({}).strict().parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const isStaff = u.role === "lab_technician";
    const member = isStaff
      ? " AND EXISTS(SELECT 1 FROM organization_members om WHERE om.organization_id=o.id AND om.user_id=?)"
      : "";
    const args = isStaff ? [u.id] : [];
    const organizations = await rows<{ id: number; name: string }>(
      tx,
      "SELECT o.id,o.name FROM organizations o WHERE o.type='laboratory' AND o.is_demo=TRUE" +
        member +
        " ORDER BY o.id LIMIT 100",
      args,
    );
    const catalog = await rows<{ labId: number; testId: number; name: string }>(
      tx,
      "SELECT c.lab_id AS labId,c.test_id AS testId,t.name FROM lab_catalog c JOIN organizations o ON o.id=c.lab_id AND o.type='laboratory' AND o.is_demo=TRUE JOIN lab_tests t ON t.id=c.test_id AND t.is_demo=TRUE WHERE TRUE" +
        member +
        " ORDER BY c.lab_id,c.test_id LIMIT 200",
      args,
    );
    const found = await rows<Package>(
      tx,
      packageSelect +
        " WHERE TRUE" +
        member +
        (isStaff ? "" : " AND p.enabled=TRUE") +
        " ORDER BY p.id LIMIT 100",
      args,
    );
    const packages = [];
    for (const p of found) {
      const v = await packageView(tx, p);
      if (isStaff || v.eligible) packages.push(v);
    }
    const books = await rows<Booking>(
      tx,
      bookingSelect +
        " WHERE " +
        (isStaff ? "TRUE" + member : "b.patient_id=?") +
        " ORDER BY b.id DESC LIMIT 100",
      [u.id],
    );
    return {
      currency: "INR",
      organizations: organizations.map((x) => ({ ...x, id: Number(x.id) })),
      catalog: catalog.map((x) => ({
        ...x,
        labId: Number(x.labId),
        testId: Number(x.testId),
      })),
      packages,
      bookings: books.map(bookingView),
    };
  });
  send(res, data);
});
demoLabPackages.post("/packages", async (req, res) => {
  const u = current(req, "lab_technician");
  demo(u);
  const b = pkgInput.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    await scope(tx, u, b.labId);
    for (const tid of [...b.testIds].sort((a, b) => a - b))
      if (
        !(
          await rows(
            tx,
            "SELECT c.test_id FROM lab_catalog c JOIN lab_tests t ON t.id=c.test_id AND t.is_demo=TRUE WHERE c.lab_id=? AND c.test_id=? FOR SHARE",
            [b.labId, tid],
          )
        ).length
      )
        fail(404, "Scoped synthetic lab catalog item unavailable");
    const r = await execute(
      tx,
      "INSERT INTO demo_lab_packages(lab_id,label,illustrative_price_paise) VALUES(?,?,?)",
      [b.labId, b.label, b.testIds.length * UNIT],
    );
    for (const tid of b.testIds)
      await execute(
        tx,
        "INSERT INTO demo_lab_package_items(package_id,lab_id,test_id) VALUES(?,?,?)",
        [r.insertId, b.labId, tid],
      );
    await audit(tx, u, "create", "demo_lab_package", r.insertId);
    return packageView(tx, await pkg(tx, r.insertId), true);
  });
  send(
    res,
    data,
    "Synthetic lab package defined; no clinical preparation or price",
    201,
  );
});
demoLabPackages.patch("/packages/:id", async (req, res) => {
  const u = current(req, "lab_technician");
  demo(u);
  const pid = id.parse(req.params.id),
    b = z.object({ enabled: z.boolean() }).strict().parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const p = await pkg(tx, pid);
    await scope(tx, u, Number(p.labId));
    if (b.enabled && !(await packageView(tx, p, true)).eligible)
      fail(409, "Synthetic package catalog no longer eligible");
    await execute(tx, "UPDATE demo_lab_packages SET enabled=? WHERE id=?", [
      b.enabled,
      pid,
    ]);
    await audit(
      tx,
      u,
      b.enabled ? "enable" : "disable",
      "demo_lab_package",
      pid,
    );
    return packageView(tx, await pkg(tx, pid), true);
  });
  send(res, data, "Synthetic package availability updated");
});
demoLabPackages.post("/bookings", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = bookingInput.parse(req.body);
  if (
    b.requestedDate < todayIST() ||
    b.requestedDate > todayIST(Date.now() + 90 * 86400000)
  )
    fail(400, "Choose a demonstration date within the next 90 days");
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const p = await pkg(tx, b.packageId),
      v = await packageView(tx, p, true);
    if (!v.enabled || !v.eligible)
      fail(409, "Synthetic lab package no longer available");
    const r = await execute(
      tx,
      "INSERT INTO demo_lab_package_bookings(patient_id,package_id,lab_id,requested_date,illustrative_price_paise) VALUES(?,?,?,?,?)",
      [u.id, p.id, p.labId, b.requestedDate, v.illustrativePricePaise],
    );
    await audit(tx, u, "request", "demo_lab_package_booking", r.insertId);
    return bookingView(await booking(tx, u, r.insertId));
  });
  send(
    res,
    data,
    "Synthetic local date request created; no clinical booking, specimens or fee",
    201,
  );
});
demoLabPackages.patch("/bookings/:id/status", async (req, res) => {
  const u = current(req, "patient", "lab_technician");
  demo(u);
  const bid = id.parse(req.params.id),
    b = z
      .object({ status: z.enum(["REVIEWED", "DECLINED", "CANCELLED"]) })
      .strict()
      .parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const old = await booking(tx, u, bid);
    if (
      !canReviewRequest(
        old.status,
        b.status,
        u.role === "patient" ? "patient" : "reviewer",
      )
    )
      fail(409, "Invalid synthetic package request transition");
    if (
      b.status === "REVIEWED" &&
      !(await packageView(tx, await pkg(tx, Number(old.packageId)), true))
        .eligible
    )
      fail(409, "Synthetic package catalog no longer eligible");
    await execute(
      tx,
      "UPDATE demo_lab_package_bookings SET status=? WHERE id=?",
      [b.status, bid],
    );
    await audit(tx, u, b.status.toLowerCase(), "demo_lab_package_booking", bid);
    await execute(
      tx,
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,'Demo package request updated','Fictional administrative status only; no clinical service or fee.')",
      [old.patientId],
    );
    return bookingView(await booking(tx, u, bid));
  });
  send(res, data, "Synthetic administrative request status updated");
});
demoLabPackages.get("/bookings/:id/calendar.ics", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const bid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const b = await booking(tx, u, bid);
    if (
      !["REQUESTED", "REVIEWED"].includes(b.status) ||
      b.requestedDate < todayIST()
    )
      fail(404, "Eligible future synthetic date request not found");
    await audit(tx, u, "calendar", "demo_lab_package_booking", bid);
    return bookingView(b);
  });
  const start = data.requestedDate.replaceAll("-", ""),
    end = new Date(Date.parse(data.requestedDate) + 86400000)
      .toISOString()
      .slice(0, 10)
      .replaceAll("-", "");
  const uid =
    createHmac("sha256", config.JWT_ACCESS_SECRET)
      .update("demo-lab-package-calendar:" + bid)
      .digest("hex")
      .slice(0, 32) + "@medisync.local.invalid";
  const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MediSync//Synthetic local date exercise//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + uid,
    "DTSTAMP:" + now,
    "DTSTART;VALUE=DATE:" + start,
    "DTEND;VALUE=DATE:" + end,
    "SUMMARY:MediSync demo package date exercise",
    "STATUS:TENTATIVE",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  res.set({
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": "attachment; filename=medisync-demo-lab-package.ics",
    "Cache-Control": "no-store",
  });
  res.send(ics);
});
