import { mapUnitMetric } from "@/lib/erp-aggregation";

type JsonObject = Record<string, unknown>;

const INACTIVE_UNITS = new Set(["U-7"]);

function asList(payload: unknown, keys: string[]): JsonObject[] {
  if (Array.isArray(payload)) {
    return payload.filter((value): value is JsonObject => !!value && typeof value === "object");
  }
  if (payload && typeof payload === "object") {
    const object = payload as JsonObject;
    for (const key of keys) {
      if (Array.isArray(object[key])) {
        return (object[key] as unknown[]).filter(
          (value): value is JsonObject => !!value && typeof value === "object",
        );
      }
    }
  }
  throw new Error("ERP returned an unexpected response format.");
}

export function getErpFloorIds(floorsPayload: unknown): string[] {
  const floors = asList(floorsPayload, ["data", "obList", "items", "rows"]);
  return floors
    .map((floor) => floor.HR_PROD_FLR_ID)
    .filter((id) => id !== null && id !== undefined)
    .map(String);
}

function qty(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(parsed)) throw new Error("ERP returned a non-numeric quantity value.");
  return parsed;
}

/**
 * Convert the two ERP endpoint payloads into the stable dashboard API contract.
 * Keep floor-level metrics separate from job/line records.
 */
export function normalizeProductionResponse(
  date: string,
  floorsPayload: unknown,
  boardPayload: unknown,
) {
  const floors = asList(floorsPayload, ["data", "obList", "items", "rows"]);
  const floorIds = floors
    .map((floor) => floor.HR_PROD_FLR_ID)
    .filter((id) => id !== null && id !== undefined)
    .map(String);
  const units = [
    ...new Set(
      floors
        .map((floor) => String(floor.FLOOR_CODE || ""))
        .filter((unit) => unit && !INACTIVE_UNITS.has(unit)),
    ),
  ].sort();

  if (!floorIds.length) throw new Error("ERP did not return any production unit IDs.");

  const board = asList(boardPayload, ["obList", "data", "items"]);
  const records: JsonObject[] = [];
  const unitMetrics: ReturnType<typeof mapUnitMetric>[] = [];
  const availableFields = new Set<string>();

  for (const floor of board) {
    const unit = String(floor.FLOOR_CODE || "");
    if (!unit || INACTIVE_UNITS.has(unit)) continue;

    const lines = Array.isArray(floor.items) ? (floor.items as JsonObject[]) : [];
    unitMetrics.push(mapUnitMetric(floor));

    for (const item of lines) {
      Object.keys(item).forEach((key) => availableFields.add(key));
      const line = String(item.LINE_CODE || "");
      if (!line) continue;

      const hourlyRows = Array.isArray(item.prods) ? (item.prods as JsonObject[]) : [];
      const hourly = hourlyRows.map((row) => ({
        hour: row.HOUR_NO ?? null,
        qty: qty(row.PROD_QTY),
      }));
      const gwh = qty(item.ACHV_QTY_GWH);
      const otwh = qty(item.ACHV_QTY_OTWH);

      records.push({
        unit,
        line,
        job: String(item.JOB_NO || "N/A"),
        buyer: String(item.BYR_ACC_GRP_NAME_EN || ""),
        style: String(item.STYLE_NO || ""),
        order: String(item.ORDER_NO || ""),
        orderQty: item.ORDER_QTY === null || item.ORDER_QTY === undefined || item.ORDER_QTY === "" ? null : qty(item.ORDER_QTY),
        hourly,
        gwh,
        otwh,
        achieved: gwh + otwh,
        hourlyTotal: hourly.reduce((sum, row) => sum + row.qty, 0),
        dailyTarget: item.DAY_TARGET === null || item.DAY_TARGET === undefined || item.DAY_TARGET === ""
          ? null : qty(item.DAY_TARGET),
        hourlyTarget: item.HRLY_TARGET === null || item.HRLY_TARGET === undefined || item.HRLY_TARGET === ""
          ? null : qty(item.HRLY_TARGET),
        targetGwh: item.TARGET_QTY_GWH === null || item.TARGET_QTY_GWH === undefined || item.TARGET_QTY_GWH === ""
          ? null : qty(item.TARGET_QTY_GWH),
        targetOtwh: item.TARGET_QTY_OTWH === null || item.TARGET_QTY_OTWH === undefined || item.TARGET_QTY_OTWH === ""
          ? null : qty(item.TARGET_QTY_OTWH),
        inputQty: item.INPUT_QTY === null || item.INPUT_QTY === undefined || item.INPUT_QTY === ""
          ? null : qty(item.INPUT_QTY),
        outputQty: item.OUTPUT_QTY === null || item.OUTPUT_QTY === undefined || item.OUTPUT_QTY === ""
          ? null : qty(item.OUTPUT_QTY),
        ttlProdQty: item.TTL_PROD_QTY === null || item.TTL_PROD_QTY === undefined || item.TTL_PROD_QTY === ""
          ? null : qty(item.TTL_PROD_QTY),
        currentOperators: item.CUR_OPERATOR === null || item.CUR_OPERATOR === undefined || item.CUR_OPERATOR === ""
          ? null : qty(item.CUR_OPERATOR),
        currentHelpers: item.CUR_HELPER === null || item.CUR_HELPER === undefined || item.CUR_HELPER === ""
          ? null : qty(item.CUR_HELPER),
        usedOperators: item.USED_OP === null || item.USED_OP === undefined || item.USED_OP === ""
          ? null : qty(item.USED_OP),
        usedHelpers: item.USED_HLP === null || item.USED_HLP === undefined || item.USED_HLP === ""
          ? null : qty(item.USED_HLP),
        efficiency: item.TARGET_EFF === null || item.TARGET_EFF === undefined || item.TARGET_EFF === ""
          ? null : qty(item.TARGET_EFF),
        apm: null,
      });
    }
  }

  return {
    ok: true as const,
    date,
    // The ERP payload's RF_CALENDAR_DATE is a year-0001 placeholder in supplied captures.
    // Keep the requested date explicit; do not claim the ERP independently confirmed it.
    dateVerification: "requested_unverified" as const,
    fetchedAt: new Date().toISOString(),
    units,
    activeUnits: unitMetrics.map((metric) => metric.unit).sort(),
    unitMetrics,
    records,
    availableFields: [...availableFields].sort(),
    mappingStatus: {
      achieved: "mapped",
      hourly: "mapped",
      dailyTarget: "mapped_from_floor_DAILY_TARGET",
      hourlyTarget: "unit_level_sum_of_nested_line_HRLY_TARGET_only",
      inputMinutes: "mapped_from_floor_INPUT_MIN",
      producedMinutes: "mapped_from_floor_PRODUCED_MIN",
      input: "mapped_from_INPUT_QTY",
      output: "mapped_from_OUTPUT_QTY",
      apm: "no_apm_field_in_current_board_response",
    },
  };
}
