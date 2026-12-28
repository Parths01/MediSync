import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildTrainingDirectoryRequest,
  parseTrainingDirectoryResponse,
  type TrainingDirectoryFilters,
  type TrainingDirectoryKind,
} from "../src/features/organizations/public-training-directory-api";

const filters: TrainingDirectoryFilters = {
  q: " %_! test ",
  city: " Pune ",
  status: "TRAINING_VERIFIED",
  sort: "title",
  limit: 1,
};
const row = {
  id: 7,
  title: "Fictional sample",
  name: "Fictional sample",
  city: "Pune",
  observedAt: "2026-12-28T00:00:00Z",
  type: "hospital",
  isDemo: true,
  status: "TRAINING_VERIFIED",
  trainingVerified: true,
};
const envelope = (
  items: unknown[] = [row],
  meta = { page: 1, limit: 1, total: 2, hasMore: true },
  simulationOnly = true,
) => ({
  success: true,
  message: "Fictional result",
  data: { items, meta, simulationOnly },
});

test("public training requests have a closed same-origin path map and literal bounded query values", () => {
  for (const [kind, path] of [
    ["hospital", "/hospitals/page"],
    ["pharmacy", "/pharmacies/page"],
    ["laboratory", "/laboratories/page"],
  ] as const) {
    const request = buildTrainingDirectoryRequest(kind, filters, 2);
    assert.equal(request.path, path);
    assert.deepEqual(Object.fromEntries(request.params), {
      page: "2",
      limit: "1",
      status: "TRAINING_VERIFIED",
      sort: "title",
      q: "%_! test",
      city: "Pune",
    });
    assert.match(request.params.toString(), /q=%25_%21\+test/);
  }
  assert.throws(() =>
    buildTrainingDirectoryRequest(
      "https://example.invalid" as TrainingDirectoryKind,
      filters,
      1,
    ),
  );
  for (const invalid of [0, 101, 1.1])
    assert.throws(() =>
      buildTrainingDirectoryRequest("hospital", filters, invalid),
    );
  for (const invalid of [
    { ...filters, limit: 51 },
    { ...filters, q: "x".repeat(101) },
    { ...filters, city: "x".repeat(101) },
    { ...filters, status: "VERIFIED" },
    { ...filters, sort: "random" },
    { ...filters, token: "synthetic" },
  ])
    assert.throws(() =>
      buildTrainingDirectoryRequest(
        "hospital",
        invalid as TrainingDirectoryFilters,
        1,
      ),
    );
  const blank = buildTrainingDirectoryRequest(
    "hospital",
    { ...filters, q: " ", city: " " },
    1,
  );
  assert.equal(blank.params.has("q"), false);
  assert.equal(blank.params.has("city"), false);
});

test("training page rejects real, wrong-scope, inconsistent or excessive data before the component can render it", () => {
  const valid = envelope();
  assert.deepEqual(
    parseTrainingDirectoryResponse(valid, "hospital", 1, 1),
    valid.data,
  );
  const invalid = [
    envelope([{ ...row, isDemo: false }]),
    envelope([{ ...row, type: "pharmacy" }]),
    envelope([{ ...row, trainingVerified: false }]),
    envelope([{ ...row, title: "Mismatched name" }]),
    envelope([{ ...row, confidentialContact: "not displayable" }]),
    envelope([row], undefined, false),
    envelope([row, { ...row, id: 8 }]),
    envelope([row], { page: 2, limit: 1, total: 2, hasMore: false }),
    envelope([row], { page: 1, limit: 1, total: 0, hasMore: false }),
    envelope([row], { page: 1, limit: 1, total: 2, hasMore: false }),
  ];
  for (const value of invalid)
    assert.throws(() =>
      parseTrainingDirectoryResponse(value, "hospital", 1, 1),
    );
  const empty = envelope([], { page: 1, limit: 1, total: 0, hasMore: false });
  assert.deepEqual(
    parseTrainingDirectoryResponse(empty, "hospital", 1, 1),
    empty.data,
  );
});
