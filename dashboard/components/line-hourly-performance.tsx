"use client";

import { useMemo, useState } from "react";

type Hour = { hour: string | number | null; qty: number };
type LineRecord = {
  unit: string;
  line: string;
  job: string;
  buyer: string;
  style: string;
  hourly: Hour[];
  achieved: number;
  dailyTarget: number | null;
  efficiency: number | null;
  hourlyTotal: number;
};

type Props = { records: LineRecord[]; loading: boolean };

type Status = "good" | "medium" | "weak" | "idle" | "unknown";

function formatQty(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function getStatus(achieved: number, target: number | null): Status {
  if (achieved <= 0) return "idle";
  if (target === null || target <= 0) return "unknown";
  const rate = achieved / target * 100;
  if (rate >= 90) return "good";
  if (rate >= 80) return "medium";
  return "weak";
}

const statusMeta: Record<Status, { label: string; color: string; background: string }> = {
  good: { label: "Good · 90%+", color: "#137a3d", background: "#e8f5ec" },
  medium: { label: "Moderate · 80–89%", color: "#8a5a00", background: "#fff4d9" },
  weak: { label: "Below 80%", color: "#b4232c", background: "#fdebec" },
  idle: { label: "No production", color: "#64748b", background: "#eef2f6" },
  unknown: { label: "Target unavailable", color: "#475569", background: "#eef2f6" },
};

export default function LineHourlyPerformance({ records, loading }: Props) {
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [expanded, setExpanded] = useState<string[]>([]);

  const lines = useMemo(() => {
    const grouped = new Map<string, LineRecord[]>();
    for (const record of records) {
      const key = `${record.unit}::${record.line}`;
      const rows = grouped.get(key) ?? [];
      rows.push(record);
      grouped.set(key, rows);
    }

    return [...grouped.entries()].map(([key, rows]) => {
      const achieved = rows.reduce((total, row) => total + row.achieved, 0);
      const targetComplete = rows.length > 0 && rows.every(row => row.dailyTarget !== null && Number.isFinite(row.dailyTarget));
      const target = targetComplete ? rows.reduce((total, row) => total + (row.dailyTarget ?? 0), 0) : null;
      const hourlyMap = new Map<string, number>();
      for (const row of rows) {
        for (const hour of row.hourly) {
          const label = hour.hour === null ? "Unknown hour" : `H${hour.hour}`;
          hourlyMap.set(label, (hourlyMap.get(label) ?? 0) + hour.qty);
        }
      }
      const hourly = [...hourlyMap.entries()]
        .map(([label, qty]) => ({ label, qty, order: label === "Unknown hour" ? Number.MAX_SAFE_INTEGER : Number(label.replace(/^H/i, "")) }))
        .sort((a, b) => a.order - b.order);
      const buyers = [...new Set(rows.map(row => row.buyer).filter(Boolean))];
      const styles = [...new Set(rows.map(row => row.style).filter(Boolean))];
      const status = getStatus(achieved, target);
      return {
        key,
        unit: rows[0].unit,
        line: rows[0].line,
        rows: rows.length,
        buyers,
        styles,
        achieved,
        target,
        rate: target !== null && target > 0 ? achieved / target * 100 : null,
        efficiency: rows.every(row => row.efficiency !== null) && rows.length
          ? rows.reduce((total, row) => total + (row.efficiency ?? 0), 0) / rows.length
          : null,
        hourly,
        hourlyTotal: hourly.reduce((total, item) => total + item.qty, 0),
        status,
      };
    }).sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }) || a.line.localeCompare(b.line, undefined, { numeric: true }));
  }, [records]);

  const visible = lines.filter(line => filter === "all" || line.status === filter);
  const counts = {
    good: lines.filter(line => line.status === "good").length,
    medium: lines.filter(line => line.status === "medium").length,
    weak: lines.filter(line => line.status === "weak").length,
    idle: lines.filter(line => line.status === "idle").length,
  };

  function toggle(key: string) {
    setExpanded(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key]);
  }

  return (
    <section className="panel" style={{ marginBottom: 16 }} aria-labelledby="line-hourly-title">
      <div className="panel-head">
        <div>
          <div className="panel-title" id="line-hourly-title">Line-wise Hourly Production</div>
          <div className="panel-subtitle">Expand a line to inspect each ERP-reported hour · follows the dashboard filters</div>
        </div>
        <span className="status-tag">{lines.length} LINES</span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "0 16px 14px" }}>
        {([
          ["all", "All lines", lines.length],
          ["weak", "Below 80%", counts.weak],
          ["medium", "80–89%", counts.medium],
          ["good", "90%+", counts.good],
          ["idle", "No production", counts.idle],
        ] as const).map(([value, label, count]) => (
          <button key={value} type="button" onClick={() => setFilter(value)}
            aria-pressed={filter === value}
            style={{ border: filter === value ? "1px solid #1d4f75" : "1px solid #d5dce4", borderRadius: 18, padding: "7px 12px", background: filter === value ? "#12324f" : "#fff", color: filter === value ? "#fff" : "#334155", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            {label} ({count})
          </button>
        ))}
      </div>

      {loading ? <div className="empty-chart">Loading line-wise hourly production…</div>
        : visible.length === 0 ? <div className="empty-chart">No lines match this status and the current dashboard filters.</div>
        : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 12, padding: "0 16px 16px" }}>
          {visible.map(line => {
            const meta = statusMeta[line.status];
            const isOpen = expanded.includes(line.key);
            const maxHour = Math.max(1, ...line.hourly.map(item => item.qty));
            return (
              <article key={line.key} style={{ border: "1px solid #dce3ea", borderLeft: `5px solid ${meta.color}`, borderRadius: 10, overflow: "hidden", background: "#fff" }}>
                <button type="button" onClick={() => toggle(line.key)} aria-expanded={isOpen}
                  style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "transparent", padding: 13, cursor: "pointer", color: "#14202e" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <strong style={{ minWidth: 48, borderRadius: 8, padding: "9px 6px", textAlign: "center", background: "#edf2f7", fontSize: 16 }}>{line.line}</strong>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 700 }}>{line.unit} · Line {line.line}</span>
                      <span style={{ display: "block", color: "#64748b", fontSize: 12, overflowWrap: "anywhere" }}>{line.buyers.join(", ") || "Buyer unavailable"} · {line.styles.join(", ") || "Style unavailable"}</span>
                    </span>
                    <strong style={{ fontSize: 21, color: meta.color }}>{line.rate === null ? "—" : `${line.rate.toFixed(1)}%`}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10, fontSize: 12 }}>
                    <span style={{ color: "#475569" }}>Production <strong style={{ color: "#14202e" }}>{formatQty(line.achieved)}</strong>{line.target === null ? " / target —" : ` / ${formatQty(line.target)} target`}</span>
                    <span style={{ background: meta.background, color: meta.color, borderRadius: 12, padding: "3px 8px", fontWeight: 700 }}>{meta.label}</span>
                  </div>
                </button>

                {isOpen && <div style={{ borderTop: "1px solid #e6ebf0", padding: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginBottom: 12 }}>
                    <div style={{ background: "#f6f8fa", padding: 8, borderRadius: 7 }}><small style={{ color: "#64748b" }}>Jobs</small><strong style={{ display: "block" }}>{line.rows}</strong></div>
                    <div style={{ background: "#f6f8fa", padding: 8, borderRadius: 7 }}><small style={{ color: "#64748b" }}>Efficiency</small><strong style={{ display: "block" }}>{line.efficiency === null ? "—" : `${line.efficiency.toFixed(1)}%`}</strong></div>
                    <div style={{ background: "#f6f8fa", padding: 8, borderRadius: 7 }}><small style={{ color: "#64748b" }}>Hourly total</small><strong style={{ display: "block" }}>{line.hourly.length ? formatQty(line.hourlyTotal) : "—"}</strong></div>
                  </div>
                  {line.hourly.length ? <>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: "#334155" }}>Hourly production (ERP-reported hours only)</div>
                    <div style={{ display: "flex", alignItems: "end", gap: 5, minHeight: 92, overflowX: "auto", padding: "4px 0" }}>
                      {line.hourly.map(item => <div key={item.label} title={`${item.label}: ${formatQty(item.qty)} pcs`} style={{ flex: "1 0 22px", minWidth: 22, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                        <span style={{ fontSize: 10, color: "#475569" }}>{formatQty(item.qty)}</span>
                        <div style={{ width: "100%", maxWidth: 30, height: `${Math.max(3, item.qty / maxHour * 54)}px`, borderRadius: "4px 4px 0 0", background: item.qty > 0 ? "#2a9d8f" : "#cbd5e1" }} />
                        <span style={{ fontSize: 10, color: "#64748b" }}>{item.label}</span>
                      </div>)}
                    </div>
                    <div style={{ overflowX: "auto", marginTop: 8 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead><tr><th style={{ textAlign: "left", padding: 7, borderBottom: "1px solid #dce3ea" }}>Hour</th><th style={{ textAlign: "right", padding: 7, borderBottom: "1px solid #dce3ea" }}>Production (pcs)</th></tr></thead>
                        <tbody>{line.hourly.map(item => <tr key={item.label}><td style={{ padding: 7, borderBottom: "1px solid #eef1f4" }}>{item.label}</td><td style={{ padding: 7, textAlign: "right", borderBottom: "1px solid #eef1f4", fontWeight: 700 }}>{formatQty(item.qty)}</td></tr>)}</tbody>
                      </table>
                    </div>
                  </> : <div className="empty-chart">ERP did not return hourly rows for this line. Missing hours are not assumed to be zero.</div>}
                  {Math.abs(line.hourlyTotal - line.achieved) > 0.0001 && line.hourly.length > 0 &&
                    <p style={{ marginTop: 10, fontSize: 11, color: "#8a5a00" }}>Hourly sum and achieved total differ. Check the ERP totals before interpreting this line.</p>}
                </div>}
              </article>
            );
          })}
        </div>}
      <div className="report-export-hint">Status is calculated from line achieved quantity ÷ complete daily target. Hourly values are aggregated from ERP records; absent hours are not filled with zero, and no unverified hourly target or OT classification is inferred.</div>
    </section>
  );
}
