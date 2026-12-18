import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ERP_BASE_URL = process.env.ERP_BASE_URL || "https://erp.amantexbd.com";
const USER_ID = process.env.ERP_BOARD_USER_ID || "11";
const COMPANY_ID = process.env.ERP_COMPANY_ID || "null";

type JsonObject = Record<string, unknown>;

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
  return Number.isFinite(parsed) ? parsed : 0;
}

function dhakaDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

function validDate(value: string | null): string {
  const chosen = value || dhakaDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chosen) || Number.isNaN(Date.parse(chosen + "T00:00:00Z"))) {
    throw new Error("Invalid date. Use YYYY-MM-DD.");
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
    const units = [...new Set(floors.map((floor) => String(floor.FLOOR_CODE || "")).filter(Boolean))].sort();
    if (!floorIds.length) throw new Error("ERP did not return any production unit IDs.");

    const boardPayload = await getJson("/api/ie/GmtIeTarget/GetDataForTargetSettingBoard", {
      pRF_CALENDAR_DATE: `${date}T12:00:00.000Z`,
      pHR_PROD_FLR_LST: floorIds.join(","),
      pSC_USER_ID: USER_ID,
      pHR_COMPANY_ID: COMPANY_ID,
    });
    const board = asList(boardPayload, ["obList", "data", "items"]);
    const records: JsonObject[] = [];
    const availableFields = new Set<string>();

    for (const floor of board) {
      const unit = String(floor.FLOOR_CODE || "");
      const lines = Array.isArray(floor.items) ? floor.items as JsonObject[] : [];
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
          // Target/input/output/APM are intentionally not guessed. They will be mapped after ERP field inspection.
          target: null,
          input: null,
          output: null,
          apm: null,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      date,
      fetchedAt: new Date().toISOString(),
      units,
      activeUnits: [...new Set(records.map((row) => String(row.unit)))].sort(),
      records,
      availableFields: [...availableFields].sort(),
      mappingStatus: {
        achieved: "mapped",
        hourly: "mapped",
        target: "pending_erp_field_verification",
        input: "pending_erp_field_verification",
        output: "pending_erp_field_verification",
        apm: "pending_erp_field_verification",
      },
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve ERP production data.";
    return NextResponse.json({ ok: false, error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
