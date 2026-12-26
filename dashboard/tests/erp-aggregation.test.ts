import assert from "node:assert/strict";
import test from "node:test";
import { mapUnitMetric, optionalQty, sumComplete } from "../lib/erp-aggregation";

test("optionalQty preserves missing values as null", () => {
  assert.equal(optionalQty(null), null);
  assert.equal(optionalQty(undefined), null);
  assert.equal(optionalQty(""), null);
});

test("optionalQty parses valid ERP numbers, including comma-formatted strings", () => {
  assert.equal(optionalQty(0), 0);
  assert.equal(optionalQty("125"), 125);
  assert.equal(optionalQty("1,234"), 1234);
  assert.equal(optionalQty(" 42 "), 42);
});

test("optionalQty rejects non-numeric and non-finite values", () => {
  assert.throws(() => optionalQty("not-a-number"), /non-numeric quantity/);
  assert.throws(() => optionalQty(Number.NaN), /non-numeric quantity/);
  assert.throws(() => optionalQty(Number.POSITIVE_INFINITY), /non-numeric quantity/);
});

test("sumComplete sums only a non-empty set of complete finite values", () => {
  assert.equal(sumComplete([10, 20, 0]), 30);
  assert.equal(sumComplete([]), null);
  assert.equal(sumComplete([10, null]), null);
  assert.equal(sumComplete([10, Number.NaN]), null);
});

test("mapUnitMetric maps floor metrics and nested hourly target at unit scope", () => {
  const metric = mapUnitMetric({
    FLOOR_CODE: "U-2",
    DAILY_TARGET: "18,183",
    INPUT_MIN: 353280,
    PRODUCED_MIN: 166176,
    ACHV_QTY_GWH: 9433,
    ACHV_QTY_OTWH: 7582,
    items: [
      { line: { HRLY_TARGET: 800, HR_PROD_LINE_ID: 0, LINE_CODE: null } },
      { line: { HRLY_TARGET: "913", HR_PROD_LINE_ID: 0, LINE_CODE: null } },
    ],
  });

  assert.deepEqual(metric, {
    unit: "U-2",
    dailyTarget: 18183,
    hourlyTarget: 1713,
    inputMinutes: 353280,
    producedMinutes: 166176,
    achieved: 17015,
  });
});

test("mapUnitMetric withholds an incomplete nested hourly target total", () => {
  const metric = mapUnitMetric({
    FLOOR_CODE: "U-3",
    DAILY_TARGET: 100,
    INPUT_MIN: 200,
    PRODUCED_MIN: 150,
    ACHV_QTY_GWH: 80,
    ACHV_QTY_OTWH: 20,
    items: [
      { line: { HRLY_TARGET: 50 } },
      { line: { HRLY_TARGET: null } },
    ],
  });

  assert.equal(metric.hourlyTarget, null);
  assert.equal(metric.dailyTarget, 100);
  assert.equal(metric.achieved, 100);
});

test("mapUnitMetric does not invent zero for missing floor values", () => {
  const metric = mapUnitMetric({
    FLOOR_CODE: "U-4",
    DAILY_TARGET: null,
    INPUT_MIN: undefined,
    PRODUCED_MIN: "",
    ACHV_QTY_GWH: 25,
    ACHV_QTY_OTWH: null,
    items: [],
  });

  assert.equal(metric.dailyTarget, null);
  assert.equal(metric.hourlyTarget, null);
  assert.equal(metric.inputMinutes, null);
  assert.equal(metric.producedMinutes, null);
  assert.equal(metric.achieved, null);
});
