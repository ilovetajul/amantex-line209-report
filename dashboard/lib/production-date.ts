/** Date helpers for the dashboard's Bangladesh production calendar. */
export function dhakaDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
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
