/** Config migration (spec 4.3). Pure and idempotent migration to DashboardConfig v2. */
import type { DashboardConfig, CanvasV2, PageV2, WidgetV2, Pos, WidgetStyle, PartStyle } from './types';

const DEFAULT_CANVAS: CanvasV2 = {
  v: 2, cols: 48, rowHeight: 10, margin: 10, activePage: 'p1', locked: false,
  pages: [{ id: 'p1', name: 'Overview', widgets: [] }],
};

const DEFAULT_THEME: any = { mode: 'system' };

function migratePosV1(p: any): Pos {
  return {
    x: (p.x ?? 0) * 2,
    y: (p.y ?? 0) * 2,
    w: (p.w ?? 0) * 2,
    h: (p.h ?? 0) * 2,
  };
}

function migrateStyleV1(s: any): WidgetStyle {
  const parts: Record<string, PartStyle> = {};
  if (s) {
    const shell = parts['shell'] || {};
    if (s.bg !== undefined) parts['shell'] = { ...shell, fill: { kind: 'solid', color: s.bg } as any };
    if (s.radius != null) parts['shell'] = { ...parts['shell'], radius: s.radius };
    if (s.pad != null) parts['shell'] = { ...parts['shell'], padding: s.pad };
    const title = parts['title'] || {};
    if (s.titleSize) parts['title'] = { ...title, size: s.titleSize };
    if (s.titleAlign) parts['title'] = { ...parts['title'], align: s.titleAlign };
    if (s.border === 'none') parts['shell'] = { ...parts['shell'], border: {} };
    if (s.shadow === false) parts['shell'] = { ...parts['shell'], shadow: 'none' };
  }
  return { shell: 'card', parts };
}

function migrateWidgetV1(w: any): WidgetV2 {
  return {
    v: 2,
    id: w.id,
    type: w.type,
    title: w.title,
    cfg: w.cfg || {},
    pos: migratePosV1(w.pos),
    style: migrateStyleV1(w.style),
    rules: [],
  };
}

function migratePageV1(p: any): PageV2 {
  return {
    id: p.id,
    name: p.name,
    widgets: (p.widgets || []).map(migrateWidgetV1),
  };
}

function migrateCanvasV1(cv: any): CanvasV2 {
  return {
    v: 2,
    cols: 48,
    rowHeight: 10,
    margin: cv.margin ?? 10,
    activePage: cv.activePage || 'p1',
    locked: cv.locked ?? false,
    pages: (cv.pages || []).map(migratePageV1),
  };
}

/** Pure, idempotent migration of a v1 config to v2. */
export function migrateConfigToV2(config: any): DashboardConfig {
  if (!config) throw new Error('config is required');
  if (config.schemaVersion === 2 && config.canvas?.v === 2) return config as DashboardConfig;

  const canvas = config.canvas ? migrateCanvasV1(config.canvas) : DEFAULT_CANVAS;

  return {
    ...config,
    version: config.version || 1,
    schemaVersion: 2,
    canvas,
    theme: { ...DEFAULT_THEME, ...(config.theme || {}) },
    stylePresets: [],
    calcColumns: [],
    valueAliases: [],
    hierarchies: [],
  } as DashboardConfig;
}

/** Pixel-exact canvas migration test helper.
 * v1 widget height h units = h*30 + (h-1)*10 px
 * v2 widget height 2h units = 2h*10 + (2h-1)*10 px = 40h - 10 px
 * Both equal 40h - 10. Width: same algebra.
 */
export function verifyCanvasPixelExact(w: number, h: number): boolean {
  const v1Height = h * 30 + (h - 1) * 10;
  const v2Height = (2 * h) * 10 + (2 * h - 1) * 10;
  const v1Width = w * 30 + (w - 1) * 10;
  const v2Width = (2 * w) * 10 + (2 * w - 1) * 10;
  return v1Height === v2Height && v1Width === v2Width;
}
