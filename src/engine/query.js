import { keySet } from './model';

export const tableById = (ds, id) => ds.tables.find((t) => t.id === id);
const colOf = (t, key) => t.cols.find((c) => c.key === key);

/** Rows of every table that satisfy the filters, propagated through enabled relationships. */
export function computeSelection(ds, relationships, filters, exclude) {
  const ex = exclude ? [].concat(exclude) : [];
  const sel = {};
  for (const t of ds.tables) {
    const fs = filters[t.id]; if (!fs) { sel[t.id] = null; continue; }
    const active = Object.entries(fs).filter(([k]) => !ex.some((e) => e.table === t.id && e.col === k));
    if (!active.length) { sel[t.id] = null; continue; }
    const checks = active.map(([k, f]) => {
      const col = colOf(t, k); if (!col) return null;
      if (f.kind === 'in') { const set = new Set(f.values); return (i) => set.has(col.keys[i]); }
      return (i) => {
        const row = t.rows[i][k]; if (row == null) return false;
        const v = row instanceof Date ? row.getTime() : Number(row);
        return (f.from == null || v >= f.from) && (f.to == null || v <= f.to);
      };
    }).filter(Boolean);
    sel[t.id] = checks.length ? t.allIdx.filter((i) => checks.every((c) => c(i))) : null;
  }
  const rels = (relationships || []).filter((r) => r.enabled);
  const apply = (from, to) => {
    const src = sel[from.table]; if (!src) return false;
    const ft = tableById(ds, from.table), tt = tableById(ds, to.table);
    const fc = colOf(ft, from.col), tc = colOf(tt, to.col);
    if (!fc || !tc) return false;
    const keys = new Set(); for (const i of src) { const k = fc.keys[i]; if (k !== '') keys.add(k); }
    const base = sel[to.table] ?? tt.allIdx;
    const next = base.filter((i) => keys.has(tc.keys[i]));
    if (sel[to.table] && next.length === sel[to.table].length) return false;
    if (!sel[to.table] && next.length === tt.rowCount) return false;
    sel[to.table] = next; return true;
  };
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (const r of rels) {
      changed = apply(r.one, r.many) || changed; // dimension → fact
      if (r.direction === 'both') changed = apply(r.many, r.one) || changed; // fact → dimension
    }
    if (!changed) break;
  }
  return sel;
}

export function rowIdx(sel, t, dedupe) {
  const base = sel[t.id] ?? t.allIdx;
  return dedupe && t.quality.duplicates ? base.filter((i) => !t.dupMask[i]) : base;
}

export function sumCol(t, idx, colKey) {
  let s = 0, any = false;
  for (const i of idx) { const v = t.rows[i][colKey]; if (typeof v === 'number') { s += v; any = true; } }
  return any ? s : null;
}

/** Group by one or more dimension columns, summing the given measure columns. */
export function groupSum(t, idx, dimKeys, measureKeys) {
  const dcols = dimKeys.map((k) => colOf(t, k));
  const m = new Map();
  for (const i of idx) {
    const parts = dcols.map((c) => c.keys[i] || '(blank)');
    const key = parts.join('\u0001');
    let g = m.get(key);
    if (!g) { g = { parts, vals: measureKeys.map(() => null), n: 0 }; m.set(key, g); }
    g.n++;
    measureKeys.forEach((mk, j) => { const v = t.rows[i][mk]; if (typeof v === 'number') g.vals[j] = (g.vals[j] ?? 0) + v; });
  }
  return [...m.values()];
}

export function distinctValues(t, colKey) {
  const c = colOf(t, colKey); if (!c) return [];
  const m = new Map();
  for (const k of c.keys) if (k !== '') m.set(k, (m.get(k) || 0) + 1);
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
}
export { keySet, colOf };

function acc() { return { s: 0, n: 0, rows: 0, min: Infinity, max: -Infinity, set: null }; }
function push(a, v, agg) {
  a.rows++;
  if (agg === 'distinct') { (a.set ||= new Set()).add(v instanceof Date ? v.getTime() : v); return; }
  if (agg === 'count') { if (v != null && v !== '') a.n++; return; }
  if (typeof v === 'number') { a.s += v; a.n++; if (v < a.min) a.min = v; if (v > a.max) a.max = v; }
}
function done(a, agg) {
  switch (agg) {
    case 'sum': return a.n ? a.s : null; case 'avg': return a.n ? a.s / a.n : null; case 'min': return a.n ? a.min : null; case 'max': return a.n ? a.max : null;
    case 'count': return a.n; case 'rows': return a.rows; case 'distinct': return a.set ? a.set.size : 0; default: return a.n ? a.s : null;
  }
}
export const AGGS = ['sum', 'avg', 'min', 'max', 'count', 'distinct'];
/** Aggregate one column over row indexes. col '*' counts rows. */
export function aggCol(t, idx, col, agg = 'sum') {
  const a = acc(); const key = col === '*' ? null : col;
  for (const i of idx) push(a, key ? t.rows[i][key] : 1, col === '*' ? 'rows' : agg);
  return done(a, col === '*' ? 'rows' : agg);
}
/** Group by dimension columns with an aggregation per measure ({col, agg}). */
export function groupAgg(t, idx, dimKeys, measures) {
  const dcols = dimKeys.map((k) => colOf(t, k)); const m = new Map();
  for (const i of idx) {
    const parts = dcols.map((c) => c.keys[i] || '(blank)'); const key = parts.join('\u0001');
    let g = m.get(key); if (!g) { g = { parts, accs: measures.map(acc) }; m.set(key, g); }
    measures.forEach((ms, j) => push(g.accs[j], ms.col === '*' ? 1 : t.rows[i][ms.col], ms.col === '*' ? 'rows' : ms.agg));
  }
  return [...m.values()].map((g) => ({ parts: g.parts, vals: g.accs.map((a, j) => done(a, measures[j].col === '*' ? 'rows' : measures[j].agg)) }));
}
