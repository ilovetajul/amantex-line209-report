import assert from "node:assert/strict";
import test from "node:test";
import { normalizeProductionResponse } from "../lib/erp-response";

const date = "2026-12-27";

function sample() {
  return {
    floors: {
      data: [
        { HR_PROD_FLR_ID: 1, FLOOR_CODE: "U-1" },
        { HR_PROD_FLR_ID: 2, FLOOR_CODE: "U-2" },
        { HR_PROD_FLR_ID: 7, FLOOR_CODE: "U-7" },
      ],
    },
    board: {
      obList: [
        {
          FLOOR_CODE: "U-1",
          DAILY_TARGET: "1,000",
          INPUT_MIN: 1200,
          PRODUCED_MIN: 900,
          ACHV_QTY_GWH: 300,
          ACHV_QTY_OTWH: 100,
          items: [
            {
              LINE_CODE: "101",
              JOB_NO: "JOB-1",
              BYR_ACC_GRP_NAME_EN: "Buyer A",
              STYLE_NO: "STYLE-A",
              ORDER_NO: "ORDER-A",
              ORDER_QTY: "1,200",
              DAY_TARGET: "1,000",
              HRLY_TARGET: 100,
              INPUT_QTY: 450,
              OUTPUT_QTY: 400,
              ACHV_QTY_GWH: 300,
              ACHV_QTY_OTWH: 100,
              prods: [
                { HOUR_NO: "H1", PROD_QTY: "150" },
                { HOUR_NO: "H2", PROD_QTY: 250 },
              ],
            },
            { LINE_CODE: "", JOB_NO: "NO-LINE", INPUT_QTY: 99 },
          ],
          extraField: "available",
        },
        {
          FLOOR_CODE: "U-2",
          DAILY_TARGET: 500,
          INPUT_MIN: 600,
          PRODUCED_MIN: 500,
          ACHV_QTY_GWH: 200,
          ACHV_QTY_OTWH: 50,
          items: [],
        },
        {
          FLOOR_CODE: "U-7",
          DAILY_TARGET: 999,
          INPUT_MIN: 999,
          PRODUCED_MIN: 999,
          ACHV_QTY_GWH: 999,
          ACHV_QTY_OTWH: 999,
          items: [{ LINE_CODE: "701", JOB_NO: "INACTIVE" }],
        },
      ],
    },
  };
}

test("normalizes supported ERP envelope shapes into the dashboard contract", () => {
  const { floors, board } = sample();
  const result = normalizeProductionResponse(date, floors, board);

  assert.equal(result.ok, true);
  assert.equal(result.date, date);
  assert.equal(result.dateVerification, "requested_unverified");
  assert.deepEqual(result.units, ["U-1", "U-2"]);
  assert.deepEqual(result.activeUnits, ["U-1", "U-2"]);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].line, "101");
  assert.equal(result.records[0].job, "JOB-1");
  assert.equal(result.records[0].buyer, "Buyer A");
  assert.equal(result.records[0].achieved, 400);
  assert.equal(result.records[0].hourlyTotal, 400);
  assert.equal(result.records[0].inputQty, 450);
  assert.equal(result.records[0].orderQty, 1200);
  assert.equal(result.records[0].outputQty, 400);
  assert.deepEqual(result.records[0].hourly, [
    { hour: "H1", qty: 150 },
    { hour: "H2", qty: 250 },
  ]);
  assert.equal(result.unitMetrics.length, 2);
  assert.equal(result.unitMetrics[0].dailyTarget, 1000);
  assert.ok(result.availableFields.includes("LINE_CODE"));
  assert.equal(result.mappingStatus.apm, "no_apm_field_in_current_board_response");
});

test("accepts top-level array payloads as well as named ERP envelopes", () => {
  const { floors, board } = sample();
  const result = normalizeProductionResponse(
    date,
    floors.data,
    board.obList,
  );
  assert.deepEqual(result.units, ["U-1", "U-2"]);
  assert.equal(result.records.length, 1);
});

test("rejects an unexpected floor response shape", () => {
  assert.throws(
    () => normalizeProductionResponse(date, { result: [] }, { obList: [] }),
    /unexpected response format/,
  );
});

test("rejects an unexpected board response shape", () => {
  const { floors } = sample();
  assert.throws(
    () => normalizeProductionResponse(date, floors, { result: [] }),
    /unexpected response format/,
  );
});

test("rejects a floor response without usable ERP floor IDs", () => {
  assert.throws(
    () => normalizeProductionResponse(date, [{ FLOOR_CODE: "U-1" }], []),
    /production unit IDs/,
  );
});

test("excludes U-7 from unit metrics and line/job records", () => {
  const { floors, board } = sample();
  const result = normalizeProductionResponse(date, floors, board);
  assert.equal(result.units.includes("U-7"), false);
  assert.equal(result.activeUnits.includes("U-7"), false);
  assert.equal(result.records.some((record) => record.unit === "U-7"), false);
});

test("preserves missing optional input and output quantities as null", () => {
  const { floors, board } = sample();
  const mutableBoard: any = structuredClone(board);
  mutableBoard.obList[0].items[0].INPUT_QTY = null;
  mutableBoard.obList[0].items[0].OUTPUT_QTY = "";
  const result = normalizeProductionResponse(date, floors, mutableBoard);
  assert.equal(result.records[0].inputQty, null);
  assert.equal(result.records[0].outputQty, null);
});

test("rejects invalid numeric values rather than returning corrupted quantities", () => {
  const { floors, board } = sample();
  const mutableBoard: any = structuredClone(board);
  mutableBoard.obList[0].items[0].INPUT_QTY = "not-numeric";
  assert.throws(
    () => normalizeProductionResponse(date, floors, mutableBoard),
    /non-numeric quantity/,
  );
});

test("returns an empty record set when valid units have no job rows", () => {
  const result = normalizeProductionResponse(
    date,
    [{ HR_PROD_FLR_ID: 2, FLOOR_CODE: "U-2" }],
    [{ FLOOR_CODE: "U-2", items: [] }],
  );
  assert.deepEqual(result.records, []);
  assert.equal(result.unitMetrics.length, 1);
});
