/** Date helpers for the dashboard's Bangladesh production calendar. */
export function dhakaDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function validProductionDate(value: string | null, now: Date = new Date()): string {
  const chosen = value || dhakaDate(now);
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(chosen)) {
    throw new Error("Invalid date. Use YYYY-MM-DD.");
  }
  const [year, month, day] = chosen.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error("Invalid calendar date. Use a real date in YYYY-MM-DD format.");
  }
  return chosen;
}
