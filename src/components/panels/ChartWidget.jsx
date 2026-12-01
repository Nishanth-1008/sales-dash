import React, { useMemo } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import { useDashboardStore, useSelection } from '../../store/dashboardStore';
import { groupAgg, rowIdx, tableById } from '../../engine/query';
import { fmtNum } from '../../engine/util';

export const CHART_TYPES = [['bar', 'Column'], ['hbar', 'Bar (horizontal)'], ['line', 'Line'], ['area', 'Area'], ['stacked', 'Stacked column'], ['pie', 'Pie'], ['donut', 'Donut']];
export default function ChartWidget({ w }) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), filters = useDashboardStore((s) => s.filters), toggle = useDashboardStore((s) => s.toggleValue);
  const cfg = w.cfg; const t = tableById(ds, cfg.table);
  const x = t?.cols.find((c) => c.key === cfg.x); const split = cfg.split ? t?.cols.find((c) => c.key === cfg.split) : null;
  const sel = useSelection(t && x ? { table: t.id, col: x.key } : undefined);
  const measures = (cfg.measures || []).filter((m) => m.col === '*' || t?.cols.some((c) => c.key === m.col));
  const selected = t && x ? filters[t.id]?.[x.key]?.values || [] : [];
  const pie = cfg.type === 'pie' || cfg.type === 'donut';
  const built = useMemo(() => {
    if (!t || !x || !measures.length) return null;
    const idx = rowIdx(sel, t, config.dedupe?.[t.id]); const topN = cfg.topN || 15;
    const useSplit = split && !pie && measures.length === 1;
    const g = groupAgg(t, idx, useSplit ? [x.key, split.key] : [x.key], measures);
    const order = []; const seen = new Set(); idx.forEach((i) => { const k = x.keys[i] || '(blank)'; if (!seen.has(k)) { seen.add(k); order.push(k); } });
    const totals = new Map(); g.forEach((r) => totals.set(r.parts[0], (totals.get(r.parts[0]) || 0) + (r.vals[0] ?? 0)));
    let cats = [...totals.keys()];
    if (cfg.sort === 'asc') cats.sort((a, b) => totals.get(a) - totals.get(b));
    else if (cfg.sort === 'natural') cats = order.filter((k) => totals.has(k));
    else cats.sort((a, b) => totals.get(b) - totals.get(a));
    if (cfg.sort === 'natural' && x.role === 'date') cats.sort();
    cats = cats.slice(0, topN);
    const series = [];
    if (useSplit) {
      const names = [...new Set(g.map((r) => r.parts[1]))].slice(0, 8);
      names.forEach((n) => { const m = new Map(g.filter((r) => r.parts[1] === n).map((r) => [r.parts[0], r.vals[0]])); series.push({ name: n, data: cats.map((c) => m.get(c) ?? null) }); });
    } else {
      const m = new Map(g.map((r) => [r.parts[0], r.vals]));
      measures.forEach((ms, j) => series.push({ name: ms.label || (ms.col === '*' ? 'Rows' : `${t.cols.find((c) => c.key === ms.col).label} (${ms.agg})`), data: cats.map((c) => m.get(c)?.[j] ?? null) }));
    }
    return { cats, series };
  }, [sel, t, x, split, JSON.stringify(measures), cfg.type, cfg.sort, cfg.topN, config.dedupe]); // eslint-disable-line
  const option = useMemo(() => {
    if (!built) return null;
    const op = (n) => (!selected.length || selected.includes(n) ? 1 : 0.28);
    const lbl = cfg.labels ? { show: true, fontSize: 10, formatter: (p) => fmtNum(p.value, 0) } : undefined;
    if (pie) return { tooltip: { trigger: 'item', valueFormatter: (v) => fmtNum(v) }, legend: { type: 'scroll', orient: 'vertical', right: 0, top: 'middle', textStyle: { fontSize: 11 } }, series: [{ type: 'pie', radius: cfg.type === 'donut' ? ['45%', '75%'] : ['0%', '75%'], center: ['35%', '50%'], label: cfg.labels ? { show: true, fontSize: 10 } : { show: false }, data: built.cats.map((c, i) => ({ name: c, value: built.series[0].data[i], itemStyle: { opacity: op(c) } })) }] };
    const h = cfg.type === 'hbar';
    const cat = { type: 'category', data: built.cats, inverse: h, axisLabel: { fontSize: 10, interval: 0, rotate: !h && built.cats.length > 6 ? 35 : 0, width: 90, overflow: 'truncate' } };
    const val = { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0), fontSize: 10 } };
    return { grid: { left: 6, right: 14, top: built.series.length > 1 ? 30 : 12, bottom: 6, containLabel: true }, legend: built.series.length > 1 ? { top: 0, type: 'scroll', textStyle: { fontSize: 11 } } : undefined, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => fmtNum(v) }, xAxis: h ? val : cat, yAxis: h ? cat : val,
      series: built.series.map((s) => ({ name: s.name, type: cfg.type === 'line' || cfg.type === 'area' ? 'line' : 'bar', stack: cfg.type === 'stacked' ? 's' : undefined, areaStyle: cfg.type === 'area' ? { opacity: 0.18 } : undefined, smooth: true, barMaxWidth: 26, label: lbl, data: s.data.map((v, i) => (built.series.length > 1 || cfg.type === 'line' || cfg.type === 'area' ? v : { value: v, itemStyle: { opacity: op(built.cats[i]) } })) })) };
  }, [built, selected, cfg.type, cfg.labels, pie]);
  const onEvents = useMemo(() => ({ click: (p) => t && x && toggle(t.id, x.key, p.name ?? p.value, !!(p.event?.event?.shiftKey || p.event?.event?.ctrlKey || p.event?.event?.metaKey)) }), [t, x, toggle]);
  const auto = t && x ? `${measures.map((m) => m.label || (m.col === '*' ? 'Rows' : t.cols.find((c) => c.key === m.col)?.label)).join(', ')} by ${x.label}` : 'Chart';
  if (!t || !x) return <Panel title="Chart" w={w}><div className="no-data">Choose a table and a category column in the widget settings.</div></Panel>;
  return (
    <Panel title={auto} w={w} tableId={t.id} className="chart-panel" right={selected.length ? <button className="chip-x" onClick={() => useDashboardStore.getState().clearFilter(t.id, x.key)}>clear</button> : <span className="hint">click to filter</span>}>
      {!measures.length ? <div className="no-data">Add at least one measure.</div> : built?.cats.length ? <Chart option={option} onEvents={onEvents} /> : <div className="no-data">No data for the current filters</div>}
    </Panel>
  );
}
