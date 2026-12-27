import { NextRequest, NextResponse } from "next/server";
import { normalizeProductionResponse } from "@/lib/erp-response";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ERP_BASE_URL = process.env.ERP_BASE_URL || "https://erp.amantexbd.com";
const USER_ID = process.env.ERP_BOARD_USER_ID || "11";
const COMPANY_ID = process.env.ERP_COMPANY_ID || "null";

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
    const normalized = normalizeProductionResponse(date, floorsPayload, boardPayload);
    return NextResponse.json(normalized, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve ERP production data.";
    return NextResponse.json({ ok: false, error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
