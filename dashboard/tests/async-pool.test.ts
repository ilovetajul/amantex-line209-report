import assert from "node:assert/strict";
import test from "node:test";
import { mapWithConcurrency } from "../lib/async-pool";

test("mapWithConcurrency preserves input order while limiting active tasks", async () => {
  let active = 0;
  let peak = 0;
  const result = await mapWithConcurrency([5, 4, 3, 2, 1], 2, async (value) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return value * 2;
  });

  assert.deepEqual(result, [10, 8, 6, 4, 2]);
  assert.equal(peak, 2);
});

test("mapWithConcurrency handles an empty list", async () => {
  assert.deepEqual(await mapWithConcurrency([], 3, async (value) => value), []);
});

test("mapWithConcurrency rejects invalid concurrency", async () => {
  await assert.rejects(
    mapWithConcurrency([1], 0, async (value) => value),
    RangeError,
  );
  await assert.rejects(
    mapWithConcurrency([1], 1.5, async (value) => value),
    RangeError,
  );
});
