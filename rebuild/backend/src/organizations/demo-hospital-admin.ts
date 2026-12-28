import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import {
  current,
  requireAuth,
  type AuthRequest,
  type User,
} from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
export const demoHospitalAdmin = Router();
demoHospitalAdmin.use(requireAuth);
function actor(req: AuthRequest) {
  const u = current(req, "hospital_admin");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic hospital administration only");
  return u;
}
async function scope(tx: Sql, u: User, hid: number, write = false) {
  if (
    !(
      await rows(
        tx,
        `SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id JOIN users actor ON actor.id=m.user_id WHERE o.id=? AND m.user_id=? AND o.type='hospital' AND o.is_demo=TRUE AND actor.is_demo=TRUE AND actor.is_active=TRUE AND actor.role='hospital_admin' ${write ? "FOR UPDATE" : "FOR SHARE"}`,
        [hid, u.id],
      )
    ).length
  )
    fail(404, "Synthetic hospital workspace not found");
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
const label = (kind: string) =>
  z
    .string()
    .trim()
    .max(100)
    .regex(new RegExp(`^Demo ${kind} [A-Za-z0-9][A-Za-z0-9 -]{0,70}$`));
const city = z.enum([
  "Pune",
  "Mumbai",
  "Bengaluru",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Kolkata",
  "Jaipur",
  "Nagpur",
  "Ahmedabad",
]);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const today = (n = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + n * 86400000)
    .toISOString()
    .slice(0, 10);
const dateRange = (d: string) => {
  if (d < today() || d > today(90))
    fail(400, "Choose today through 90 IST days");
};
const settingsBody = z
  .object({
    appointmentsOpen: z.boolean(),
    trainingIntakeOpen: z.boolean(),
    staffSchedulingOpen: z.boolean(),
  })
  .strict();
async function branch(tx: Sql, hid: number, bid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM demo_hospital_branches WHERE id=? AND hospital_id=? AND status='ACTIVE' FOR UPDATE",
        [bid, hid],
      )
    ).length
  )
    fail(404, "Active synthetic branch not found");
}
async function room(tx: Sql, hid: number, rid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT r.id FROM demo_hospital_training_rooms r JOIN demo_hospital_branches b ON b.id=r.branch_id WHERE r.id=? AND b.hospital_id=? AND b.status='ACTIVE' AND r.status='ACTIVE' FOR UPDATE",
        [rid, hid],
      )
    ).length
  )
    fail(404, "Active synthetic room not found");
}
const bd =
  " FROM demo_hospital_departments d JOIN demo_hospital_branches b ON b.id=d.branch_id";
const roomsFrom =
  " FROM demo_hospital_training_rooms r JOIN demo_hospital_branches b ON b.id=r.branch_id";
demoHospitalAdmin.get("/organizations", async (req, res) => {
  const u = actor(req);
  send(
    res,
    await transaction(async (tx) =>
      rows(
        tx,
        "SELECT o.id,o.name FROM organizations o JOIN organization_members m ON m.organization_id=o.id JOIN users a ON a.id=m.user_id WHERE m.user_id=? AND o.type='hospital' AND o.is_demo=TRUE AND a.is_demo=TRUE AND a.is_active=TRUE AND a.role='hospital_admin' ORDER BY o.id LIMIT 100 FOR SHARE",
        [u.id],
      ),
    ),
  );
});
// A separate bounded view preserves the original dashboard response while
// letting admins retrieve the entire scoped synthetic staff roster.
demoHospitalAdmin.get("/:hospitalId/staff", async (req, res) => {
  const u = actor(req),
    hid = id.parse(req.params.hospitalId);
  const q = listQuery
    .extend({
      role: z.enum(["doctor", "receptionist", "hospital_admin"]).optional(),
      branchId: id.optional(),
    })
    .strict()
    .parse(req.query);
  if (
    q.status &&
    !["all", "ACTIVE", "RELEASED", "UNASSIGNED"].includes(q.status)
  )
    fail(400, "Unsupported staff assignment status");
  const data = await transaction(async (tx) => {
    await scope(tx, u, hid);
    if (
      q.branchId !== undefined &&
      !(
        await rows(
          tx,
          "SELECT id FROM demo_hospital_branches WHERE id=? AND hospital_id=? FOR SHARE",
          [q.branchId, hid],
        )
      ).length
    )
      fail(404, "Scoped synthetic branch unavailable");
    let source =
      "SELECT s.id,s.display_name AS title,CASE WHEN b.id IS NULL OR d.id IS NULL THEN 'UNASSIGNED' ELSE a.status END AS status,GREATEST(s.updated_at,COALESCE(a.updated_at,s.updated_at)) AS observedAt,s.role,CASE WHEN d.id IS NOT NULL THEN b.id ELSE NULL END AS branchId,CASE WHEN d.id IS NOT NULL THEN b.label ELSE NULL END AS branchLabel,d.id AS departmentId,d.label AS departmentLabel FROM organization_members m JOIN users s ON s.id=m.user_id AND s.is_demo=TRUE AND s.is_active=TRUE AND s.role IN ('doctor','receptionist','hospital_admin') LEFT JOIN demo_hospital_staff_assignments a ON a.hospital_id=m.organization_id AND a.staff_id=s.id LEFT JOIN demo_hospital_branches b ON b.id=a.branch_id AND b.hospital_id=m.organization_id LEFT JOIN demo_hospital_departments d ON d.id=a.department_id AND d.branch_id=b.id WHERE m.organization_id=?";
    const args: unknown[] = [hid];
    if (q.role) {
      source += " AND s.role=?";
      args.push(q.role);
    }
    if (q.branchId !== undefined) {
      source += " AND b.id=? AND d.id IS NOT NULL";
      args.push(q.branchId);
    }
    return scopedPage(
      tx,
      source,
      args,
      q,
      "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt,x.role,x.branchId,x.branchLabel,x.departmentId,x.departmentLabel",
    );
  });
  send(res, data);
});
demoHospitalAdmin.get("/:hospitalId", async (req, res) => {
  const u = actor(req),
    hid = id.parse(req.params.hospitalId);
  const value = await transaction(async (tx) => {
    await scope(tx, u, hid);
    const branches = await rows(
      tx,
      "SELECT b.id,b.label,b.city,b.status,(SELECT COUNT(*) FROM demo_hospital_staff_assignments a JOIN users s ON s.id=a.staff_id WHERE a.branch_id=b.id AND a.status='ACTIVE' AND s.is_active=TRUE AND s.is_demo=TRUE) AS activeStaffCount,(SELECT COUNT(*) FROM demo_hospital_departments d WHERE d.branch_id=b.id AND d.status='ACTIVE') AS departmentCount,(SELECT COUNT(*) FROM demo_hospital_training_rooms r WHERE r.branch_id=b.id AND r.status='ACTIVE') AS roomCount FROM demo_hospital_branches b WHERE b.hospital_id=? ORDER BY b.id LIMIT 100",
      [hid],
    );
    const departments = await rows(
      tx,
      "SELECT d.id,d.branch_id AS branchId,d.label,d.type,d.status,(SELECT COUNT(*) FROM demo_hospital_staff_assignments a JOIN users s ON s.id=a.staff_id WHERE a.department_id=d.id AND a.status='ACTIVE' AND s.is_active=TRUE AND s.is_demo=TRUE) AS activeStaffCount" +
        bd +
        " WHERE b.hospital_id=? ORDER BY d.id LIMIT 200",
      [hid],
    );
    const h = await rows<{
      day: number;
      closed: number;
      opensAt: string | null;
      closesAt: string | null;
    }>(
      tx,
      "SELECT `day` AS `day`,closed,TIME_FORMAT(opens_at,'%H:%i') AS opensAt,TIME_FORMAT(closes_at,'%H:%i') AS closesAt FROM demo_hospital_hours WHERE hospital_id=? ORDER BY `day`",
      [hid],
    );
    const hours = h.map((x) => ({ ...x, closed: Boolean(x.closed) }));
    const [st] = await rows<{
      appointmentsOpen: number;
      trainingIntakeOpen: number;
      staffSchedulingOpen: number;
    }>(
      tx,
      "SELECT appointments_open AS appointmentsOpen,training_intake_open AS trainingIntakeOpen,staff_scheduling_open AS staffSchedulingOpen FROM demo_hospital_service_settings WHERE hospital_id=?",
      [hid],
    );
    const settings = st
      ? {
          appointmentsOpen: Boolean(st.appointmentsOpen),
          trainingIntakeOpen: Boolean(st.trainingIntakeOpen),
          staffSchedulingOpen: Boolean(st.staffSchedulingOpen),
        }
      : {
          appointmentsOpen: true,
          trainingIntakeOpen: true,
          staffSchedulingOpen: true,
        };
    const staff = await rows(
      tx,
      "SELECT s.id,s.display_name AS displayName,s.role FROM organization_members m JOIN users s ON s.id=m.user_id WHERE m.organization_id=? AND s.is_active=TRUE AND s.is_demo=TRUE AND s.role IN ('doctor','receptionist','hospital_admin') ORDER BY s.id LIMIT 200",
      [hid],
    );
    const staffAssignments = await rows(
      tx,
      "SELECT a.staff_id AS staffId,a.branch_id AS branchId,a.department_id AS departmentId,a.status FROM demo_hospital_staff_assignments a JOIN users s ON s.id=a.staff_id AND s.is_active=TRUE AND s.is_demo=TRUE WHERE a.hospital_id=? ORDER BY a.staff_id LIMIT 200",
      [hid],
    );
    const equipment = await rows(
      tx,
      "SELECT id,label,status FROM demo_hospital_equipment WHERE hospital_id=? ORDER BY id DESC LIMIT 100",
      [hid],
    );
    const maintenance = await rows(
      tx,
      "SELECT m.id,m.equipment_id AS equipmentId,DATE_FORMAT(m.planned_date,'%Y-%m-%d') AS plannedDate,m.status FROM demo_hospital_maintenance m JOIN demo_hospital_equipment e ON e.id=m.equipment_id WHERE e.hospital_id=? ORDER BY m.id DESC LIMIT 100",
      [hid],
    );
    const rooms = await rows(
      tx,
      "SELECT r.id,r.branch_id AS branchId,r.label,r.status" +
        roomsFrom +
        " WHERE b.hospital_id=? ORDER BY r.id LIMIT 100",
      [hid],
    );
    const roomSessions = await rows(
      tx,
      "SELECT s.id,s.room_id AS roomId,DATE_FORMAT(s.session_date,'%Y-%m-%d') AS date,TIME_FORMAT(s.starts_at,'%H:%i') AS startsAt,TIME_FORMAT(s.ends_at,'%H:%i') AS endsAt,s.status FROM demo_hospital_training_room_sessions s JOIN demo_hospital_training_rooms r ON r.id=s.room_id JOIN demo_hospital_branches b ON b.id=r.branch_id WHERE b.hospital_id=? ORDER BY s.id DESC LIMIT 100",
      [hid],
    );
    const [summary] = await rows(
      tx,
      "SELECT (SELECT COUNT(*) FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND u.is_active=TRUE AND u.is_demo=TRUE) AS staffCount,(SELECT COUNT(*) FROM demo_hospital_shifts sh JOIN users u ON u.id=sh.staff_id WHERE sh.hospital_id=? AND sh.status='ACTIVE' AND sh.shift_date>=DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)) AND u.is_active=TRUE AND u.is_demo=TRUE) AS activeShiftCount,(SELECT COUNT(*) FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id WHERE w.hospital_id=? AND w.is_demo=TRUE AND b.is_demo=TRUE AND b.maintenance=FALSE AND NOT EXISTS(SELECT 1 FROM hospital_intake_requests i WHERE i.reserved_bed=b.id)) AS availableBeds,(SELECT COUNT(*) FROM hospital_intake_requests i WHERE i.hospital_id=? AND i.is_demo=TRUE AND i.status='RESERVED') AS reservedBeds,(SELECT COUNT(*) FROM demo_hospital_maintenance m JOIN demo_hospital_equipment e ON e.id=m.equipment_id WHERE e.hospital_id=? AND m.status='PLANNED') AS maintenancePending,(SELECT COUNT(*) FROM demo_hospital_training_room_sessions s JOIN demo_hospital_training_rooms r ON r.id=s.room_id JOIN demo_hospital_branches b ON b.id=r.branch_id WHERE b.hospital_id=? AND s.status='PLANNED') AS plannedRoomSessions",
      [hid, hid, hid, hid, hid, hid],
    );
    return {
      branches,
      departments,
      hours,
      settings,
      staff,
      staffAssignments,
      equipment,
      maintenance,
      rooms,
      roomSessions,
      summary,
    };
  });
  send(res, value);
});
const p = (req: AuthRequest) => ({
  u: actor(req),
  hid: id.parse(req.params.hospitalId),
});
function post(
  path: string,
  parse: (x: unknown) => unknown,
  fn: (tx: Sql, hid: number, b: any) => Promise<number>,
  resource: string,
) {
  demoHospitalAdmin.post("/:hospitalId/" + path, async (req, res) => {
    const { u, hid } = p(req),
      b = parse(req.body);
    const result = await transaction(async (tx) => {
      await scope(tx, u, hid, true);
      const rid = await fn(tx, hid, b);
      await audit(tx, u, "create", resource, rid);
      return rid;
    });
    send(res, { id: result }, "Synthetic administration record only", 201);
  });
}
post(
  "branches",
  (x) =>
    z
      .object({ label: label("Branch"), city })
      .strict()
      .parse(x),
  async (tx, h, b) =>
    (
      await execute(
        tx,
        "INSERT INTO demo_hospital_branches(hospital_id,label,city) VALUES(?,?,?)",
        [h, b.label, b.city],
      )
    ).insertId,
  "demo_hospital_branch",
);
post(
  "departments",
  (x) =>
    z
      .object({
        branchId: id,
        label: label("Department"),
        type: z.enum([
          "administration",
          "outpatient_training",
          "lab_training",
          "facility",
        ]),
      })
      .strict()
      .parse(x),
  async (tx, h, b) => {
    await branch(tx, h, b.branchId);
    return (
      await execute(
        tx,
        "INSERT INTO demo_hospital_departments(branch_id,label,type) VALUES(?,?,?)",
        [b.branchId, b.label, b.type],
      )
    ).insertId;
  },
  "demo_hospital_department",
);
post(
  "rooms",
  (x) =>
    z
      .object({ branchId: id, label: label("Room") })
      .strict()
      .parse(x),
  async (tx, h, b) => {
    await branch(tx, h, b.branchId);
    return (
      await execute(
        tx,
        "INSERT INTO demo_hospital_training_rooms(branch_id,label) VALUES(?,?)",
        [b.branchId, b.label],
      )
    ).insertId;
  },
  "demo_hospital_room",
);
post(
  "maintenance",
  (x) => z.object({ equipmentId: id, plannedDate: date }).strict().parse(x),
  async (tx, h, b) => {
    dateRange(b.plannedDate);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM demo_hospital_equipment WHERE id=? AND hospital_id=? AND status<>'RETIRED' FOR UPDATE",
          [b.equipmentId, h],
        )
      ).length
    )
      fail(404, "Synthetic equipment not found");
    return (
      await execute(
        tx,
        "INSERT INTO demo_hospital_maintenance(equipment_id,planned_date) VALUES(?,?)",
        [b.equipmentId, b.plannedDate],
      )
    ).insertId;
  },
  "demo_hospital_maintenance",
);
post(
  "room-sessions",
  (x) =>
    z
      .object({ roomId: id, date, startsAt: time, endsAt: time })
      .strict()
      .parse(x),
  async (tx, h, b) => {
    dateRange(b.date);
    if (b.endsAt <= b.startsAt) fail(400, "Choose an increasing time period");
    await room(tx, h, b.roomId);
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_hospital_training_room_sessions WHERE room_id=? AND session_date=? AND status='PLANNED' AND starts_at<? AND ends_at>? FOR UPDATE",
          [b.roomId, b.date, b.endsAt, b.startsAt],
        )
      ).length
    )
      fail(409, "Training room period overlaps");
    return (
      await execute(
        tx,
        "INSERT INTO demo_hospital_training_room_sessions(room_id,session_date,starts_at,ends_at) VALUES(?,?,?,?)",
        [b.roomId, b.date, b.startsAt, b.endsAt],
      )
    ).insertId;
  },
  "demo_hospital_room_session",
);
demoHospitalAdmin.patch("/:hospitalId/hours", async (req, res) => {
  const { u, hid } = p(req),
    b = z
      .object({
        day: z.number().int().min(0).max(6),
        closed: z.boolean(),
        opensAt: time.nullable(),
        closesAt: time.nullable(),
      })
      .strict()
      .parse(req.body);
  if (
    b.closed
      ? b.opensAt !== null || b.closesAt !== null
      : !b.opensAt || !b.closesAt || b.opensAt >= b.closesAt
  )
    fail(400, "Choose valid local IST hours or closed");
  await transaction(async (tx) => {
    await scope(tx, u, hid, true);
    await execute(
      tx,
      "INSERT INTO demo_hospital_hours(hospital_id,`day`,closed,opens_at,closes_at) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE closed=VALUES(closed),opens_at=VALUES(opens_at),closes_at=VALUES(closes_at)",
      [hid, b.day, b.closed, b.opensAt, b.closesAt],
    );
    await audit(tx, u, "edit", "demo_hospital_hours", hid);
  });
  send(res, b);
});
demoHospitalAdmin.patch("/:hospitalId/settings", async (req, res) => {
  const { u, hid } = p(req),
    b = settingsBody.parse(req.body);
  await transaction(async (tx) => {
    await scope(tx, u, hid, true);
    await execute(
      tx,
      "INSERT INTO demo_hospital_service_settings(hospital_id,appointments_open,training_intake_open,staff_scheduling_open) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE appointments_open=VALUES(appointments_open),training_intake_open=VALUES(training_intake_open),staff_scheduling_open=VALUES(staff_scheduling_open)",
      [hid, b.appointmentsOpen, b.trainingIntakeOpen, b.staffSchedulingOpen],
    );
    await audit(tx, u, "edit", "demo_hospital_settings", hid);
  });
  send(
    res,
    b,
    "Local synthetic workflow gates affect only future training actions; no real hospital operation",
  );
});
demoHospitalAdmin.patch(
  "/:hospitalId/staff-assignments/:staffId",
  async (req, res) => {
    const { u, hid } = p(req),
      sid = id.parse(req.params.staffId),
      b = z.object({ branchId: id, departmentId: id }).strict().parse(req.body);
    await transaction(async (tx) => {
      await scope(tx, u, hid, true);
      await branch(tx, hid, b.branchId);
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM demo_hospital_departments WHERE id=? AND branch_id=? AND status='ACTIVE' FOR UPDATE",
            [b.departmentId, b.branchId],
          )
        ).length
      )
        fail(404, "Synthetic department not found");
      if (
        !(
          await rows(
            tx,
            "SELECT s.id FROM organization_members m JOIN users s ON s.id=m.user_id WHERE m.organization_id=? AND s.id=? AND s.is_demo=TRUE AND s.is_active=TRUE AND s.role IN ('doctor','receptionist','hospital_admin') FOR SHARE",
            [hid, sid],
          )
        ).length
      )
        fail(404, "Synthetic staff member not found");
      await execute(
        tx,
        "INSERT INTO demo_hospital_staff_assignments(hospital_id,staff_id,branch_id,department_id) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE branch_id=VALUES(branch_id),department_id=VALUES(department_id),status='ACTIVE'",
        [hid, sid, b.branchId, b.departmentId],
      );
      await audit(tx, u, "assign", "demo_hospital_staff", sid);
    });
    send(res, { staffId: sid, ...b, status: "ACTIVE" });
  },
);
demoHospitalAdmin.delete(
  "/:hospitalId/staff-assignments/:staffId",
  async (req, res) => {
    const { u, hid } = p(req),
      sid = id.parse(req.params.staffId);
    await transaction(async (tx) => {
      await scope(tx, u, hid, true);
      if (
        !(
          await execute(
            tx,
            "UPDATE demo_hospital_staff_assignments SET status='RELEASED' WHERE hospital_id=? AND staff_id=? AND status='ACTIVE'",
            [hid, sid],
          )
        ).affectedRows
      )
        fail(404, "Active synthetic assignment not found");
      await audit(tx, u, "release", "demo_hospital_staff", sid);
    });
    send(res, { released: true });
  },
);
for (const [segment, table, source, resource] of [
  [
    "maintenance",
    "demo_hospital_maintenance",
    "demo_hospital_maintenance m JOIN demo_hospital_equipment e ON e.id=m.equipment_id",
    "demo_hospital_maintenance",
  ],
  [
    "room-sessions",
    "demo_hospital_training_room_sessions",
    "demo_hospital_training_room_sessions m JOIN demo_hospital_training_rooms r ON r.id=m.room_id JOIN demo_hospital_branches e ON e.id=r.branch_id",
    "demo_hospital_room_session",
  ],
] as const) {
  demoHospitalAdmin.patch(
    "/:hospitalId/" + segment + "/:id",
    async (req, res) => {
      const { u, hid } = p(req),
        rid = id.parse(req.params.id),
        b = z
          .object({ status: z.enum(["COMPLETED", "CANCELLED"]) })
          .strict()
          .parse(req.body);
      await transaction(async (tx) => {
        await scope(tx, u, hid, true);
        const [r] = await rows<{ status: string; canComplete: number }>(
          tx,
          `SELECT m.status,${segment === "room-sessions" ? "TIMESTAMP(m.session_date,m.ends_at)<=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)" : "1"} AS canComplete FROM ${source} WHERE m.id=? AND e.hospital_id=? FOR UPDATE`,
          [rid, hid],
        );
        if (!r) fail(404, "Synthetic training record not found");
        if (r.status !== "PLANNED")
          fail(409, "Training record already terminal");
        if (b.status === "COMPLETED" && !r.canComplete)
          fail(409, "Training room period has not ended");
        await execute(tx, `UPDATE ${table} SET status=? WHERE id=?`, [
          b.status,
          rid,
        ]);
        await audit(tx, u, "transition", resource, rid);
      });
      send(res, { id: rid, status: b.status });
    },
  );
}
for (const [segment, table, source, block, resource] of [
  [
    "branches",
    "demo_hospital_branches",
    "demo_hospital_branches x",
    "(SELECT COUNT(*) FROM demo_hospital_departments d WHERE d.branch_id=x.id AND d.status='ACTIVE')+(SELECT COUNT(*) FROM demo_hospital_training_rooms r WHERE r.branch_id=x.id AND r.status='ACTIVE')+(SELECT COUNT(*) FROM demo_hospital_staff_assignments a WHERE a.branch_id=x.id AND a.status='ACTIVE')+(SELECT COUNT(*) FROM demo_hospital_ward_branches l WHERE l.branch_id=x.id)+(SELECT COUNT(*) FROM demo_hospital_equipment_branches l WHERE l.branch_id=x.id)+(SELECT COUNT(*) FROM demo_hospital_shift_branches l WHERE l.branch_id=x.id)",
    "demo_hospital_branch",
  ],
  [
    "departments",
    "demo_hospital_departments",
    "demo_hospital_departments x JOIN demo_hospital_branches b ON b.id=x.branch_id",
    "(SELECT COUNT(*) FROM demo_hospital_staff_assignments a WHERE a.department_id=x.id AND a.status='ACTIVE')",
    "demo_hospital_department",
  ],
  [
    "rooms",
    "demo_hospital_training_rooms",
    "demo_hospital_training_rooms x JOIN demo_hospital_branches b ON b.id=x.branch_id",
    "(SELECT COUNT(*) FROM demo_hospital_training_room_sessions s WHERE s.room_id=x.id AND s.status='PLANNED')",
    "demo_hospital_room",
  ],
] as const) {
  demoHospitalAdmin.patch(
    "/:hospitalId/" + segment + "/:id/archive",
    async (req, res) => {
      const { u, hid } = p(req),
        rid = id.parse(req.params.id);
      z.object({ confirmArchive: z.literal(true) })
        .strict()
        .parse(req.body);
      await transaction(async (tx) => {
        await scope(tx, u, hid, true);
        const [r] = await rows<{ status: string; dependencies: number }>(
          tx,
          `SELECT x.status,(${block}) AS dependencies FROM ${source} WHERE x.id=? AND ${segment === "branches" ? "x" : "b"}.hospital_id=? FOR UPDATE`,
          [rid, hid],
        );
        if (!r) fail(404, "Synthetic directory record not found");
        if (r.status !== "ACTIVE" || Number(r.dependencies) > 0)
          fail(409, "Release active dependent training records before archive");
        await execute(tx, `UPDATE ${table} SET status='ARCHIVED' WHERE id=?`, [
          rid,
        ]);
        await audit(tx, u, "archive", resource, rid);
      });
      send(res, { id: rid, status: "ARCHIVED" });
    },
  );
}
