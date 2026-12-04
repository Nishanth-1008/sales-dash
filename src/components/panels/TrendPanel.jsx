import React, { useMemo, useState } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import MultiSelect from '../common/MultiSelect';
import { useDashboardStore, useSelection } from '../../store/dashboardStore';
import { findTrendTable } from '../../engine/autochart';
import { useWCfg } from './shared';
import { rowIdx } from '../../engine/query';
import { fmtNum } from '../../engine/util';

export default function TrendPanel({ w }) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), setIn = useDashboardStore((s) => s.setIn);
  const [tbl, setTbl] = useWCfg(w, 'table', ''); const [mk, setMk] = useWCfg(w, 'measure', '');
  const info = useMemo(() => findTrendTable(ds, tbl, mk), [ds, tbl, mk]);
  const [win, setWin] = useWCfg(w, 'win', '13'); const [split, setSplit] = useWCfg(w, 'split', ''); const [mode, setMode] = useWCfg(w, 'mode', 'sequence'); const [style] = useWCfg(w, 'style', 'line');
  void setTbl; void setMk;
  const t = info?.table;
  const sel = useSelection(info ? info.timeCols.map((c) => ({ table: t.id, col: c.key })) : undefined);
  const canYoY = info && info.timeCols.length >= 2;
  const built = useMemo(() => {
    if (!info) return null;
    const { monthCol, timeCols, measure } = info; const yoy = mode === 'yoy' && canYoY;
    const idx = rowIdx(sel, t, config.dedupe?.[t.id]);
    const splitCol = split ? t.cols.find((c) => c.key === split) : null;
    const catOf = (i, cols) => cols.map((c) => c.keys[i]).join(' ');
    const order = []; const seen = new Set(); const xCols = yoy ? [monthCol] : timeCols;
    for (let i = 0; i < t.rowCount; i++) { const k = catOf(i, xCols); if (!seen.has(k)) { seen.add(k); order.push({ k, vals: Object.fromEntries(xCols.map((c) => [c.key, c.keys[i]])) }); } }
    const serCols = yoy ? [timeCols[0], ...(splitCol ? [splitCol] : [])] : splitCol ? [splitCol] : [];
    const sums = new Map();
    for (const i of idx) { const sk = serCols.map((c) => c.keys[i]).join(' · ') || measure.label; const ck = catOf(i, xCols); const m = sums.get(sk) || sums.set(sk, new Map()).get(sk); const v = t.rows[i][measure.key]; if (typeof v === 'number') m.set(ck, (m.get(ck) || 0) + v); }
    let cats = order; if (!yoy && win === '13') cats = order.slice(-13);
    return { cats, series: [...sums.entries()].map(([name, m]) => ({ name, data: cats.map((c) => (m.has(c.k) ? m.get(c.k) : null)) })), yoy };
  }, [info, sel, mode, split, win, t, config.dedupe, canYoY]);
  const option = useMemo(() => built && ({ grid: { left: 6, right: 14, top: 30, bottom: 6, containLabel: true }, legend: built.series.length > 1 ? { top: 0, type: 'scroll', textStyle: { fontSize: 11 } } : undefined, tooltip: { trigger: 'axis', valueFormatter: (v) => fmtNum(v) }, xAxis: { type: 'category', data: built.cats.map((c) => c.k), axisLabel: { fontSize: 10, rotate: built.cats.length > 8 ? 40 : 0 } }, yAxis: { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0), fontSize: 10 } }, series: built.series.map((s) => ({ ...s, type: style === 'bar' ? 'bar' : 'line', smooth: true, symbolSize: 7, connectNulls: true, areaStyle: style === 'area' || (style === 'line' && built.series.length === 1) ? { opacity: 0.12 } : undefined })) }), [built, style]);
  const onEvents = useMemo(() => ({ click: (p) => { const cat = built?.cats.find((c) => c.k === p.name); if (!cat) return; Object.entries(cat.vals).forEach(([col, v]) => setIn(t.id, col, [v])); if (built.yoy && p.seriesName && info.timeCols[0]) { const first = built.series.length ? p.seriesName.split(' · ')[0] : null; if (first) setIn(t.id, info.timeCols[0].key, [first]); } } }), [built, setIn, t, info]);
  if (!info) return <Panel title="Trend" w={w}><div className="no-data">No table with a month column and a numeric measure was found.</div></Panel>;
  const right = (<div className="inline-ms">
    {canYoY && <MultiSelect single minimal label="View" options={[{ value: 'sequence', label: 'Timeline' }, { value: 'yoy', label: `By ${info.monthCol.label}, per ${info.timeCols[0].label}` }]} selected={[mode]} onChange={(v) => v[0] && setMode(v[0])} />}
    {info.splitCols.length > 0 && <MultiSelect single minimal label="Split" options={[{ value: '', label: '(none)' }, ...info.splitCols.map((c) => ({ value: c.key, label: c.label }))]} selected={[split]} onChange={(v) => setSplit(v[0] || '')} />}
    {mode === 'sequence' && <MultiSelect single minimal label="Window" options={[{ value: '13', label: 'Last 13' }, { value: 'all', label: 'All' }]} selected={[win]} onChange={(v) => v[0] && setWin(v[0])} />}
  </div>);
  return (
    <Panel title={`${info.measure.label} Trend`} w={w} tableId={t.id} className="chart-panel" right={right}>
      {built?.series.length ? <Chart option={option} onEvents={onEvents} /> : <div className="no-data">No data for the current filters</div>}
    </Panel>
  );
}
