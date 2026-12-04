/** Dashboard canvas: widget registry, default layout, helpers. Pure (no imports from calc to avoid cycles). */
export const COLS = 24;
export type WidgetType = keyof typeof WIDGET_TYPES;
export interface WidgetSpec { name: string; w: number; h: number; desc: string; }
export interface Pos { x: number; y: number; w: number; h: number; }
export interface CanvasView { cols?: number; margin?: number; rowHeight?: number; }
export interface WidgetV1 { id: string; type: string; title?: string; cfg: Record<string, unknown>; pos: Pos; style?: Record<string, unknown>; }
export const WIDGET_TYPES: Record<string, WidgetSpec> = {
  kpi: { name: 'KPI card', w: 5, h: 4, desc: 'A single number: a preset, a metric, or any column aggregate' },
  matrix: { name: 'Matrix', w: 8, h: 10, desc: 'Expandable table by one or two dimensions with metrics' },
  target: { name: 'Target vs Achievement', w: 8, h: 10, desc: 'Gauge and comparison bars' },
  dim: { name: 'Breakdown chart', w: 8, h: 9, desc: 'Actual (and target) by a category, click to filter' },
  chart: { name: 'Chart builder', w: 8, h: 9, desc: 'Any table, dimension, measures, aggregation and chart type' },
  trend: { name: 'Trend', w: 8, h: 9, desc: 'Time trend from a month column' },
  daily: { name: 'Daily', w: 8, h: 9, desc: 'Day-wise bars and lines' },
  period: { name: 'Period comparison', w: 8, h: 9, desc: 'Compare totals of several numeric columns' },
  table: { name: 'Data table', w: 12, h: 12, desc: 'Any table with search, sort and paging' },
  text: { name: 'Text / note', w: 6, h: 3, desc: 'Heading or commentary' },
};
let n = 0;
export const newId = () => `w_${Date.now().toString(36)}${(n++).toString(36)}`;

export function pack(items: Array<{ w: number; h: number } & Record<string, unknown>>) {
  let x = 0, y = 0, rowH = 0;
  return items.map((it) => {
    if (x + it.w > COLS) { x = 0; y += rowH; rowH = 0; }
    const out = { ...it, pos: { x, y, w: it.w, h: it.h } }; delete (out as { w?: number; h?: number }).w; delete (out as { w?: number; h?: number }).h;
    x += it.w; rowH = Math.max(rowH, it.h);
    return out;
  });
}
const W = (type: string, cfg: Record<string, unknown> = {}, size: { w?: number; h?: number } = {}) => {
  const spec = WIDGET_TYPES[type as keyof typeof WIDGET_TYPES];
  const w = size.w ?? spec.w;
  const h = size.h ?? spec.h;
  return { id: newId(), type, title: '', cfg, w, h };
};

export function makeCanvas({ ds, pt, config, matrices = [], dimCharts = [] }: { ds: any; pt: any; config: any; matrices?: any[]; dimCharts?: any[] }) {
  const items: any[] = [];
  const hasMain = config.measures?.actual || config.measures?.target;
  if (hasMain) {
    ([['actual', 5], ['ach', 5], ['ly', 5], ['l3m', 5], ['pacing', 4]] as [string, number][]).forEach(([k, w]) => {
      if ((k === 'ly' || k === 'l3m') && !config.measures[k] && k !== 'ly') return;
      items.push(W('kpi', { kind: 'preset', preset: k }, { w, h: 4 }));
    });
  } else {
    pt.cols.filter((c: any) => c.role === 'measure' && !c.ratio).slice(0, 5).forEach((c: any) => items.push(W('kpi', { kind: 'column', table: pt.id, col: c.key, agg: 'sum' }, { w: 5, h: 4 })));
  }
  matrices.forEach((m: any) => items.push(W('matrix', { table: pt.id, dims: m.dims })));
  if (hasMain) items.push(W('target'));
  dimCharts.forEach((d: any) => items.push(W('dim', { table: d.table, dim: d.dim, type: d.type })));
  items.push(W('trend'), W('period'), W('daily'));
  return { cols: COLS, rowHeight: 30, margin: 10, activePage: 'p1', locked: false, pages: [{ id: 'p1', name: 'Overview', widgets: pack(items) }] };
}
/** Table/column references a widget depends on (used to drop invalid widgets after a data change). */
export function widgetRefs(w: { cfg?: Record<string, unknown> }): [string, string][] {
  const c = w.cfg || {}; const out: [string, string][] = [];
  const push = (t: unknown, k: unknown) => { if (t && k) out.push([String(t), String(k)]); };
  if (c.table && c.col) push(c.table, c.col);
  if (c.table && c.dim) push(c.table, c.dim);
  if (c.table && c.x) push(c.table, c.x);
  (c.dims as unknown[] | undefined)?.forEach((k) => { if (c.table) out.push([String(c.table), String(k)]); });
  if (c.table && c.split) push(c.table, c.split);
  (c.measures as unknown[] | undefined)?.forEach((m) => { if (c.table && (m as { col?: unknown }).col) out.push([String(c.table), String((m as { col?: unknown }).col)]); });
  (c.cols as unknown[] | undefined)?.forEach((k) => { if (c.table) out.push([String(c.table), String(k)]); });
  return out;
}

/* ───── minimum sizes: the smallest grid footprint at which a widget still shows all of its content ───── */
export const MIN_SIZE: Record<string, { w: number; h: number }> = {
  kpi: { w: 4, h: 3 }, matrix: { w: 6, h: 6 }, target: { w: 6, h: 8 }, dim: { w: 5, h: 6 }, chart: { w: 5, h: 6 },
  trend: { w: 5, h: 6 }, daily: { w: 5, h: 6 }, period: { w: 5, h: 6 }, table: { w: 6, h: 4 }, text: { w: 2, h: 1 },
};
export const TEXT_SIZES = { h1: 26, h2: 19, p: 14 } as const;
const units = (px: number, cv?: CanvasView) => Math.ceil((px + (cv?.margin ?? 10)) / ((cv?.rowHeight ?? 30) + (cv?.margin ?? 10)));
/** Minimum {w,h} in grid units for one widget, given its current options. */
export function minSize(w: { type: string; cfg?: Record<string, unknown>; style?: Record<string, unknown> }, cv?: CanvasView): { w: number; h: number } {
  const c = w.cfg || {}; const base: { w: number; h: number } = { ...((MIN_SIZE[w.type] as { w: number; h: number } | undefined) || { w: 2, h: 2 }) };
  if (w.type === 'kpi' && (c.kind || 'preset') === 'preset' && c.preset === 'pacing') base.h = 4;
  if (w.type === 'text') {
    const fs = (c.fontSize as number | undefined) ?? TEXT_SIZES[((c.size as string | undefined) ?? 'p') as keyof typeof TEXT_SIZES]; const lines = String(c.text || '').split('\n').length;
    base.h = Math.max(1, units(lines * fs * ((c.lineHeight as number | undefined) ?? 1.4) + 24, cv));
  }
  if (w.type === 'table') {
    const o = (c.opts || {}) as Record<string, unknown>; const bar = o.showSearch !== false || o.showExport || o.showColumns;
    base.h = 3 + (bar ? 1 : 0) + (o.showPager !== false ? 1 : 0) + (o.showFilterRow ? 1 : 0);
  }
  if (w.style?.hideTitle) base.h = Math.max(1, base.h - 1);
  return base;
}
export function clampWidget(w: WidgetV1, cv?: CanvasView): WidgetV1 {
  const m = minSize(w, cv); const p = w.pos;
  const pos = { ...p, w: Math.min(cv?.cols ?? COLS, Math.max(m.w, p.w)), h: Math.max(m.h, p.h) };
  pos.x = Math.min(pos.x, (cv?.cols ?? COLS) - pos.w);
  return pos.w === p.w && pos.h === p.h && pos.x === p.x ? w : { ...w, pos };
}
export const clampCanvas = (cv: { cols: number; rowHeight: number; margin: number; pages: Array<{ widgets: WidgetV1[] }> }) => ({ ...cv, pages: cv.pages.map((pg) => ({ ...pg, widgets: pg.widgets.map((w) => clampWidget(w, { cols: cv.cols, margin: cv.margin, rowHeight: cv.rowHeight })) })) });

/** Per-widget appearance → CSS custom properties read by styles.css (.wbody). */
export function widgetStyleVars(s: Record<string, unknown> = {}): Record<string, string> {
  const v: Record<string, string> = {};
  if (s.bg) v['--w-bg'] = String(s.bg); if (s.fg) v['--w-fg'] = String(s.fg);
  if (s.radius != null) v['--w-radius'] = `${Number(s.radius)}px`; if (s.pad != null) v['--w-pad'] = `${Number(s.pad)}px`;
  if (s.titleSize) v['--w-title-fs'] = `${Number(s.titleSize)}px`; if (s.titleAlign) v['--w-title-align'] = String(s.titleAlign);
  if (s.border === 'none') v['--w-border'] = '1px solid transparent'; else if (s.border === 'accent') v['--w-border'] = '2px solid var(--accent)';
  if (s.shadow === false) v['--w-shadow'] = 'none';
  return v;
}

/* ───── canvas v2: 48×10 grid (10 rowHeight × 10 margin) ───── */
export const COLS2 = 48;
export const ROW_HEIGHT2 = 10;
export const MARGIN2 = 10;
export const BREAKPOINTS = { desktop: 48, tablet: 24, phone: 8 } as const;
export type Breakpoint = keyof typeof BREAKPOINTS;
export interface WidgetV2 { id: string; type: string; title?: string; cfg: Record<string, unknown>; pos: Pos; style?: Record<string, unknown>; }
export interface PageV2 { id: string; name: string; widgets: WidgetV2[]; breakpoints?: Record<Breakpoint, Partial<Pos>>; }
export interface CanvasV2 { cols: number; rowHeight: number; margin: number; activePage: string; locked: boolean; pages: PageV2[]; }

/** Pixel-identical v1 (24×30×10) → v2 (48×10×10): both pitch axes halve, so x*2, y*2, w*2, h*2. */
export function migrateCanvasV1ToV2(v1: { cols: number; rowHeight: number; margin: number; activePage?: string; locked?: boolean; pages: Array<{ id: string; name: string; widgets: WidgetV1[] }> }): CanvasV2 {
  return {
    cols: COLS2, rowHeight: ROW_HEIGHT2, margin: MARGIN2,
    activePage: v1.activePage ?? 'p1', locked: !!v1.locked,
    pages: (v1.pages || []).map((pg) => ({
      id: pg.id, name: pg.name,
      widgets: pg.widgets.map((w) => ({ ...w, pos: { x: w.pos.x * 2, y: w.pos.y * 2, w: w.pos.w * 2, h: w.pos.h * 2 } })),
    })),
  };
}

export function defaultCanvasV2(): CanvasV2 {
  return { cols: COLS2, rowHeight: ROW_HEIGHT2, margin: MARGIN2, activePage: 'p1', locked: false, pages: [{ id: 'p1', name: 'Overview', widgets: [] }] };
}

/** Pixel height occupied by h grid rows (pitch × h − trailing margin). v1: 40h−10; v2: 20h−10. */
export function canvasPxHeight(h: number, cv: { rowHeight: number; margin: number }) { return h * (cv.rowHeight + cv.margin) - cv.margin; }

/* ───── breakpoint derivation (spec 4.7) ───── */

/** Derive a tablet (24-col) layout from a v2 canvas: x=floor(x/2), w=max(2,ceil(w/2)), clamp into 24 cols, then vertical compaction. */
export function deriveTablet(canvas: CanvasV2): CanvasV2 {
  const cols = BREAKPOINTS.tablet;
  const pages = canvas.pages.map((pg) => ({
    ...pg,
    widgets: pg.widgets.map((w) => {
      let x = Math.floor(w.pos.x / 2);
      let wdt = Math.max(2, Math.ceil(w.pos.w / 2));
      x = Math.min(x, cols - wdt);
      return { ...w, pos: { ...w.pos, x, w: wdt } };
    }),
  }));
  return { ...canvas, cols, pages };
}

/** Derive a phone (8-col) layout from a v2 canvas: sort by (y,x), w=4 if desktop w<=12 else 8, h=desktop h for kpi/text else max(h,28). */
export function derivePhone(canvas: CanvasV2): CanvasV2 {
  const cols = BREAKPOINTS.phone;
  const pages = canvas.pages.map((pg) => {
    const ordered = [...pg.widgets].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
    let row = 0, x = 0;
    const widgets = ordered.map((w) => {
      const wdt = w.pos.w <= 12 ? 4 : 8;
      const h = (w.type === 'kpi' || w.type === 'text') ? w.pos.h : Math.max(w.pos.h, 28);
      const pos = { x: 0, y: row, w: wdt, h };
      x += wdt;
      if (x >= cols) { x = 0; row += h; }
      return { ...w, pos };
    });
    return { ...pg, widgets };
  });
  return { ...canvas, cols, pages };
}

/** Apply explicit breakpoint overrides stored in page.breakpoints[bp][widgetId]; missing entries fall back to derived positions. */
export function applyBreakpointOverrides(canvas: CanvasV2, bp: Breakpoint): CanvasV2 {
  const derived = bp === 'tablet' ? deriveTablet(canvas) : derivePhone(canvas);
  const targetCols = BREAKPOINTS[bp];
  const pages = derived.pages.map((pg) => {
    const overrides = pg.breakpoints?.[bp];
    if (!overrides) return pg;
    const widgets = pg.widgets.map((w) => {
      const o = (overrides as any)[w.id];
      if (!o) return w;
      return { ...w, pos: { ...w.pos, ...o } };
    });
    return { ...pg, widgets };
  });
  return { ...derived, cols: targetCols, pages };
}
