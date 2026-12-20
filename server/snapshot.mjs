import zlib from 'node:zlib';

/**
 * Serializes a parsed workbook into a gzip-compressed JSON buffer.
 * Dates are encoded as { $d: epochMs }.
 */
export function encodeSnapshot(parsedWorkbook) {
  const json = JSON.stringify(parsedWorkbook, (_k, v) => (v instanceof Date ? { $d: v.getTime() } : v));
  return zlib.gzipSync(Buffer.from(json, 'utf8'));
}

export function decodeSnapshot(gzipBuf) {
  const json = zlib.gunzipSync(gzipBuf).toString('utf8');
  return JSON.parse(json, (_k, v) => (v && typeof v === 'object' && '$d' in v && Object.keys(v).length === 1 ? new Date(v.$d) : v));
}

/**
 * Projects a parsed workbook down to only the tables and columns referenced by a view spec.
 * Prevents leaking unused sheets/columns to public viewers.
 */
export function projectSnapshotForView(parsedWorkbook, spec) {
  if (!spec?.config?.canvas?.pages) return parsedWorkbook;
  const pageIds = new Set(spec.pageIds || []);
  const pages = spec.config.canvas.pages.filter((p) => pageIds.size === 0 || pageIds.has(p.id));
  const usedTables = new Set();
  const fullTables = new Set();
  const usedCols = new Map(); // tableId -> Set(colKey)
  const ptId = spec.config.primaryTable;
  if (ptId) usedTables.add(ptId);
  const add = (t, c) => { if (t && c) { const s = usedCols.get(t) || new Set(); s.add(c); usedCols.set(t, s); usedTables.add(t); } };
  // configured measure columns on the primary table
  for (const m of Object.values(spec.config.measures || {})) if (m && (m.table || ptId)) { add(m.table || ptId, m.col); }
  // configured filters and relationships
  for (const f of spec.config.filters || []) if (f && f.col) add(f.table || ptId, f.col);
  for (const r of spec.config.relationships || []) {
    if (r?.many) add(r.many.table, r.many.col);
    if (r?.one) add(r.one.table, r.one.col);
  }
  for (const p of pages) {
    for (const w of p.widgets || []) {
      const c = w.cfg || {};
      const tbl = c.table || ptId;
      if (tbl) usedTables.add(tbl);
      [c.col, c.dim, c.x, c.split, c.y].forEach((k) => add(tbl, k));
      (c.dims || []).forEach((k) => add(tbl, k));
      (c.measures || []).forEach((m) => m && m.col && add(tbl, m.col));
      (c.cols || []).forEach((k) => add(tbl, typeof k === 'string' && k.startsWith('col:') ? k.slice(4) : k));
      if (w.type === 'trend' || w.type === 'daily') {
        if (c.table) { usedTables.add(c.table); fullTables.add(c.table); }
        else {
          const re = w.type === 'trend' ? /month|mon|period|date/i : /day|date/i;
          for (const t of parsedWorkbook.tables || []) {
            if ((t.cols || []).some((col) => re.test(col.label || col.key || ''))) {
              usedTables.add(t.id);
              fullTables.add(t.id);
            }
          }
        }
      }
    }
  }
  const tables = (parsedWorkbook.tables || []).map((t) => {
    if (!usedTables.has(t.id)) return null;
    const keep = fullTables.has(t.id) ? null : usedCols.get(t.id);
    const cols = keep ? (t.cols || []).filter((c) => keep.has(c.key)) : (t.cols || []);
    const keys = new Set((cols || []).map((c) => c.key));
    const rows = (t.rows || []).map((r) => { const nr = {}; for (const k of keys) if (k in r) nr[k] = r[k]; return nr; });
    return { ...t, cols, rows };
  }).filter(Boolean);
  return { ...parsedWorkbook, tables };
}
