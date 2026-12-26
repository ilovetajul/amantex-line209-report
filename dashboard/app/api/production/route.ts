import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ERP_BASE_URL = process.env.ERP_BASE_URL || "https://erp.amantexbd.com";
const USER_ID = process.env.ERP_BOARD_USER_ID || "11";
const COMPANY_ID = process.env.ERP_COMPANY_ID || "null";

type JsonObject = Record<string, unknown>;

const INACTIVE_UNITS = new Set(["U-7"]);
const HOUR_KEYS = Array.from({ length: 21 }, (_, index) => `H${index + 1}_HR`);

type UnitMetric = {
  unit: string;
  dailyTarget: number | null;
  hourlyTarget: number | null;
  inputMinutes: number | null;
  producedMinutes: number | null;
  achieved: number | null;
};

function asList(payload: unknown, keys: string[]): JsonObject[] {
  if (Array.isArray(payload)) return payload.filter((x): x is JsonObject => !!x && typeof x === "object");
  if (payload && typeof payload === "object") {
    const obj = payload as JsonObject;
    for (const key of keys) {
      if (Array.isArray(obj[key])) return (obj[key] as unknown[]).filter((x): x is JsonObject => !!x && typeof x === "object");
    }
  }
  throw new Error("ERP returned an unexpected response format.");
}

function qty(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(parsed)) throw new Error("ERP returned a non-numeric quantity value.");
  return parsed;
}

function optionalQty(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  return qty(value);
}

function sumComplete(values: Array<number | null>): number | null {
  return values.length > 0 && values.every((value): value is number => typeof value === "number")
    ? values.reduce((total, value) => total + value, 0)
    : null;
}

function dhakaDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

function validDate(value: string | null): string {
  const chosen = value || dhakaDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chosen)) {
    throw new Error("Invalid date. Use YYYY-MM-DD.");
  }
  const [year, month, day] = chosen.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new Error("Invalid calendar date. Use a real date in YYYY-MM-DD format.");
  }
  return chosen;
}

async function getJson(path: string, params?: Record<string, string>): Promise<unknown> {
  const url = new URL(path, ERP_BASE_URL);
  if (params) Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "Amantex-Production-Dashboard/1.0" },
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`ERP request failed with HTTP ${response.status}.`);
  return response.json();
}

export async function GET(request: NextRequest) {
  try {
    const date = validDate(request.nextUrl.searchParams.get("date"));
    const floorsPayload = await getJson("/api/common/GetSewingFloorData");
    const floors = asList(floorsPayload, ["data", "obList", "items", "rows"]);
    const floorIds = floors.map((floor) => floor.HR_PROD_FLR_ID).filter((id) => id !== null && id !== undefined).map(String);
    const units = [...new Set(floors.map((floor) => String(floor.FLOOR_CODE || "")).filter((unit) => unit && !INACTIVE_UNITS.has(unit)))].sort();
    if (!floorIds.length) throw new Error("ERP did not return any production unit IDs.");

    const boardPayload = await getJson("/api/ie/GmtIeTarget/GetDataForTargetSettingBoard", {
      pRF_CALENDAR_DATE: `${date}T12:00:00.000Z`,
      pHR_PROD_FLR_LST: floorIds.join(","),
      pSC_USER_ID: USER_ID,
      pHR_COMPANY_ID: COMPANY_ID,
    });
    const board = asList(boardPayload, ["obList", "data", "items"]);
    const records: JsonObject[] = [];
    const unitMetrics: UnitMetric[] = [];
    const availableFields = new Set<string>();

    for (const floor of board) {
      const unit = String(floor.FLOOR_CODE || "");
      if (!unit || INACTIVE_UNITS.has(unit)) continue;
      const lines = Array.isArray(floor.items) ? floor.items as JsonObject[] : [];
      const nestedLineTargets = lines.map((item) => {
        const nested = item.line && typeof item.line === "object" ? item.line as JsonObject : null;
        return nested ? optionalQty(nested.HRLY_TARGET) : null;
      });
      const achievedGwh = optionalQty(floor.ACHV_QTY_GWH);
      const achievedOtwh = optionalQty(floor.ACHV_QTY_OTWH);
      unitMetrics.push({
        unit,
        dailyTarget: optionalQty(floor.DAILY_TARGET),
        // Nested line.HRLY_TARGET reconciled to the selected-floor total in all six supplied unit samples.
        // It is deliberately exposed only at unit scope because nested line IDs are zero/null in the samples.
        hourlyTarget: sumComplete(nestedLineTargets),
        inputMinutes: optionalQty(floor.INPUT_MIN),
        producedMinutes: optionalQty(floor.PRODUCED_MIN),
        achieved: achievedGwh === null || achievedOtwh === null ? null : achievedGwh + achievedOtwh,
      });
      for (const item of lines) {
        Object.keys(item).forEach((key) => availableFields.add(key));
        const line = String(item.LINE_CODE || "");
        if (!line) continue;
        const hourlyRows = Array.isArray(item.prods) ? item.prods as JsonObject[] : [];
        const hourly = hourlyRows.map((row) => ({
          hour: row.HOUR_NO ?? null,
          qty: qty(row.PROD_QTY),
        }));
        const gwh = qty(item.ACHV_QTY_GWH);
        const otwh = qty(item.ACHV_QTY_OTWH);
        const achieved = gwh + otwh;
        records.push({
          unit,
          line,
          job: String(item.JOB_NO || "N/A"),
          buyer: String(item.BYR_ACC_GRP_NAME_EN || ""),
          style: String(item.STYLE_NO || ""),
          order: String(item.ORDER_NO || ""),
          hourly,
          gwh,
          otwh,
          achieved,
          hourlyTotal: hourly.reduce((sum, row) => sum + row.qty, 0),
          // These fields were found in the live ERP response and are mapped by their ERP field names.
          dailyTarget: item.DAY_TARGET === null || item.DAY_TARGET === undefined || item.DAY_TARGET === "" ? null : qty(item.DAY_TARGET),
          hourlyTarget: item.HRLY_TARGET === null || item.HRLY_TARGET === undefined || item.HRLY_TARGET === "" ? null : qty(item.HRLY_TARGET),
          targetGwh: item.TARGET_QTY_GWH === null || item.TARGET_QTY_GWH === undefined || item.TARGET_QTY_GWH === "" ? null : qty(item.TARGET_QTY_GWH),
          targetOtwh: item.TARGET_QTY_OTWH === null || item.TARGET_QTY_OTWH === undefined || item.TARGET_QTY_OTWH === "" ? null : qty(item.TARGET_QTY_OTWH),
          inputQty: item.INPUT_QTY === null || item.INPUT_QTY === undefined || item.INPUT_QTY === "" ? null : qty(item.INPUT_QTY),
          outputQty: item.OUTPUT_QTY === null || item.OUTPUT_QTY === undefined || item.OUTPUT_QTY === "" ? null : qty(item.OUTPUT_QTY),
          ttlProdQty: item.TTL_PROD_QTY === null || item.TTL_PROD_QTY === undefined || item.TTL_PROD_QTY === "" ? null : qty(item.TTL_PROD_QTY),
          currentOperators: item.CUR_OPERATOR === null || item.CUR_OPERATOR === undefined || item.CUR_OPERATOR === "" ? null : qty(item.CUR_OPERATOR),
          currentHelpers: item.CUR_HELPER === null || item.CUR_HELPER === undefined || item.CUR_HELPER === "" ? null : qty(item.CUR_HELPER),
          usedOperators: item.USED_OP === null || item.USED_OP === undefined || item.USED_OP === "" ? null : qty(item.USED_OP),
          usedHelpers: item.USED_HLP === null || item.USED_HLP === undefined || item.USED_HLP === "" ? null : qty(item.USED_HLP),
          efficiency: item.TARGET_EFF === null || item.TARGET_EFF === undefined || item.TARGET_EFF === "" ? null : qty(item.TARGET_EFF),
          apm: null,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      date,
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
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve ERP production data.";
    return NextResponse.json({ ok: false, error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
