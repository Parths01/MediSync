import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { db } from "../../scripts/db.mjs";
import { validateDataset } from "../../scripts/dataset-schema.mjs";
import { importDemoDataset } from "../../scripts/import-demo-dataset.mjs";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.NODE_ENV !== "development" ||
  process.env.DB_NAME !== "medisync_rebuild" ||
  process.env.DB_HOST !== "localhost" ||
  process.env.ENABLE_DEMO_DATA !== "true"
)
  throw Error("Disposable sample CI only");
const bytes = await readFile(
  new URL(
    "../../database/examples/fictional-demo-dataset.json",
    import.meta.url,
  ),
);
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  "5381adead7f7f23c8f8a61d7a127b6a2cbe65d1bbd1e2a00fc52c288430a646d",
);
const data = JSON.parse(bytes),
  validation = validateDataset(data);
assert.equal(validation.ok, true);
assert.equal(validation.totalRows, 267);
test("actual 267-row approved fictional sample committed locally, all mapped, retry idempotent, content private", async () => {
  process.env.DEMO_DATASET_APPLY_ACK = "IMPORT_SYNTHETIC_DEMO_DATASET";
  process.env.DEMO_DATASET_MAINTENANCE_ACK =
    "API_STOPPED_EXCLUSIVE_MAINTENANCE";
  const retry = await importDemoDataset(data);
  assert.equal(retry.status, "already_imported");
  assert.equal(retry.totalRows, 267);
  const c = await db();
  try {
    const [[receipt]] = await c.execute(
      "SELECT row_count AS n FROM demo_dataset_imports WHERE dataset_id=?",
      [data.datasetId],
    );
    assert.equal(Number(receipt.n), 267);
    const [counts] = await c.execute(
      "SELECT entity_type AS entity,COUNT(*) AS n FROM demo_dataset_entities WHERE dataset_id=? GROUP BY entity_type",
      [data.datasetId],
    );
    assert.deepEqual(
      Object.fromEntries(counts.map((r) => [r.entity, Number(r.n)])),
      validation.counts,
    );
    for (const [kind, table, column, expected] of [
      ["patients", "users", "is_demo", 30],
      ["doctors", "doctors", "is_demo", 15],
      ["hospitals", "organizations", "is_demo", 5],
      ["pharmacies", "organizations", "is_demo", 5],
      ["laboratories", "organizations", "is_demo", 5],
      ["insurers", "organizations", "is_demo", 5],
      ["medicine_catalog", "medicines", "is_demo", 10],
      ["lab_test_catalog", "lab_tests", "is_demo", 10],
    ]) {
      const [[n]] = await c.execute(
        `SELECT COUNT(*) AS n FROM demo_dataset_entities e JOIN ${table} t ON t.id=e.internal_id WHERE e.dataset_id=? AND e.entity_type=? AND t.${column}=TRUE`,
        [data.datasetId, kind],
      );
      assert.equal(Number(n.n), expected);
    }
    const [[verified]] = await c.execute(
      "SELECT COUNT(*) AS n FROM demo_dataset_entities e JOIN doctors d ON d.id=e.internal_id WHERE e.dataset_id=? AND entity_type='doctors' AND d.verified=TRUE",
      [data.datasetId],
    );
    assert.equal(Number(verified.n), 0);
    const [[drafts]] = await c.execute(
      "SELECT COUNT(*) AS n FROM demo_dataset_entities e JOIN demo_help_articles a ON a.id=e.internal_id WHERE e.dataset_id=? AND entity_type='help_articles' AND a.status='DRAFT'",
      [data.datasetId],
    );
    assert.equal(Number(drafts.n), 4);
    const [[reviews]] = await c.execute(
      "SELECT COUNT(*) AS n FROM demo_dataset_entities e JOIN demo_appointment_reviews r ON r.id=e.internal_id WHERE e.dataset_id=? AND entity_type='reviews' AND r.status='PENDING'",
      [data.datasetId],
    );
    assert.equal(Number(reviews.n), 3);
    const [[shared]] = await c.execute(
      "SELECT COUNT(*) AS n FROM demo_dataset_entities e JOIN support_demo_scope s ON s.ticket_id=e.internal_id WHERE e.dataset_id=? AND entity_type='support_tickets'",
      [data.datasetId],
    );
    assert.equal(Number(shared.n), 0);
  } finally {
    await c.end();
  }
});
