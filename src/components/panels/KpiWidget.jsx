import React, { useEffect, useRef, useState } from 'react';
import { Target, TrendingUp, TrendingDown, Database, Award } from 'lucide-react';
import Chart from '../common/Chart';
import { useDatasetStore, useSelection, useMetrics } from '../../state/datasetStore';
import { aggCol, rowIdx, tableById } from '../../engine/query';
import { fmtMetric, fmtVal, ruleStyle } from './shared';
import { fmtNum } from '../../engine/util';

function Gauge({ value, color, trackColor }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  const option = { series: [{ type: 'pie', radius: ['68%', '95%'], silent: true, label: { show: false }, data: [{ value: v, itemStyle: { color: color || '#174c33' } }, { value: 100 - v, itemStyle: { color: trackColor || '#e5e8e6' } }] }] };
  return <div style={{ width: 56, height: 56 }}><Chart option={option} /></div>;
}
function useCountUp(target, ms = 700) {
  const [val, setVal] = useState(target);
  const prevRef = useRef(target);
  useEffect(() => {
    if (typeof target !== 'number' || !Number.isFinite(target)) { setVal(target); return; }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setVal(target); prevRef.current = target; return; }
    const from = typeof prevRef.current === 'number' && Number.isFinite(prevRef.current) ? prevRef.current : 0;
    prevRef.current = target;
    if (from === target) { setVal(target); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(from + (target - from) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return val;
}

const KPI_ICON = {
  target: ['purple', Target],
  actual: ['teal', TrendingUp],
  ly: ['coral', TrendingDown],
  l3m: ['sky', Database],
  ach: ['amber', Award],
  pacing: ['amber', Award],
};
const KpiHead = ({ preset, text }) => {
  const [cls, Icon] = KPI_ICON[preset] || ['sky', Database];
  return <div className="kpi-head"><span className={`kpi-badge ${cls}`}><Icon size={15} /></span><h2>{text}</h2></div>;
};
const Na = ({ m, text }) => <span className="metric-sub na" title={m?.error}>{text || (m?.error ? m.error.slice(0, 44) : 'N/A')}</span>;
const Flag = ({ m }) => (m?.def && m.def.confirmed === false ? <sup className="unconf" title={m.def.note}>unconfirmed</sup> : null);

export default function KpiWidget({ w }) {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config);
  const sel = useSelection(); const M = useMetrics(sel);
  const cfg = w.cfg || {}; const kind = cfg.kind || 'preset'; const L = (id) => config.measures?.[id]?.label;
  const title = (d) => w.title || d;
  const animActual = useCountUp(M.actual?.value);
  const animLy = useCountUp(M.ly?.value);
  const animL3m = useCountUp(M.l3m?.value);
  let body;
  if (kind === 'column') {
    const t = tableById(ds, cfg.table); const col = t?.cols.find((c) => c.key === cfg.col);
    const v = t && col ? aggCol(t, rowIdx(sel, t, config.dedupe?.[t.id]), cfg.col, cfg.agg || 'sum') : null;
    body = <><KpiHead preset="l3m" text={title(`${col?.label || cfg.col} (${cfg.agg || 'sum'})`)} /><strong className="forest">{v == null ? 'N/A' : ['count', 'distinct'].includes(cfg.agg) ? fmtNum(v, 0) : fmtVal(v, config)}</strong><span className="metric-sub">{t?.name} · current filters</span></>;
  } else if (kind === 'metric') {
    const m = M[cfg.id];
    body = <><KpiHead preset={cfg.id} text={<>{title(m?.def?.label || cfg.id)}<Flag m={m} /></>} /><strong style={ruleStyle(config, cfg.id, m?.value)}>{fmtMetric(m, config)}</strong>{m?.error ? <Na m={m} /> : <span className="metric-sub" title={m?.def?.formula}>{m?.def?.formula || 'measure'}</span>}</>;
  } else {
    const p = cfg.preset || 'actual'; const gr = M.growth;
    if (p === 'actual') body = <><KpiHead preset="actual" text={title(L('actual') || 'Actual')} />{M.actual?.value != null ? <strong className="forest">{fmtVal(animActual, config)}</strong> : <strong>N/A</strong>}{M.target?.value != null ? <span className="metric-sub">{L('target')}: {fmtVal(M.target.value, config)}</span> : <Na m={M.target || { error: 'Target column not mapped' }} />}</>;
    else if (p === 'ach') { const a = M.ach; body = <><KpiHead preset="ach" text={<>{title(a?.def?.label || 'Achievement %')}<Flag m={a} /></>} /><div className="metric-flex"><strong style={ruleStyle(config, 'ach', a?.value)}>{fmtMetric(a, config)}</strong>{a?.value != null && <Gauge value={a.value} color={config.theme?.primary} trackColor={config.theme?.bg || '#e5e8e6'} />}</div>{a?.value != null ? <span className="metric-sub">Gap: {fmtNum(Math.max(0, 100 - a.value), 1)}%</span> : <Na m={a} />}</>; }
    else if (p === 'ly') body = <><KpiHead preset="ly" text={title(L('ly') || 'LY')} />{M.ly?.value != null ? <strong className={gr?.value != null && gr.value < 0 ? 'red-text' : 'forest'}>{fmtVal(animLy, config)}</strong> : <strong>N/A</strong>}{gr?.value != null ? <span className="metric-sub" style={ruleStyle(config, 'growth', gr.value)}>{fmtMetric(gr, config)} {gr.def.label}</span> : <Na m={config.measures?.ly ? gr : { error: 'LY column not mapped' }} />}</>;
    else if (p === 'l3m') body = <><KpiHead preset="l3m" text={title(L('l3m') || 'L3M')} />{M.l3m?.value != null ? <strong>{fmtVal(animL3m, config)}</strong> : <strong>N/A</strong>}<span className="metric-sub">{config.measures?.l3m ? 'Mapped column total' : 'L3M column not mapped'}</span></>;
    else body = <><KpiHead preset="pacing" text={title('Pacing & Run Rate')} />{['timelaps', 'cr', 'rr'].map((id) => M[id] && <div className="pace-row" key={id} title={M[id].error || M[id].def?.formula}><span>{M[id].def?.label}:<Flag m={M[id]} /></span><b>{fmtMetric(M[id], config)}</b></div>)}</>;
  }
  const k = { '--kpi-fs': cfg.valueSize ? `${cfg.valueSize}px` : undefined, textAlign: cfg.align || undefined, alignItems: cfg.align === 'left' ? 'flex-start' : cfg.align === 'right' ? 'flex-end' : undefined };
  return <div className={`metric panel kpi-w ${kind === 'preset' && cfg.preset === 'pacing' ? 'pacing' : ''} ${cfg.hideSub ? 'hide-sub' : ''}`} style={k}>{body}{cfg.note && <span className="metric-note">{cfg.note}</span>}</div>;
}
