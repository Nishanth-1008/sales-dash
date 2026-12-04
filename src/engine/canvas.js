/** Dashboard canvas: widget registry, default layout, helpers. Pure (no imports from calc to avoid cycles). */
export const COLS = 48;
export const WIDGET_TYPES = {
  kpi: { name: 'KPI card', w: 10, h: 8, desc: 'A single number: a preset, a metric, or any column aggregate' },
  matrix: { name: 'Matrix', w: 16, h: 20, desc: 'Expandable table by one or two dimensions with metrics' },
  target: { name: 'Target vs Achievement', w: 16, h: 20, desc: 'Gauge and comparison bars' },
  dim: { name: 'Breakdown chart', w: 16, h: 18, desc: 'Actual (and target) by a category, click to filter' },
  chart: { name: 'Chart builder', w: 16, h: 18, desc: 'Any table, dimension, measures, aggregation and chart type' },
  trend: { name: 'Trend', w: 16, h: 18, desc: 'Time trend from a month column' },
  daily: { name: 'Daily', w: 16, h: 18, desc: 'Day-wise bars and lines' },
  period: { name: 'Period comparison', w: 16, h: 18, desc: 'Compare totals of several numeric columns' },
  table: { name: 'Data table', w: 24, h: 24, desc: 'Any table with search, sort and paging' },
  text: { name: 'Text / note', w: 12, h: 6, desc: 'Heading or commentary' },
};
let n = 0;
export const newId = () => `w_${Date.now().toString(36)}${(n++).toString(36)}`;

export function pack(items) {
  let x = 0, y = 0, rowH = 0;
  return items.map((it) => {
    if (x + it.w > COLS) { x = 0; y += rowH; rowH = 0; }
    const out = { ...it, pos: { x, y, w: it.w, h: it.h } }; delete out.w; delete out.h;
    x += it.w; rowH = Math.max(rowH, it.h);
    return out;
  });
}
const W = (type, cfg = {}, size = {}) => ({ id: newId(), type, title: '', cfg, w: size.w ?? WIDGET_TYPES[type].w, h: size.h ?? WIDGET_TYPES[type].h });

export function makeCanvas({ ds, pt, config, matrices = [], dimCharts = [] }) {
  const items = [];
  const hasMain = config.measures?.actual || config.measures?.target;
  if (hasMain) {
    [['actual', 10], ['ach', 10], ['ly', 10], ['l3m', 10], ['pacing', 8]].forEach(([k, w]) => {
      if ((k === 'ly' || k === 'l3m') && !config.measures[k] && k !== 'ly') return;
      items.push(W('kpi', { kind: 'preset', preset: k }, { w, h: 8 }));
    });
  } else {
    pt.cols.filter((c) => c.role === 'measure' && !c.ratio).slice(0, 5).forEach((c) => items.push(W('kpi', { kind: 'column', table: pt.id, col: c.key, agg: 'sum' }, { w: 10, h: 8 })));
  }
  matrices.forEach((m) => items.push(W('matrix', { table: pt.id, dims: m.dims })));
  if (hasMain) items.push(W('target'));
  dimCharts.forEach((d) => items.push(W('dim', { table: d.table, dim: d.dim, type: d.type })));
  items.push(W('trend'), W('period'), W('daily'));
  return { cols: COLS, rowHeight: 10, margin: 10, activePage: 'p1', locked: false, pages: [{ id: 'p1', name: 'Overview', widgets: pack(items) }] };
}
/** Table/column references a widget depends on (used to drop invalid widgets after a data change). */
export function widgetRefs(w) {
  const c = w.cfg || {}; const out = [];
  if (c.table && c.col) out.push([c.table, c.col]);
  if (c.table && c.dim) out.push([c.table, c.dim]);
  if (c.table && c.x) out.push([c.table, c.x]);
  (c.dims || []).forEach((k) => c.table && out.push([c.table, k]));
  if (c.table && c.split) out.push([c.table, c.split]);
  (c.measures || []).forEach((m) => c.table && m.col && out.push([c.table, m.col]));
  (c.cols || []).forEach((k) => c.table && out.push([c.table, k]));
  return out;
}

/* ───── minimum sizes: the smallest grid footprint at which a widget still shows all of its content ───── */
export const MIN_SIZE = {
  kpi: { w: 8, h: 6 }, matrix: { w: 12, h: 12 }, target: { w: 12, h: 16 }, dim: { w: 10, h: 12 }, chart: { w: 10, h: 12 },
  trend: { w: 10, h: 12 }, daily: { w: 10, h: 12 }, period: { w: 10, h: 12 }, table: { w: 12, h: 8 }, text: { w: 4, h: 2 },
};
export const TEXT_SIZES = { h1: 26, h2: 19, p: 14 };
const units = (px, cv) => Math.ceil((px + (cv?.margin ?? 10)) / ((cv?.rowHeight ?? 10) + (cv?.margin ?? 10)));
/** Minimum {w,h} in grid units for one widget, given its current options. */
export function minSize(w, cv) {
  const c = w.cfg || {}; const base = { ...(MIN_SIZE[w.type] || { w: 2, h: 2 }) };
  if (w.type === 'kpi' && (c.kind || 'preset') === 'preset' && c.preset === 'pacing') base.h = 4;
  if (w.type === 'text') {
    const fs = c.fontSize || TEXT_SIZES[c.size || 'p']; const lines = String(c.text || '').split('\n').length;
    base.h = Math.max(1, units(lines * fs * (c.lineHeight || 1.4) + 24, cv));
  }
  if (w.type === 'table') {
    const o = c.opts || {}; const bar = o.showSearch !== false || o.showExport || o.showColumns;
    base.h = 3 + (bar ? 1 : 0) + (o.showPager !== false ? 1 : 0) + (o.showFilterRow ? 1 : 0);
  }
  if (w.style?.hideTitle) base.h = Math.max(1, base.h - 1);
  return base;
}
export function clampWidget(w, cv) {
  const m = minSize(w, cv); const p = w.pos;
  const pos = { ...p, w: Math.min(cv?.cols ?? COLS, Math.max(m.w, p.w)), h: Math.max(m.h, p.h) };
  pos.x = Math.min(pos.x, (cv?.cols ?? COLS) - pos.w);
  return pos.w === p.w && pos.h === p.h && pos.x === p.x ? w : { ...w, pos };
}
export const clampCanvas = (cv) => ({ ...cv, pages: cv.pages.map((pg) => ({ ...pg, widgets: pg.widgets.map((w) => clampWidget(w, cv)) })) });

/** Per-widget appearance → CSS custom properties read by styles.css (.wbody). */
export function widgetStyleVars(s = {}) {
  const v = {};
  if (s.bg) v['--w-bg'] = s.bg; if (s.fg) v['--w-fg'] = s.fg;
  if (s.radius != null) v['--w-radius'] = `${s.radius}px`; if (s.pad != null) v['--w-pad'] = `${s.pad}px`;
  if (s.titleSize) v['--w-title-fs'] = `${s.titleSize}px`; if (s.titleAlign) v['--w-title-align'] = s.titleAlign;
  if (s.border === 'none') v['--w-border'] = '1px solid transparent'; else if (s.border === 'accent') v['--w-border'] = '2px solid var(--accent)';
  if (s.shadow === false) v['--w-shadow'] = 'none';
  return v;
}
