/** Config migration v1 → v2. Pure and idempotent: running it twice yields the same result. */
import { migrateCanvasV1ToV2, defaultCanvasV2, CanvasV2, WidgetV2 } from './canvas';
import { buildDefaultConfig, DEFAULT_THEME } from './calc';
import { migrateStyleToV2 } from './style';

export interface ThemeConfig {
  primary: string; accent: string; secondary: string; bg: string;
  palette: string[]; radius: number; density: 'compact' | 'comfortable'; fontScale: number;
}

export interface CalcColumn { id: string; table: string; col: string; formula: string; label: string; format: string; }
export interface ValueAlias { [table: string]: { [col: string]: { [value: string]: string } }; }
export interface Hierarchy { parent: string; child: string; table: string; }

export interface ConfigV2 {
  schemaVersion: 2;
  signature: string; title: string; primaryTable: string;
  measures: Record<string, any>; params: any; metrics: any[]; relationships: any[]; filters: any[];
  theme: ThemeConfig; format: any; filterBar: any; columnLabels: Record<string, string>; unit: string;
  canvas: CanvasV2; dedupe: Record<string, boolean>; roleOverrides: Record<string, string>;
  stylePresets: { id: string; name: string; style: any }[];
  calcColumns: CalcColumn[]; valueAliases: ValueAlias; hierarchies: Hierarchy[];
  [key: string]: any;
}

/** Ensure a config has all v2 fields, filling defaults for missing ones. Idempotent. */
export function migrateConfigToV2(config: any, ds?: any): ConfigV2 {
  if (config && config.schemaVersion === 2) return config as ConfigV2;

  const base = config || {};
  const canvasV1 = base.canvas || (ds ? defaultCanvasV2().pages : undefined);
  const canvas: CanvasV2 = (() => {
    const c = canvasV1 && canvasV1.cols === 24
      ? migrateCanvasV1ToV2(canvasV1)
      : (canvasV1 && canvasV1.cols === 48 ? canvasV1 : defaultCanvasV2());
    return {
      ...c,
      pages: c.pages.map((pg: any) => ({
        ...pg,
        widgets: pg.widgets.map((w: any) => ({ ...w, style: migrateStyleToV2(w.style) }))
      })),
    };
  })();

  const theme: ThemeConfig = {
    primary: base.theme?.primary ?? DEFAULT_THEME.primary,
    accent: base.theme?.accent ?? DEFAULT_THEME.accent,
    secondary: base.theme?.secondary ?? DEFAULT_THEME.secondary,
    bg: base.theme?.bg ?? DEFAULT_THEME.bg,
    palette: base.theme?.palette ?? DEFAULT_THEME.palette,
    radius: base.theme?.radius ?? DEFAULT_THEME.radius,
    density: base.theme?.density ?? DEFAULT_THEME.density,
    fontScale: base.theme?.fontScale ?? DEFAULT_THEME.fontScale,
  };

  return {
    schemaVersion: 2,
    signature: base.signature ?? '',
    title: base.title ?? '',
    primaryTable: base.primaryTable ?? (ds ? ds.tables[0]?.id : ''),
    measures: base.measures ?? {},
    params: base.params ?? {},
    metrics: base.metrics ?? [],
    relationships: base.relationships ?? [],
    filters: base.filters ?? [],
    theme,
    format: base.format ?? { locale: 'en-IN', decimals: 'auto', compact: 'none', pct: 1 },
    filterBar: base.filterBar ?? { show: true, labels: {}, single: {} },
    columnLabels: base.columnLabels ?? {},
    unit: base.unit ?? '',
    canvas,
    dedupe: base.dedupe ?? {},
    roleOverrides: base.roleOverrides ?? {},
    stylePresets: base.stylePresets ?? [],
    calcColumns: base.calcColumns ?? [],
    valueAliases: base.valueAliases ?? {},
    hierarchies: base.hierarchies ?? [],
    ...(base.version !== undefined ? { version: base.version } : {}),
  } as ConfigV2;
}

/** Check whether a config is already at v2. */
export function isConfigV2(config: any): boolean { return config?.schemaVersion === 2; }
