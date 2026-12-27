import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseLegacyProjection } from "../../scripts/legacy-demo-rehearsal.mjs";
import {
  exampleDataset,
  validateDataset,
} from "../../scripts/dataset-schema.mjs";
import { importDemoDataset } from "../../scripts/import-demo-dataset.mjs";
import { db } from "../../scripts/db.mjs";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.NODE_ENV !== "test" ||
  process.env.DB_NAME !== "medisync_rebuild_test" ||
  process.env.ENABLE_DEMO_DATA !== "true"
)
  throw Error("Isolated disposable fixture only");
test("synthetic importer exact 16-row fixture, no publication, receipts/no-op, collision rollback, invalid config rejection", async () => {
  const date = new Date().toISOString().slice(0, 10),
    data = exampleDataset(date),
    r = validateDataset(data);
  assert.equal(r.ok, true);
  assert.equal(r.totalRows, 16);
  const prev = process.env.DEMO_DATASET_APPLY_ACK;
  delete process.env.DEMO_DATASET_APPLY_ACK;
  await assert.rejects(importDemoDataset(data));
  process.env.DEMO_DATASET_APPLY_ACK = "IMPORT_SYNTHETIC_DEMO_DATASET";
  process.env.DEMO_DATASET_MAINTENANCE_ACK =
    "API_STOPPED_EXCLUSIVE_MAINTENANCE";
  try {
    const invalid = structuredClone(data);
    invalid.doctors[0].isDemo = false;
    await assert.rejects(importDemoDataset(invalid));
    const result = await importDemoDataset(data);
    assert.equal(result.status, "imported");
    assert.equal(result.totalRows, 16);
    const repeated = await importDemoDataset(structuredClone(data));
    assert.equal(repeated.status, "already_imported");
    assert.equal(repeated.checksum, result.checksum);
    const changed = structuredClone(data);
    changed.reviews[0].rating = 5;
    await assert.rejects(importDemoDataset(changed));
    const collided = structuredClone(data);
    collided.datasetId = "demo_dataset_000002";
    await assert.rejects(importDemoDataset(collided));
    const c = await db();
    try {
      const [[receipt]] = await c.execute(
        "SELECT row_count AS n FROM demo_dataset_imports WHERE dataset_id=?",
        [data.datasetId],
      );
      assert.equal(Number(receipt.n), 16);
      const [[mapping]] = await c.execute(
        "SELECT COUNT(*) AS n FROM demo_dataset_entities WHERE dataset_id=?",
        [data.datasetId],
      );
      assert.equal(Number(mapping.n), 16);
      const [[rolled]] = await c.execute(
        "SELECT COUNT(*) AS n FROM demo_dataset_imports WHERE dataset_id=?",
        [collided.datasetId],
      );
      assert.equal(Number(rolled.n), 0);
      const [[doc]] = await c.execute(
        "SELECT d.verified,d.is_demo AS demo FROM demo_dataset_entities e JOIN doctors d ON d.id=e.internal_id WHERE e.dataset_id=? AND entity_type='doctors'",
        [data.datasetId],
      );
      assert.equal(Number(doc.verified), 0);
      assert.equal(Number(doc.demo), 1);
      const [[review]] = await c.execute(
        "SELECT r.status,r.is_demo AS demo FROM demo_dataset_entities e JOIN demo_appointment_reviews r ON r.id=e.internal_id WHERE e.dataset_id=? AND entity_type='reviews'",
        [data.datasetId],
      );
      assert.equal(review.status, "PENDING");
      assert.equal(Number(review.demo), 1);
      const [[article]] = await c.execute(
        "SELECT a.status FROM demo_dataset_entities e JOIN demo_help_articles a ON a.id=e.internal_id WHERE e.dataset_id=? AND entity_type='help_articles'",
        [data.datasetId],
      );
      assert.equal(article.status, "DRAFT");
      const [[share]] = await c.execute(
        "SELECT COUNT(*) AS n FROM demo_dataset_entities e JOIN support_demo_scope s ON s.ticket_id=e.internal_id WHERE e.dataset_id=? AND entity_type='support_tickets'",
        [data.datasetId],
      );
      assert.equal(Number(share.n), 0);
    } finally {
      await c.end();
    }
  } finally {
    if (prev === undefined) delete process.env.DEMO_DATASET_APPLY_ACK;
    else process.env.DEMO_DATASET_APPLY_ACK = prev;
  }
});

test("canonical fictional legacy projection imports exactly 14 mapped rows and repeats as a no-op", async () => {
  const input = await readFile(
    new URL(
      "../../database/examples/legacy-fictional-rehearsal.json",
      import.meta.url,
    ),
    "utf8",
  );
  const mapped = parseLegacyProjection(input);
  assert.equal(mapped.ok, true);
  assert.equal(mapped.canonicalTotalRows, 14);
  assert.equal(validateDataset(mapped.canonical).ok, true);
  const data = mapped.canonical;
  const priorApply = process.env.DEMO_DATASET_APPLY_ACK,
    priorMaintenance = process.env.DEMO_DATASET_MAINTENANCE_ACK;
  process.env.DEMO_DATASET_APPLY_ACK = "IMPORT_SYNTHETIC_DEMO_DATASET";
  process.env.DEMO_DATASET_MAINTENANCE_ACK =
    "API_STOPPED_EXCLUSIVE_MAINTENANCE";
  try {
    const imported = await importDemoDataset(data);
    assert.equal(imported.status, "imported");
    assert.equal(imported.totalRows, 14);
    const repeated = await importDemoDataset(structuredClone(data));
    assert.equal(repeated.status, "already_imported");
    assert.equal(repeated.totalRows, 14);
    assert.equal(repeated.checksum, imported.checksum);
    const c = await db();
    try {
      const [[receipt]] = await c.execute(
        "SELECT row_count AS n,checksum FROM demo_dataset_imports WHERE dataset_id=?",
        [data.datasetId],
      );
      assert.equal(Number(receipt.n), 14);
      assert.equal(receipt.checksum, imported.checksum);
      const [entities] = await c.execute(
        "SELECT entity_type AS type,external_id AS externalId,internal_id AS internalId FROM demo_dataset_entities WHERE dataset_id=? ORDER BY entity_type,external_id",
        [data.datasetId],
      );
      assert.equal(entities.length, 14);
      const expected = Object.entries(mapped.canonicalCounts)
        .filter(([, count]) => count > 0)
        .sort(([a], [b]) => a.localeCompare(b));
      const observed = Object.entries(
        entities.reduce(
          (acc, e) => ((acc[e.type] = (acc[e.type] || 0) + 1), acc),
          {},
        ),
      ).sort(([a], [b]) => a.localeCompare(b));
      assert.deepEqual(observed, expected);
      const idMap = new Map(
        entities.map((e) => [e.externalId, Number(e.internalId)]),
      );
      assert.equal(idMap.size, 14);
      for (const row of data.patients) {
        const [[u]] = await c.execute(
          "SELECT is_demo AS demo,email,role FROM users WHERE id=?",
          [idMap.get(row.id)],
        );
        assert.equal(Number(u.demo), 1);
        assert.equal(u.role, "patient");
        assert.equal(u.email, row.email);
      }
      for (const row of data.hospitals) {
        const [[o]] = await c.execute(
          "SELECT is_demo AS demo,verified,type FROM organizations WHERE id=?",
          [idMap.get(row.id)],
        );
        assert.equal(Number(o.demo), 1);
        assert.equal(Number(o.verified), 0);
        assert.equal(o.type, "hospital");
      }
      for (const row of data.doctors) {
        const [[d]] = await c.execute(
          "SELECT d.is_demo AS demo,d.verified,d.organization_id AS hospitalId,u.is_demo AS userDemo,u.email FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.id=?",
          [idMap.get(row.id)],
        );
        assert.equal(Number(d.demo), 1);
        assert.equal(Number(d.userDemo), 1);
        assert.equal(Number(d.verified), 0);
        assert.equal(d.email, row.email);
        assert.equal(Number(d.hospitalId), idMap.get(row.hospitalId));
      }
      for (const row of data.appointment_slots) {
        const [[slot]] = await c.execute(
          "SELECT doctor_id AS doctorId,enabled,CONCAT(DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,CONCAT(DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS endsAt FROM appointment_slots WHERE id=?",
          [idMap.get(row.id)],
        );
        assert.equal(Number(slot.doctorId), idMap.get(row.doctorId));
        assert.equal(Boolean(slot.enabled), row.enabled);
        assert.equal(slot.startsAt, row.startsAt);
        assert.equal(slot.endsAt, row.endsAt);
      }
      for (const row of data.appointments) {
        const [[a]] = await c.execute(
          "SELECT patient_id AS patientId,slot_id AS slotId,consultation_type AS consultationType,status FROM appointments WHERE id=?",
          [idMap.get(row.id)],
        );
        assert.equal(Number(a.patientId), idMap.get(row.patientId));
        assert.equal(Number(a.slotId), idMap.get(row.slotId));
        assert.equal(a.consultationType, row.consultationType);
        assert.equal(a.status, row.status);
      }
    } finally {
      await c.end();
    }
  } finally {
    if (priorApply === undefined) delete process.env.DEMO_DATASET_APPLY_ACK;
    else process.env.DEMO_DATASET_APPLY_ACK = priorApply;
    if (priorMaintenance === undefined)
      delete process.env.DEMO_DATASET_MAINTENANCE_ACK;
    else process.env.DEMO_DATASET_MAINTENANCE_ACK = priorMaintenance;
  }
});
