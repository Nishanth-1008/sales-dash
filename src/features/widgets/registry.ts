/** Widget registry: widget type definitions and lookup. Pure (no React/DOM). */
import { WIDGET_TYPES, WidgetSpec, WidgetType, newId, clampWidget, minSize } from '../../engine/canvas';

export { WIDGET_TYPES, newId, clampWidget, minSize };
export type { WidgetSpec, WidgetType };

export interface WidgetRegistration {
  type: string;
  spec: WidgetSpec;
  defaultCfg: (ds: any, config: any) => Record<string, unknown>;
}

const registry = new Map<string, WidgetRegistration>();

export function registerWidget(reg: WidgetRegistration) { registry.set(reg.type, reg); }
export function getWidget(type: string): WidgetRegistration | undefined { return registry.get(type); }
export function widgetTypes(): string[] { return [...registry.size ? registry.keys() : Object.keys(WIDGET_TYPES)]; }

/** Default config for a widget type, falling back to canvas defaults. */
export function defaultWidgetCfg(type: string, ds: any, config: any): Record<string, unknown> {
  const reg = getWidget(type);
  if (reg?.defaultCfg) return reg.defaultCfg(ds, config);
  const pt = ds?.tables?.find((t: any) => t.id === config?.primaryTable);
  const dim = pt?.cols?.find((c: any) => c.role === 'dimension')?.key;
  const num = pt?.cols?.find((c: any) => c.role === 'measure' && !c.ratio)?.key;
  switch (type) {
    case 'kpi': return config?.metrics?.[0] ? { kind: 'metric', id: config.metrics[0].id } : { kind: 'column', table: pt?.id, col: num, agg: 'sum' };
    case 'matrix': return { table: pt?.id, dims: dim ? [dim] : [] };
    case 'dim': return { table: pt?.id, dim, type: 'bar' };
    case 'chart': return { table: pt?.id, x: dim, measures: [num ? { col: num, agg: 'sum' } : { col: '*', agg: 'count' }], type: 'bar', sort: 'desc', topN: 15 };
    case 'table': return { table: pt?.id, pageSize: 10, cols: [], opts: {} };
    case 'text': return { text: 'Notes', size: 'h2' };
    default: return {};
  }
}
