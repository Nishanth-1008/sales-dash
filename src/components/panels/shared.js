import { fmtNum, fmtPct } from '../../engine/util';
import { tableById } from '../../engine/query';
import { normalizeOp, evaluateRule } from '../../engine/calc';
import { useDatasetStore } from '../../state/datasetStore';

export function fmtMetric(m, config) {
  if (!m || m.error || m.value == null) return 'N/A';
  if (m.def?.format === 'percent') return fmtPct(m.value);
  return fmtNum(m.value) + (config.unit ? ` ${config.unit}` : '');
}
export const fmtVal = (v, config) => (v == null ? '–' : fmtNum(v) + (config.unit ? ` ${config.unit}` : ''));
export const colKeyFor = (config, id) => config.measures?.[id]?.col;
export function primary(ds, config) { return tableById(ds, config.primaryTable); }
export function measureCols(config, t) {
  const ids = Object.keys(config.measures || {});
  const map = {}; ids.forEach((id) => { const m = config.measures?.[id]; if (m && m.table === t.id && t.cols.some((c) => c.key === m.col)) map[id] = m.col; });
  return map;
}

/** Persisted per-widget option: [value, setValue]. */
export function useWCfg(w, key, def) {
  const upd = useDatasetStore((s) => s.updateWidgetCfg);
  const v = w?.cfg?.[key];
  return [v === undefined ? def : v, (x) => w && upd(w.id, { [key]: x })];
}
/** Conditional-format style for a value, from the user's rules (none by default).
 * First matching rule per target wins. Supports legacy flat rules {op, value, color}
 * and spec 4.6 rules {op, value, value2, then: {color, fill, bold, icon, dataBar}}.
 * Legacy comparison symbols (>=, >, <, <=, ==) are normalized to canonical ops. */
export function ruleStyle(config, id, value) {
  if (value == null) return undefined;
  const rule = (config.rules || []).find((x) => x.metric === id && evaluateRule(x, value));
  if (!rule) return undefined;
  const then = rule.then || {}; const style = {};
  const color = then.color != null ? then.color : rule.color;
  if (color) { style.color = color; style.fontWeight = 700; }
  if (then.fill) style.backgroundColor = then.fill;
  if (then.bold === true) style.fontWeight = 700;
  if (then.bold === false) style.fontWeight = 400;
  if (then.icon) style['--rule-icon'] = then.icon;
  if (then.dataBar) style['--rule-data-bar'] = '1';
  return style;
}
