import { monthIdx, MONTHS } from './util';
import { rowIdx, sumCol, tableById } from './query';
import { findHierarchies } from './model';
import { makeCanvas, widgetRefs } from './canvas';

/* ───────── safe expression evaluator (no eval) ───────── */
const FUNCS: Record<string, (...args: any[]) => any> = { max: Math.max, min: Math.min, abs: Math.abs, round: Math.round, iff: (c: any, a: any, b: any) => (c ? a : b) };
function tokenize(src: string) {
  const re = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(>=|<=|==|!=|[-+*/(),<>]))/y;
  const out: any[] = []; let m: RegExpExecArray | null; re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const start = re.lastIndex; m = re.exec(src);
    if (!m) { if (src.slice(start).trim() === '') break; throw new Error(`Unexpected character near "${src.slice(start).trim()[0]}"`); }
    if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'id', v: m[2] });
    else out.push({ t: 'op', v: m[3] });
  }
  return out;
}
export function parseExpr(src: string): any {
  const toks = tokenize(src); let p = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = (v: string) => Boolean(peek() && peek().t === 'op' && peek().v === v);
  function primary(): any {
    const t = next(); if (!t) throw new Error('Unexpected end of formula');
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'id') {
      if (isOp('(')) { next(); const args: any[] = []; if (!isOp(')')) { do { args.push(cmp()); } while (isOp(',') && next()); } if (!isOp(')')) throw new Error('Missing )'); next(); if (!FUNCS[t.v]) throw new Error(`Unknown function ${t.v}`); return { k: 'fn', n: t.v, a: args }; }
      return { k: 'id', n: t.v };
    }
    if (t.v === '(') { const e = cmp(); if (!isOp(')')) throw new Error('Missing )'); next(); return e; }
    if (t.v === '-') return { k: 'neg', e: unary() };
    throw new Error(`Unexpected "${t.v}"`);
  }
  const unary = () => primary();
  function bin(sub: () => any, ops: string[]): () => any { return () => { let l: any = sub(); while (peek() && peek().t === 'op' && ops.includes(peek().v)) { const o = next().v; l = { k: 'bin', o, l, r: sub() as any }; } return l; }; }
  const mul = bin(unary, ['*', '/']); const add = bin(mul, ['+', '-']); const cmp = bin(add, ['>', '<', '>=', '<=', '==', '!=']);
  const ast = cmp(); if (p < toks.length) throw new Error(`Unexpected "${toks[p].v}"`);
  return ast;
}
function idsOf(ast: any, acc: Set<string> = new Set()) {
  if (ast.k === 'id') acc.add(ast.n); else if (ast.k === 'bin') { idsOf(ast.l, acc); idsOf(ast.r, acc); } else if (ast.k === 'neg') idsOf(ast.e, acc); else if (ast.k === 'fn') ast.a.forEach((a: any) => idsOf(a, acc));
  return acc;
}
export function formulaIds(src: string) { try { return [...idsOf(parseExpr(src))]; } catch { return []; } }
function evalAst(ast: any, get: (n: string) => any): any {
  switch (ast.k) {
    case 'num': return ast.v;
    case 'id': return get(ast.n);
    case 'neg': return -evalAst(ast.e, get);
    case 'fn': return FUNCS[ast.n](...ast.a.map((a: any) => evalAst(a, get)));
    case 'bin': {
      const l = evalAst(ast.l, get), r = evalAst(ast.r, get);
      switch (ast.o) {
        case '+': return l + r; case '-': return l - r; case '*': return l * r;
        case '/': if (r === 0) throw new Error('Division by zero'); return l / r;
        case '>': return +(l > r); case '<': return +(l < r); case '>=': return +(l >= r); case '<=': return +(l <= r); case '==': return +(l === r); default: return +(l !== r);
      }
    }
    default: throw new Error('Bad expression');
  }
}

/* ───────── default configuration (auto-detection) ───────── */
const ROLE_PATTERNS = {
  target: [/^(target|tgt|budget|plan|goal)\b/i],
  ly: [/^ly[\s_-]*mtd$/i, /last[\s_-]*year[\s_-]*mtd/i, /^lymtd/i],
  l3m: [/\bl3m\b/i, /last[\s_-]*3[\s_-]*m/i],
};
export function detectMeasureColumns(table: any) {
  const cols = table.cols.filter((c: any) => c.role === 'measure');
  const find = (pats: RegExp[], filter: (c: any) => boolean = () => true) => cols.find((c: any) => filter(c) && pats.some((p: RegExp) => p.test(c.label)));
  const target = find(ROLE_PATTERNS.target);
  const ly = find(ROLE_PATTERNS.ly);
  const l3m = find(ROLE_PATTERNS.l3m);
  const plain = cols.find((c: any) => /^(mtd|actual|sales|achieved|achievement|revenue)$/i.test(c.label) && !c.ratio);
  const monthMtd = cols.filter((c: any) => /mtd/i.test(c.label) && !/ly|%/i.test(c.label) && monthIdx(c.label.replace(/mtd/i, '').trim()) >= 0 && !c.ratio);
  const cyMtd = cols.find((c: any) => /^(cy|current)[\s_-]*(year)?[\s_-]*mtd$/i.test(c.label));
  const actual = plain || cyMtd || monthMtd[monthMtd.length - 1] || cols.find((c: any) => /mtd/i.test(c.label) && !/ly|%/i.test(c.label) && !c.ratio);
  return { target, actual, ly, l3m };
}

export function suggestDays(ds: any, actualLabel: string | undefined) {
  const now = new Date();
  let month = now.getMonth(), year = now.getFullYear();
  if (actualLabel) {
    const mm = MONTHS.indexOf((actualLabel.match(/[A-Za-z]{3}/) || [''])[0].toLowerCase());
    if (mm >= 0) month = mm;
  }
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let elapsed: number | null = null;
  for (const t of ds.tables) for (const c of t.cols) if (c.role === 'day') {
    const all = t.cols.filter((x: any) => x.role === 'measure');
    const meas = all.filter((x: any) => /^(cy|current|actual)/i.test(x.label)).length ? all.filter((x: any) => /^(cy|current|actual)/i.test(x.label)) : all;
    let mx = 0; t.rows.forEach((r: any) => { const d = parseInt(r[c.key], 10); if (d > mx && meas.some((x: any) => typeof r[x.key] === 'number')) mx = d; });
    if (mx > 0 && mx <= daysInMonth) elapsed = Math.max(elapsed ?? 0, mx);
  }
  if (elapsed == null) elapsed = now.getMonth() === month ? now.getDate() : daysInMonth;
  return { daysInMonth, daysElapsed: Math.min(elapsed, daysInMonth) };
}

export function primaryTable(ds: any) {
  const facts = ds.tables.filter((t: any) => t.kind === 'source' && !t.hasDerived && t.cols.some((c: any) => c.role === 'measure'));
  const pool = facts.length ? facts : ds.tables.filter((t: any) => t.cols.some((c: any) => c.role === 'measure'));
  return pool.sort((a: any, b: any) => b.rowCount * b.cols.length - a.rowCount * a.cols.length)[0] || ds.tables[0];
}

export const DEFAULT_THEME = { primary: '#174c33', accent: '#c99a21', secondary: '#7aa38d', bg: '#eef1ef', palette: ['#174c33', '#c99a21', '#4f8a69', '#a84949', '#7aa38d', '#8d6e2f', '#2f6f8f', '#b57b9b', '#6b7f3a', '#555d57'], radius: 12, density: 'comfortable', fontScale: 100 };

export function buildDefaultConfig(ds: any) {
  const pt = primaryTable(ds);
  const found = detectMeasureColumns(pt);
  const measures: Record<string, any> = {};
  Object.entries(found).forEach(([k, c]) => { if (c) measures[k] = { table: pt.id, col: c.key, label: c.label }; });
  const days = suggestDays(ds, found.actual?.label);
  const dimCols = pt.cols.filter((c: any) => c.role === 'dimension' && c.stats.distinct <= 300);
  const hier = findHierarchies(pt, dimCols);
  const used = new Set<string>(); const matrices: any[] = [];
  for (const [p, c] of hier) { if (used.has(p.key) || used.has(c.key)) continue; used.add(p.key); used.add(c.key); matrices.push({ id: `m${matrices.length}`, dims: [p.key, c.key] }); if (matrices.length === 2) break; }
  const rest = dimCols.filter((c: any) => !used.has(c.key));
  while (matrices.length < 2 && rest.length) matrices.push({ id: `m${matrices.length}`, dims: [rest.shift().key] });
  const dimCharts = dimCols.filter((c: any) => c.stats.distinct >= 2 && c.stats.distinct <= 60).slice(0, 4).map((c: any) => ({ id: `d_${c.key}`, table: pt.id, dim: c.key, type: c.stats.distinct <= 6 ? 'donut' : 'bar' }));
  const dateFilter = ds.tables.flatMap((t: any) => t.cols.filter((c: any) => c.role === 'date' || c.role === 'day').map((c: any) => ({ table: t.id, col: c.key, range: true }))).slice(0, 1);
  const filters = [...dimCols.slice(0, 6).map((c: any) => ({ table: pt.id, col: c.key })), ...dateFilter];
  const T = (id: string, label: string, formula: string, format: string, confirmed = true, note = '') => ({ id, label, formula, format, confirmed, note });
  const inherited = 'Definition carried over from the previous dashboard version — not read from your workbook. Confirm or edit it.';
  return {
    version: 1, signature: ds.signature, title: ds.fileName.replace(/\.[^.]+$/, ''),
    primaryTable: pt.id, measures, params: days,
    metrics: [
      T('ach', 'Achievement %', 'actual / target * 100', 'percent'),
      T('growth', 'Growth %', '(actual - ly) / ly * 100', 'percent'),
      T('timelaps', 'TimeLaps %', 'daysElapsed / daysInMonth * 100', 'percent', true, 'Elapsed ÷ total days of the month (edit days in Settings).'),
      T('cr', 'CR', 'max(target - actual, 0)', 'number', false, inherited),
      T('rr', 'RR', 'max(target - actual, 0) / (daysInMonth - daysElapsed)', 'number', false, inherited),
    ],
    relationships: ds.relationships, filters,
    theme: { ...DEFAULT_THEME }, format: { locale: 'en-IN', decimals: 'auto', compact: 'none', pct: 1 }, rules: [],
    filterBar: { show: true, labels: {}, single: {} }, columnLabels: {}, unit: '',
    canvas: makeCanvas({ ds, pt, config: { measures }, matrices, dimCharts }),
    dedupe: Object.fromEntries(ds.tables.filter((t: any) => t.quality.duplicates).map((t: any) => [t.id, true])),
    roleOverrides: {},
    calcColumns: [], valueAliases: {},
    hierarchies: hier.map(([p, c]) => ({ parent: p.key, child: c.key, table: pt.id })),
  };
}

/* ───────── conditional formatting rules (spec 4.6) ───────── */
/** Canonical comparison operators. Legacy UI symbols (>=, >, <, <=, ==) are normalized. */
export type RuleOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'between' | 'contains' | 'empty';
export interface RuleThen { color?: string; fill?: string; bold?: boolean; icon?: string; dataBar?: boolean; }
export interface Rule { metric: string; op: RuleOp; value: number | string; value2?: number | string; then?: RuleThen; }

const LEGACY_OP: Record<string, RuleOp> = { '>=': 'gte', '>': 'gt', '<=': 'lte', '<': 'lt', '==': 'eq', '!=': 'neq' };
export function normalizeOp(op: string): RuleOp { return LEGACY_OP[op] ?? (op as RuleOp); }

function n(v: any) { return v == null ? NaN : Number(v); }
/** First-match rule evaluation: true when the rule's condition holds for value. Pure. */
export function evaluateRule(rule: Rule, value: any): boolean {
  const op = normalizeOp(rule.op);
  const v = n(value);
  const a = n(rule.value);
  const b = n(rule.value2 ?? rule.value);
  switch (op) {
    case 'gt': return !isNaN(v) && v > a;
    case 'gte': return !isNaN(v) && v >= a;
    case 'lt': return !isNaN(v) && v < a;
    case 'lte': return !isNaN(v) && v <= a;
    case 'eq': return !isNaN(v) && v === a;
    case 'neq': return !isNaN(v) && v !== a;
    case 'between': return !isNaN(v) && v >= Math.min(a, b) && v <= Math.max(a, b);
    case 'contains': return value != null && String(value).toLowerCase().includes(String(rule.value ?? '').toLowerCase());
    case 'empty': return value == null || value === '' || (typeof value === 'string' && value.trim() === '');
    default: return false;
  }
}

/** Reverse-lookup a metric id by its measure column, used to address chart cells by rule. */
export function metricForCol(config: any, col: string): string | undefined {
  const m = config.measures || {};
  for (const id of Object.keys(m)) if (m[id] && m[id].col === col) return id;
  return undefined;
}

/** Display a value using config.valueAliases[table][col][value], falling back to the raw value. */
export function aliasValue(config: any, table: string, col: string, value: any): any {
  const alias = config?.valueAliases?.[table]?.[col]?.[value != null ? String(value) : value];
  return alias != null ? alias : value;
}

/* ───────── metric computation (single source of truth for all components) ───────── */
/** Evaluate every metric from base measure values {target, actual, ly, l3m...} — used by KPIs, matrices and charts alike. */
export function evalMetricSet(config: any, baseVals: any, baseErrors: any = {}) {
  const out: Record<string, any> = {}; const resolving = new Set<string>();
  const params = config.params || {};
  const defs = config.metrics || [];
  const calcCols = config.calcColumns || [];
  const calcById = new Map(calcCols.map((c: any) => [c.id, c]));
  const resolve = (id: string) => {
    if (id in out) return out[id];
    if (id in (config.measures || {})) {
      const v = baseVals[id];
      return (out[id] = v == null ? { value: null, error: baseErrors[id] || `No value for "${id}"` } : { value: v, error: null });
    }
    if (id in params) return (out[id] = { value: Number(params[id]), error: null });
    const cdef: any = calcById.get(id);
    if (cdef) {
      if (resolving.has(id)) return (out[id] = { value: null, error: 'Circular formula' });
      resolving.add(id);
      let r: any;
      try {
        const ast = parseExpr(cdef.formula);
        const value = evalAst(ast, (n: string) => {
          const d = resolve(n);
          if (d.error || d.value == null) throw new Error(n in (config.measures || {}) ? `missing measure "${n}" — map a column to it in Settings` : `depends on "${n}", which cannot be calculated`);
          return d.value;
        });
        r = Number.isFinite(value) ? { value, error: null } : { value: null, error: 'Result is not a number' };
      } catch (e) { r = { value: null, error: (e as Error).message }; }
      resolving.delete(id);
      return (out[id] = { ...r, def: cdef });
    }
    const mdef = defs.find((x: any) => x.id === id);
    if (!mdef) return (out[id] = { value: null, error: `"${id}" is not defined` });
    if (resolving.has(id)) return (out[id] = { value: null, error: 'Circular formula' });
    resolving.add(id);
    let r: any;
    try {
      const ast = parseExpr(mdef.formula);
      const value = evalAst(ast, (n: string) => {
        const d = resolve(n);
        if (d.error || d.value == null) throw new Error(n in (config.measures || {}) ? `missing measure "${n}" — map a column to it in Settings` : `depends on "${n}", which cannot be calculated`);
        return d.value;
      });
      r = Number.isFinite(value) ? { value, error: null } : { value: null, error: 'Result is not a number' };
    } catch (e) { r = { value: null, error: (e as Error).message }; }
    resolving.delete(id);
    return (out[id] = { ...r, def: mdef });
  };
  [...Object.keys(config.measures || {}), ...Object.keys(params), ...calcCols.map((c: any) => c.id), ...defs.map((m: any) => m.id)].forEach(resolve);
  defs.forEach((m: any) => { out[m.id] = { ...out[m.id], def: m }; });
  calcCols.forEach((c: any) => { out[c.id] = { ...out[c.id], def: c }; });
  return out;
}

export function computeMetrics(ds: any, config: any, sel: any) {
  const vals: Record<string, any> = {}, errs: Record<string, string> = {};
  const measureMap = config.measures || {};
  for (const k of Object.keys(measureMap)) {
    const m: any = measureMap[k];
    const t = tableById(ds, m.table);
    if (!t || !t.cols.some((c: any) => c.key === m.col)) { errs[k] = `Column "${m.col}" is missing from table "${m.table}"`; continue; }
    const v = sumCol(t, rowIdx(sel, t, config.dedupe?.[t.id]), m.col);
    if (v == null) errs[k] = `No numeric values in "${m.col}" for the current filters`; else vals[k] = v;
  }
  return evalMetricSet(config, vals, errs);
}

/** Fallback KPI list when the workbook has no recognisable target/actual columns. */
export function genericKpis(ds: any, config: any, sel: any) {
  const pt = tableById(ds, config.primaryTable); if (!pt) return [];
  return pt.cols.filter((c: any) => c.role === 'measure' && !c.ratio).slice(0, 5).map((c: any) => ({ label: c.label, value: sumCol(pt, rowIdx(sel, pt, config.dedupe?.[pt.id]), c.key) }));
}

/** Reuse a saved configuration (exact or from an earlier/template workbook) on a new dataset; drop anything that no longer exists. */
export function reconcileConfig(ds: any, saved: any) {
  const def = buildDefaultConfig(ds);
  if (!saved) return { config: def, dropped: [] };
  const dropped: string[] = [];
  const hasCol = (t: string, c: string) => Boolean(ds.tables.find((x: any) => x.id === t)?.cols.some((x: any) => x.key === c));
  const primaryTable = ds.tables.some((t: any) => t.id === saved.primaryTable) ? saved.primaryTable : def.primaryTable;
  const same = primaryTable === saved.primaryTable;
  const measures: Record<string, any> = {};
  for (const id of new Set([...Object.keys(def.measures), ...Object.keys(saved.measures || {})])) {
    const m = same ? saved.measures?.[id] : null;
    if (m && hasCol(m.table, m.col)) measures[id] = m; else if (def.measures[id]) { measures[id] = def.measures[id]; if (m) dropped.push(`Measure ${id}: column "${m.col}" not found, re-detected`); }
  }
  const relKey = (r: any) => `${r.many.table}.${r.many.col}->${r.one.table}.${r.one.col}`;
  const sv = new Map((saved.relationships || []).map((r: any) => [relKey(r), r]));
  const relationships = def.relationships.map((r: any) => { const o: any = sv.get(relKey(r)); return o ? { ...r, enabled: o.enabled, direction: o.direction, ignored: o.ignored, label: o.label } : r; })
    .concat((saved.relationships || []).filter((r: any) => r.source === 'manual' && hasCol(r.many.table, r.many.col) && hasCol(r.one.table, r.one.col)));
  const filters = (saved.filters || []).filter((f: any) => hasCol(f.table, f.col));
  const pages = (saved.canvas?.pages || []).map((p: any) => ({ ...p, widgets: p.widgets.filter((w: any) => { const bad = widgetRefs(w).find(([t, c]: [string, string]) => !hasCol(t, c)); if (bad) dropped.push(`Widget "${w.title || w.type}" removed: ${bad[0]}.${bad[1]} not found`); return !bad; }) }));
  const canvas = pages.some((p: any) => p.widgets.length) ? { ...def.canvas, ...saved.canvas, pages } : def.canvas;
  const roleOverrides = Object.fromEntries(Object.entries(saved.roleOverrides || {}).filter(([k]) => { const [t, c] = k.split('::'); return hasCol(t, c); }));
  const columnLabels = Object.fromEntries(Object.entries(saved.columnLabels || {}).filter(([k]) => { const [t, c] = k.split('::'); return hasCol(t, c); }));
  return { config: { ...def, ...saved, signature: ds.signature, primaryTable, measures, relationships, filters: filters.length || !saved.filters?.length ? filters : def.filters, canvas, roleOverrides, columnLabels, theme: { ...DEFAULT_THEME, ...(saved.theme || {}) }, format: { ...def.format, ...(saved.format || {}) }, params: same ? { ...def.params, ...(saved.params || {}) } : def.params, dedupe: { ...def.dedupe, ...(saved.dedupe || {}) } }, dropped };
}
