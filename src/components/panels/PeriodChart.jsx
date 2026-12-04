import React, { useMemo } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import MultiSelect from '../common/MultiSelect';
import { useDatasetStore, useSelection } from '../../state/datasetStore';
import { rowIdx, sumCol, tableById } from '../../engine/query';
import { monthIdx, fmtNum } from '../../engine/util';
import { evaluateRule, metricForCol } from '../../engine/calc';
import { useWCfg } from './shared';

export function defaultCompareCols(t, config) {
  const meas = t.cols.filter((c) => c.role === 'measure' && !c.ratio);
  const pref = meas.filter((c) => /mtd|ytd|l3m|\bly\b|month|'\d\d|target/i.test(c.label) || monthIdx(c.label.split(/[\s']/)[0]) >= 0);
  const mapped = Object.values(config.measures || {}).filter((m) => m.table === t.id).map((m) => m.col);
  const set = new Set([...(pref.length ? pref : meas.slice(0, 8)).map((c) => c.key), ...mapped]);
  return meas.filter((c) => set.has(c.key)).slice(0, 12).map((c) => c.key);
}
export default function PeriodChart({ w }) {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config);
  const t = tableById(ds, config.primaryTable); const sel = useSelection();
  const [saved, setSaved] = useWCfg(w, 'cols', null);
  const chosen = (saved || defaultCompareCols(t, config)).filter((k) => t.cols.some((c) => c.key === k));
  const data = useMemo(() => chosen.map((k) => ({ k, v: sumCol(t, rowIdx(sel, t, config.dedupe?.[t.id]), k) })), [sel, t, chosen.join(), config.dedupe]); // eslint-disable-line
  const option = useMemo(() => ({ grid: { left: 6, right: 10, top: 24, bottom: 6, containLabel: true }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => fmtNum(v) }, xAxis: { type: 'category', data: data.map((d) => d.k), axisLabel: { fontSize: 10, interval: 0, rotate: 35 } }, yAxis: { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0), fontSize: 10 } }, series: [{ type: 'bar', barMaxWidth: 26, data: data.map((d) => {
          const metricId = metricForCol(config, d.k);
          const rule = metricId ? config.rules?.find((r) => r.metric === metricId && evaluateRule(r, d.v)) : undefined;
          const color = rule ? (rule.then?.color ?? rule.color) : (d.k === config.measures?.actual?.col ? config.theme?.primary : d.k === config.measures?.target?.col ? config.theme?.accent : config.theme?.secondary);
          return { value: d.v, itemStyle: { color } };
        }) }] }), [data, config.measures, config.theme]);
  const opts = t.cols.filter((c) => c.role === 'measure' && !c.ratio).map((c) => ({ value: c.key, label: c.label }));
  if (!opts.length) return null;
  return (
    <Panel title="Period Comparison" w={w} tableId={t.id} className="chart-panel" right={<div className="inline-ms"><MultiSelect label="Columns" options={opts} selected={chosen} onChange={(v) => setSaved(v)} /></div>}>
      {data.length ? <Chart option={option} /> : <div className="no-data">Choose columns to compare</div>}
    </Panel>
  );
}
