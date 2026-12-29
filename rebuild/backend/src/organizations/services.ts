import { servicePage, pharmacyHistory } from "./demo-service-pages.js";
import { notifyDemoEventOrLegacy } from "../messaging/demo-event-delivery.js";
import { Router } from "express";
import { z } from "zod";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { fail, send } from "../http/errors.js";
import { config } from "../config/config.js";
import { id, text, date, canReviewRequest } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";

export const serviceCatalog = Router(),
  orders = Router(),
  labBookings = Router(),
  insurance = Router(),
  organizationApplications = Router(),
  workspace = Router();
const dateProjection =
  "CONCAT(DATE_FORMAT(r.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt";
const statuses = z.enum(["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"]);
type RequestStatus = z.infer<typeof statuses>;
const statusBody = z.object({ status: statuses }).strict();
type RequestInfo = {
  id: number;
  status: RequestStatus;
  patientId: number;
  organizationId: number | null;
};
async function lockPatient(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Account inactive");
}
function requireDemo(u: User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(
      403,
      "Synthetic service workflow is available only in isolated demo accounts",
    );
}
function getTodayIST() {
  return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
}
async function notify(tx: Sql, uid: number, title: string, body: string) {
  await execute(
    tx,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
    [uid, title, body],
  );
}
async function audit(
  tx: Sql,
  uid: number,
  action: string,
  type: string,
  resourceId: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [uid, action, type, String(resourceId)],
  );
}
const orgVisibility =
  "((o.verified=TRUE AND o.is_demo=FALSE) OR (? AND o.is_demo=TRUE))";
for (const [path, type] of [
  ["pharmacies", "pharmacy"],
  ["laboratories", "laboratory"],
  ["hospitals", "hospital"],
  ["insurers", "insurer"],
] as const) {
  serviceCatalog.get("/" + path, async (_req, res) =>
    send(
      res,
      await rows(
        pool,
        `SELECT o.id,o.name,o.city,o.is_demo AS isDemo,o.verified FROM organizations o WHERE o.type=? AND ${orgVisibility} ORDER BY o.name LIMIT 100`,
        [type, config.ENABLE_DEMO_DATA],
      ),
    ),
  );
}
// Separate public training-directory pages preserve legacy array endpoints.
// These expose only synthetic public organization labels and a stored training
// verification flag, never a real accreditation or availability claim.
for (const [path, type] of [
  ["pharmacies", "pharmacy"],
  ["laboratories", "laboratory"],
  ["hospitals", "hospital"],
] as const) {
  serviceCatalog.get("/" + path + "/page", async (req, res) => {
    if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
      fail(404, "Synthetic directory unavailable");
    const q = listQuery
      .extend({ city: z.string().trim().min(1).max(100).optional() })
      .strict()
      .parse(req.query);
    if (
      q.status &&
      !["all", "TRAINING_VERIFIED", "TRAINING_UNVERIFIED"].includes(q.status)
    )
      fail(400, "Unsupported directory verification status");
    const data = await transaction(async (tx) => {
      let source =
        "SELECT o.id,o.name AS title,CASE WHEN o.verified=TRUE THEN 'TRAINING_VERIFIED' ELSE 'TRAINING_UNVERIFIED' END AS status,o.created_at AS observedAt,o.name,o.city,o.type,o.is_demo AS isDemo,o.verified AS trainingVerified FROM organizations o WHERE o.type=? AND o.is_demo=TRUE";
      const args: unknown[] = [type];
      if (q.city) {
        source += " AND o.city=?";
        args.push(q.city);
      }
      const result = await scopedPage<{
        id: number;
        title: string;
        status: string;
        observedAt: string;
        name: string;
        city: string;
        type: string;
        isDemo: number;
        trainingVerified: number;
      }>(
        tx,
        source,
        args,
        q,
        "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt,x.name,x.city,x.type,x.isDemo,x.trainingVerified",
      );
      return {
        ...result,
        items: result.items.map((item) => ({
          ...item,
          id: Number(item.id),
          isDemo: Boolean(item.isDemo),
          trainingVerified: Boolean(item.trainingVerified),
        })),
      };
    });
    send(res, data);
  });
}
serviceCatalog.get("/medicines", async (req, res) => {
  const pharmacyId =
    req.query.pharmacyId === undefined
      ? undefined
      : id.parse(req.query.pharmacyId);
  const args: any[] = [config.ENABLE_DEMO_DATA];
  let where = "m.is_demo=TRUE AND ?";
  if (pharmacyId) {
    where += " AND pc.pharmacy_id=?";
    args.push(pharmacyId);
  }
  send(
    res,
    await rows(
      pool,
      `SELECT DISTINCT m.id,m.name,m.category,m.prescription_required AS prescriptionRequired,m.is_demo AS isDemo FROM medicines m JOIN pharmacy_catalog pc ON pc.medicine_id=m.id JOIN organizations o ON o.id=pc.pharmacy_id AND o.type='pharmacy' AND o.is_demo=m.is_demo WHERE ${where} ORDER BY m.name LIMIT 100`,
      args,
    ),
  );
});
serviceCatalog.get("/lab-tests", async (req, res) => {
  const labId =
    req.query.labId === undefined ? undefined : id.parse(req.query.labId);
  const args: any[] = [config.ENABLE_DEMO_DATA];
  let where = "t.is_demo=TRUE AND ?";
  if (labId) {
    where += " AND c.lab_id=?";
    args.push(labId);
  }
  send(
    res,
    await rows(
      pool,
      `SELECT DISTINCT t.id,t.name,t.category,t.is_demo AS isDemo FROM lab_tests t JOIN lab_catalog c ON c.test_id=t.id JOIN organizations o ON o.id=c.lab_id AND o.type='laboratory' AND o.is_demo=t.is_demo WHERE ${where} ORDER BY t.name LIMIT 100`,
      args,
    ),
  );
});
// Catalog pages only list administrative metadata linked to a synthetic
// provider. EXISTS avoids counting the same item multiple times when several
// providers record it. No dose, clinical result, availability, or pricing.
const catalogProjection =
  "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt,x.name,x.category,x.isDemo";
type PublicCatalogRow = {
  id: number;
  title: string;
  status: string;
  observedAt: string;
  name: string;
  category: string;
  isDemo: number;
};
async function catalogPage(reqQuery: unknown, kind: "medicine" | "test") {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
    fail(404, "Synthetic catalog unavailable");
  const q = (
    kind === "medicine"
      ? listQuery
          .extend({
            pharmacyId: id.optional(),
            category: z.string().trim().min(1).max(80).optional(),
          })
          .strict()
      : listQuery
          .extend({
            labId: id.optional(),
            category: z.string().trim().min(1).max(80).optional(),
          })
          .strict()
  ).parse(reqQuery);
  if (q.status && !["all", "CATALOGUED"].includes(q.status))
    fail(400, "Unsupported catalog status");
  const providerId =
    "pharmacyId" in q ? q.pharmacyId : "labId" in q ? q.labId : undefined;
  const data = await transaction(async (tx) => {
    let source =
      kind === "medicine"
        ? "SELECT m.id,m.name AS title,'CATALOGUED' AS status,m.created_at AS observedAt,m.name,m.category,m.is_demo AS isDemo FROM medicines m WHERE m.is_demo=TRUE AND m.prescription_required=FALSE AND EXISTS(SELECT 1 FROM pharmacy_catalog c JOIN organizations o ON o.id=c.pharmacy_id AND o.type='pharmacy' AND o.is_demo=TRUE WHERE c.medicine_id=m.id"
        : "SELECT m.id,m.name AS title,'CATALOGUED' AS status,m.created_at AS observedAt,m.name,m.category,m.is_demo AS isDemo FROM lab_tests m WHERE m.is_demo=TRUE AND EXISTS(SELECT 1 FROM lab_catalog c JOIN organizations o ON o.id=c.lab_id AND o.type='laboratory' AND o.is_demo=TRUE WHERE c.test_id=m.id";
    const args: unknown[] = [];
    if (providerId !== undefined) {
      source += " AND o.id=?";
      args.push(providerId);
    }
    source += ")";
    if (q.category) {
      source += " AND m.category=?";
      args.push(q.category);
    }
    const result = await scopedPage<PublicCatalogRow>(
      tx,
      source,
      args,
      q,
      catalogProjection,
    );
    return {
      ...result,
      items: result.items.map((item) => ({
        ...item,
        id: Number(item.id),
        isDemo: Boolean(item.isDemo),
      })),
    };
  });
  return data;
}
serviceCatalog.get("/medicines/page", async (req, res) =>
  send(res, await catalogPage(req.query, "medicine")),
);
serviceCatalog.get("/lab-tests/page", async (req, res) =>
  send(res, await catalogPage(req.query, "test")),
);
for (const router of [
  orders,
  labBookings,
  insurance,
  organizationApplications,
  workspace,
])
  router.use(requireAuth);
const pharmacyList = `SELECT r.id,o.name AS pharmacyName,m.name AS medicineName,r.quantity,r.status,r.is_demo AS isDemo,${dateProjection} FROM pharmacy_requests r JOIN organizations o ON o.id=r.pharmacy_id JOIN medicines m ON m.id=r.medicine_id`;
const labList = `SELECT r.id,o.name AS labName,t.name AS testName,DATE_FORMAT(r.requested_date,'%Y-%m-%d') AS requestedDate,r.status,r.is_demo AS isDemo,${dateProjection} FROM lab_requests r JOIN organizations o ON o.id=r.lab_id JOIN lab_tests t ON t.id=r.test_id`;
const insuranceList = `SELECT r.id,r.provider_name AS providerName,r.policy_reference AS policyReference,r.description,r.status,r.is_demo AS isDemo,${dateProjection} FROM insurance_requests r`;
const listScope = (u: User, orgColumn: string, orgType: string) =>
  u.role === "patient"
    ? { sql: " WHERE r.patient_id=? AND r.is_demo=TRUE", params: [u.id] }
    : {
        sql: ` WHERE r.is_demo=TRUE AND EXISTS(SELECT 1 FROM organization_members om JOIN organizations oo ON oo.id=om.organization_id WHERE om.user_id=? AND om.organization_id=r.${orgColumn} AND oo.type=? AND oo.is_demo=TRUE)`,
        params: [u.id, orgType],
      };
type ServiceKind = "pharmacy" | "laboratory" | "insurer";
const serviceDefs = {
  pharmacy: {
    table: "pharmacy_requests",
    org: "pharmacy_id",
    role: "pharmacist",
    resource: "pharmacy_request",
  },
  laboratory: {
    table: "lab_requests",
    org: "lab_id",
    role: "lab_technician",
    resource: "lab_request",
  },
  insurer: {
    table: "insurance_requests",
    org: "insurer_id",
    role: "insurance_manager",
    resource: "insurance_request",
  },
} as const;
async function changeServiceStatus(
  u: User,
  kind: ServiceKind,
  resourceId: number,
  next: RequestStatus,
) {
  requireDemo(u);
  const def = serviceDefs[kind];
  if (u.role !== "patient" && u.role !== def.role) fail(403, "Access denied");
  await transaction(async (tx) => {
    const [r] = await rows<RequestInfo>(
      tx,
      `SELECT r.id,r.status,r.patient_id AS patientId,r.${def.org} AS organizationId FROM ${def.table} r WHERE r.id=? AND r.is_demo=TRUE AND ${u.role === "patient" ? "r.patient_id=?" : `EXISTS(SELECT 1 FROM organization_members om JOIN organizations o ON o.id=om.organization_id WHERE om.user_id=? AND om.organization_id=r.${def.org} AND o.type=? AND o.is_demo=TRUE)`} FOR UPDATE`,
      u.role === "patient" ? [resourceId, u.id] : [resourceId, u.id, kind],
    );
    if (!r) fail(404, "Request not found");
    if (u.role !== "patient") {
      const [member] = await rows(
        tx,
        "SELECT om.user_id FROM organization_members om JOIN organizations o ON o.id=om.organization_id WHERE om.user_id=? AND om.organization_id=? AND o.is_demo=TRUE AND o.type=? FOR SHARE",
        [u.id, r.organizationId, kind],
      );
      if (!member) fail(404, "Request not found");
    }
    if (
      !canReviewRequest(
        r.status,
        next,
        u.role === "patient" ? "patient" : "reviewer",
      )
    )
      fail(409, "Invalid request status transition");
    await execute(tx, `UPDATE ${def.table} SET status=? WHERE id=?`, [
      next,
      resourceId,
    ]);
    await audit(tx, u.id, next.toLowerCase(), def.resource, resourceId);
    if (kind === "pharmacy") {
      await execute(
        tx,
        "INSERT INTO demo_pharmacy_request_history(request_id,actor_id,previous_status,status) VALUES(?,?,?,?)",
        [resourceId, u.id, r.status, next],
      );
      await notifyDemoEventOrLegacy(
        tx,
        r.patientId,
        "PHARMACY_REQUEST_UPDATED",
        "request:" + resourceId + ":" + next,
        "Demo request updated",
        "The educational request status changed. No clinical or commercial action was performed.",
      );
    } else {
      await notify(
        tx,
        r.patientId,
        "Demo request updated",
        "The educational request status changed. No clinical or commercial action was performed.",
      );
    }
  });
}
orders.get("/page", async (req, res) =>
  send(
    res,
    await servicePage(
      current(req, "patient", "pharmacist"),
      "pharmacy",
      req.query,
    ),
  ),
);
orders.get("/:id/history", async (req, res) =>
  send(
    res,
    await pharmacyHistory(
      current(req, "patient", "pharmacist"),
      id.parse(req.params.id),
      req.query,
    ),
  ),
);
labBookings.get("/page", async (req, res) =>
  send(
    res,
    await servicePage(
      current(req, "patient", "lab_technician"),
      "laboratory",
      req.query,
    ),
  ),
);
insurance.get("/page", async (req, res) =>
  send(
    res,
    await servicePage(
      current(req, "patient", "insurance_manager"),
      "insurer",
      req.query,
    ),
  ),
);
orders.get("/", async (req, res) => {
  const u = current(req, "patient", "pharmacist");
  requireDemo(u);
  const scope = listScope(u, "pharmacy_id", "pharmacy");
  send(
    res,
    await rows(
      pool,
      pharmacyList + scope.sql + " ORDER BY r.created_at DESC LIMIT 100",
      scope.params,
    ),
  );
});
orders.post("/", async (req, res) => {
  const u = current(req, "patient");
  requireDemo(u);
  const b = z
    .object({
      pharmacyId: id,
      medicineId: id,
      quantity: z.number().int().min(1).max(10),
    })
    .strict()
    .parse(req.body);
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    const [catalog] = await rows<{ restricted: boolean }>(
      tx,
      "SELECT m.prescription_required AS restricted FROM pharmacy_catalog pc JOIN medicines m ON m.id=pc.medicine_id JOIN organizations o ON o.id=pc.pharmacy_id WHERE pc.pharmacy_id=? AND pc.medicine_id=? AND o.type='pharmacy' AND o.is_demo=TRUE AND m.is_demo=TRUE FOR SHARE",
      [b.pharmacyId, b.medicineId],
    );
    if (!catalog) fail(404, "Demo catalog item unavailable");
    if (catalog.restricted)
      fail(403, "Prescription-restricted items cannot be requested");
    const r = await execute(
      tx,
      "INSERT INTO pharmacy_requests(patient_id,pharmacy_id,medicine_id,quantity) VALUES(?,?,?,?)",
      [u.id, b.pharmacyId, b.medicineId, b.quantity],
    );
    await execute(
      tx,
      "INSERT INTO demo_pharmacy_request_history(request_id,actor_id,status) VALUES(?,?,'REQUESTED')",
      [r.insertId, u.id],
    );
    await audit(tx, u.id, "create", "pharmacy_request", r.insertId);
    await notifyDemoEventOrLegacy(
      tx,
      u.id,
      "PHARMACY_REQUEST_UPDATED",
      "request:" + r.insertId + ":created",
      "Demo pharmacy request created",
      "Educational request only; no medication purchase, dispensing or delivery.",
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Demo request created; no purchase or fulfillment",
    201,
  );
});
orders.patch("/:id/status", async (req, res) => {
  const u = current(req, "patient", "pharmacist");
  await changeServiceStatus(
    u,
    "pharmacy",
    id.parse(req.params.id),
    statusBody.parse(req.body).status,
  );
  send(res, null, "Demo request status updated");
});
labBookings.get("/", async (req, res) => {
  const u = current(req, "patient", "lab_technician");
  requireDemo(u);
  const scope = listScope(u, "lab_id", "laboratory");
  send(
    res,
    await rows(
      pool,
      labList + scope.sql + " ORDER BY r.created_at DESC LIMIT 100",
      scope.params,
    ),
  );
});
labBookings.post("/", async (req, res) => {
  const u = current(req, "patient");
  requireDemo(u);
  const b = z
    .object({ labId: id, testId: id, requestedDate: date })
    .strict()
    .parse(req.body);
  const today = getTodayIST();
  const latest = new Date(Date.now() + 90 * 86400000 + 5.5 * 3600000)
    .toISOString()
    .slice(0, 10);
  if (b.requestedDate < today || b.requestedDate > latest)
    fail(400, "Choose a date within the next 90 days");
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    const [catalog] = await rows(
      tx,
      "SELECT c.test_id FROM lab_catalog c JOIN lab_tests t ON t.id=c.test_id JOIN organizations o ON o.id=c.lab_id WHERE c.lab_id=? AND c.test_id=? AND o.type='laboratory' AND o.is_demo=TRUE AND t.is_demo=TRUE FOR SHARE",
      [b.labId, b.testId],
    );
    if (!catalog) fail(404, "Demo test unavailable");
    const r = await execute(
      tx,
      "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date) VALUES(?,?,?,?)",
      [u.id, b.labId, b.testId, b.requestedDate],
    );
    await audit(tx, u.id, "create", "lab_request", r.insertId);
    await notify(
      tx,
      u.id,
      "Demo lab request created",
      "Educational request only; no clinical test, booking or lab fee.",
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Demo request created; no clinical booking",
    201,
  );
});
labBookings.patch("/:id/status", async (req, res) => {
  const u = current(req, "patient", "lab_technician");
  await changeServiceStatus(
    u,
    "laboratory",
    id.parse(req.params.id),
    statusBody.parse(req.body).status,
  );
  send(res, null, "Demo request status updated");
});
insurance.get("/", async (req, res) => {
  const u = current(req, "patient", "insurance_manager");
  requireDemo(u);
  const scope = listScope(u, "insurer_id", "insurer");
  send(
    res,
    await rows(
      pool,
      insuranceList + scope.sql + " ORDER BY r.created_at DESC LIMIT 100",
      scope.params,
    ),
  );
});
insurance.post("/", async (req, res) => {
  const u = current(req, "patient");
  requireDemo(u);
  const b = z
    .object({
      providerName: text(160),
      insurerId: id.optional(),
      policyReference: z
        .string()
        .trim()
        .regex(
          /^DEMO-[A-Za-z0-9-]{1,70}$/,
          "Use a synthetic DEMO- reference, never a real policy number",
        ),
      description: text(1000),
    })
    .strict()
    .parse(req.body);
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    const options = await rows<{ id: number }>(
      tx,
      "SELECT id FROM organizations WHERE type='insurer' AND is_demo=TRUE AND name=?" +
        (b.insurerId ? " AND id=?" : "") +
        " LIMIT 2 FOR SHARE",
      b.insurerId ? [b.providerName, b.insurerId] : [b.providerName],
    );
    if (options.length !== 1)
      fail(400, "Select a unique synthetic insurer from the demo directory");
    const o = options[0]!;

    const r = await execute(
      tx,
      "INSERT INTO insurance_requests(patient_id,insurer_id,provider_name,policy_reference,description) VALUES(?,?,?,?,?)",
      [u.id, o.id, b.providerName, b.policyReference, b.description],
    );
    await audit(tx, u.id, "create", "insurance_request", r.insertId);
    await notify(
      tx,
      u.id,
      "Demo insurance inquiry created",
      "Educational request only; no coverage, authorization, claim or financial effect.",
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Demo insurance inquiry created; no coverage or claim",
    201,
  );
});
insurance.patch("/:id/status", async (req, res) => {
  const u = current(req, "patient", "insurance_manager");
  await changeServiceStatus(
    u,
    "insurer",
    id.parse(req.params.id),
    statusBody.parse(req.body).status,
  );
  send(res, null, "Demo request status updated");
});
const orgTypes = z.enum([
  "hospital",
  "pharmacy",
  "laboratory",
  "ambulance",
  "insurer",
]);
const requestedRoles = z.enum([
  "doctor",
  "hospital_admin",
  "receptionist",
  "pharmacist",
  "lab_technician",
  "ambulance_operator",
  "insurance_manager",
]);
const roleForType: Record<string, string[]> = {
  hospital: ["doctor", "hospital_admin", "receptionist"],
  pharmacy: ["pharmacist"],
  laboratory: ["lab_technician"],
  ambulance: ["ambulance_operator"],
  insurer: ["insurance_manager"],
};
organizationApplications.get("/", async (req, res) => {
  const u = current(req, "patient", "super_admin");
  requireDemo(u);
  send(
    res,
    await rows(
      pool,
      `SELECT r.id,r.name,r.type,r.city,r.requested_role AS requestedRole,r.documents_note AS documentsNote,r.status,${dateProjection} FROM organization_applications r WHERE r.is_demo=TRUE${u.role === "patient" ? " AND r.applicant_id=?" : ""} ORDER BY r.created_at DESC LIMIT 100`,
      u.role === "patient" ? [u.id] : [],
    ),
  );
});
organizationApplications.post("/", async (req, res) => {
  const u = current(req, "patient");
  requireDemo(u);
  const b = z
    .object({
      name: text(160),
      type: orgTypes,
      city: text(100),
      requestedRole: requestedRoles,
      documentsNote: text(1000),
    })
    .strict()
    .parse(req.body);
  if (!roleForType[b.type]?.includes(b.requestedRole))
    fail(400, "Role does not match organization type");
  if (!/^demo\b/i.test(b.name))
    fail(400, "Enter a fictional organization name beginning with Demo");
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    const r = await execute(
      tx,
      "INSERT INTO organization_applications(applicant_id,name,type,city,requested_role,documents_note) VALUES(?,?,?,?,?,?)",
      [u.id, b.name, b.type, b.city, b.requestedRole, b.documentsNote],
    );
    await audit(tx, u.id, "create", "organization_application", r.insertId);
    await notify(
      tx,
      u.id,
      "Demo onboarding request created",
      "No real provider verification, credentials, account elevation or membership is implied.",
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic onboarding application recorded; no provider verification",
    201,
  );
});
organizationApplications.patch("/:id/status", async (req, res) => {
  const u = current(req, "super_admin");
  requireDemo(u);
  const appId = id.parse(req.params.id),
    next = statusBody.parse(req.body).status;
  await transaction(async (tx) => {
    const [r] = await rows<{ status: RequestStatus; applicantId: number }>(
      tx,
      "SELECT status,applicant_id AS applicantId FROM organization_applications WHERE id=? AND is_demo=TRUE FOR UPDATE",
      [appId],
    );
    if (!r) fail(404, "Application not found");
    if (!canReviewRequest(r.status, next, "reviewer"))
      fail(409, "Invalid review status");
    await execute(
      tx,
      "UPDATE organization_applications SET status=? WHERE id=?",
      [next, appId],
    );
    await audit(
      tx,
      u.id,
      next.toLowerCase(),
      "organization_application",
      appId,
    );
    await notify(
      tx,
      r.applicantId,
      "Demo onboarding review updated",
      "No verification or role assignment was performed.",
    );
  });
  send(res, null, "Demo review recorded; no verification or role assignment");
});
async function scalar(query: string, args: any[] = []) {
  const [r] = await rows<{ value: number }>(pool, query, args);
  return Number(r?.value || 0);
}
workspace.get("/", async (req, res) => {
  const u = current(req);
  const orgs = await rows(
    pool,
    "SELECT o.id,o.name,o.type,o.city,o.verified,o.is_demo AS isDemo FROM organizations o JOIN organization_members om ON om.organization_id=o.id WHERE om.user_id=? AND o.is_demo=? ORDER BY o.name LIMIT 100",
    [u.id, u.isDemo],
  );
  const counts: { label: string; value: number }[] = [];
  const add = async (label: string, query: string, args: any[] = []) =>
    counts.push({ label, value: await scalar(query, args) });
  await add(
    "Unread notifications",
    "SELECT COUNT(*) AS value FROM notification_events WHERE user_id=? AND read_at IS NULL",
    [u.id],
  );
  if (u.role === "patient") {
    await add(
      "My appointments",
      "SELECT COUNT(*) AS value FROM appointments WHERE patient_id=?",
      [u.id],
    );
    await add(
      "My notes",
      "SELECT COUNT(*) AS value FROM medical_records WHERE patient_id=?",
      [u.id],
    );
    if (u.isDemo && config.ENABLE_DEMO_DATA) {
      await add(
        "Demo service requests",
        "SELECT ((SELECT COUNT(*) FROM pharmacy_requests WHERE patient_id=?)+(SELECT COUNT(*) FROM lab_requests WHERE patient_id=?)+(SELECT COUNT(*) FROM insurance_requests WHERE patient_id=?)+(SELECT COUNT(*) FROM hospital_intake_requests WHERE patient_id=?)) AS value",
        [u.id, u.id, u.id, u.id],
      );
    }
  }
  if (u.role === "doctor")
    await add(
      "My provider appointments",
      "SELECT COUNT(*) AS value FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id WHERE d.user_id=? AND d.is_demo=? AND (d.verified OR (? AND d.is_demo))",
      [u.id, u.isDemo, u.isDemo && config.ENABLE_DEMO_DATA],
    );
  if (u.isDemo && config.ENABLE_DEMO_DATA) {
    for (const kind of ["pharmacy", "laboratory", "insurer"] as const) {
      const def = serviceDefs[kind];
      if (u.role === def.role)
        await add(
          "Scoped demo requests",
          `SELECT COUNT(*) AS value FROM ${def.table} r WHERE r.is_demo=TRUE AND EXISTS(SELECT 1 FROM organization_members om JOIN organizations o ON o.id=om.organization_id WHERE om.user_id=? AND om.organization_id=r.${def.org} AND o.type=? AND o.is_demo=TRUE)`,
          [u.id, kind],
        );
    }
    if (u.role === "hospital_admin" || u.role === "receptionist")
      await add(
        "Scoped demo intake requests",
        "SELECT COUNT(*) AS value FROM hospital_intake_requests r WHERE r.is_demo=TRUE AND EXISTS(SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND m.organization_id=r.hospital_id AND o.type='hospital' AND o.is_demo=TRUE)",
        [u.id],
      );
    if (u.role === "patient") {
      await add(
        "My active demo waitlist",
        "SELECT COUNT(*) AS value FROM demo_appointment_waitlist WHERE patient_id=? AND status IN ('WAITING','REVIEWED')",
        [u.id],
      );
      await add(
        "My active demo queue",
        "SELECT COUNT(*) AS value FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id WHERE a.patient_id=? AND q.status IN ('WAITING','CALLED')",
        [u.id],
      );
    }
    if (u.role === "patient") {
      await add(
        "My demo reviews",
        "SELECT COUNT(*) AS value FROM demo_appointment_reviews WHERE patient_id=?",
        [u.id],
      );
      await add(
        "My training exercises",
        "SELECT COUNT(*) AS value FROM demo_emergency_exercises WHERE patient_id=?",
        [u.id],
      );
    }
    if (u.role === "super_admin") {
      await add(
        "Pending demo reviews",
        "SELECT COUNT(*) AS value FROM demo_appointment_reviews WHERE status='PENDING' AND is_demo=TRUE",
      );
      await add(
        "Published demo help articles",
        "SELECT COUNT(*) AS value FROM demo_help_articles WHERE status='PUBLISHED' AND is_demo=TRUE",
      );
    }
    if (u.role === "ambulance_operator")
      await add(
        "Scoped training exercises",
        "SELECT COUNT(*) AS value FROM demo_emergency_exercises e WHERE e.is_demo=TRUE AND EXISTS(SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND m.organization_id=e.organization_id AND o.type='ambulance' AND o.is_demo=TRUE)",
        [u.id],
      );
    if (u.role === "super_admin")
      await add(
        "Pending demo onboarding applications",
        "SELECT COUNT(*) AS value FROM organization_applications WHERE is_demo=TRUE AND status='REQUESTED'",
      );
  }
  send(res, { role: u.role, isDemo: u.isDemo, organizations: orgs, counts });
});
