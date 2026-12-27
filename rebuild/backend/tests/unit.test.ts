import { test } from "node:test";
import assert from "node:assert/strict";
import { canTransition, timestamp, id, unitFor } from "../src/validation.js";
test("appointment transitions prevent reopening closed statuses", () => {
  assert.equal(canTransition("PENDING", "CONFIRMED"), true);
  assert.equal(canTransition("COMPLETED", "CONFIRMED"), false);
  assert.equal(canTransition("CANCELLED", "PENDING"), false);
  assert.equal(canTransition("PENDING", "COMPLETED"), false);
});
test("timestamp normalizes to UTC", () => {
  assert.equal(
    timestamp.parse("2027-01-01T10:00:00+05:30"),
    "2027-01-01 04:30:00",
  );
  assert.equal(timestamp.safeParse("2027-02-30").success, false);
});
test("resource ids reject negative and decimal", () => {
  assert.equal(id.safeParse(-1).success, false);
  assert.equal(id.safeParse("1.5").success, false);
  assert.equal(id.parse("10"), 10);
});
test("measurement units are explicit", () => {
  assert.equal(unitFor.weight, "kg");
  assert.equal(unitFor.systolic_bp, "mmHg");
});

import { canReviewRequest } from "../src/validation.js";
test("service request review cannot imply fulfillment or reopen a completed request", () => {
  assert.equal(canReviewRequest("REQUESTED", "REVIEWED", "reviewer"), true);
  assert.equal(canReviewRequest("REQUESTED", "REVIEWED", "patient"), false);
  assert.equal(canReviewRequest("REQUESTED", "CANCELLED", "patient"), true);
  assert.equal(canReviewRequest("REVIEWED", "REQUESTED", "reviewer"), false);
  assert.equal(canReviewRequest("DECLINED", "REVIEWED", "reviewer"), false);
});
