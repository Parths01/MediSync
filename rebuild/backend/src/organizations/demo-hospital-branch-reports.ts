import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id } from "../http/validation.js";
import {
  reportCsv,
  reportPdf,
  reportXlsx,
  type ReportRows,
} from "../admin/report-exports.js";
export const demoHospitalBranchReports = Router();
demoHospitalBranchReports.use(requireAuth);
const input = z
  .object({ from: date, to: date, branchId: id.optional() })
  .strict();
const downloadInput = input
  .extend({ format: z.enum(["csv", "pdf", "xlsx"]) })
  .strict();
type Range = z.infer<typeof input>;
const allocInput = z
  .object({
    branchId: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER)
      .nullable(),
    confirmedTraining: z.literal(true),
  })
  .strict();
const kind = z.enum(["ward", "equipment", "shift"]);
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic hospital reports only");
}
async function scope(tx: Sql, u: User, hid: number, write = false) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='hospital_admin' AND is_demo=TRUE AND is_active=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id],
      )
    ).length
  )
    fail(403, "Active demo hospital administrator required");
  if (
    !(
      await rows(
        tx,
        "SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.type='hospital' AND o.is_demo=TRUE WHERE m.user_id=? AND m.organization_id=? FOR SHARE",
        [u.id, hid],
      )
    ).length
  )
    fail(404, "Synthetic hospital membership unavailable");
}
function validRange(r: Range) {
  if (
    r.from < "1000-01-01" ||
    r.to > "9998-12-30" ||
    r.to < r.from ||
    Date.parse(r.to) - Date.parse(r.from) > 30 * 86400000
  )
    fail(400, "Choose an inclusive IST range of at most 31 days");
  return r;
}
const zero = () => ({
  activeDepartments: 0,
  activeStaff: 0,
  activeRooms: 0,
  wards: 0,
  beds: 0,
  availableBeds: 0,
  reservedBeds: 0,
  roomSessions: { planned: 0, completed: 0, cancelled: 0 },
  equipment: { available: 0, maintenance: 0, retired: 0 },
  maintenance: { planned: 0, completed: 0, cancelled: 0 },
  shifts: { active: 0, cancelled: 0 },
  intakeRequests: {
    requested: 0,
    reserved: 0,
    declined: 0,
    cancelled: 0,
    released: 0,
  },
  appointments: {
    pending: 0,
    confirmed: 0,
    checkedIn: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
    noShow: 0,
  },
});
type Counts = ReturnType<typeof zero>;
type Branch = {
  branchId: number;
  label: string;
  status: "ACTIVE" | "ARCHIVED";
};
const count = (n: unknown) => {
  const x = Number(n);
  if (!Number.isSafeInteger(x) || x < 0)
    fail(503, "Synthetic branch counts unavailable");
  return x;
};
type Group = { branchId: number | null; bucket: string; n: number };
const stageKey = (s: string) =>
  ({ CHECKED_IN: "checkedIn", IN_PROGRESS: "inProgress", NO_SHOW: "noShow" })[
    s
  ] ?? s.toLowerCase();
const notice =
  "Current explicit branch allocation only; date-range sessions, shifts, maintenance, intake and appointment slots. Appointments have no recorded branch and remain unassigned. No historical attribution, patient identity or clinical service claim.";
async function report(tx: Sql, u: User, hid: number, r: Range) {
  await scope(tx, u, hid);
  const found = await rows<Branch>(
    tx,
    "SELECT id AS branchId,label,status FROM demo_hospital_branches WHERE hospital_id=?" +
      (r.branchId === undefined ? "" : " AND id=?") +
      " ORDER BY id LIMIT 31",
    r.branchId === undefined ? [hid] : [hid, r.branchId],
  );
  if (r.branchId !== undefined && !found.length)
    fail(404, "Synthetic branch unavailable");
  if (found.length > 30)
    fail(413, "Select a single branch for a bounded report");
  const map = new Map<number | null, Counts>([
    [null, zero()],
    ...found.map((b) => [Number(b.branchId), zero()] as [number, Counts]),
  ]);
  async function grouped(
    sql: string,
    params: unknown[],
    apply: (c: Counts, bucket: string, n: number) => void,
  ) {
    const result = await rows<Group>(tx, sql, params);
    for (const row of result) {
      const c = map.get(row.branchId === null ? null : Number(row.branchId));
      if (c) apply(c, row.bucket, count(row.n));
    }
  }
  function nested<K extends keyof Counts>(key: K) {
    return (c: Counts, bucket: string, n: number) => {
      const target = c[key];
      if (typeof target !== "object") fail(503, "Unknown synthetic metric");
      const k = stageKey(bucket),
        dst = target as Record<string, number>;
      if (!(k in dst)) fail(503, "Unknown synthetic metric category");
      dst[k] = n;
    };
  }
  const range = [r.from, r.to];
  await grouped(
    "SELECT b.id AS branchId,'count' AS bucket,COUNT(*) AS n FROM demo_hospital_departments d JOIN demo_hospital_branches b ON b.id=d.branch_id WHERE b.hospital_id=? AND d.status='ACTIVE' GROUP BY b.id",
    [hid],
    (c, _, n) => (c.activeDepartments = n),
  );
  await grouped(
    "SELECT b.id AS branchId,'count' AS bucket,COUNT(*) AS n FROM organization_members m JOIN users u ON u.id=m.user_id AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role IN ('doctor','receptionist','hospital_admin') LEFT JOIN demo_hospital_staff_assignments a ON a.hospital_id=m.organization_id AND a.staff_id=m.user_id AND a.status='ACTIVE' LEFT JOIN demo_hospital_branches b ON b.id=a.branch_id AND b.hospital_id=m.organization_id AND b.status='ACTIVE' WHERE m.organization_id=? GROUP BY b.id",
    [hid],
    (c, _, n) => (c.activeStaff = n),
  );
  await grouped(
    "SELECT b.id AS branchId,'count' AS bucket,COUNT(*) AS n FROM demo_hospital_training_rooms r JOIN demo_hospital_branches b ON b.id=r.branch_id WHERE b.hospital_id=? AND r.status='ACTIVE' GROUP BY b.id",
    [hid],
    (c, _, n) => (c.activeRooms = n),
  );
  await grouped(
    "SELECT b.id AS branchId,s.status AS bucket,COUNT(*) AS n FROM demo_hospital_training_room_sessions s JOIN demo_hospital_training_rooms r ON r.id=s.room_id JOIN demo_hospital_branches b ON b.id=r.branch_id WHERE b.hospital_id=? AND s.session_date BETWEEN ? AND ? GROUP BY b.id,s.status",
    [hid, ...range],
    nested("roomSessions"),
  );
  await grouped(
    "SELECT b.id AS branchId,'count' AS bucket,COUNT(*) AS n FROM hospital_wards w LEFT JOIN demo_hospital_ward_branches l ON l.ward_id=w.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=w.hospital_id WHERE w.hospital_id=? AND w.is_demo=TRUE GROUP BY b.id",
    [hid],
    (c, _, n) => (c.wards = n),
  );
  const bedCounts = await rows<{
    branchId: number | null;
    n: number;
    available: number;
    reserved: number;
  }>(
    tx,
    "SELECT b.id AS branchId,COUNT(*) AS n,COALESCE(SUM(bed.maintenance=FALSE AND ri.id IS NULL),0) AS available,COALESCE(SUM(ri.id IS NOT NULL),0) AS reserved FROM hospital_beds bed JOIN hospital_wards w ON w.id=bed.ward_id AND w.is_demo=TRUE LEFT JOIN demo_hospital_ward_branches l ON l.ward_id=w.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=w.hospital_id LEFT JOIN hospital_intake_requests ri ON ri.reserved_bed=bed.id AND ri.hospital_id=w.hospital_id AND ri.is_demo=TRUE WHERE w.hospital_id=? AND bed.is_demo=TRUE GROUP BY b.id",
    [hid],
  );
  for (const row of bedCounts) {
    const c = map.get(row.branchId === null ? null : Number(row.branchId));
    if (c) {
      c.beds = count(row.n);
      c.availableBeds = count(row.available);
      c.reservedBeds = count(row.reserved);
    }
  }
  await grouped(
    "SELECT b.id AS branchId,e.status AS bucket,COUNT(*) AS n FROM demo_hospital_equipment e LEFT JOIN demo_hospital_equipment_branches l ON l.equipment_id=e.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=e.hospital_id WHERE e.hospital_id=? GROUP BY b.id,e.status",
    [hid],
    nested("equipment"),
  );
  await grouped(
    "SELECT b.id AS branchId,m.status AS bucket,COUNT(*) AS n FROM demo_hospital_maintenance m JOIN demo_hospital_equipment e ON e.id=m.equipment_id LEFT JOIN demo_hospital_equipment_branches l ON l.equipment_id=e.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=e.hospital_id WHERE e.hospital_id=? AND m.planned_date BETWEEN ? AND ? GROUP BY b.id,m.status",
    [hid, ...range],
    nested("maintenance"),
  );
  await grouped(
    "SELECT b.id AS branchId,s.status AS bucket,COUNT(*) AS n FROM demo_hospital_shifts s JOIN users u ON u.id=s.staff_id AND u.is_demo=TRUE LEFT JOIN demo_hospital_shift_branches l ON l.shift_id=s.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=s.hospital_id WHERE s.hospital_id=? AND s.shift_date BETWEEN ? AND ? GROUP BY b.id,s.status",
    [hid, ...range],
    nested("shifts"),
  );
  await grouped(
    "SELECT b.id AS branchId,i.status AS bucket,COUNT(*) AS n FROM hospital_intake_requests i JOIN users p ON p.id=i.patient_id AND p.is_demo=TRUE JOIN hospital_beds bed ON bed.id=i.bed_id AND bed.is_demo=TRUE JOIN hospital_wards w ON w.id=bed.ward_id AND w.hospital_id=i.hospital_id AND w.is_demo=TRUE LEFT JOIN demo_hospital_ward_branches l ON l.ward_id=w.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=w.hospital_id WHERE i.hospital_id=? AND i.is_demo=TRUE AND i.requested_date BETWEEN ? AND ? GROUP BY b.id,i.status",
    [hid, ...range],
    nested("intakeRequests"),
  );
  await grouped(
    "SELECT NULL AS branchId,a.status AS bucket,COUNT(*) AS n FROM appointments a JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE WHERE d.organization_id=? AND sl.starts_at>=DATE_SUB(?,INTERVAL 330 MINUTE) AND sl.starts_at<DATE_SUB(DATE_ADD(?,INTERVAL 1 DAY),INTERVAL 330 MINUTE) GROUP BY a.status",
    [hid, ...range],
    nested("appointments"),
  );
  const wards = await rows<{
    id: number;
    label: string;
    branchId: number | null;
  }>(
    tx,
    "SELECT w.id,w.name AS label,b.id AS branchId FROM hospital_wards w LEFT JOIN demo_hospital_ward_branches l ON l.ward_id=w.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=w.hospital_id WHERE w.hospital_id=? AND w.is_demo=TRUE ORDER BY w.id LIMIT 201",
    [hid],
  );
  const equipment = await rows<{
    id: number;
    label: string;
    branchId: number | null;
  }>(
    tx,
    "SELECT e.id,e.label,b.id AS branchId FROM demo_hospital_equipment e LEFT JOIN demo_hospital_equipment_branches l ON l.equipment_id=e.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=e.hospital_id WHERE e.hospital_id=? ORDER BY e.id LIMIT 201",
    [hid],
  );
  const shifts = await rows<{
    id: number;
    shiftDate: string;
    branchId: number | null;
  }>(
    tx,
    "SELECT s.id,DATE_FORMAT(s.shift_date,'%Y-%m-%d') AS shiftDate,b.id AS branchId FROM demo_hospital_shifts s JOIN users u ON u.id=s.staff_id AND u.is_demo=TRUE LEFT JOIN demo_hospital_shift_branches l ON l.shift_id=s.id LEFT JOIN demo_hospital_branches b ON b.id=l.branch_id AND b.hospital_id=s.hospital_id WHERE s.hospital_id=? AND s.shift_date BETWEEN ? AND ? ORDER BY s.id LIMIT 201",
    [hid, ...range],
  );
  const resources = <T extends { id: number; branchId: number | null }>(
    a: T[],
  ) =>
    a.slice(0, 200).map((x) => ({
      ...x,
      id: Number(x.id),
      branchId: x.branchId === null ? null : Number(x.branchId),
    }));
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','demo_hospital_branch_report',?)",
    [u.id, String(hid)],
  );
  return {
    hospitalId: hid,
    from: r.from,
    to: r.to,
    timezone: "Asia/Kolkata",
    basis: "currentExplicitAllocation",
    branches: found.map((b) => ({
      ...b,
      branchId: Number(b.branchId),
      counts: map.get(Number(b.branchId)) ?? zero(),
    })),
    unassigned: map.get(null) ?? zero(),
    resources: {
      wards: resources(wards),
      equipment: resources(equipment),
      shifts: resources(shifts),
    },
    resourcesTruncated: [wards, equipment, shifts].some((a) => a.length > 200),
    notice,
  };
}
type Report = Awaited<ReturnType<typeof report>>;
function tabular(d: Report): ReportRows {
  const out: ReportRows = [
    ["scope", "synthetic current allocation", "No clinical data"],
    ["range", "from", d.from],
    ["range", "to", d.to],
    ["range", "timezone", d.timezone],
    ["report", "hospitalId", d.hospitalId],
    ["report", "basis", "currentExplicitAllocation"],
    ["appointments", "branch attribution", "Unassigned: no recorded branch"],
  ];
  function branch(label: string, c: Counts) {
    out.push(
      [
        label,
        "staff/departments/rooms",
        c.activeStaff,
        c.activeDepartments,
        c.activeRooms,
      ],
      [
        label,
        "wards/beds/available/reserved",
        c.wards,
        c.beds,
        c.availableBeds,
        c.reservedBeds,
      ],
      [
        label,
        "room sessions planned/completed/cancelled",
        c.roomSessions.planned,
        c.roomSessions.completed,
        c.roomSessions.cancelled,
      ],
      [
        label,
        "equipment available/maintenance/retired",
        c.equipment.available,
        c.equipment.maintenance,
        c.equipment.retired,
      ],
      [
        label,
        "maintenance planned/completed/cancelled",
        c.maintenance.planned,
        c.maintenance.completed,
        c.maintenance.cancelled,
      ],
      [label, "shifts active/cancelled", c.shifts.active, c.shifts.cancelled],
      [
        label,
        "intake requested/reserved/declined",
        c.intakeRequests.requested,
        c.intakeRequests.reserved,
        c.intakeRequests.declined,
      ],
      [
        label,
        "intake cancelled/released",
        c.intakeRequests.cancelled,
        c.intakeRequests.released,
      ],
      [
        label,
        "appointments pending/confirmed/checked-in/in-progress",
        c.appointments.pending,
        c.appointments.confirmed,
        c.appointments.checkedIn,
        c.appointments.inProgress,
      ],
      [
        label,
        "appointments completed/cancelled/no-show",
        c.appointments.completed,
        c.appointments.cancelled,
        c.appointments.noShow,
      ],
    );
  }
  for (const b of d.branches) branch("Branch " + b.branchId, b.counts);
  branch("UNASSIGNED", d.unassigned);
  return out;
}
demoHospitalBranchReports.get("/:hospitalId", async (req, res) => {
  const u = current(req, "hospital_admin");
  demo(u);
  const hid = id.parse(req.params.hospitalId),
    r = validRange(input.parse(req.query));
  send(res, await transaction((tx) => report(tx, u, hid, r)));
});
demoHospitalBranchReports.get("/:hospitalId/download", async (req, res) => {
  const u = current(req, "hospital_admin");
  demo(u);
  const hid = id.parse(req.params.hospitalId),
    q = downloadInput.parse(req.query),
    r = validRange({ from: q.from, to: q.to, branchId: q.branchId });
  const data = tabular(await transaction((tx) => report(tx, u, hid, r)));
  const formats = {
    csv: { mime: "text/csv; charset=utf-8", generate: reportCsv },
    pdf: { mime: "application/pdf", generate: reportPdf },
    xlsx: {
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      generate: reportXlsx,
    },
  } as const;
  const f = formats[q.format],
    content = await f.generate(data);
  res
    .set({
      "Content-Type": f.mime,
      "Content-Disposition":
        "attachment; filename=medisync-synthetic-branch-report." + q.format,
      "Cache-Control": "no-store",
    })
    .send(content);
});
const resources = {
  ward: {
    table: "demo_hospital_ward_branches",
    fk: "ward_id",
    query:
      "SELECT id FROM hospital_wards WHERE id=? AND hospital_id=? AND is_demo=TRUE FOR UPDATE",
  },
  equipment: {
    table: "demo_hospital_equipment_branches",
    fk: "equipment_id",
    query:
      "SELECT id FROM demo_hospital_equipment WHERE id=? AND hospital_id=? FOR UPDATE",
  },
  shift: {
    table: "demo_hospital_shift_branches",
    fk: "shift_id",
    query:
      "SELECT s.id FROM demo_hospital_shifts s JOIN users u ON u.id=s.staff_id AND u.is_demo=TRUE WHERE s.id=? AND s.hospital_id=? FOR UPDATE",
  },
} as const;
demoHospitalBranchReports.patch(
  "/:hospitalId/allocations/:kind/:id",
  async (req, res) => {
    const u = current(req, "hospital_admin");
    demo(u);
    const hid = id.parse(req.params.hospitalId),
      k = kind.parse(req.params.kind),
      rid = id.parse(req.params.id),
      b = allocInput.parse(req.body),
      r = resources[k];
    await transaction(async (tx) => {
      await scope(tx, u, hid, true);
      // Explicit branch lock before resource assignment; archive and allocation
      // serialize, and no implicit link based on provider or patient identity.
      if (
        b.branchId !== null &&
        !(
          await rows(
            tx,
            "SELECT id FROM demo_hospital_branches WHERE id=? AND hospital_id=? AND status='ACTIVE' FOR UPDATE",
            [b.branchId, hid],
          )
        ).length
      )
        fail(404, "Active synthetic branch unavailable");
      if (!(await rows(tx, r.query, [rid, hid])).length)
        fail(404, "Scoped fictional resource unavailable");
      if (b.branchId === null)
        await execute(tx, `DELETE FROM ${r.table} WHERE ${r.fk}=?`, [rid]);
      else
        await execute(
          tx,
          `INSERT INTO ${r.table}(${r.fk},branch_id) VALUES(?,?) ON DUPLICATE KEY UPDATE branch_id=VALUES(branch_id)`,
          [rid, b.branchId],
        );
      await execute(
        tx,
        "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,? ,?,?)",
        [
          u.id,
          b.branchId === null ? "unassign_branch" : "assign_branch",
          "demo_branch_" + k,
          String(rid),
        ],
      );
    });
    send(
      res,
      { kind: k, id: rid, branchId: b.branchId },
      "Explicit current fictional resource allocation updated",
    );
  },
);
