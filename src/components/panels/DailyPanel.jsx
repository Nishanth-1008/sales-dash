import React, { useMemo } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import MultiSelect from '../common/MultiSelect';
import { useDashboardStore, useSelection, useMetrics } from '../../store/dashboardStore';
import { findDailyTable } from '../../engine/autochart';
import { rowIdx } from '../../engine/query';
import { fmtNum } from '../../engine/util';
import { useWCfg } from './shared';

const isActual = (l) => /^(cy|current|actual)/i.test(l);
export default function DailyPanel({ w }) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), toggle = useDashboardStore((s) => s.toggleValue), filters = useDashboardStore((s) => s.filters);
  const [tbl] = useWCfg(w, 'table', ''); const [split, setSplit] = useWCfg(w, 'split', ''); const [chosen, setChosen] = useWCfg(w, 'series', null); const [showRR] = useWCfg(w, 'showRR', true);
  const info = useMemo(() => findDailyTable(ds, tbl), [ds, tbl]);
  const t = info?.table;
  const sel = useSelection(info ? { table: t.id, col: info.dayCol.key } : undefined);
  const M = useMetrics(useSelection());
  const selected = info ? filters[t.id]?.[info.dayCol.key]?.values || [] : [];
  const series = info ? (chosen?.length ? info.measures.filter((m) => chosen.includes(m.key)) : info.measures.slice(0, 3)) : [];
  const built = useMemo(() => {
    if (!info || !series.length) return null;
    const { dayCol } = info; const sc = split ? t.cols.find((c) => c.key === split) : null;
    const days = [...new Set(dayCol.keys.filter((k) => k !== ''))].sort((a, b) => a - b);
    const out = [];
    const use = sc ? [series[0]] : series;
    for (const meas of use) {
      const m = new Map();
      for (const i of rowIdx(sel, t, config.dedupe?.[t.id])) { const sk = sc ? sc.keys[i] : meas.label; const d = dayCol.keys[i]; const v = t.rows[i][meas.key]; if (typeof v !== 'number' || d === '') continue; const mm = m.get(sk) || m.set(sk, new Map()).get(sk); mm.set(d, (mm.get(d) || 0) + v); }
      m.forEach((mm, name) => out.push({ name, label: meas.label, data: days.map((d) => mm.get(d) ?? null) }));
    }
    return { days, series: out, stacked: !!sc };
  }, [info, sel, split, t, config.dedupe, series.map((s) => s.key).join()]); // eslint-disable-line
  const rr = M.rr?.value;
  const barIdx = built ? Math.max(0, built.series.findIndex((s) => isActual(s.label))) : 0;
  const option = useMemo(() => built && ({ grid: { left: 6, right: 14, top: 28, bottom: 6, containLabel: true }, legend: built.series.length > 1 ? { top: 0, type: 'scroll', textStyle: { fontSize: 11 } } : undefined, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => fmtNum(v) }, xAxis: { type: 'category', data: built.days, axisLabel: { fontSize: 10 } }, yAxis: { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0), fontSize: 10 } },
    series: built.series.map((s, k) => { const bar = built.stacked || built.series.length === 1 || k === barIdx; return { name: s.name, type: bar ? 'bar' : 'line', stack: built.stacked ? 'd' : undefined, barMaxWidth: 16, smooth: true, symbolSize: 5, data: bar ? s.data.map((v, j) => ({ value: v, itemStyle: { opacity: !selected.length || selected.includes(built.days[j]) ? 1 : 0.3 } })) : s.data, ...(k === barIdx && showRR && rr != null ? { markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dotted', color: '#7e8e84', width: 2 }, label: { formatter: `RR ${fmtNum(rr, 0)}`, fontSize: 10 }, data: [{ yAxis: rr }] } } : {}) }; }) }), [built, selected, rr, barIdx, showRR]);
  const onEvents = useMemo(() => ({ click: (p) => info && toggle(t.id, info.dayCol.key, p.name, !!(p.event?.event?.shiftKey || p.event?.event?.ctrlKey)) }), [info, toggle, t]);
  if (!info) return <Panel title="Daily" w={w}><div className="no-data">No table with a day column and a numeric measure was found.</div></Panel>;
  return (
    <Panel title={`Daily ${series.map((s) => s.label).join(' / ')}`} w={w} tableId={t.id} className="chart-panel" right={<div className="inline-ms">
      <MultiSelect minimal label="Series" options={info.measures.map((m) => ({ value: m.key, label: m.label }))} selected={series.map((s) => s.key)} onChange={(v) => setChosen(v)} />
      {info.splitCols.length > 0 && <MultiSelect single minimal label="Stack" options={[{ value: '', label: '(none)' }, ...info.splitCols.map((c) => ({ value: c.key, label: c.label }))]} selected={[split]} onChange={(v) => setSplit(v[0] || '')} />}</div>}>
      {built?.series.length ? <Chart option={option} onEvents={onEvents} /> : <div className="no-data">No data for the current filters</div>}
    </Panel>
  );
}
