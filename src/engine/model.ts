import { buildTable } from './parse';
import { slug } from './util';

const keySetCache = new WeakMap<object, Set<string>>();
export function keySet(col: any) {
  let s = keySetCache.get(col);
  if (!s) { s = new Set(); for (const k of col.keys) if (k !== '') s.add(k); keySetCache.set(col, s); }
  return s;
}
const linkable = (c: any) => ['dimension', 'id', 'day'].includes(c.role) && c.stats.distinct >= 2;
const root = (t: any) => t.source || t.id;

/** Wide tables whose numeric column headers are values of a dimension elsewhere → long (unpivoted) table. */
export function deriveUnpivots(tables: any[]) {
  const derived: any[] = [];
  for (const T of tables) {
    const measures = T.cols.filter((c: any) => c.role === 'measure' && !c.ratio);
    if (measures.length < 2) continue;
    let best: any = null;
    for (const U of tables) {
      if (U === T) continue;
      for (const d of U.cols) {
        if (d.role !== 'dimension' || d.type !== 'string' || d.stats.distinct < 2) continue;
        const canon = new Map<string, string>();
        U.rows.forEach((r: any) => { const v = r[d.key]; if (v != null) canon.set(String(v).trim().toLowerCase(), String(v).trim()); });
        const matched = measures.filter((c: any) => canon.has(c.label.trim().toLowerCase()));
        if (matched.length >= 2 && matched.length >= 0.5 * measures.length && (!best || matched.length > best.matched.length)) best = { U, d, canon, matched };
      }
    }
    if (!best) continue;
    const { d, canon, matched } = best;
    const idCols = T.cols.filter((c: any) => !matched.includes(c) && c.role !== 'measure' && c.role !== 'ignore');
    const dimLabel = idCols.some((c: any) => c.label === d.label) ? `${d.label} (unpivoted)` : d.label;
    const labels = [...idCols.map((c: any) => c.label), dimLabel, 'Value'];
    const matrix: any[][] = [];
    for (const r of T.rows) for (const m of matched) {
      const v = r[m.key];
      if (v == null) continue;
      matrix.push([...idCols.map((c: any) => r[c.key]), canon.get(m.label.trim().toLowerCase()), v]);
    }
    if (!matrix.length) continue;
    const excluded = measures.filter((c: any) => !matched.includes(c)).map((c: any) => c.label);
    derived.push(buildTable({
      id: `${T.id}__by_${slug(dimLabel)}`, name: `${T.name} · long by ${dimLabel}`, sheet: T.sheet, range: T.range, labels, matrix, kind: 'derived',
      extra: { source: T.id, note: `Unpivoted from columns ${matched.map((c: any) => c.label).join(', ')}.${excluded.length ? ` Not included (no matching ${d.label} value, avoids double-counting): ${excluded.join(', ')}.` : ''}` },
    }));
    T.hasDerived = true;
  }
  return derived;
}

function relStats(many: any, one: any) {
  const mk = many.col.keys, ok = keySet(one.col);
  let matched = 0, unmatched = 0;
  for (const k of mk) { if (k === '') continue; if (ok.has(k)) matched++; else unmatched++; }
  return { matchedRows: matched, unmatchedRows: unmatched, matchedPct: matched + unmatched ? (matched / (matched + unmatched)) * 100 : 0 };
}

/** Up to n distinct values of the many-side column that have no match on the one side (for the relationship preview). */
export function unmatchedSample(many: any, one: any, n = 8) {
  const ok = keySet(one.col); const out = new Set<string>();
  for (const k of many.col.keys) { if (k === '' || ok.has(k)) continue; out.add(k); if (out.size >= n) break; }
  return [...out];
}

/** Validate a candidate pair. Returns { ok, cardinality, many, one, stats } or { ok:false, manyToMany?, reason } */
export function validatePair(a: any, b: any): any {
  if (a.table.id === b.table.id) return { ok: false, reason: 'Both columns are in the same table.' };
  const A = keySet(a.col), B = keySet(b.col);
  let inter = 0; for (const k of A) if (B.has(k)) inter++;
  if (inter < 1) return { ok: false, reason: 'No shared values between the two columns.' };
  const ua = a.col.stats.unique, ub = b.col.stats.unique;
  if (!ua && !ub) return { ok: false, manyToMany: true, inter, contain: inter / Math.min(A.size, B.size), reason: 'Many-to-many: neither column holds unique values, so joining directly would duplicate rows. Use a shared dimension.' };
  const [many, one, cardinality] = ub ? [a, b, ua ? 'one-to-one' : 'many-to-one'] : [b, a, 'many-to-one'];
  const interMany = inter;
  return { ok: true, cardinality, many, one, inter: interMany, stats: relStats(many, one) };
}

export function detectRelationships(tables: any[]) {
  const rels: any[] = []; const dims: any[] = [];
  const nodes = tables.flatMap((t: any) => t.cols.filter((c: any) => linkable(c)).map((c: any) => ({ table: t, col: c })));
  const parent = new Map(nodes.map((n: any) => [n, n]));
  const find = (n: any): any => (parent.get(n) === n ? n : (parent.set(n, find(parent.get(n))), parent.get(n)));
  let rid = 0;
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j];
    if (a.table.id === b.table.id || root(a.table) === root(b.table)) continue;
    if (a.col.type !== b.col.type && !(['string', 'number'].includes(a.col.type) && ['string', 'number'].includes(b.col.type))) continue;
    const A = keySet(a.col), B = keySet(b.col);
    let inter = 0; for (const k of A) if (B.has(k)) inter++;
    if (inter < 2) continue;
    const v = validatePair(a, b);
    if (v.ok) {
      const manySize = keySet(v.many.col).size;
      const pct = v.inter / manySize;
      rels.push({ id: `r${rid++}`, many: { table: v.many.table.id, col: v.many.col.key }, one: { table: v.one.table.id, col: v.one.col.key }, cardinality: v.cardinality, direction: 'both', source: 'auto', matchedPct: v.stats.matchedPct, unmatchedRows: v.stats.unmatchedRows, status: pct >= 0.95 && v.inter >= 3 ? 'valid' : 'uncertain', enabled: pct >= 0.95 && v.inter >= 3 });
    } else if (v.manyToMany && v.contain >= 0.95 && a.col.role === 'dimension' && b.col.role === 'dimension') {
      parent.set(find(a), find(b));
      a.m2m = true; b.m2m = true;
    }
  }
  // shared dimension tables for many-to-many clusters
  const clusters = new Map();
  nodes.filter((n: any) => n.m2m).forEach((n: any) => { const r = find(n); if (!clusters.has(r)) clusters.set(r, []); clusters.get(r).push(n); });
  const usedIds = new Set<string>();
  for (const members of clusters.values()) {
    if (members.length < 2) continue;
    const label = members[0].col.label;
    let id = `dim_${slug(label)}`; while (usedIds.has(id)) id += '_';
    usedIds.add(id);
    const canon = new Map<string, string>();
    members.forEach((m: any) => m.table.rows.forEach((r: any) => { const v = r[m.col.key]; if (v != null && v !== '') { const k = String(v).trim(); if (!canon.has(k.toLowerCase())) canon.set(k.toLowerCase(), k); } }));
    const vals = [...canon.values()].sort((x: string, y: string) => x.localeCompare(y));
    const dim = buildTable({ id, name: `dim · ${label}`, sheet: '(derived)', range: '', labels: [label], matrix: vals.map((v: string) => [v]), kind: 'dimension', extra: { note: `Shared dimension built from distinct values of ${members.map((m: any) => `${m.table.name}.${m.col.label}`).join(', ')}.` } });
    dims.push(dim);
    const sizes = members.map((m: any) => keySet(m.col).size);
    members.forEach((m: any, k: number) => {
      const d = keySet(dim.cols[0]); const mk = keySet(m.col); let inter = 0; for (const x of mk) if (d.has(x)) inter++;
      const ok = inter >= 3 && sizes[k] >= 3;
      rels.push({ id: `r${rid++}`, many: { table: m.table.id, col: m.col.key }, one: { table: id, col: label }, cardinality: 'many-to-one', direction: 'both', source: 'auto', via: 'shared dimension', matchedPct: (inter / mk.size) * 100, unmatchedRows: 0, status: ok ? 'valid' : 'uncertain', enabled: ok });
    });
  }
  return { rels, dims };
}

/** Add derived tables and detect relationships; classify table roles. */
export function buildModel(parsed: any) {
  const base = parsed.tables;
  const derived = deriveUnpivots(base);
  const all = [...base, ...derived];
  const { rels, dims } = detectRelationships(all);
  const tables = [...all, ...dims];
  tables.forEach((t: any) => {
    const nm = t.cols.filter((c: any) => c.role === 'measure').length;
    t.modelRole = t.kind === 'dimension' ? 'dimension' : nm > 0 ? 'fact' : 'dimension';
  });
  return { ...parsed, tables, relationships: rels };
}

/** Parent→child hierarchy detection (each child value maps to exactly one parent value). */
export function findHierarchies(table: any, dimCols: any[]) {
  const out: any[] = [];
  for (const p of dimCols) for (const c of dimCols) {
    if (p === c || p.stats.distinct >= c.stats.distinct || p.stats.distinct < 2) continue;
    const map = new Map<string, string>(); let bad = 0;
    for (let i = 0; i < table.rowCount; i++) {
      const ck = c.keys[i]; if (ck === '') continue;
      const pk = p.keys[i]; const prev = map.get(ck);
      if (prev === undefined) map.set(ck, pk); else if (prev !== pk) bad++;
    }
    if (bad === 0 && map.size) out.push([p, c]);
  }
  return out.sort((a: any[], b: any[]) => b[1].stats.distinct - a[1].stats.distinct);
}
