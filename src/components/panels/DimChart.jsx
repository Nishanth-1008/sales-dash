import React, { useMemo } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import { useDatasetStore, useSelection } from '../../state/datasetStore';
import { groupSum, rowIdx, tableById } from '../../engine/query';
import { measureCols } from './shared';
import { fmtNum } from '../../engine/util';
import { evaluateRule, metricForCol, aliasValue } from '../../engine/calc';

export default function DimChart({ w }) {
  const cfg = w.cfg;
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config), filters = useDatasetStore((s) => s.filters), toggle = useDatasetStore((s) => s.toggleValue);
  const t = tableById(ds, cfg.table);
  const sel = useSelection({ table: cfg.table, col: cfg.dim }); // keep sibling bars visible after a click (Power BI-style highlight)
  const mc = t ? measureCols(config, t) : {};
  const mKey = (cfg.measure && t?.cols.some((c) => c.key === cfg.measure) ? cfg.measure : null) || mc.actual || t?.cols.find((c) => c.role === 'measure' && !c.ratio)?.key;
  const tKey = mc.actual && cfg.measure == null && cfg.target !== false ? mc.target : undefined;
  const selected = filters[cfg.table]?.[cfg.dim]?.values || [];
  const drillDown = useDatasetStore((s) => s.drillDown);
  const drillUp = useDatasetStore((s) => s.drillUp);
  const drilled = useDatasetStore((s) => s.drilled);
  const getDrillDownOptions = useDatasetStore((s) => s.getDrillDownOptions);
  const drillOpts = getDrillDownOptions(cfg.table, cfg.dim);
  const isDrilled = drilled && drilled.table === cfg.table && drilled.col === cfg.dim;
  const data = useMemo(() => {
    if (!t || !mKey) return [];
    const g = groupSum(t, rowIdx(sel, t, config.dedupe?.[t.id]), [cfg.dim], tKey ? [mKey, tKey] : [mKey]);
    return g.filter((x) => x.vals[0] != null).sort((a, b) => b.vals[0] - a.vals[0]).slice(0, 15);
  }, [sel, t, mKey, tKey, cfg.dim, config.dedupe]);
  const label = t?.cols.find((c) => c.key === mKey)?.label || mKey;
  const option = useMemo(() => {
    const op = (n) => (!selected.length || selected.includes(n) ? 1 : 0.28);
    const primary = config.theme?.primary || '#174c33'; const accent = config.theme?.accent || '#c99a21';
    const mMetricId = mKey ? metricForCol(config, mKey) : undefined;
    const barColor = (d) => { const r = mMetricId ? config.rules?.find((x) => x.metric === mMetricId && evaluateRule(x, d.vals[0])) : undefined; return r ? (r.then?.color ?? r.color) : primary; };
    if (cfg.type === 'hbar') return { grid: { left: 6, right: 14, top: 8, bottom: 6, containLabel: true }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => fmtNum(v) }, yAxis: { type: 'category', inverse: true, data: data.map((d) => aliasValue(config, cfg.table, cfg.dim, d.parts[0])), axisLabel: { fontSize: 10, width: 90, overflow: 'truncate' } }, xAxis: { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0), fontSize: 10 } }, series: [{ name: label, type: 'bar', barMaxWidth: 18, data: data.map((d) => ({ value: d.vals[0], itemStyle: { color: barColor(d), opacity: op(d.parts[0]) } })) }] };
    if (cfg.type === 'donut') return { tooltip: { trigger: 'item', valueFormatter: (v) => fmtNum(v) }, legend: { type: 'scroll', orient: 'horizontal', bottom: 0, left: 'center', textStyle: { fontSize: 11 } }, series: [{ type: 'pie', radius: ['42%', '70%'], center: ['50%', '43%'], label: { show: false }, data: data.map((d) => ({ name: aliasValue(config, cfg.table, cfg.dim, d.parts[0]), value: d.vals[0], itemStyle: { opacity: op(d.parts[0]) } })) }] };
    return { grid: { left: 6, right: 12, top: 28, bottom: 6, containLabel: true }, legend: tKey ? { top: 0, right: 0, textStyle: { fontSize: 11 } } : undefined, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => fmtNum(v) }, xAxis: { type: 'category', data: data.map((d) => aliasValue(config, cfg.table, cfg.dim, d.parts[0])), axisLabel: { fontSize: 10, interval: 0, rotate: data.length > 6 ? 35 : 0, width: 80, overflow: 'truncate' } }, yAxis: { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0), fontSize: 10 } },
      series: [{ name: label, type: 'bar', barMaxWidth: 28, data: data.map((d) => ({ value: d.vals[0], itemStyle: { color: barColor(d), opacity: op(d.parts[0]) } })) }, ...(tKey ? [{ name: config.measures.target.label, type: 'bar', barMaxWidth: 28, data: data.map((d) => ({ value: d.vals[1], itemStyle: { color: accent, opacity: op(d.parts[0]) } })) }] : [])] };
  }, [data, selected, cfg, tKey, label, config, config.measures, config.theme, config.rules]);
  const onEvents = useMemo(() => ({ click: (p) => drillOpts.length ? drillDown(cfg.table, cfg.dim, p.name) : toggle(cfg.table, cfg.dim, p.name, !!(p.event?.event?.shiftKey || p.event?.event?.ctrlKey || p.event?.event?.metaKey)) }), [toggle, drillDown, cfg.table, cfg.dim, drillOpts]);
  if (!t) return null;
  const dimLabel = t.cols.find((c) => c.key === cfg.dim)?.label || cfg.dim;
  return (
    <Panel title={`${label || 'Value'} by ${dimLabel}`} w={w} tableId={t.id} className="chart-panel" right={isDrilled ? <button className="chip-x" onClick={drillUp}>drill up</button> : selected.length ? <button className="chip-x" onClick={() => useDatasetStore.getState().clearFilter(cfg.table, cfg.dim)}>clear</button> : <span className="hint">click to filter</span>}>
      {data.length ? <Chart option={option} onEvents={onEvents} /> : <div className="no-data">No data for the current filters</div>}
    </Panel>
  );
}
