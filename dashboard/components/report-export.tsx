"use client";

import { Download, Printer } from "lucide-react";

type Hour = { hour: string | number | null; qty: number };
type ReportRow = {
  unit: string; line: string; job: string; buyer: string; style: string;
  achieved: number; gwh: number; otwh: number; dailyTarget: number | null;
  hourlyTarget: number | null; inputQty: number | null; outputQty: number | null;
  hourly: Hour[];
};

const number = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
const csvCell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};
const downloadCsv = (filename: string, rows: unknown[][]) => {
  const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function ReportExport({ date, unit, lineLabel, buyer, jobSearch, records }: {
  date: string; unit: string; lineLabel: string; buyer: string; jobSearch: string; records: ReportRow[];
}) {
  const achieved = records.reduce((sum, row) => sum + row.achieved, 0);
  const targetKnown = records.length > 0 && records.every(row => typeof row.dailyTarget === "number");
  const target = targetKnown ? records.reduce((sum, row) => sum + (row.dailyTarget || 0), 0) : null;
  const remaining = target === null ? null : target - achieved;
  const rate = target && target > 0 ? achieved / target * 100 : null;
  const gwh = records.reduce((sum, row) => sum + row.gwh, 0);
  const otwh = records.reduce((sum, row) => sum + row.otwh, 0);
  // Export a total only when every included ERP record supplies the field.
  const inputKnown = records.length > 0 && records.every(row => typeof row.inputQty === "number");
  const outputKnown = records.length > 0 && records.every(row => typeof row.outputQty === "number");
  const input = inputKnown ? records.reduce((sum, row) => sum + (row.inputQty ?? 0), 0) : null;
  const output = outputKnown ? records.reduce((sum, row) => sum + (row.outputQty ?? 0), 0) : null;
  const filterSummary = [unit, lineLabel, buyer, jobSearch ? "Job/Style: " + jobSearch : ""].filter(Boolean).join(" | ");
  const generatedAt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date());

  const exportSummary = () => downloadCsv(`amantex-summary-${date}.csv`, [
    ["Report", "Amantex Production Summary"], ["Production Date", date], ["Scope", filterSummary],
    ["ERP Job Records", records.length], ["Daily Target", target ?? "Unavailable"],
    ["Achieved", achieved], ["Remaining", remaining ?? "Unavailable"],
    ["Achievement Rate", rate === null ? "Unavailable" : rate.toFixed(2) + "%"],
    ["GWH", gwh], ["OTWH", otwh], ["Input", input ?? "Unavailable"], ["Output", output ?? "Unavailable"],
    ["Generated At (Asia/Dhaka)", generatedAt],
  ]);
  const exportDetail = () => {
    const hours = [...new Set(records.flatMap(row => row.hourly.map(item => item.hour === null ? "—" : `H${item.hour}`)))].sort((a, b) => {
      const na = Number(a.replace(/^H/i, "")), nb = Number(b.replace(/^H/i, ""));
      return (Number.isFinite(na) ? na : 999) - (Number.isFinite(nb) ? nb : 999);
    });
    const headers = ["Date","Unit","Line","Job","Buyer","Style","Daily Target","Hourly Target","Achieved","GWH","OTWH","Input","Output",...hours];
    const rows = records.map(row => {
      const hourly = new Map(row.hourly.map(item => [item.hour === null ? "—" : `H${item.hour}`, item.qty]));
      return [date,row.unit,row.line,row.job,row.buyer,row.style,row.dailyTarget,row.hourlyTarget,row.achieved,row.gwh,row.otwh,row.inputQty,row.outputQty,...hours.map(hour => hourly.get(hour) ?? "")];
    });
    downloadCsv(`amantex-production-details-${date}.csv`, [headers, ...rows]);
  };

  return <section className="panel report-export-panel">
    <div className="panel-head">
      <div><div className="panel-title">Production Reports & Export</div><div className="panel-subtitle">Create a filtered summary or export detailed ERP records</div></div>
      <div className="report-actions">
        <button type="button" className="refresh-btn" onClick={exportSummary} disabled={!records.length}><Download size={13}/> Summary CSV</button>
        <button type="button" className="refresh-btn" onClick={exportDetail} disabled={!records.length}><Download size={13}/> Detailed CSV</button>
        <button type="button" className="refresh-btn" onClick={() => window.print()} disabled={!records.length}><Printer size={13}/> Print / Save PDF</button>
      </div>
    </div>
    <div className="report-export-hint">{records.length ? `${records.length} ERP records included · Current dashboard filters applied · Times shown in Bangladesh time` : "No ERP records are available for this selection; report export is disabled."}</div>
    <div className="print-report">
      <div className="print-report-header">
        <div><div className="print-brand">AMANTEX</div><div className="print-subtitle">PRODUCTION INTELLIGENCE · DAILY REPORT</div></div>
        <div className="print-date"><strong>Production Date</strong><br/>{date}<br/><span>Generated {generatedAt} (BST)</span></div>
      </div>
      <h2>Production Summary</h2>
      <p className="print-scope">Scope: {filterSummary}</p>
      <div className="print-metrics">
        <div><span>ERP Job Records</span><strong>{records.length}</strong></div>
        <div><span>Daily Target</span><strong>{target === null ? "Unavailable" : number(target)}</strong></div>
        <div><span>Achieved</span><strong>{number(achieved)}</strong></div>
        <div><span>Remaining</span><strong>{remaining === null ? "Unavailable" : number(remaining)}</strong></div>
        <div><span>Achievement Rate</span><strong>{rate === null ? "Unavailable" : rate.toFixed(1) + "%"}</strong></div>
        <div><span>Input / Output</span><strong>{input === null || output === null ? "Unavailable" : number(input) + " / " + number(output)}</strong></div>
        <div><span>GWH / OTWH</span><strong>{number(gwh)} / {number(otwh)}</strong></div>
      </div>
      <h3>Job-wise Production Details</h3>
      <table className="print-report-table">
        <thead><tr><th>Unit</th><th>Line</th><th>Job</th><th>Buyer</th><th>Style</th><th>Target</th><th>Achieved</th><th>GWH</th><th>OTWH</th><th>Input</th><th>Output</th></tr></thead>
        <tbody>{records.map((row, index) => <tr key={`${row.unit}-${row.line}-${row.job}-${index}`}><td>{row.unit}</td><td>{row.line}</td><td>{row.job}</td><td>{row.buyer || "—"}</td><td>{row.style || "—"}</td><td>{row.dailyTarget === null ? "—" : number(row.dailyTarget)}</td><td>{number(row.achieved)}</td><td>{number(row.gwh)}</td><td>{number(row.otwh)}</td><td>{row.inputQty === null ? "—" : number(row.inputQty)}</td><td>{row.outputQty === null ? "—" : number(row.outputQty)}</td></tr>)}</tbody>
      </table>
      <p className="print-footnote">Source: Amantex ERP. Missing ERP values are shown as unavailable; no missing production records are assumed to be zero. This report reflects the filters shown above and is read-only.</p>
    </div>
  </section>;
}
