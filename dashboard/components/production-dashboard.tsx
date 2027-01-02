"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, BarChart3, Building2, CalendarDays, CheckCircle2, Clock3,
  Factory, FileBarChart2, RefreshCw, Target,
  TrendingUp, Users, AlertCircle, Boxes
} from "lucide-react";
import { Bar, Line } from "react-chartjs-2";
import ProductionAlerts from "@/components/production-alerts";
import { sumComplete } from "@/lib/erp-aggregation";
import ReportExport from "@/components/report-export";
import FinishingRcvIronReport from "@/components/finishing-rcv-iron-report";
import LineHourlyPerformance from "@/components/line-hourly-performance";
import responsibilityGroups from "@/config/responsibility-mapping.json";
import { matchesResponsibility, responsibilityLabel, type ResponsibilityGroup } from "@/lib/responsibility-mapping";
import { matchesLineSelection, matchesUnitSelection } from "@/lib/filter-selection";
import { mapWithConcurrency } from "@/lib/async-pool";
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement,
  LineElement, Tooltip, Legend, Filler
} from "chart.js";

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Legend, Filler);

type Hour = { hour: string | number | null; qty: number };
type RecordRow = {
  unit: string; line: string; job: string; buyer: string; style: string; order: string; orderQty: number | null;
  hourly: Hour[]; gwh: number; otwh: number; achieved: number; hourlyTotal: number;
  dailyTarget: number | null; hourlyTarget: number | null; targetGwh: number | null; targetOtwh: number | null;
  inputQty: number | null; outputQty: number | null; ttlProdQty: number | null;
  currentOperators: number | null; currentHelpers: number | null; usedOperators: number | null; usedHelpers: number | null;
  efficiency: number | null; apm: string | null;
};
type ApiData = {
  ok: boolean; date: string; dateVerification: "requested_unverified"; fetchedAt: string; units: string[];
  activeUnits: string[];
  unitMetrics: { unit: string; dailyTarget: number | null; hourlyTarget: number | null; inputMinutes: number | null; producedMinutes: number | null; achieved: number | null }[];
  records: RecordRow[]; availableFields: string[];
  mappingStatus: Record<string, string>; error?: string;
};

const fmt = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const shiftDate = (value: string, days: number) => {
  const d = new Date(value + "T12:00:00");
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

async function loadDay(date: string): Promise<ApiData> {
  const response = await fetch(`/api/production?date=${date}`, { cache: "no-store" });
  const json = await response.json();
  if (!response.ok || !json.ok) throw new Error(json.error || "Unable to load production data.");
  return json as ApiData;
}

function MetricCard({ label, value, note, icon: Icon, tone = "blue" }: {
  label: string; value: string; note: string; icon: typeof Target; tone?: string;
}) {
  return <section className="panel kpi">
    <div className="kpi-top"><span>{label}</span><span className="kpi-icon" style={tone === "teal" ? {background:"#e8f8f4",color:"#15977e"} : tone === "amber" ? {background:"#fff5e7",color:"#c17a1d"} : tone === "violet" ? {background:"#f2efff",color:"#7760c9"} : {}}><Icon size={16}/></span></div>
    <div className="kpi-value">{value}</div><div className="kpi-note">{note}</div>
  </section>;
}

export default function ProductionDashboard() {
  const [date, setDate] = useState("");
  const [data, setData] = useState<ApiData | null>(null);
  const [previous, setPrevious] = useState<ApiData | null>(null);
  const [lastWeek, setLastWeek] = useState<ApiData | null>(null);
  const [weekHistory, setWeekHistory] = useState<ApiData[]>([]);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [selectedLineKeys, setSelectedLineKeys] = useState<string[]>([]);
  const [responsibilityId, setResponsibilityId] = useState("");
  const [buyer, setBuyer] = useState("All Buyers");
  const [jobSearch, setJobSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const selectedResponsibility = (responsibilityGroups as ResponsibilityGroup[]).find(group => group.id === responsibilityId);

  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Dhaka"}).format(new Date());
    setDate(today);
  }, []);

  const refresh = useCallback(async () => {
    if (!date) return;
    setLoading(true); setError("");
    try {
      // Fetch each required date once. The selected date and previous day
      // are also part of the 7-day chart, so separate calls would duplicate ERP traffic.
      const requestedDates = Array.from({ length: 8 }, (_, index) => shiftDate(date, index - 7));
      const loadedDays = await mapWithConcurrency(requestedDates, 3, loadDay);
      const daysByDate = new Map(loadedDays.map((day) => [day.date, day]));
      const todayData = daysByDate.get(date);
      const prevData = daysByDate.get(shiftDate(date, -1));
      const weekData = daysByDate.get(shiftDate(date, -7));
      const historyData = Array.from({ length: 7 }, (_, index) => daysByDate.get(shiftDate(date, index - 6)))
        .filter((day): day is ApiData => day !== undefined);
      if (!todayData || !prevData || !weekData || historyData.length !== 7) {
        throw new Error("ERP did not return all required comparison dates.");
      }
      setData(todayData); setPrevious(prevData); setLastWeek(weekData); setWeekHistory(historyData);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load ERP data.");
      setData(null);
    } finally { setLoading(false); }
  }, [date]);

  useEffect(() => { if (date) void refresh(); }, [date, refresh]);
  useEffect(() => {
    if (!date) return;
    const timer = window.setInterval(() => void refresh(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [date, refresh]);

  const records = useMemo(() => {
    const rows = data?.records || [];
    return rows.filter((r) =>
      matchesUnitSelection(selectedUnits, r.unit) &&
      matchesLineSelection(selectedLineKeys, r.unit, r.line) &&
      (buyer === "All Buyers" || r.buyer === buyer) &&
      (!selectedResponsibility || matchesResponsibility(selectedResponsibility, r.unit, r.line)) &&
    (!jobSearch || r.job.toLowerCase().includes(jobSearch.toLowerCase()) || r.style.toLowerCase().includes(jobSearch.toLowerCase()))
    );
  }, [data, selectedUnits, selectedLineKeys, responsibilityId, buyer, jobSearch]);

  const sum = (rows: RecordRow[]) => rows.reduce((total, row) => total + row.achieved, 0);
  const applyFilters = (rows: RecordRow[]) => rows.filter((r) =>
    matchesUnitSelection(selectedUnits, r.unit) &&
    matchesLineSelection(selectedLineKeys, r.unit, r.line) &&
    (buyer === "All Buyers" || r.buyer === buyer) &&
    (!selectedResponsibility || matchesResponsibility(selectedResponsibility, r.unit, r.line)) &&
    (!jobSearch || r.job.toLowerCase().includes(jobSearch.toLowerCase()) || r.style.toLowerCase().includes(jobSearch.toLowerCase()))
  );
  const achieved = sum(records);
  const previousRecords = applyFilters(previous?.records || []);
  const lastWeekRecords = applyFilters(lastWeek?.records || []);
  const prevAchieved = sum(previousRecords);
  const weekAchieved = sum(lastWeekRecords);
  const targetFor = (rows: RecordRow[]) => sumComplete(rows.map(row => row.dailyTarget));
  // A partial ERP field must never be presented as a complete total.
  const sumKnown = (rows: RecordRow[], select: (row: RecordRow) => number | null): number | null =>
    sumComplete(rows.map(select));
  // Company Overview intentionally ignores interactive filters.
  const companyRecords = data?.records || [];
  const companyAchieved = sum(companyRecords);
  const companyTarget = targetFor(companyRecords);
  const companyRemaining = companyTarget === null ? null : companyTarget - companyAchieved;
  const companyAchievementRate = companyTarget && companyTarget > 0 ? companyAchieved / companyTarget * 100 : null;
  const companyInput = sumKnown(companyRecords, r => r.inputQty);
  const companyOutput = sumKnown(companyRecords, r => r.outputQty);
  const unitMetrics = (data?.unitMetrics || []).filter(metric => matchesUnitSelection(selectedUnits, metric.unit));
  const sumUnitMetric = (select: (metric: ApiData["unitMetrics"][number]) => number | null): number | null =>
    sumComplete(unitMetrics.map(select));
  const unitHourlyTarget = sumUnitMetric(metric => metric.hourlyTarget);
  const unitInputMinutes = sumUnitMetric(metric => metric.inputMinutes);
  const unitProducedMinutes = sumUnitMetric(metric => metric.producedMinutes);
  const previousTarget = targetFor(previousRecords);
  const lastWeekTarget = targetFor(lastWeekRecords);
  const totalGwh = records.reduce((n,r)=>n+r.gwh,0);
  const totalOtwh = records.reduce((n,r)=>n+r.otwh,0);
  const lineOptions = [...new Map(weekHistory.flatMap(day => day.records || []).filter(r => matchesUnitSelection(selectedUnits, r.unit)).map(r => [r.unit + "::" + r.line, { key: r.unit + "::" + r.line, label: r.unit + " · " + r.line }])).values()].sort((a,b) => a.label.localeCompare(b.label, undefined, {numeric:true}));
  const selectedLineLabel = selectedLineKeys.length ? lineOptions.filter(option => selectedLineKeys.includes(option.key)).map(option => option.label).join(", ") : "All Lines";
  const selectedUnitLabel = selectedUnits.length ? selectedUnits.join(", ") : "All Units";
  const buyers = [...new Set((data?.records || []).map(r=>r.buyer).filter(Boolean))].sort();
  const hourlyMap = new Map<string, number>();
  records.forEach(r => r.hourly.forEach(h => {
    const key = h.hour === null ? "—" : `H${h.hour}`;
    hourlyMap.set(key, (hourlyMap.get(key) || 0) + h.qty);
  }));
  const hourlyPerformance = [...hourlyMap.entries()]
    .map(([hour, actual]) => ({ hour, actual, hourNumber: hour === "—" ? Number.POSITIVE_INFINITY : Number(hour.replace(/^H/i, "")) }))
    .sort((a,b) => a.hourNumber - b.hourNumber);
  const hourlyLabels = hourlyPerformance.map(row => row.hour);
  const hourlyValues = hourlyPerformance.map(row => row.actual);
  const hourlyActualTotal = hourlyPerformance.reduce((total,row) => total + row.actual, 0);
  const hourlyAverage = hourlyPerformance.length ? hourlyActualTotal / hourlyPerformance.length : null;
  let hourlyCumulative = 0;
  const hourlyDetails = hourlyPerformance.map(row => {
    hourlyCumulative += row.actual;
    return { ...row, cumulative: hourlyCumulative, share: hourlyActualTotal > 0 ? row.actual / hourlyActualTotal * 100 : null,
      belowAverage: hourlyAverage !== null && row.actual < hourlyAverage };
  });
  const peakHour = [...hourlyPerformance].sort((a,b)=>b.actual-a.actual)[0] || null;
  const lowestHour = [...hourlyPerformance].sort((a,b)=>a.actual-b.actual)[0] || null;
  const belowAverageHours = hourlyDetails.filter(row=>row.belowAverage).length;
  const unitTotals = [...new Set(records.map(r=>r.unit))].sort().map(u => {
    const rows = records.filter(r=>r.unit===u);
    return { unit:u, achieved:sum(rows), target:targetFor(rows) };
  });
  const lineGroups = new Map<string, RecordRow[]>();
  records.forEach(r => {
    const key = `${r.unit} · ${r.line}`;
    if (!lineGroups.has(key)) lineGroups.set(key, []);
    lineGroups.get(key)!.push(r);
  });
  const linePerformance = [...lineGroups.entries()].map(([label, rows]) => {
    const lineAchieved = sum(rows);
    const lineTarget = targetFor(rows);
    return { label, achieved: lineAchieved, target: lineTarget, rate: lineTarget !== null && lineTarget > 0 ? lineAchieved / lineTarget * 100 : null };
  });
  const topLineTotals = [...linePerformance].sort((a,b) => {
    if (a.rate !== null && b.rate !== null) return b.rate-a.rate;
    if (a.rate !== null) return -1;
    if (b.rate !== null) return 1;
    return b.achieved-a.achieved;
  }).slice(0,15);
  const bottomLineTotals = [...linePerformance].sort((a,b) => {
    if (a.rate !== null && b.rate !== null) return a.rate-b.rate;
    if (a.rate !== null) return 1;
    if (b.rate !== null) return -1;
    return a.achieved-b.achieved;
  }).slice(0,15);
  const change = (current: number, old: number) => old ? ((current-old)/old)*100 : null;
  const dayChange = change(achieved, prevAchieved);
  const weekChange = change(achieved, weekAchieved);
  const weeklyTrend = weekHistory.map((day) => {
    const rows = applyFilters(day.records || []);
    return {
      date: day.date,
      achieved: sum(rows),
      target: targetFor(rows),
    };
  });
  const target = targetFor(records);
  const remaining = target === null ? null : target - achieved;
  const achievementRate = target && target > 0 ? achieved / target * 100 : null;
  // Hourly target is displayed separately from job-filtered KPIs, using the validated unit-level nested-line sum.
  const inputTotal = sumKnown(records, r => r.inputQty);
  const outputTotal = sumKnown(records, r => r.outputQty);
  const inputKnown = inputTotal !== null;
  const outputKnown = outputTotal !== null;


  return <div className="dashboard-shell" style={{display:"flex",minHeight:"100vh"}}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">A</div><div><div className="brand-name">AMANTEX</div><div className="brand-sub">PRODUCTION INTELLIGENCE</div></div></div>
      <nav>
        <div className="nav-label">WORKSPACE</div>
        <a className="nav-item active" href="#production-overview"><BarChart3 size={17}/> Production Overview</a>
        <a className="nav-item" href="#unit-performance"><Building2 size={17}/> Unit Performance</a>
        <a className="nav-item" href="#line-performance"><Factory size={17}/> Line Performance</a>
        <a className="nav-item" href="#hourly-analytics"><Activity size={17}/> Hourly Analytics</a>
        <a className="nav-item" href="#reports-history"><FileBarChart2 size={17}/> Reports & History</a>
        <div className="nav-label" style={{marginTop:22}}>INSIGHTS</div>
        <a className="nav-item" href="#comparisons"><TrendingUp size={17}/> Comparisons</a>
        <a className="nav-item" href="#responsibility-filters"><Users size={17}/> Responsibility Filters</a>
      </nav>
      <div className="sidebar-footer">ERP CONNECTED DATA SOURCE<br/>All figures are read-only and sourced from Amantex ERP.</div>
    </aside>
    <main className="main-area">
      <header className="topbar">
        <div><div className="eyebrow">AMANTEX / OPERATIONS</div><h1 className="page-title">Production Overview</h1></div>
        <div className="header-status"><div className="live-pill"><span className="live-dot"/>{loading ? "SYNCING ERP" : "AUTO REFRESH · 5 MIN"}</div><div className="last-sync">{data?.fetchedAt ? "Last sync " + new Date(data.fetchedAt).toLocaleTimeString("en-GB",{timeZone:"Asia/Dhaka"}) + " · Dhaka" : "Waiting for first ERP sync"}</div></div>
      </header>

      <section id="responsibility-filters" className="panel filters">
        <div className="filter-field"><label><CalendarDays size={11} style={{display:"inline",marginRight:4}}/>Production Date</label><input type="date" value={date} max={new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dhaka"}).format(new Date())} onChange={e=>setDate(e.target.value)}/></div>
        <div className="filter-field line-filter"><label>Units · Multi-select</label><details className="line-picker"><summary>{selectedUnits.length === 0 ? "All active units" : selectedUnits.length + " units selected"}</summary><div className="line-picker-panel"><div className="line-picker-actions"><button type="button" onClick={()=>{setSelectedUnits((data?.units || []).filter(u=>u!=="U-7"));setSelectedLineKeys([])}}>Select all</button><button type="button" onClick={()=>{setSelectedUnits([]);setSelectedLineKeys([])}}>Clear selection</button></div><div className="line-picker-list">{(data?.units || []).filter(u=>u!=="U-7").map(option=><label key={option} className="line-option"><input type="checkbox" checked={selectedUnits.includes(option)} onChange={e=>{setSelectedUnits(current=>e.target.checked?[...current,option]:current.filter(value=>value!==option));setSelectedLineKeys([])}}/><span>{option}</span></label>)}</div><div className="line-picker-hint">Choose one or more active units. No selection means all active units.</div></div></details></div><div className="filter-field line-filter"><label>Production Lines · Multi-select</label><details className="line-picker"><summary>{selectedLineKeys.length === 0 ? "All available lines" : selectedLineKeys.length + " lines selected"}</summary><div className="line-picker-panel"><div className="line-picker-actions"><button type="button" onClick={()=>setSelectedLineKeys(lineOptions.map(x=>x.key))}>Select all</button><button type="button" onClick={()=>setSelectedLineKeys([])}>Clear selection</button></div><div className="line-picker-list">{lineOptions.map(option=><label key={option.key} className="line-option"><input type="checkbox" checked={selectedLineKeys.includes(option.key)} onChange={e=>setSelectedLineKeys(current=>e.target.checked?[...current,option.key]:current.filter(key=>key!==option.key))}/><span>{option.label}</span></label>)}{!lineOptions.length && <span className="muted">No lines available for this unit and date.</span>}</div><div className="line-picker-hint">List uses lines found in the loaded 7-day history. No selection means all lines; a line with no ERP record on the selected date has no reported output.</div></div></details></div>
        <div className="filter-field"><label>Manager / APM / Line Chief</label><select value={responsibilityId} onChange={e=>setResponsibilityId(e.target.value)}><option value="">All Responsibilities</option>{(responsibilityGroups as ResponsibilityGroup[]).map(group=><option key={group.id} value={group.id}>{responsibilityLabel(group)}</option>)}</select>{responsibilityGroups.length===0 && <small className="muted">No assignments configured yet.</small>}</div>\n        <div className="filter-field"><label>Buyer</label><select value={buyer} onChange={e=>setBuyer(e.target.value)}><option>All Buyers</option>{buyers.map(b=><option key={b}>{b}</option>)}</select></div>
        <div className="filter-field"><label>Job / Style Search</label><input value={jobSearch} onChange={e=>setJobSearch(e.target.value)} placeholder="Search job or style"/></div>
        <button className="refresh-btn" onClick={()=>void refresh()}><RefreshCw size={14}/> Refresh</button>
      </section>

      {error && <div className="notice error-notice"><AlertCircle size={16}/><span><strong>ERP connection issue:</strong> {error}</span></div>}
      {/* Keep this warning until ERP independently confirms the selected production date. */}
      {!error && data?.dateVerification === "requested_unverified" && <div className="notice"><AlertCircle size={16}/><span><strong>Date verification pending:</strong> {date} is the date requested from ERP. The returned ERP payload does not independently confirm its production date; compare the totals with the ERP board before treating this date as verified.</span></div>}
      {!loading && !error && data && data.records.length === 0 && <div className="notice"><AlertCircle size={16}/><span><strong>No production data:</strong> ERP returned no production records for {date}. This may be a holiday or a non-production day; zero production is not assumed.</span></div>}
      <div className="notice"><AlertCircle size={16}/><span><strong>Responsibility view:</strong> Select a Unit to review unit-wide performance, or choose multiple production lines to see their combined results. Line responsibility is selected manually; no APM or Line Chief assignment is assumed from ERP.</span></div>

      <ProductionAlerts records={records} loading={loading} />

      <section id="production-overview" className="panel company-overview">
        <div className="panel-head"><div><div className="panel-title">Company Overview</div><div className="panel-subtitle">All Units · selected production date · independent of personal filters</div></div><span className="status-tag">COMPANY-WIDE</span></div>
        <div className="overview-grid">
          <MetricCard label="Company Target" value={companyTarget === null ? "—" : fmt(companyTarget)} note="ERP DAY_TARGET · all returned records" icon={Target} tone="violet"/>
          <MetricCard label="Company Achieved" value={loading ? "…" : companyRecords.length ? fmt(companyAchieved) : "—"} note={companyRecords.length + " ERP job records"} icon={CheckCircle2} tone="teal"/>
          <MetricCard label="Remaining" value={companyRemaining === null ? "—" : companyRemaining >= 0 ? fmt(companyRemaining) : "Ahead " + fmt(Math.abs(companyRemaining))} note="Company target less achieved" icon={Clock3} tone="amber"/>
          <MetricCard label="Achievement Rate" value={companyAchievementRate === null ? "—" : companyAchievementRate.toFixed(1) + "%"} note="Company achieved ÷ target" icon={TrendingUp}/>
          <MetricCard label="Input / Output" value={companyInput === null || companyOutput === null ? "—" : fmt(companyInput) + " / " + fmt(companyOutput)} note="ERP INPUT_QTY / OUTPUT_QTY" icon={Boxes}/>
        </div>
      </section>

      <section className="panel company-overview">
        <div className="panel-head"><div><div className="panel-title">Unit Operations Summary</div><div className="panel-subtitle">{selectedUnitLabel + " · selected production date"} · ERP floor-level figures</div></div><span className="status-tag">UNIT-LEVEL</span></div>
        <div className="overview-grid">
          <MetricCard label="Hourly Target" value={unitHourlyTarget === null ? "—" : fmt(unitHourlyTarget)} note="Nested line.HRLY_TARGET · unit total only" icon={Activity}/>
          <MetricCard label="Input Minutes" value={unitInputMinutes === null ? "—" : fmt(unitInputMinutes)} note="ERP floor INPUT_MIN" icon={Boxes}/>
          <MetricCard label="Produced Minutes" value={unitProducedMinutes === null ? "—" : fmt(unitProducedMinutes)} note="ERP floor PRODUCED_MIN" icon={Clock3}/>
        </div>
        <div className="report-export-hint">These figures are unit-level totals and intentionally do not change with line, buyer, or job filters. Missing ERP values remain unavailable; no missing value is treated as zero. The nested HRLY_TARGET value is not attributed to individual lines.</div>
      </section>

      <div className="kpi-grid">
        <MetricCard label="Daily Target" value={target === null ? "—" : fmt(target)} note="ERP DAY_TARGET · filtered records" icon={Target} tone="violet"/>
        <MetricCard label="Total Achieved" value={loading ? "…" : records.length ? fmt(achieved) : "—"} note={records.length ? `${records.length} job records in current filter` : "No ERP production records"} icon={CheckCircle2} tone="teal"/>
        <MetricCard label="Remaining Production" value={remaining === null ? "—" : remaining >= 0 ? fmt(remaining) : `Ahead ${fmt(Math.abs(remaining))}`} note={remaining === null ? "Target unavailable" : remaining >= 0 ? "Quantity remaining to target" : "Production above target"} icon={Clock3} tone="amber"/>
        <MetricCard label="Achievement Rate" value={achievementRate === null ? "—" : `${achievementRate.toFixed(1)}%`} note="Achieved ÷ Daily Target" icon={TrendingUp}/>
        <MetricCard label="Hourly Target" value="Unit-level above" note="Not attributed to individual lines or jobs" icon={Activity}/>
        <MetricCard label="Input Quantity" value={inputKnown ? fmt(inputTotal ?? 0) : "—"} note={inputKnown ? "ERP INPUT_QTY · complete across filtered records" : "Incomplete ERP field coverage"} icon={Boxes}/>
        <MetricCard label="Output Quantity" value={outputKnown ? fmt(outputTotal ?? 0) : "—"} note={outputKnown ? "ERP OUTPUT_QTY · complete across filtered records" : "Incomplete ERP field coverage"} icon={Factory}/>
      </div>

      <div className="content-grid" id="comparisons">
        <section className="panel">
          <div className="panel-head"><div><div className="panel-title">Hourly Production Trend</div><div className="panel-subtitle">Actual ERP output by hour · selected Unit, Lines, Buyer and Job filters</div></div><span className="status-tag">ERP HOURLY DATA</span></div>
          <div className="chart-wrap">{loading ? <div className="empty-chart">Loading hourly production…</div> : hourlyLabels.length ? <Bar data={{labels:hourlyLabels,datasets:[{label:"Actual Production",data:hourlyValues,backgroundColor:"#2a9d8f",borderRadius:5,maxBarThickness:30}]}} options={{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{afterLabel:(context)=>{const row=hourlyDetails[context.dataIndex];return row.share===null?"Share unavailable":`Share of recorded hourly output: ${row.share.toFixed(1)}%`;}}}},scales:{x:{grid:{display:false},ticks:{color:"#8793a4",font:{size:10}}},y:{beginAtZero:true,grid:{color:"#edf0f5"},ticks:{color:"#8793a4",font:{size:10}}}}}}/> : <div className="empty-chart">No hourly production records returned by ERP for this date and filter.</div>}</div>
        </section>
        <section className="panel">
          <div className="panel-head"><div><div className="panel-title">Production Comparison</div><div className="panel-subtitle">Same filters · achieved and daily target</div></div><TrendingUp size={17} color="#8291a4"/></div>
          <div className="comparison-grid">
            <div className="compare-tile"><div className="compare-label">SELECTED DATE</div><div className="compare-value">{loading?"…":fmt(achieved)}</div><div className="compare-caption">Target: {target===null?"—":fmt(target)} · {date || "—"}</div></div>
            <div className="compare-tile"><div className="compare-label">PREVIOUS DAY</div><div className="compare-value">{previous?fmt(prevAchieved):"—"}</div><div className="compare-caption">Target: {previousTarget===null?"—":fmt(previousTarget)} · {dayChange===null?"No baseline":`${dayChange>=0?"+":""}${dayChange.toFixed(1)}% achieved`}</div></div>
            <div className="compare-tile"><div className="compare-label">SAME DAY LAST WEEK</div><div className="compare-value">{lastWeek?fmt(weekAchieved):"—"}</div><div className="compare-caption">Target: {lastWeekTarget===null?"—":fmt(lastWeekTarget)} · {weekChange===null?"No baseline":`${weekChange>=0?"+":""}${weekChange.toFixed(1)}% achieved`}</div></div>
          </div>
          <div style={{padding:"0 18px 18px",fontSize:10,color:"#8995a6"}}>Values compare achieved quantity and daily target for the same selected filters.</div>
        </section>
      </div>

      <section id="hourly-analytics" className="panel hourly-monitoring" style={{marginBottom:16}}>
        <div className="panel-head"><div><div className="panel-title">Hourly Monitoring</div><div className="panel-subtitle">Hour-by-hour output, cumulative production and contribution · current filters</div></div><span className="status-tag">OBSERVED HOURS</span></div>
        <div className="hourly-summary">
          <div className="hourly-stat"><span>Recorded Hours</span><strong>{loading ? "…" : hourlyPerformance.length || "—"}</strong></div>
          <div className="hourly-stat"><span>Peak Production</span><strong>{loading ? "…" : peakHour ? peakHour.hour + " · " + fmt(peakHour.actual) : "—"}</strong></div>
          <div className="hourly-stat"><span>Lowest Recorded Hour</span><strong>{loading ? "…" : lowestHour ? lowestHour.hour + " · " + fmt(lowestHour.actual) : "—"}</strong></div>
          <div className="hourly-stat"><span>Below Recorded-Hour Average</span><strong>{loading ? "…" : hourlyAverage === null ? "—" : belowAverageHours + " hours"}</strong></div>
        </div>
        <div className="table-wrap"><table><thead><tr><th>Hour</th><th>Actual Production</th><th>Cumulative Production</th><th>Share of Hourly Output</th><th>Vs. Recorded-Hour Average</th></tr></thead><tbody>
          {loading ? <tr><td colSpan={5}>Loading hourly records…</td></tr> : hourlyDetails.length ? hourlyDetails.map(row=><tr key={row.hour}><td><strong>{row.hour}</strong></td><td>{fmt(row.actual)}</td><td>{fmt(row.cumulative)}</td><td>{row.share===null?"—":row.share.toFixed(1)+"%"}</td><td><span className="status-tag">{hourlyAverage===null?"—":row.belowAverage?"Below average":"At / above average"}</span></td></tr>) : <tr><td colSpan={5}>No hourly production data is available from ERP for this selection.</td></tr>}
        </tbody></table></div>
        <div className="hourly-note">Average compares only the hours returned by ERP; missing hours are not treated as zero. Hourly target comparison is withheld until the ERP HRLY_TARGET aggregation level is verified.</div>
      </section>

      <section className="panel" style={{marginBottom:16}}>
        <div className="panel-head"><div><div className="panel-title">7-Day Production Trend</div><div className="panel-subtitle">Daily Target vs Achieved · same unit, line, buyer and job/style filters</div></div><span className="status-tag">LAST 7 DAYS</span></div>
        <div className="chart-wrap">{weekHistory.length === 7 ? <Line data={{labels:weeklyTrend.map(x=>x.date.slice(5)),datasets:[{label:"Achieved",data:weeklyTrend.map(x=>x.achieved),borderColor:"#477ed2",backgroundColor:"rgba(71,126,210,.10)",fill:true,tension:.3,pointRadius:3,pointHoverRadius:5},{label:"Daily Target",data:weeklyTrend.map(x=>x.target),borderColor:"#e49a3a",backgroundColor:"transparent",fill:false,tension:.3,pointRadius:3,pointHoverRadius:5}]}} options={{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:true,labels:{color:"#8793a4",font:{size:10}}}},scales:{x:{grid:{display:false},ticks:{color:"#8793a4",font:{size:10}}},y:{beginAtZero:true,grid:{color:"#edf0f5"},ticks:{color:"#8793a4",font:{size:10}}}}}}/> : <div className="empty-chart">Loading seven-day production history…</div>}</div>
      </section>

      <section id="unit-performance" className="panel" style={{marginBottom:16}}>
        <div className="panel-head"><div><div className="panel-title">Unit Performance</div><div className="panel-subtitle">Daily Target vs Achieved · selected filters</div></div><span className="status-tag">{unitTotals.length} UNITS</span></div>
        <div className="chart-wrap">{unitTotals.length ? <Bar data={{labels:unitTotals.map(x=>x.unit),datasets:[{label:"Achieved",data:unitTotals.map(x=>x.achieved),backgroundColor:"#477ed2",borderRadius:5,maxBarThickness:48},{label:"Daily Target",data:unitTotals.map(x=>x.target),backgroundColor:"#e8a24a",borderRadius:5,maxBarThickness:48}]}} options={{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:true,labels:{color:"#8793a4",font:{size:10}}}},scales:{x:{grid:{display:false},ticks:{color:"#8793a4"}},y:{beginAtZero:true,grid:{color:"#edf0f5"},ticks:{color:"#8793a4"}}}}}/> : <div className="empty-chart">Unit production data will appear here.</div>}</div>
      </section>

      <div id="line-performance" className="content-grid ranking-grid">
        <section className="panel">
          <div className="panel-head"><div><div className="panel-title">Top 15 Line Performance</div><div className="panel-subtitle">Highest achievement rate first; achieved quantity used when target is unavailable</div></div><span className="status-tag">TOP 15</span></div>
          <div className="chart-wrap" style={{height:340}}>{topLineTotals.length ? <Bar data={{labels:topLineTotals.map(x=>x.label),datasets:[{label:"Achieved",data:topLineTotals.map(x=>x.achieved),backgroundColor:"#2a9d8f",borderRadius:4},{label:"Daily Target",data:topLineTotals.map(x=>x.target),backgroundColor:"#e8a24a",borderRadius:4}]}} options={{indexAxis:"y",responsive:true,maintainAspectRatio:false,plugins:{legend:{display:true,labels:{color:"#8793a4",font:{size:10}}},tooltip:{callbacks:{afterLabel:(context)=>{const row=topLineTotals[context.dataIndex];return row.rate===null?"Achievement rate unavailable":"Achievement rate: "+row.rate.toFixed(1)+"%";}}}},scales:{x:{beginAtZero:true,grid:{color:"#edf0f5"},ticks:{color:"#8793a4",font:{size:9}}},y:{grid:{display:false},ticks:{color:"#8793a4",font:{size:9}}}}}}/> : <div className="empty-chart">No line performance data available.</div>}</div>
        </section>
        <section className="panel">
          <div className="panel-head"><div><div className="panel-title">Bottom 15 Line Performance</div><div className="panel-subtitle">Lowest achievement rate first; achieved quantity used when target is unavailable</div></div><span className="status-tag">BOTTOM 15</span></div>
          <div className="chart-wrap" style={{height:340}}>{bottomLineTotals.length ? <Bar data={{labels:bottomLineTotals.map(x=>x.label),datasets:[{label:"Achieved",data:bottomLineTotals.map(x=>x.achieved),backgroundColor:"#d58a57",borderRadius:4},{label:"Daily Target",data:bottomLineTotals.map(x=>x.target),backgroundColor:"#e8a24a",borderRadius:4}]}} options={{indexAxis:"y",responsive:true,maintainAspectRatio:false,plugins:{legend:{display:true,labels:{color:"#8793a4",font:{size:10}}},tooltip:{callbacks:{afterLabel:(context)=>{const row=bottomLineTotals[context.dataIndex];return row.rate===null?"Achievement rate unavailable":"Achievement rate: "+row.rate.toFixed(1)+"%";}}}},scales:{x:{beginAtZero:true,grid:{color:"#edf0f5"},ticks:{color:"#8793a4",font:{size:9}}},y:{grid:{display:false},ticks:{color:"#8793a4",font:{size:9}}}}}}/> : <div className="empty-chart">No line performance data available.</div>}</div>
        </section>
      </div>

      <LineHourlyPerformance records={records} loading={loading} />

      <div id="reports-history"><ReportExport date={date} unit={selectedUnitLabel} lineLabel={selectedLineLabel} buyer={buyer} jobSearch={jobSearch} records={records} /></div>
      <FinishingRcvIronReport selectedUnits={selectedUnits} />

      <section className="panel">
        <div className="panel-head"><div><div className="panel-title">Production Details</div><div className="panel-subtitle">Job-wise production records from ERP</div></div><span className="status-tag">{records.length} RECORDS</span></div>
        <div className="table-wrap"><table><thead><tr><th>Unit</th><th>Line</th><th>Job No.</th><th>Buyer</th><th>Style</th><th>Daily Target</th><th>Hourly Target</th><th>Achieved</th><th>Input</th><th>Output</th><th>GWH</th><th>OTWH</th><th>Hourly Check</th></tr></thead><tbody>
          {loading ? <tr><td colSpan={13}>Loading production records…</td></tr> : records.length ? records.map((r,i)=><tr key={`${r.unit}-${r.line}-${r.job}-${i}`}><td><strong>{r.unit}</strong></td><td>{r.line}</td><td>{r.job}</td><td>{r.buyer || "—"}</td><td>{r.style || "—"}</td><td>{r.dailyTarget===null?"—":fmt(r.dailyTarget)}</td><td>{r.hourlyTarget===null?"—":fmt(r.hourlyTarget)}</td><td><strong>{fmt(r.achieved)}</strong></td><td>{r.inputQty===null?"—":fmt(r.inputQty)}</td><td>{r.outputQty===null?"—":fmt(r.outputQty)}</td><td>{fmt(r.gwh)}</td><td>{fmt(r.otwh)}</td><td><span className="status-tag">{Math.abs(r.hourlyTotal-r.achieved)<0.0001?"MATCH":"REVIEW"}</span></td></tr>) : <tr><td colSpan={13}>No production records found for the selected filters.</td></tr>}
        </tbody></table></div>
        <div style={{padding:"12px 16px",borderTop:"1px solid #f0f2f6",fontSize:10,color:"#8995a6",display:"flex",justifyContent:"space-between",gap:8}}><span>{records.length} records · GWH {fmt(totalGwh)} · OTWH {fmt(totalOtwh)}</span><span>{data?.fetchedAt ? `Last fetched ${new Date(data.fetchedAt).toLocaleTimeString("en-GB",{timeZone:"Asia/Dhaka"})} (Dhaka)` : "Waiting for ERP data"}</span></div>
      </section>
      <footer style={{padding:"18px 2px 0",fontSize:10,color:"#9aa4b1",display:"flex",justifyContent:"space-between"}}><span>AMANTEX PRODUCTION INTELLIGENCE</span><span>Read-only ERP integration · Bangladesh Standard Time</span></footer>
    </main>
  </div>;
}
