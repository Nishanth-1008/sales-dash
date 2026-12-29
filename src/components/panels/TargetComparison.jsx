import React, { useMemo } from 'react';
import Chart from '../common/Chart';
import Panel from '../common/Panel';
import { useDatasetStore, useSelection, useMetrics } from '../../state/datasetStore';
import { useSessionStore } from '../../state/sessionStore';
import { fmtMetric } from './shared';
import { fmtNum } from '../../engine/util';

export default function TargetComparison({ w }) {
  const config = useDatasetStore((s) => s.config);
  const dark = useSessionStore((s) => s.dark);
  const M = useMetrics(useSelection());
  const bars = ['target', 'actual', 'ly', 'l3m'].filter((id) => M[id]?.value != null).map((id) => ({ id, label: config.measures[id].label, value: M[id].value }));
  const ach = M.ach;
  const gauge = useMemo(() => ach?.value == null ? null : ({ series: [{ type: 'gauge', startAngle: 210, endAngle: -30, min: 0, max: 100, radius: '92%', progress: { show: true, width: 10, roundCap: true, itemStyle: { color: config.theme?.primary } }, axisLine: { roundCap: true, lineStyle: { width: 10, color: [[1, dark ? 'rgba(148, 163, 184, 0.2)' : (config.theme?.bg || '#e2e8f0')]] } }, pointer: { show: true, length: '55%', width: 4, itemStyle: { color: dark ? '#f8fafc' : '#0f172a' } }, anchor: { show: true, showAbove: true, size: 9, itemStyle: { borderWidth: 2, borderColor: config.theme?.primary, color: dark ? '#0f172a' : '#ffffff' } }, axisTick: { show: true, splitNumber: 4, length: 4, lineStyle: { color: '#94a3b8', width: 1 } }, splitLine: { show: true, length: 8, lineStyle: { color: '#64748b', width: 1.5 } }, axisLabel: { show: false }, detail: { valueAnimation: false, fontSize: 18, fontWeight: 700, offsetCenter: [0, '42%'], formatter: () => fmtNum(ach.value, 1) + '%', color: config.theme?.primary }, data: [{ value: Math.min(100, Math.max(0, ach.value)) }] }] }), [ach?.value, config.theme, dark]);
  const [isMobile, setIsMobile] = React.useState(() => typeof window !== 'undefined' && window.innerWidth <= 768);
  React.useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const barGrads = {
    target: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#7c5cff' }, { offset: 1, color: '#4f46e5' }] },
    actual: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#14b8a6' }, { offset: 1, color: '#10b981' }] },
    ly: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#fb7185' }, { offset: 1, color: '#f43f5e' }] },
    l3m: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#fbbf24' }, { offset: 1, color: '#f59e0b' }] },
  };
  const option = useMemo(() => ({ grid: { left: 4, right: 4, top: 22, bottom: 4, containLabel: true }, tooltip: { trigger: 'axis', confine: true, valueFormatter: (v) => fmtNum(v) }, xAxis: { type: 'category', data: bars.map((b) => b.label), axisLabel: { fontSize: isMobile ? 9 : 11, interval: 0, rotate: isMobile ? 28 : 0 } }, yAxis: { type: 'value', axisLabel: { fontSize: isMobile ? 10 : 11, formatter: (v) => fmtNum(v, 0) } }, series: [{ type: 'bar', barMaxWidth: isMobile ? 22 : 36, itemStyle: { borderRadius: [6, 6, 0, 0] }, data: bars.map((b) => ({ value: b.value, itemStyle: { color: barGrads[b.id] || config.theme?.secondary, borderRadius: [6, 6, 0, 0] } })), label: { show: true, position: 'top', fontSize: isMobile ? 10 : 11, fontWeight: 600, color: dark ? '#f8fafc' : '#0f172a', textBorderWidth: 0, formatter: (p) => fmtNum(p.value, 0) } }] }), [JSON.stringify(bars), config.theme, isMobile, dark]); // eslint-disable-line
  return (
    <Panel title="Target vs Achievement" w={w} className="chart-panel">
      {!bars.length ? <div className="no-data">Map a target and actual column in Settings to compare.</div> : (
        <div className="target-content">
          <div className="target-donut">{gauge ? <div className="target-gauge-box" style={{ width: 150, height: 130 }}><Chart option={gauge} /></div> : <div className="no-data" title={ach?.error}>Achievement N/A</div>}<div className="target-label">{ach?.def?.label}<br /><b>{fmtMetric(ach, config)}</b></div></div>
          <div style={{ flex: 1, height: '100%', minHeight: 175, minWidth: 0, overflow: 'hidden' }}><Chart option={option} /></div>
        </div>)}
    </Panel>
  );
}
