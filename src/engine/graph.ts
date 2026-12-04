import { widgetRefs } from './canvas';
import { formulaIds } from './calc';

/** True when two tables are linked through enabled relationships (filters can propagate between them). */
export function isConnected(relationships: any[], a: string, b: string) {
  if (a === b) return true;
  const adj = new Map<string, string[]>();
  (relationships || []).filter((r: any) => r.enabled).forEach((r: any) => {
    const push = (src: string, dst: string) => { let arr = adj.get(src); if (!arr) { arr = []; adj.set(src, arr); } arr.push(dst); };
    push(r.many.table, r.one.table); push(r.one.table, r.many.table);
  });
  const seen = new Set([a]); const q: string[] = [a];
  while (q.length) { const x = q.shift()!; for (const y of adj.get(x) || []) if (!seen.has(y)) { if (y === b) return true; seen.add(y); q.push(y); } }
  return false;
}

export const GRAPH_CATEGORIES = [
  { name: 'Fact table', key: 'fact' }, { name: 'Dimension table', key: 'dimension' }, { name: 'Key column', key: 'column' },
  { name: 'Measure', key: 'measure' }, { name: 'Metric', key: 'metric' }, { name: 'Widget', key: 'widget' },
];
/**
 * Knowledge graph of the whole model. Layers: tables and relationships are always present;
 * `columns` adds key columns, `measures` adds mapped measures and metric formulas, `widgets` adds who reads what.
 */
export function buildKnowledgeGraph(ds: any, config: any, layers: any = {}) {
  const nodes = new Map<string, any>(); const edges: any[] = []; const T = (id: string) => ds.tables.find((t: any) => t.id === id);
  const add = (n: any) => { if (!nodes.has(n.id)) nodes.set(n.id, n); return nodes.get(n.id); };
  const rels = config.relationships || [];
  const linked = new Set(rels.filter((r: any) => r.enabled).flatMap((r: any) => [r.many.table, r.one.table]));
  ds.tables.forEach((t: any) => add({ id: `t:${t.id}`, kind: 'table', ref: t.id, name: t.name, cat: t.modelRole === 'fact' ? 0 : 1, rows: t.rowCount, isolated: !linked.has(t.id) }));
  const colNode = (tid: string, key: string) => { const t = T(tid); const c = t?.cols.find((x: any) => x.key === key); if (!c) return `t:${tid}`; const id = `c:${tid}::${key}`; add({ id, kind: 'column', ref: `${tid}::${key}`, name: c.label, cat: 2, table: tid }); return id; };
  const anchor = (tid: string, key: string) => (layers.columns ? colNode(tid, key) : `t:${tid}`);
  (rels.filter((r: any) => !r.ignored && T(r.many.table) && T(r.one.table)) as any[]).forEach((r: any) => {
    const a = anchor(r.many.table, r.many.col), b = anchor(r.one.table, r.one.col);
    edges.push({ id: `rel:${r.id}`, kind: 'relationship', rel: r.id, source: a, target: b, label: r.label || r.cardinality, enabled: r.enabled, status: r.status, matchedPct: r.matchedPct });
    if (layers.columns) { edges.push({ id: `has:${a}`, kind: 'has', source: `t:${r.many.table}`, target: a }); edges.push({ id: `has:${b}`, kind: 'has', source: `t:${r.one.table}`, target: b }); }
  });
  if (layers.measures) {
    (Object.entries(config.measures || {}) as [string, any][]).forEach(([id, m]) => { add({ id: `m:${id}`, kind: 'measure', ref: id, name: m.label || id, cat: 3 }); edges.push({ id: `mm:${id}`, kind: 'maps', source: `m:${id}`, target: layers.columns ? colNode(m.table, m.col) : `t:${m.table}` }); });
    const known = new Set([...Object.keys(config.measures || {}), ...(config.metrics || []).map((x: any) => x.id)]);
    (config.metrics || []).forEach((m: any) => { add({ id: `x:${m.id}`, kind: 'metric', ref: m.id, name: m.label || m.id, cat: 4, formula: m.formula }); formulaIds(m.formula).filter((i: string) => known.has(i)).forEach((i: string) => edges.push({ id: `f:${m.id}:${i}`, kind: 'formula', source: `x:${m.id}`, target: config.measures?.[i] ? `m:${i}` : `x:${i}` })); });
  }
  if (layers.widgets) {
    config.canvas.pages.forEach((p: any) => p.widgets.forEach((w: any) => {
      const id = `w:${w.id}`; add({ id, kind: 'widget', ref: w.id, name: w.title || w.cfg?.text?.slice(0, 22) || w.type, cat: 5, page: p.name, wtype: w.type, pageId: p.id });
      const tabs = new Set(widgetRefs(w).map(([t]: [string, string]) => t)); if (w.cfg?.table) tabs.add(w.cfg.table);
      if (!tabs.size && w.type !== 'text') tabs.add(config.primaryTable);
      tabs.forEach((t: string) => T(t) && edges.push({ id: `wu:${w.id}:${t}`, kind: 'uses', source: id, target: `t:${t}` }));
    }));
  }
  const ids = new Set(nodes.keys());
  return { nodes: [...nodes.values()], edges: edges.filter((e: any) => ids.has(e.source) && ids.has(e.target)) };
}
