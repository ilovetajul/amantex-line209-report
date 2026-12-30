import { NextRequest, NextResponse } from "next/server";
import { getErpFloorIds, normalizeProductionResponse } from "@/lib/erp-response";
import { validProductionDate } from "@/lib/production-date";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ERP_BASE_URL = process.env.ERP_BASE_URL || "https://erp.amantexbd.com";
const USER_ID = process.env.ERP_BOARD_USER_ID || "11";
const COMPANY_ID = process.env.ERP_COMPANY_ID || "null";

// Floor metadata changes rarely. Cache it per warm server instance so a
// date-range report does not repeat the same ERP lookup for every day.
const FLOOR_CACHE_TTL_MS = 10 * 60 * 1000;
let floorCache: { expiresAt: number; payload: unknown } | null = null;
let floorRequest: Promise<unknown> | null = null;

async function getFloorsPayload(): Promise<unknown> {
  if (floorCache && floorCache.expiresAt > Date.now()) return floorCache.payload;
  if (!floorRequest) {
    floorRequest = getJson("/api/common/GetSewingFloorData")
      .then((payload) => {
        floorCache = { payload, expiresAt: Date.now() + FLOOR_CACHE_TTL_MS };
        return payload;
      })
      .finally(() => { floorRequest = null; });
  }
  return floorRequest;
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
    const date = validProductionDate(request.nextUrl.searchParams.get("date"));
    const floorsPayload = await getFloorsPayload();
    const floorIds = getErpFloorIds(floorsPayload);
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
