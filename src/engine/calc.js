import { monthIdx, MONTHS } from './util';
import { rowIdx, sumCol, tableById } from './query';
import { findHierarchies } from './model';
import { makeCanvas, widgetRefs } from './canvas';

/* ───────── safe expression evaluator (no eval) ───────── */
const FUNCS = { max: Math.max, min: Math.min, abs: Math.abs, round: Math.round, iff: (c, a, b) => (c ? a : b) };
function tokenize(src) {
  const re = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(>=|<=|==|!=|[-+*/(),<>]))/y;
  const out = []; let m; re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const start = re.lastIndex; m = re.exec(src);
    if (!m) { if (src.slice(start).trim() === '') break; throw new Error(`Unexpected character near "${src.slice(start).trim()[0]}"`); }
    if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'id', v: m[2] });
    else out.push({ t: 'op', v: m[3] });
  }
  return out;
}
export function parseExpr(src) {
  const toks = tokenize(src); let p = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
  function primary() {
    const t = next(); if (!t) throw new Error('Unexpected end of formula');
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'id') {
      if (isOp('(')) { next(); const args = []; if (!isOp(')')) { do { args.push(cmp()); } while (isOp(',') && next()); } if (!isOp(')')) throw new Error('Missing )'); next(); if (!FUNCS[t.v]) throw new Error(`Unknown function ${t.v}`); return { k: 'fn', n: t.v, a: args }; }
      return { k: 'id', n: t.v };
    }
    if (t.v === '(') { const e = cmp(); if (!isOp(')')) throw new Error('Missing )'); next(); return e; }
    if (t.v === '-') return { k: 'neg', e: unary() };
    throw new Error(`Unexpected "${t.v}"`);
  }
  const unary = () => primary();
  function bin(sub, ops) { return () => { let l = sub(); while (peek() && peek().t === 'op' && ops.includes(peek().v)) { const o = next().v; l = { k: 'bin', o, l, r: sub() }; } return l; }; }
  const mul = bin(unary, ['*', '/']); const add = bin(mul, ['+', '-']); const cmp = bin(add, ['>', '<', '>=', '<=', '==', '!=']);
  const ast = cmp(); if (p < toks.length) throw new Error(`Unexpected "${toks[p].v}"`);
  return ast;
}
function idsOf(ast, acc = new Set()) {
  if (ast.k === 'id') acc.add(ast.n); else if (ast.k === 'bin') { idsOf(ast.l, acc); idsOf(ast.r, acc); } else if (ast.k === 'neg') idsOf(ast.e, acc); else if (ast.k === 'fn') ast.a.forEach((a) => idsOf(a, acc));
  return acc;
}
export function formulaIds(src) { try { return [...idsOf(parseExpr(src))]; } catch { return []; } }
function evalAst(ast, get) {
  switch (ast.k) {
    case 'num': return ast.v;
    case 'id': return get(ast.n);
    case 'neg': return -evalAst(ast.e, get);
    case 'fn': return FUNCS[ast.n](...ast.a.map((a) => evalAst(a, get)));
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
export function detectMeasureColumns(table) {
  const cols = table.cols.filter((c) => c.role === 'measure');
  const find = (pats, filter = () => true) => cols.find((c) => filter(c) && pats.some((p) => p.test(c.label)));
  const target = find(ROLE_PATTERNS.target);
  const ly = find(ROLE_PATTERNS.ly);
  const l3m = find(ROLE_PATTERNS.l3m);
  const plain = cols.find((c) => /^(mtd|actual|sales|achieved|achievement|revenue)$/i.test(c.label) && !c.ratio);
  const monthMtd = cols.filter((c) => /mtd/i.test(c.label) && !/ly|%/i.test(c.label) && monthIdx(c.label.replace(/mtd/i, '').trim()) >= 0 && !c.ratio);
  const cyMtd = cols.find((c) => /^(cy|current)[\s_-]*(year)?[\s_-]*mtd$/i.test(c.label));
  const actual = plain || cyMtd || monthMtd[monthMtd.length - 1] || cols.find((c) => /mtd/i.test(c.label) && !/ly|%/i.test(c.label) && !c.ratio);
  return { target, actual, ly, l3m };
}

export function suggestDays(ds, actualLabel) {
  const now = new Date();
  let month = now.getMonth(), year = now.getFullYear();
  const m = actualLabel && MONTHS.indexOf((actualLabel.match(/[A-Za-z]{3}/) || [''])[0].toLowerCase());
  if (m >= 0) month = m;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let elapsed = null;
  for (const t of ds.tables) for (const c of t.cols) if (c.role === 'day') {
    const all = t.cols.filter((x) => x.role === 'measure');
    const meas = all.filter((x) => /^(cy|current|actual)/i.test(x.label)).length ? all.filter((x) => /^(cy|current|actual)/i.test(x.label)) : all;
    let mx = 0; t.rows.forEach((r) => { const d = parseInt(r[c.key], 10); if (d > mx && meas.some((x) => typeof r[x.key] === 'number')) mx = d; });
    if (mx > 0 && mx <= daysInMonth) elapsed = Math.max(elapsed ?? 0, mx);
  }
  if (elapsed == null) elapsed = now.getMonth() === month ? now.getDate() : daysInMonth;
  return { daysInMonth, daysElapsed: Math.min(elapsed, daysInMonth) };
}

export function primaryTable(ds) {
  const facts = ds.tables.filter((t) => t.kind === 'source' && !t.hasDerived && t.cols.some((c) => c.role === 'measure'));
  const pool = facts.length ? facts : ds.tables.filter((t) => t.cols.some((c) => c.role === 'measure'));
  return pool.sort((a, b) => b.rowCount * b.cols.length - a.rowCount * a.cols.length)[0] || ds.tables[0];
}

export const DEFAULT_THEME = { primary: '#174c33', accent: '#c99a21', secondary: '#7aa38d', bg: '#eef1ef', palette: ['#174c33', '#c99a21', '#4f8a69', '#a84949', '#7aa38d', '#8d6e2f', '#2f6f8f', '#b57b9b', '#6b7f3a', '#555d57'], radius: 12, density: 'comfortable', fontScale: 100 };

export function buildDefaultConfig(ds) {
  const pt = primaryTable(ds);
  const found = detectMeasureColumns(pt);
  const measures = {};
  Object.entries(found).forEach(([k, c]) => { if (c) measures[k] = { table: pt.id, col: c.key, label: c.label }; });
  const days = suggestDays(ds, found.actual?.label);
  const dimCols = pt.cols.filter((c) => c.role === 'dimension' && c.stats.distinct <= 300);
  const hier = findHierarchies(pt, dimCols);
  const used = new Set(); const matrices = [];
  for (const [p, c] of hier) { if (used.has(p.key) || used.has(c.key)) continue; used.add(p.key); used.add(c.key); matrices.push({ id: `m${matrices.length}`, dims: [p.key, c.key] }); if (matrices.length === 2) break; }
  const rest = dimCols.filter((c) => !used.has(c.key));
  while (matrices.length < 2 && rest.length) matrices.push({ id: `m${matrices.length}`, dims: [rest.shift().key] });
  const dimCharts = dimCols.filter((c) => c.stats.distinct >= 2 && c.stats.distinct <= 60).slice(0, 4).map((c) => ({ id: `d_${c.key}`, table: pt.id, dim: c.key, type: c.stats.distinct <= 6 ? 'donut' : 'bar' }));
  const dateFilter = ds.tables.flatMap((t) => t.cols.filter((c) => c.role === 'date' || c.role === 'day').map((c) => ({ table: t.id, col: c.key, range: true }))).slice(0, 1);
  const filters = [...dimCols.slice(0, 6).map((c) => ({ table: pt.id, col: c.key })), ...dateFilter];
  const T = (id, label, formula, format, confirmed = true, note = '') => ({ id, label, formula, format, confirmed, note });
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
    dedupe: Object.fromEntries(ds.tables.filter((t) => t.quality.duplicates).map((t) => [t.id, true])),
    roleOverrides: {},
  };
}

/* ───────── metric computation (single source of truth for all components) ───────── */
/** Evaluate every metric from base measure values {target, actual, ly, l3m...} — used by KPIs, matrices and charts alike. */
export function evalMetricSet(config, baseVals, baseErrors = {}) {
  const out = {}; const resolving = new Set();
  const params = config.params || {};
  const defs = config.metrics || [];
  const resolve = (id) => {
    if (id in out) return out[id];
    if (id in (config.measures || {})) {
      const v = baseVals[id];
      return (out[id] = v == null ? { value: null, error: baseErrors[id] || `No value for "${id}"` } : { value: v, error: null });
    }
    if (id in params) return (out[id] = { value: Number(params[id]), error: null });
    const mdef = defs.find((x) => x.id === id);
    if (!mdef) return (out[id] = { value: null, error: `"${id}" is not defined` });
    if (resolving.has(id)) return (out[id] = { value: null, error: 'Circular formula' });
    resolving.add(id);
    let r;
    try {
      const ast = parseExpr(mdef.formula);
      const value = evalAst(ast, (n) => {
        const d = resolve(n);
        if (d.error || d.value == null) throw new Error(n in (config.measures || {}) ? `missing measure "${n}" — map a column to it in Settings` : `depends on "${n}", which cannot be calculated`);
        return d.value;
      });
      r = Number.isFinite(value) ? { value, error: null } : { value: null, error: 'Result is not a number' };
    } catch (e) { r = { value: null, error: e.message }; }
    resolving.delete(id);
    return (out[id] = { ...r, def: mdef });
  };
  [...Object.keys(config.measures || {}), ...Object.keys(params), ...defs.map((m) => m.id)].forEach(resolve);
  defs.forEach((m) => { out[m.id] = { ...out[m.id], def: m }; });
  return out;
}

export function computeMetrics(ds, config, sel) {
  const vals = {}, errs = {};
  for (const [k, m] of Object.entries(config.measures || {})) {
    const t = tableById(ds, m.table);
    if (!t || !t.cols.some((c) => c.key === m.col)) { errs[k] = `Column "${m.col}" is missing from table "${m.table}"`; continue; }
    const v = sumCol(t, rowIdx(sel, t, config.dedupe?.[t.id]), m.col);
    if (v == null) errs[k] = `No numeric values in "${m.col}" for the current filters`; else vals[k] = v;
  }
  return evalMetricSet(config, vals, errs);
}

/** Fallback KPI list when the workbook has no recognisable target/actual columns. */
export function genericKpis(ds, config, sel) {
  const pt = tableById(ds, config.primaryTable); if (!pt) return [];
  return pt.cols.filter((c) => c.role === 'measure' && !c.ratio).slice(0, 5).map((c) => ({ label: c.label, value: sumCol(pt, rowIdx(sel, pt, config.dedupe?.[pt.id]), c.key) }));
}

/** Reuse a saved configuration (exact or from an earlier/template workbook) on a new dataset; drop anything that no longer exists. */
export function reconcileConfig(ds, saved) {
  const def = buildDefaultConfig(ds);
  if (!saved) return { config: def, dropped: [] };
  const dropped = [];
  const hasCol = (t, c) => ds.tables.find((x) => x.id === t)?.cols.some((x) => x.key === c);
  const primaryTable = ds.tables.some((t) => t.id === saved.primaryTable) ? saved.primaryTable : def.primaryTable;
  const same = primaryTable === saved.primaryTable;
  const measures = {};
  for (const id of new Set([...Object.keys(def.measures), ...Object.keys(saved.measures || {})])) {
    const m = same ? saved.measures?.[id] : null;
    if (m && hasCol(m.table, m.col)) measures[id] = m; else if (def.measures[id]) { measures[id] = def.measures[id]; if (m) dropped.push(`Measure ${id}: column "${m.col}" not found, re-detected`); }
  }
  const relKey = (r) => `${r.many.table}.${r.many.col}->${r.one.table}.${r.one.col}`;
  const sv = new Map((saved.relationships || []).map((r) => [relKey(r), r]));
  const relationships = def.relationships.map((r) => { const o = sv.get(relKey(r)); return o ? { ...r, enabled: o.enabled, direction: o.direction, ignored: o.ignored, label: o.label } : r; })
    .concat((saved.relationships || []).filter((r) => r.source === 'manual' && hasCol(r.many.table, r.many.col) && hasCol(r.one.table, r.one.col)));
  const filters = (saved.filters || []).filter((f) => hasCol(f.table, f.col));
  const pages = (saved.canvas?.pages || []).map((p) => ({ ...p, widgets: p.widgets.filter((w) => { const bad = widgetRefs(w).find(([t, c]) => !hasCol(t, c)); if (bad) dropped.push(`Widget "${w.title || w.type}" removed: ${bad[0]}.${bad[1]} not found`); return !bad; }) }));
  const canvas = pages.some((p) => p.widgets.length) ? { ...def.canvas, ...saved.canvas, pages } : def.canvas;
  const roleOverrides = Object.fromEntries(Object.entries(saved.roleOverrides || {}).filter(([k]) => { const [t, c] = k.split('::'); return hasCol(t, c); }));
  const columnLabels = Object.fromEntries(Object.entries(saved.columnLabels || {}).filter(([k]) => { const [t, c] = k.split('::'); return hasCol(t, c); }));
  return { config: { ...def, ...saved, signature: ds.signature, primaryTable, measures, relationships, filters: filters.length || !saved.filters?.length ? filters : def.filters, canvas, roleOverrides, columnLabels, theme: { ...DEFAULT_THEME, ...(saved.theme || {}) }, format: { ...def.format, ...(saved.format || {}) }, params: same ? { ...def.params, ...(saved.params || {}) } : def.params, dedupe: { ...def.dedupe, ...(saved.dedupe || {}) } }, dropped };
}
