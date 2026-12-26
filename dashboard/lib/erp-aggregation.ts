export type ErpUnitMetric = {
  unit: string;
  dailyTarget: number | null;
  hourlyTarget: number | null;
  inputMinutes: number | null;
  producedMinutes: number | null;
  achieved: number | null;
};

type JsonObject = Record<string, unknown>;

/** Parse an optional ERP quantity without turning missing or invalid data into zero. */
export function optionalQty(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(parsed)) throw new Error("ERP returned a non-numeric quantity value.");
  return parsed;
}

/** Return a total only when the collection is non-empty and every value is finite. */
export function sumComplete(values: Array<number | null>): number | null {
  if (values.length === 0 || values.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
    return null;
  }
  return values.reduce<number>((total, value) => total + (value as number), 0);
}

/** Map floor-summary metrics. Nested hourly targets are intentionally unit-scoped. */
export function mapUnitMetric(floor: JsonObject): ErpUnitMetric {
  const unit = String(floor.FLOOR_CODE || "");
  const items = Array.isArray(floor.items)
    ? (floor.items as unknown[]).filter((item): item is JsonObject => !!item && typeof item === "object")
    : [];
  const nestedTargets = items.map((item) => {
    const line = item.line && typeof item.line === "object" ? item.line as JsonObject : null;
    return line ? optionalQty(line.HRLY_TARGET) : null;
  });
  const achievedGwh = optionalQty(floor.ACHV_QTY_GWH);
  const achievedOtwh = optionalQty(floor.ACHV_QTY_OTWH);

  return {
    unit,
    dailyTarget: optionalQty(floor.DAILY_TARGET),
    // ERP sample line identity is missing (ID 0 / null code), so never attribute this to a line/job.
    hourlyTarget: sumComplete(nestedTargets),
    inputMinutes: optionalQty(floor.INPUT_MIN),
    producedMinutes: optionalQty(floor.PRODUCED_MIN),
    achieved: achievedGwh === null || achievedOtwh === null ? null : achievedGwh + achievedOtwh,
  };
}
