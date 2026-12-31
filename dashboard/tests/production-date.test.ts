import assert from "node:assert/strict";
import test from "node:test";
import { dhakaDate, validProductionDate } from "../lib/production-date";

test("validates real YYYY-MM-DD dates", () => {
  assert.equal(validProductionDate("2026-12-28"), "2026-12-28");
  assert.equal(validProductionDate("2024-02-29"), "2024-02-29");
});

test("rejects malformed and impossible dates", () => {
  assert.throws(() => validProductionDate("28-12-2026"), /YYYY-MM-DD/);
  assert.throws(() => validProductionDate("2026-02-29"), /real date/);
  assert.throws(() => validProductionDate("2026-13-01"), /real date/);
  assert.throws(() => validProductionDate("2026-04-31"), /real date/);
});

test("defaults to the Asia/Dhaka calendar date, including UTC day boundaries", () => {
  // 18:30 UTC is already the next calendar day in Bangladesh (UTC+6).
  assert.equal(dhakaDate(new Date("2026-12-27T18:30:00.000Z")), "2026-12-28");
  assert.equal(validProductionDate(null, new Date("2026-12-27T18:30:00.000Z")), "2026-12-28");
});

test("keeps the requested calendar date unchanged for ERP serialization", () => {
  const selected = validProductionDate("2026-12-24");
  assert.equal(`${selected}T12:00:00.000Z`, "2026-12-24T12:00:00.000Z");
});
