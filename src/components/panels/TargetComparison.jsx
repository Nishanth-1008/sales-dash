import React, { useMemo } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import { useDatasetStore, useSelection, useMetrics } from '../../state/datasetStore';
import { fmtMetric } from './shared';
import { fmtNum } from '../../engine/util';

export default function TargetComparison({ w }) {
  const config = useDatasetStore((s) => s.config);
  const M = useMetrics(useSelection());
  const bars = ['target', 'actual', 'ly', 'l3m'].filter((id) => M[id]?.value != null).map((id) => ({ id, label: config.measures[id].label, value: M[id].value }));
  const ach = M.ach;
  const gauge = useMemo(() => ach?.value == null ? null : ({ series: [{ type: 'gauge', startAngle: 210, endAngle: -30, min: 0, max: 100, radius: '92%', progress: { show: true, width: 12, itemStyle: { color: config.theme?.primary } }, axisLine: { lineStyle: { width: 12, color: [[1, config.theme?.bg]] } }, pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, detail: { valueAnimation: false, fontSize: 24, fontWeight: 700, offsetCenter: [0, '5%'], formatter: () => fmtNum(ach.value, 1) + '%', color: config.theme?.primary }, data: [{ value: Math.min(100, Math.max(0, ach.value)) }] }] }), [ach?.value, config.theme]);
  const option = useMemo(() => ({ grid: { left: 8, right: 8, top: 24, bottom: 26, containLabel: true }, tooltip: { trigger: 'axis', valueFormatter: (v) => fmtNum(v) }, xAxis: { type: 'category', data: bars.map((b) => b.label), axisLabel: { fontSize: 11, interval: 0 } }, yAxis: { type: 'value', axisLabel: { formatter: (v) => fmtNum(v, 0) } }, series: [{ type: 'bar', barMaxWidth: 36, data: bars.map((b, i) => ({ value: b.value, itemStyle: { color: b.id === 'target' ? config.theme?.accent : b.id === 'actual' ? config.theme?.primary : config.theme?.secondary } })), label: { show: true, position: 'top', fontSize: 11, formatter: (p) => fmtNum(p.value, 0) } }] }), [JSON.stringify(bars), config.theme]); // eslint-disable-line
  return (
    <Panel title="Target vs Achievement" w={w} className="chart-panel">
      {!bars.length ? <div className="no-data">Map a target and actual column in Settings to compare.</div> : (
        <div className="target-content">
          <div className="target-donut">{gauge ? <div style={{ width: 150, height: 130 }}><Chart option={gauge} /></div> : <div className="no-data" title={ach?.error}>Achievement N/A</div>}<div className="target-label">{ach?.def?.label}<br /><b>{fmtMetric(ach, config)}</b></div></div>
          <div style={{ flex: 1, height: 200, minWidth: 0 }}><Chart option={option} /></div>
        </div>)}
    </Panel>
  );
}
