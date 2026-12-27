import { test } from "node:test";
import assert from "node:assert/strict";
import {
  expandedDataset,
  validateExpanded,
} from "../../scripts/expanded-dataset.mjs";
import { importDemoDataset } from "../../scripts/import-demo-dataset.mjs";
import { db } from "../../scripts/db.mjs";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.NODE_ENV !== "test" ||
  process.env.DB_NAME !== "medisync_rebuild_test" ||
  process.env.ENABLE_DEMO_DATA !== "true"
)
  throw Error("Isolated disposable fixture only");
test("expanded fixture actual relational rows and no-op replay, no published clinical content or real payment", async () => {
  process.env.DEMO_DATASET_APPLY_ACK = "IMPORT_SYNTHETIC_DEMO_DATASET";
  process.env.DEMO_DATASET_MAINTENANCE_ACK =
    "API_STOPPED_EXCLUSIVE_MAINTENANCE";
  const manifest = expandedDataset(new Date().toISOString().slice(0, 10)),
    validated = validateExpanded(manifest);
  assert.equal(validated.ok, true);
  const bad = structuredClone(manifest);
  bad.extras.notifications[0].body = "changed";
  await assert.rejects(importDemoDataset(bad.base, bad));
  const result = await importDemoDataset(manifest.base, manifest);
  assert.equal(result.status, "imported");
  assert.equal(result.totalRows, 1189);
  await assert.rejects(importDemoDataset(manifest.base));
  await assert.rejects(importDemoDataset(manifest.base));
  const repeat = await importDemoDataset(manifest.base, manifest);
  assert.equal(repeat.status, "already_imported");
  assert.equal(repeat.checksum, result.checksum);
  const changed = expandedDataset(
    "2026-12-27" === manifest.source.referenceDate
      ? "2026-12-26"
      : "2026-12-27",
  );
  await assert.rejects(importDemoDataset(changed.base, changed));
  const c = await db();
  const ds = manifest.base.datasetId;
  try {
    const [[row]] = await c.execute(
      "SELECT base_rows,extra_rows,manifest_checksum FROM demo_expanded_dataset_runs WHERE dataset_id=?",
      [ds],
    );
    assert.equal(Number(row.base_rows), 729);
    assert.equal(Number(row.extra_rows), 460);
    assert.equal(row.manifest_checksum, validated.checksum);
    const checks = [
      ["lab_staff", "users", "t.is_demo=TRUE AND t.role='lab_technician'", 10],
      [
        "educational_draft",
        "prescription_demo_drafts",
        "t.status='DRAFT' AND t.instructions LIKE 'Demo platform exercise only%'",
        100,
      ],
      ["lab_request", "lab_requests", "t.status='REVIEWED'", 100],
      [
        "educational_report",
        "lab_demo_reports",
        "t.status='DRAFT' AND t.summary LIKE 'Synthetic workflow metadata only%'",
        100,
      ],
      [
        "payment_exercise",
        "demo_payment_simulations",
        "t.status IN ('SIMULATED_SUCCESS','SIMULATED_DECLINED') AND t.amount_paise=10000",
        100,
      ],
      [
        "notification",
        "notification_events",
        "t.title='Fictional training update'",
        50,
      ],
    ];
    for (const [kind, table, predicate, n] of checks) {
      const [[count]] = await c.execute(
        `SELECT COUNT(*) n FROM demo_expanded_dataset_entities e JOIN ${table} t ON t.id=e.internal_id WHERE e.dataset_id=? AND e.kind=? AND ${predicate}`,
        [ds, kind],
      );
      assert.equal(Number(count.n), n, kind);
    }
    const [[total]] = await c.execute(
      "SELECT COUNT(*) n FROM demo_expanded_dataset_entities WHERE dataset_id=?",
      [ds],
    );
    assert.equal(Number(total.n), 460);
    const [[mapped]] = await c.execute(
      "SELECT internal_id FROM demo_dataset_entities WHERE dataset_id=? AND external_id=?",
      [ds, manifest.base.health_logs[0].id],
    );
    await c.execute("UPDATE health_measurements SET value=value+1 WHERE id=?", [
      mapped.internal_id,
    ]);
    try {
      await assert.rejects(importDemoDataset(manifest.base, manifest));
    } finally {
      await c.execute("UPDATE health_measurements SET value=? WHERE id=?", [
        manifest.base.health_logs[0].value,
        mapped.internal_id,
      ]);
    }
  } finally {
    await c.end();
  }
});
