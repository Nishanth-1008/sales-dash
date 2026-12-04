import { fmtNum, fmtPct } from '../../engine/util';
import { tableById } from '../../engine/query';
import { useDashboardStore } from '../../store/dashboardStore';

export function fmtMetric(m, config) {
  if (!m || m.error || m.value == null) return 'N/A';
  if (m.def?.format === 'percent') return fmtPct(m.value);
  return fmtNum(m.value) + (config.unit ? ` ${config.unit}` : '');
}
export const fmtVal = (v, config) => (v == null ? '–' : fmtNum(v) + (config.unit ? ` ${config.unit}` : ''));
export const colKeyFor = (config, id) => config.measures?.[id]?.col;
export function primary(ds, config) { return tableById(ds, config.primaryTable); }
export function measureCols(config, t) {
  const ids = ['actual', 'target', 'ly', 'l3m'];
  const map = {}; ids.forEach((id) => { const m = config.measures?.[id]; if (m && m.table === t.id && t.cols.some((c) => c.key === m.col)) map[id] = m.col; });
  return map;
}

/** Persisted per-widget option: [value, setValue]. */
export function useWCfg(w, key, def) {
  const upd = useDashboardStore((s) => s.updateWidgetCfg);
  const v = w?.cfg?.[key];
  return [v === undefined ? def : v, (x) => w && upd(w.id, { [key]: x })];
}
/** Conditional-format colour for a value, from the user's rules (none by default). */
export function ruleStyle(config, id, value) {
  if (value == null) return undefined;
  const r = (config.rules || []).find((x) => x.metric === id && (x.op === '>=' ? value >= x.value : x.op === '>' ? value > x.value : x.op === '<' ? value < x.value : x.op === '<=' ? value <= x.value : value >= x.value && value <= (x.value2 ?? x.value)));
  return r ? { color: r.color, fontWeight: 700 } : undefined;
}
