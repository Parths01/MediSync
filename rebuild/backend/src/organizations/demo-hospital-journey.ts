import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { assertDemoHospitalGate } from "./demo-hospital-policy.js";
import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
export const demoHospitalJourney = Router();
demoHospitalJourney.use(requireAuth);
const roles = ["patient", "hospital_admin", "receptionist"] as const;
const _statuses = [
  "REQUESTED",
  "ACCEPTED",
  "CHECKED_IN",
  "OPD_COMPLETED",
  "ADMISSION_PROPOSED",
  "ADMISSION_CONFIRMED",
  "ADMITTED",
  "DISCHARGED",
  "DECLINED",
  "CANCELLED",
] as const;
type Status = (typeof _statuses)[number];
const actions = [
  "ACCEPT",
  "DECLINE",
  "CHECK_IN",
  "COMPLETE_OPD",
  "PROPOSE_ADMISSION",
  "CONFIRM_ADMISSION",
  "ADMIT",
  "DISCHARGE",
  "CANCEL",
] as const;
type Action = (typeof actions)[number];
const ownerTransitions: Partial<
  Record<Status, Partial<Record<Action, Status>>>
> = {
  REQUESTED: { CANCEL: "CANCELLED" },
  ACCEPTED: { CANCEL: "CANCELLED" },
  CHECKED_IN: { CANCEL: "CANCELLED" },
  ADMISSION_PROPOSED: {
    CONFIRM_ADMISSION: "ADMISSION_CONFIRMED",
    CANCEL: "CANCELLED",
  },
  ADMISSION_CONFIRMED: { CANCEL: "CANCELLED" },
};
const staffTransitions: Partial<
  Record<Status, Partial<Record<Action, Status>>>
> = {
  REQUESTED: { ACCEPT: "ACCEPTED", DECLINE: "DECLINED" },
  ACCEPTED: { CHECK_IN: "CHECKED_IN" },
  CHECKED_IN: {
    COMPLETE_OPD: "OPD_COMPLETED",
    PROPOSE_ADMISSION: "ADMISSION_PROPOSED",
  },
  ADMISSION_CONFIRMED: { ADMIT: "ADMITTED" },
  ADMITTED: { DISCHARGE: "DISCHARGED" },
};
function actor(req: AuthRequest) {
  const u = current(req, ...roles);
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic hospital journey only");
  return u;
}
type Journey = {
  id: number;
  patientId: number;
  hospitalId: number;
  status: Status;
  revision: number;
};
type PublicJourney = Omit<Journey, "patientId"> & {
  createdAt: string;
  updatedAt: string;
};
const stamp = (col: string) =>
  `CONCAT(DATE_FORMAT(${col},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const project = `j.id,j.hospital_id AS hospitalId,j.status,j.revision,${stamp("j.created_at")} AS createdAt,${stamp("j.updated_at")} AS updatedAt`;
async function lockActors(tx: Sql, u: User, ownerId: number, write: boolean) {
  const ids = [...new Set([u.id, ownerId])].sort((a, b) => a - b);
  for (const uid of ids) {
    const role = uid === u.id ? u.role : "patient";
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE" +
            (write ? " FOR UPDATE" : " FOR SHARE"),
          [uid, role],
        )
      ).length
    )
      fail(uid === u.id ? 403 : 404, "Active synthetic account required");
  }
}
async function hospital(tx: Sql, hospitalId: number, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM organizations WHERE id=? AND type='hospital' AND is_demo=TRUE FOR SHARE",
        [hospitalId],
      )
    ).length
  )
    fail(404, "Synthetic hospital not found");
  if (
    u.role !== "patient" &&
    !(
      await rows(
        tx,
        "SELECT user_id FROM organization_members WHERE organization_id=? AND user_id=? FOR SHARE",
        [hospitalId, u.id],
      )
    ).length
  )
    fail(404, "Scoped hospital journey not found");
}
async function lockJourney(tx: Sql, u: User, jid: number, write = false) {
  const [first] = await rows<Journey>(
    tx,
    "SELECT id,patient_id AS patientId,hospital_id AS hospitalId,status,revision FROM demo_hospital_journeys WHERE id=?",
    [jid],
  );
  if (!first || (u.role === "patient" && Number(first.patientId) !== u.id))
    fail(404, "Scoped hospital journey not found");
  await lockActors(tx, u, Number(first.patientId), write);
  await hospital(tx, Number(first.hospitalId), u);
  const [locked] = await rows<Journey>(
    tx,
    "SELECT id,patient_id AS patientId,hospital_id AS hospitalId,status,revision FROM demo_hospital_journeys WHERE id=? AND patient_id=? AND hospital_id=?" +
      (write ? " FOR UPDATE" : " FOR SHARE"),
    [jid, first.patientId, first.hospitalId],
  );
  if (!locked) fail(404, "Scoped hospital journey not found");
  return locked;
}
async function record(
  tx: Sql,
  u: User,
  jid: number,
  revision: number,
  status: Status,
  ownerId: number,
) {
  await execute(
    tx,
    "INSERT INTO demo_hospital_journey_events(journey_id,revision,status,actor_id,actor_role) VALUES(?,?,?,?,?)",
    [jid, revision, status, u.id, u.role],
  );
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, status.toLowerCase(), "demo_hospital_journey", String(jid)],
  );
  await enqueueDemoEvent(tx, ownerId, "HOSPITAL_JOURNEY", jid + ":" + revision);
}
demoHospitalJourney.get("/", async (req, res) => {
  const u = actor(req);
  const query = z
    .object({
      hospitalId: id.optional(),
      state: z.enum(["all", "active", "terminal"]).default("all"),
      page: z.coerce.number().int().min(1).max(100).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(25),
    })
    .strict()
    .parse(req.query);
  const data = await transaction(async (tx) => {
    await lockActors(tx, u, u.id, false);
    if (query.hospitalId !== undefined) await hospital(tx, query.hospitalId, u);
    const scope =
      u.role === "patient"
        ? "j.patient_id=?"
        : "EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=j.hospital_id AND m.user_id=?)";
    return rows<PublicJourney>(
      tx,
      `SELECT ${project} FROM demo_hospital_journeys j JOIN users p ON p.id=j.patient_id AND p.role='patient' AND p.is_demo=TRUE AND p.is_active=TRUE JOIN organizations o ON o.id=j.hospital_id AND o.type='hospital' AND o.is_demo=TRUE WHERE ${scope} AND (? IS NULL OR j.hospital_id=?) AND (?='all' OR (j.active_patient IS NOT NULL)=(?='active')) ORDER BY j.id DESC LIMIT ? OFFSET ?`,
      [
        u.id,
        query.hospitalId ?? null,
        query.hospitalId ?? null,
        query.state,
        query.state,
        query.limit + 1,
        (query.page - 1) * query.limit,
      ],
    );
  });
  send(res, {
    items: data.slice(0, query.limit).map((x) => ({
      ...x,
      id: Number(x.id),
      hospitalId: Number(x.hospitalId),
      revision: Number(x.revision),
    })),
    page: query.page,
    limit: query.limit,
    hasMore: data.length > query.limit,
  });
});
demoHospitalJourney.post("/", async (req, res) => {
  const u = actor(req);
  if (u.role !== "patient")
    fail(403, "Only the synthetic owner may begin a journey");
  const b = z
    .object({ hospitalId: id, confirmedTraining: z.literal(true) })
    .strict()
    .parse(req.body);
  const result = await transaction(async (tx) => {
    await lockActors(tx, u, u.id, true);
    await hospital(tx, b.hospitalId, u);
    await assertDemoHospitalGate(tx, b.hospitalId, "training_intake_open");
    if (
      !(
        await rows(
          tx,
          "SELECT m.user_id FROM organization_members m JOIN users s ON s.id=m.user_id AND s.is_demo=TRUE AND s.is_active=TRUE AND s.role IN ('hospital_admin','receptionist') WHERE m.organization_id=? LIMIT 1 FOR SHARE",
          [b.hospitalId],
        )
      ).length
    )
      fail(409, "Synthetic hospital has no active journey reviewer");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_hospital_journeys WHERE active_patient=? FOR UPDATE",
          [u.id],
        )
      ).length
    )
      fail(409, "An active synthetic journey already exists");
    const r = await execute(
      tx,
      "INSERT INTO demo_hospital_journeys(patient_id,hospital_id) VALUES(?,?)",
      [u.id, b.hospitalId],
    );
    await record(tx, u, r.insertId, 1, "REQUESTED", u.id);
    return { id: r.insertId, revision: 1, status: "REQUESTED" as const };
  });
  send(
    res,
    result,
    "Fictional administrative walk-in request; no care or bed reserved",
    201,
  );
});
demoHospitalJourney.patch("/:id", async (req, res) => {
  const u = actor(req),
    jid = id.parse(req.params.id);
  const b = z
    .object({
      action: z.enum(actions),
      expectedRevision: z.number().int().min(1).max(10),
      confirmedTraining: z.literal(true),
    })
    .strict()
    .parse(req.body);
  const result = await transaction(async (tx) => {
    const j = await lockJourney(tx, u, jid, true);
    if (Number(j.revision) !== b.expectedRevision)
      fail(409, "Stale synthetic journey revision");
    const next = (u.role === "patient" ? ownerTransitions : staffTransitions)[
      j.status
    ]?.[b.action];
    if (!next)
      fail(
        409,
        "Invalid synthetic journey transition for current role or status",
      );
    const revision = Number(j.revision) + 1;
    if (revision > 10) fail(409, "Synthetic journey revision exhausted");
    await execute(
      tx,
      "UPDATE demo_hospital_journeys SET status=?,revision=? WHERE id=? AND revision=?",
      [next, revision, jid, b.expectedRevision],
    );
    await record(tx, u, jid, revision, next, Number(j.patientId));
    return { id: jid, revision, status: next };
  });
  send(
    res,
    result,
    "Synthetic administrative stage recorded; no medical decision or real admission",
  );
});
demoHospitalJourney.get("/:id/history", async (req, res) => {
  const u = actor(req),
    jid = id.parse(req.params.id);
  send(
    res,
    await transaction(async (tx) => {
      await lockJourney(tx, u, jid);
      return rows(
        tx,
        `SELECT revision,status,actor_role AS actorRole,${stamp("created_at")} AS createdAt FROM demo_hospital_journey_events WHERE journey_id=? ORDER BY revision`,
        [jid],
      );
    }),
  );
});
