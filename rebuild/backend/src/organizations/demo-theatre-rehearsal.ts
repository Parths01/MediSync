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

// Independent, fictional facility-resource exercises only. Never a clinical booking.
export const demoTheatreRehearsal = Router();
demoTheatreRehearsal.use(requireAuth);
function actor(req: AuthRequest) {
  const u = current(req, "hospital_admin");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic theatre rehearsal only");
  return u;
}
async function scope(tx: Sql, u: User, hospitalId: number, write = false) {
  if (
    !(
      await rows(
        tx,
        `SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id JOIN users u ON u.id=m.user_id
      WHERE o.id=? AND m.user_id=? AND o.type='hospital' AND o.is_demo=TRUE
      AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role='hospital_admin' ${write ? "FOR UPDATE" : "FOR SHARE"}`,
        [hospitalId, u.id],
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
  resourceId: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, action, resource, String(resourceId)],
  );
}
const page = {
  limit: z
    .string()
    .regex(/^[1-9]\d?$/)
    .transform(Number)
    .pipe(z.number().int().max(50))
    .optional()
    .default(25),
  afterId: id.optional(),
};
const theatreList = z.object(page).strict();
const scheduleList = z
  .object({
    ...page,
    theatreId: id.optional(),
    status: z.enum(["RESERVED", "CANCELLED"]).optional(),
    rehearsalDate: date.optional(),
  })
  .strict();
const theatreBody = z
  .object({
    theatreCode: z.string().regex(/^T[0-9]{2,8}$/),
    confirmFictional: z.literal(true),
  })
  .strict();
const quarter = z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/);
const reservationBody = z
  .object({
    theatreId: id,
    rehearsalDate: date,
    startsAt: quarter,
    endsAt: quarter,
    purpose: z.enum(["ROOM_LAYOUT", "ACCESS_WALKTHROUGH", "INVENTORY_CHECK"]),
    confirmFictional: z.literal(true),
  })
  .strict();
const cancelBody = z.object({ confirmCancellation: z.literal(true) }).strict();
function minutes(t: string) {
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
}
function slotTime(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
}
function day(n = 0) {
  return new Date(Date.now() + 19_800_000 + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
function paginated<T extends { id: number }>(records: T[], limit: number) {
  const items = records.slice(0, limit);
  return {
    items,
    nextAfterId:
      records.length > limit ? Number(items[items.length - 1]!.id) : null,
    synthetic: true,
  };
}
const theatreProjection =
  "id,theatre_code AS theatreCode,created_at AS createdAt";
const scheduleProjection = `s.id,s.theatre_id AS theatreId,t.theatre_code AS theatreCode,s.rehearsal_date AS rehearsalDate,
 TIME_FORMAT(s.starts_at,'%H:%i') AS startsAt,TIME_FORMAT(s.ends_at,'%H:%i') AS endsAt,
 s.purpose,s.status,s.created_at AS createdAt,s.cancelled_at AS cancelledAt`;
const scheduleFrom =
  " FROM demo_surgery_schedules s JOIN demo_operation_theatres t ON t.hospital_id=s.hospital_id AND t.id=s.theatre_id ";
async function theatre(tx: Sql, hid: number, tid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM demo_operation_theatres WHERE hospital_id=? AND id=? FOR UPDATE",
        [hid, tid],
      )
    ).length
  )
    fail(404, "Fictional theatre not found");
}
async function schedule(tx: Sql, hid: number, sid: number) {
  const [record] = await rows(
    tx,
    `SELECT ${scheduleProjection}${scheduleFrom} WHERE s.hospital_id=? AND s.id=?`,
    [hid, sid],
  );
  return record;
}

demoTheatreRehearsal.get("/:hospitalId/theatres", async (req, res) => {
  const u = actor(req),
    hid = id.parse(req.params.hospitalId),
    q = theatreList.parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await scope(tx, u, hid);
      return paginated(
        await rows<{ id: number }>(
          tx,
          `SELECT ${theatreProjection} FROM demo_operation_theatres
      WHERE hospital_id=? AND id>? ORDER BY id LIMIT ?`,
          [hid, q.afterId ?? 0, q.limit + 1],
        ),
        q.limit,
      );
    }),
  );
});
demoTheatreRehearsal.post("/:hospitalId/theatres", async (req, res) => {
  const u = actor(req),
    hid = id.parse(req.params.hospitalId),
    b = theatreBody.parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await scope(tx, u, hid, true);
      const r = await execute(
        tx,
        "INSERT INTO demo_operation_theatres(hospital_id,theatre_code,created_by) VALUES(?,?,?)",
        [hid, b.theatreCode, u.id],
      );
      await audit(
        tx,
        u,
        "DEMO_THEATRE_CREATED",
        "demo_operation_theatre",
        r.insertId,
      );
      return { id: r.insertId, theatreCode: b.theatreCode, synthetic: true };
    }),
    "Fictional theatre created",
    201,
  );
});
demoTheatreRehearsal.get("/:hospitalId/schedules", async (req, res) => {
  const u = actor(req),
    hid = id.parse(req.params.hospitalId),
    q = scheduleList.parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await scope(tx, u, hid);
      const conditions = ["s.hospital_id=?", "s.id>?"];
      const params: (number | string)[] = [hid, q.afterId ?? 0];
      if (q.theatreId !== undefined) {
        conditions.push("s.theatre_id=?");
        params.push(q.theatreId);
      }
      if (q.status !== undefined) {
        conditions.push("s.status=?");
        params.push(q.status);
      }
      if (q.rehearsalDate !== undefined) {
        conditions.push("s.rehearsal_date=?");
        params.push(q.rehearsalDate);
      }
      return paginated(
        await rows<{ id: number }>(
          tx,
          `SELECT ${scheduleProjection}${scheduleFrom} WHERE ${conditions.join(" AND ")} ORDER BY s.id LIMIT ?`,
          [...params, q.limit + 1],
        ),
        q.limit,
      );
    }),
  );
});
demoTheatreRehearsal.post("/:hospitalId/schedules", async (req, res) => {
  const u = actor(req),
    hid = id.parse(req.params.hospitalId),
    b = reservationBody.parse(req.body);
  const start = minutes(b.startsAt),
    end = minutes(b.endsAt);
  if (
    end - start < 15 ||
    end - start > 240 ||
    b.rehearsalDate < day() ||
    b.rehearsalDate > day(90)
  )
    fail(
      400,
      "Rehearsals must be 15–240 minutes within today through 90 IST days",
    );
  send(
    res,
    await transaction(async (tx) => {
      await scope(tx, u, hid, true);
      await theatre(tx, hid, b.theatreId);
      if (
        (
          await rows(
            tx,
            `SELECT id FROM demo_surgery_schedules WHERE hospital_id=? AND theatre_id=? AND rehearsal_date=?
      AND status='RESERVED' AND starts_at<? AND ends_at>? FOR UPDATE`,
            [hid, b.theatreId, b.rehearsalDate, b.endsAt, b.startsAt],
          )
        ).length
      )
        fail(409, "Fictional rehearsal overlaps an existing reservation");
      const r = await execute(
        tx,
        `INSERT INTO demo_surgery_schedules
      (hospital_id,theatre_id,rehearsal_date,starts_at,ends_at,purpose,created_by) VALUES(?,?,?,?,?,?,?)`,
        [
          hid,
          b.theatreId,
          b.rehearsalDate,
          b.startsAt,
          b.endsAt,
          b.purpose,
          u.id,
        ],
      );
      // Unique physical time slots additionally enforce concurrency at DB level.
      for (let m = start; m < end; m += 15)
        await execute(
          tx,
          `INSERT INTO demo_theatre_rehearsal_slots(hospital_id,theatre_id,rehearsal_date,slot_start,schedule_id)
        VALUES(?,?,?,?,?)`,
          [hid, b.theatreId, b.rehearsalDate, slotTime(m), r.insertId],
        );
      await audit(
        tx,
        u,
        "DEMO_THEATRE_REHEARSAL_RESERVED",
        "demo_theatre_rehearsal",
        r.insertId,
      );
      return {
        ...((await schedule(tx, hid, r.insertId)) as object),
        synthetic: true,
      };
    }),
    "Fictional rehearsal reserved",
    201,
  );
});
demoTheatreRehearsal.patch(
  "/:hospitalId/schedules/:scheduleId/cancel",
  async (req, res) => {
    const u = actor(req),
      hid = id.parse(req.params.hospitalId),
      sid = id.parse(req.params.scheduleId);
    cancelBody.parse(req.body);
    send(
      res,
      await transaction(async (tx) => {
        await scope(tx, u, hid, true);
        const [record] = await rows<{ status: string; theatreId: number }>(
          tx,
          "SELECT status,theatre_id AS theatreId FROM demo_surgery_schedules WHERE hospital_id=? AND id=? FOR UPDATE",
          [hid, sid],
        );
        if (!record) fail(404, "Fictional rehearsal not found");
        if (record.status !== "RESERVED")
          fail(409, "Fictional rehearsal is already cancelled");
        await theatre(tx, hid, record.theatreId);
        await execute(
          tx,
          "UPDATE demo_surgery_schedules SET status='CANCELLED',cancelled_by=?,cancelled_at=UTC_TIMESTAMP() WHERE hospital_id=? AND id=?",
          [u.id, hid, sid],
        );
        await execute(
          tx,
          "DELETE FROM demo_theatre_rehearsal_slots WHERE hospital_id=? AND theatre_id=? AND schedule_id=?",
          [hid, record.theatreId, sid],
        );
        await audit(
          tx,
          u,
          "DEMO_THEATRE_REHEARSAL_CANCELLED",
          "demo_theatre_rehearsal",
          sid,
        );
        return {
          ...((await schedule(tx, hid, sid)) as object),
          synthetic: true,
        };
      }),
      "Fictional rehearsal cancelled",
    );
  },
);
