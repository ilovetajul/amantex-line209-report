"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";

type Row = { unit?: string; line?: string; job?: string; buyer?: string; style?: string; achieved?: number; dailyTarget?: number | null; gwh?: number; otwh?: number; inputQty?: number | null; outputQty?: number | null };
type Day = { date: string; records: Row[]; status: "loaded" | "empty" | "error" };

const shiftDate = (value: string, days: number) => {
  const d = new Date(value + "T12:00:00");
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const number = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);

export default function HistoricalAnalysis() {
  const [date, setDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));
  const [days, setDays] = useState<Day[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = async () => {
    setLoading(true);
    setError("");
    try {
      const dates = Array.from({ length: 14 }, (_, i) => shiftDate(date, i - 13));
      const results: Day[] = new Array(dates.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < dates.length) {
          const index = cursor++;
          const day = dates[index];
          try {
            const response = await fetch(`/api/production?date=${day}`, { cache: "no-store" });
            const json = await response.json();
            if (!response.ok || !json.ok) throw new Error(json.error || `ERP request failed for ${day}`);
            const records = Array.isArray(json.records) ? json.records as Row[] : [];
            results[index] = { date: day, records, status: records.length ? "loaded" : "empty" };
          } catch {
            results[index] = { date: day, records: [], status: "error" };
          }
        }
      };
      await Promise.all(Array.from({ length: 3 }, () => worker()));
      if (results.every((day) => day.status === "error")) throw new Error("ERP history could not be loaded. Please try again later.");
      setDays(results);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load historical data.");
    } finally {
      setLoading(false);
    }
  };

  const summary = useMemo(() => {
    const group = (slice: Day[]) => {
      const recorded = slice.filter((d) => d.status === "loaded");
      const achieved = recorded.reduce((sum, day) => sum + day.records.reduce((n, row) => n + (Number(row.achieved) || 0), 0), 0);
      const targetsKnown = recorded.length > 0 && recorded.every((day) => day.records.length > 0 && day.records.every((row) => typeof row.dailyTarget === "number"));
      const target = targetsKnown ? recorded.reduce((sum, day) => sum + day.records.reduce((n, row) => n + (row.dailyTarget || 0), 0), 0) : null;
      return { achieved, target, recordedDays: recorded.length, failedDays: slice.filter((d) => d.status === "error").length };
    };
    const latest = group(days.slice(7));
    const previous = group(days.slice(0, 7));
    const delta = previous.recordedDays && latest.recordedDays
      ? ((latest.achieved / latest.recordedDays - previous.achieved / previous.recordedDays) / (previous.achieved / previous.recordedDays || 1)) * 100
      : null;
    return { latest, previous, delta };
  }, [days]);

  const exportHistoryCsv = () => {
    const rows: unknown[][] = [["Date", "ERP Status", "Unit", "Line", "Job", "Buyer", "Style", "Achieved", "Daily Target", "GWH", "OTWH", "Input", "Output"]];
    days.forEach(day => {
      const status = day.status === "loaded" ? "Records returned" : day.status === "empty" ? "No ERP records returned" : "Fetch failed";
      if (day.records.length) {
        day.records.forEach(row => rows.push([day.date, status, row.unit ?? "", row.line ?? "", row.job ?? "", row.buyer ?? "", row.style ?? "", row.achieved ?? "", row.dailyTarget ?? "", row.gwh ?? "", row.otwh ?? "", row.inputQty ?? "", row.outputQty ?? ""]));
      } else {
        rows.push([day.date, status, "", "", "", "", "", "", "", "", "", "", ""]);
      }
    });
    const csv = "\uFEFF" + rows.map(row => row.map(value => {
      let cell = String(value ?? "");
      if (/^[=+@\- \t\r]/.test(cell)) cell = "'" + cell;
      return '"' + cell.replace(/"/g, '""') + '"';
    }).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `amantex-14-day-history-${date}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const max = Math.max(1, ...days.map((day) => day.status === "loaded" ? day.records.reduce((n, row) => n + (Number(row.achieved) || 0), 0) : 0));

  return <section style={{ margin: "22px auto", width: "min(1500px, calc(100% - 32px))", background: "#fff", border: "1px solid #e8edf3", borderRadius: 14, padding: 20, color: "#243247" }}>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <div><h2 style={{ fontSize: 18, fontWeight: 700 }}>Historical & Comparative Analysis</h2><p style={{ color: "#7b8797", fontSize: 12, marginTop: 4 }}>Company-wide ERP production · 14 calendar days · Asia/Dhaka</p></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12 }}>End date <input type="date" max={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())} value={date} onChange={(e) => setDate(e.target.value)} style={{ border: "1px solid #d9e0e9", borderRadius: 7, padding: "7px 9px", marginLeft: 6 }} /></label>
        <button type="button" disabled={loading} onClick={() => void loadHistory()} style={{ background: "#245b9e", color: "#fff", borderRadius: 7, padding: "9px 14px", fontSize: 12, fontWeight: 600, opacity: loading ? .65 : 1 }}>{loading ? "Loading ERP history…" : days.length ? "Refresh history" : "Load 14-day history"}</button>
        <button type="button" disabled={loading || !days.length} onClick={exportHistoryCsv} style={{ background: "#edf3fa", color: "#29425f", border: "1px solid #d9e3ef", borderRadius: 7, padding: "9px 14px", fontSize: 12, fontWeight: 600, opacity: loading || !days.length ? .55 : 1 }}><Download size={13} style={{ display: "inline", marginRight: 5 }} />Export 14-day CSV</button>
      </div>
    </div>
    {error && <p role="alert" style={{ color: "#b42318", marginTop: 14, fontSize: 13 }}>{error}</p>}
    {!days.length && !loading && <p style={{ marginTop: 18, color: "#66758a", fontSize: 13 }}>Historical data is loaded only when requested, to avoid sending extra requests to the ERP during normal dashboard refresh.</p>}
    {days.length > 0 && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginTop: 18 }}>
        <div style={{ background: "#f5f8fc", padding: 13, borderRadius: 9 }}><div style={{ color: "#78869a", fontSize: 11 }}>Latest 7 days · average per recorded day</div><strong style={{ fontSize: 22 }}>{summary.latest.recordedDays ? number(summary.latest.achieved / summary.latest.recordedDays) : "—"}</strong><div style={{ fontSize: 11, color: "#78869a" }}>{summary.latest.recordedDays}/7 days with ERP records</div></div>
        <div style={{ background: "#f5f8fc", padding: 13, borderRadius: 9 }}><div style={{ color: "#78869a", fontSize: 11 }}>Previous 7 days · average per recorded day</div><strong style={{ fontSize: 22 }}>{summary.previous.recordedDays ? number(summary.previous.achieved / summary.previous.recordedDays) : "—"}</strong><div style={{ fontSize: 11, color: "#78869a" }}>{summary.previous.recordedDays}/7 days with ERP records</div></div>
        <div style={{ background: "#f5f8fc", padding: 13, borderRadius: 9 }}><div style={{ color: "#78869a", fontSize: 11 }}>Average daily change</div><strong style={{ fontSize: 22 }}>{summary.delta === null ? "—" : `${summary.delta >= 0 ? "+" : ""}${summary.delta.toFixed(1)}%`}</strong><div style={{ fontSize: 11, color: "#78869a" }}>Latest vs previous recorded-day average</div></div>
      </div>
      <div style={{ marginTop: 20 }}>
        <h3 style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>Daily achieved production</h3>
        <div style={{ display: "grid", gap: 7 }}>
          {days.map((day) => {
            const achieved = day.records.reduce((n, row) => n + (Number(row.achieved) || 0), 0);
            const label = day.status === "error" ? "ERP fetch failed" : day.status === "empty" ? "No ERP records returned" : `${number(achieved)} pcs`;
            return <div key={day.date} style={{ display: "grid", gridTemplateColumns: "92px minmax(60px,1fr) minmax(125px,auto)", alignItems: "center", gap: 10, fontSize: 11 }}>
              <span style={{ color: "#64748b" }}>{day.date.slice(5)}</span>
              <div style={{ height: 11, background: "#eef2f7", borderRadius: 20, overflow: "hidden" }}><div style={{ width: day.status === "loaded" ? `${achieved / max * 100}%` : "0%", height: "100%", background: "#2a9d8f", borderRadius: 20 }} /></div>
              <span style={{ color: day.status === "error" ? "#b42318" : "#526174", textAlign: "right" }}>{label}</span>
            </div>;
          })}
        </div>
      </div>
      <p style={{ marginTop: 16, color: "#78869a", fontSize: 11, lineHeight: 1.6 }}>Comparison uses average achieved quantity per day with ERP records, not calendar-day totals. Days with no ERP rows are shown as “No ERP records returned” and are not treated as zero production. Failed requests are shown separately. Monthly comparison is not enabled because a verified ERP date-range/history endpoint has not yet been established.</p>
    </>}
  </section>;
}
