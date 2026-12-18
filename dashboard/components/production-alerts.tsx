"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, BellRing, CheckCircle2, Info } from "lucide-react";

type Hour = { hour: string | number | null; qty: number };
type ProductionRow = {
  unit: string; line: string; job: string; achieved: number;
  dailyTarget: number | null; hourly: Hour[]; hourlyTotal: number;
};

const fmt = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);

export default function ProductionAlerts({ records, loading }: { records: ProductionRow[]; loading: boolean }) {
  const [achievementLimit, setAchievementLimit] = useState(80);
  const [lineLimit, setLineLimit] = useState(70);

  const analysis = useMemo(() => {
    const targetKnown = records.length > 0 && records.every((row) => typeof row.dailyTarget === "number" && row.dailyTarget > 0);
    const achieved = records.reduce((sum, row) => sum + (Number(row.achieved) || 0), 0);
    const target = targetKnown ? records.reduce((sum, row) => sum + (row.dailyTarget || 0), 0) : null;
    const achievementRate = target && target > 0 ? achieved / target * 100 : null;

    const lineMap = new Map<string, ProductionRow[]>();
    records.forEach((row) => {
      const key = row.unit + " · " + row.line;
      if (!lineMap.has(key)) lineMap.set(key, []);
      lineMap.get(key)!.push(row);
    });
    const weakLines = [...lineMap.entries()].map(([label, rows]) => {
      const lineTargetKnown = rows.every((row) => typeof row.dailyTarget === "number" && row.dailyTarget > 0);
      const lineTarget = lineTargetKnown ? rows.reduce((sum, row) => sum + (row.dailyTarget || 0), 0) : null;
      const lineAchieved = rows.reduce((sum, row) => sum + (Number(row.achieved) || 0), 0);
      return { label, achieved: lineAchieved, rate: lineTarget ? lineAchieved / lineTarget * 100 : null };
    }).filter((line) => line.rate !== null && line.rate < lineLimit)
      .sort((a, b) => (a.rate || 0) - (b.rate || 0));

    const hourlyMap = new Map<string, number>();
    records.forEach((row) => row.hourly.forEach((hour) => {
      const key = hour.hour === null ? "—" : "H" + hour.hour;
      hourlyMap.set(key, (hourlyMap.get(key) || 0) + (Number(hour.qty) || 0));
    }));
    const hourlyRows = [...hourlyMap.entries()].map(([hour, qty]) => ({ hour, qty }));
    const hourlyAverage = hourlyRows.length ? hourlyRows.reduce((sum, row) => sum + row.qty, 0) / hourlyRows.length : null;
    const slowHours = hourlyAverage === null ? [] : hourlyRows.filter((row) => row.qty < hourlyAverage).sort((a, b) => a.qty - b.qty);

    const mismatches = records.filter((row) => Math.abs((Number(row.hourlyTotal) || 0) - (Number(row.achieved) || 0)) >= 1);
    return { achieved, target, achievementRate, weakLines, hourlyAverage, slowHours, mismatches };
  }, [records, achievementLimit, lineLimit]);

  const alerts = [
    ...(analysis.achievementRate !== null && analysis.achievementRate < achievementLimit
      ? [{ key: "achievement", severity: "critical" as const, title: "Company / selected scope below target threshold", detail: `Achievement is ${analysis.achievementRate.toFixed(1)}%, below your ${achievementLimit}% threshold.` }]
      : []),
    ...analysis.weakLines.map((line) => ({ key: "line-" + line.label, severity: "warning" as const, title: line.label + " is underperforming", detail: `Achievement ${(line.rate || 0).toFixed(1)}% · ${fmt(line.achieved)} pcs achieved.` })),
    ...(analysis.slowHours.length ? [{ key: "hours", severity: "warning" as const, title: "Recorded hours below average", detail: `${analysis.slowHours.length} recorded hours are below the observed-hour average of ${fmt(analysis.hourlyAverage || 0)} pcs.` }] : []),
    ...(analysis.mismatches.length ? [{ key: "mismatch", severity: "info" as const, title: "Hourly total needs review", detail: `${analysis.mismatches.length} job records have a difference between ERP hourly total and achieved quantity.` }] : []),
  ];

  return <section className="panel alert-panel" aria-live="polite">
    <div className="panel-head">
      <div><div className="panel-title"><BellRing size={15} style={{ display: "inline", verticalAlign: "-3px", marginRight: 7 }} />Production Alerts</div>
        <div className="panel-subtitle">Live rule-based alerts · current Unit, Line, Buyer and Job filters · recalculated on ERP refresh</div>
      </div>
      <span className="status-tag">{loading ? "CHECKING" : alerts.length ? `${alerts.length} ALERTS` : "NO ACTIVE ALERTS"}</span>
    </div>
    <div className="alert-controls">
      <label>Overall achievement alert below <input type="number" min="1" max="100" value={achievementLimit} onChange={(event) => setAchievementLimit(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} />%</label>
      <label>Line alert below <input type="number" min="1" max="100" value={lineLimit} onChange={(event) => setLineLimit(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} />%</label>
    </div>
    {loading ? <div className="alert-empty"><Info size={15} />Waiting for ERP data to evaluate alert rules.</div>
      : !records.length ? <div className="alert-empty"><Info size={15} />No ERP records for this selection. No production alert can be calculated.</div>
      : alerts.length ? <div className="alert-list">{alerts.map((alert) => <div className={`alert-item alert-${alert.severity}`} key={alert.key}>
        {alert.severity === "critical" ? <AlertTriangle size={16} /> : alert.severity === "warning" ? <AlertTriangle size={16} /> : <Info size={16} />}
        <div><strong>{alert.title}</strong><p>{alert.detail}</p></div>
      </div>)}</div>
      : <div className="alert-empty"><CheckCircle2 size={16} />No active alerts under the current thresholds and filters.</div>}
    <div className="alert-footnote">Alerts are advisory and based only on returned ERP records. Missing hours are not treated as zero; hourly target alerts and automatic Telegram notifications are not enabled.</div>
  </section>;
}
