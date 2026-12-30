"use client";

import { useMemo, useState } from "react";
import { CalendarRange, Download, LoaderCircle } from "lucide-react";
import { mapWithConcurrency } from "@/lib/async-pool";

type ErpRecord = {
  unit: string; line: string; job: string; buyer: string; style: string;
  orderQty: number | null; inputQty: number | null; hourlyTotal: number;
};
type ApiResponse = { ok: boolean; date: string; records: ErpRecord[]; error?: string };
type ReportRow = {
  key: string; line: string; buyer: string; atl: string; style: string;
  qty: number | null; input: number | null; ttlRcv: number;
};

const todayDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const dateList = (from: string, to: string) => {
  const dates: string[] = [];
  const cursor = new Date(from + "T12:00:00");
  const end = new Date(to + "T12:00:00");
  while (cursor <= end && dates.length <= 31) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};
const fmt = (value: number | null) => value === null ? "" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);

async function loadDate(date: string): Promise<ApiResponse> {
  const response = await fetch(`/api/production?date=${date}`, { cache: "no-store" });
  const json = await response.json();
  if (!response.ok || !json.ok) throw new Error(json.error || `ERP data unavailable for ${date}`);
  return json as ApiResponse;
}

function aggregate(rows: ApiResponse[]): ReportRow[] {
  const grouped = new Map<string, { base: ErpRecord; qtys: number[]; inputs: number[]; ttl: number }>();
  for (const day of rows) for (const record of day.records) {
    const key = [record.unit, record.line, record.job, record.buyer, record.style].join("::");
    const current = grouped.get(key) ?? { base: record, qtys: [], inputs: [], ttl: 0 };
    if (record.orderQty !== null) current.qtys.push(record.orderQty);
    if (record.inputQty !== null) current.inputs.push(record.inputQty);
    current.ttl += record.hourlyTotal;
    grouped.set(key, current);
  }
  return [...grouped.entries()].map(([key, value]) => {
    const distinctQtys = [...new Set(value.qtys)];
    return {
      key, line: value.base.line, buyer: value.base.buyer, atl: value.base.job, style: value.base.style,
      // ORDER_QTY is a job/order attribute, not a daily flow; do not add it across dates. Conflicts remain blank.
      qty: distinctQtys.length === 1 ? distinctQtys[0] : null,
      input: value.inputs.length ? value.inputs.reduce((sum, n) => sum + n, 0) : null,
      // TTL RCV is the sum of hourly PROD_QTY values for each day in the range.
      ttlRcv: value.ttl,
    };
  }).sort((a, b) => a.line.localeCompare(b.line, undefined, { numeric: true }) || a.atl.localeCompare(b.atl));
}

export default function FinishingRcvIronReport({ selectedUnits }: { selectedUnits: string[] }) {
  const today = todayDhaka();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [dailyData, setDailyData] = useState<ApiResponse[]>([]);
  const rows = useMemo(() => aggregate(dailyData.map(day => ({ ...day, records: selectedUnits.length ? day.records.filter(record => selectedUnits.includes(record.unit)) : day.records }))), [dailyData, selectedUnits]);
  const [loadedRange, setLoadedRange] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const dates = useMemo(() => fromDate && toDate && fromDate <= toDate ? dateList(fromDate, toDate) : [], [fromDate, toDate]);
  const downloadPdf = () => {
    document.body.classList.add("finishing-report-active");
    const cleanup = () => document.body.classList.remove("finishing-report-active");
    window.addEventListener("afterprint", cleanup, { once: true });
    // Fallback cleanup for browsers that do not dispatch afterprint reliably.
    window.setTimeout(cleanup, 60_000);
    window.print();
  };

  const runReport = async () => {
    if (!dates.length) { setError("Choose a valid date range."); return; }
    if (dates.length > 31) { setError("Please select a date range of 31 days or fewer."); return; }
    setLoading(true); setError(""); setDailyData([]);
    try {
      const data = await mapWithConcurrency(dates, 4, loadDate);
      setDailyData(data);
      setLoadedRange(`${fromDate} to ${toDate}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load the ERP report.");
    } finally { setLoading(false); }
  };

  return <section className="panel finishing-report-panel" style={{ marginBottom: 16 }}>
    <div className="panel-head">
      <div><div className="panel-title">Finishing RCV & Iron Report</div><div className="panel-subtitle">Date-range report · follows the dashboard unit selection</div></div>
      <span className="status-tag">ERP DATA</span>
    </div>
    <div className="finishing-report-controls">
      <label>From Date<input type="date" value={fromDate} max={today} onChange={e => setFromDate(e.target.value)} /></label>
      <label>To Date<input type="date" value={toDate} max={today} min={fromDate} onChange={e => setToDate(e.target.value)} /></label>
      <button type="button" className="refresh-btn" onClick={() => void runReport()} disabled={loading || !dates.length}>
        {loading ? <LoaderCircle size={14} className="spin" /> : <CalendarRange size={14} />} {loading ? "Loading ERP…" : "Generate Report"}
      </button>
      <button type="button" className="refresh-btn" onClick={downloadPdf} disabled={!loadedRange || loading}>
        <Download size={14}/> Download PDF
      </button>
    </div>
    <div className="report-export-hint">{loadedRange ? `Period: ${loadedRange} · Units: ${selectedUnits.length ? selectedUnits.join(", ") : "All active units"} · ${rows.length} job/style rows · TTL RCV = sum of hourly ERP PROD_QTY` : "Select a date range and generate the report. PDF export becomes available after data loads."}</div>
    {error && <div className="notice error-notice" style={{ margin: "0 16px 14px" }}>{error}</div>}
    <div className="finishing-report-print">
      <div className="finishing-report-heading"><div className="print-brand">AMANTEX</div><div className="finishing-report-title">FINISHING RCV & IRON REPORT</div><div className="finishing-report-period">From: {fromDate} &nbsp; To: {toDate}</div></div>
      <div className="table-wrap">
        <table className="finishing-report-table">
          <thead><tr>{["Line No","Buyer","ATL","Style","Colour","PO","Qty","Input","D RCV","TTL RCV","RCV Bal","D Iron","TTL Iron","Iron Bal","D Output","T Output","Output Bal"].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {rows.length ? rows.map(row => <tr key={row.key}>
              <td>{row.line}</td><td>{row.buyer}</td><td>{row.atl}</td><td>{row.style}</td><td></td><td></td>
              <td>{fmt(row.qty)}</td><td>{fmt(row.input)}</td><td></td><td>{fmt(row.ttlRcv)}</td>
              <td></td><td></td><td></td><td></td><td></td><td></td><td></td>
            </tr>) : <tr><td colSpan={17}>{loading ? "Loading ERP records…" : "No report rows. Generate the report for the selected period."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="finishing-report-note">Source: Amantex ERP. Only the seven agreed columns are populated; all other template columns are intentionally blank.</p>
    </div>
  </section>;
}
