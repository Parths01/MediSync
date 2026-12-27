import { test } from "node:test";
import assert from "node:assert/strict";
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
