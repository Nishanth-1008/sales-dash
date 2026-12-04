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
  const ptId = spec.config.primaryTable;
  if (ptId) usedTables.add(ptId);

  for (const p of pages) {
    for (const w of p.widgets || []) {
      if (w.cfg?.table) usedTables.add(w.cfg.table);
    }
  }

  return {
    ...parsedWorkbook,
    tables: (parsedWorkbook.tables || []).filter((t) => usedTables.has(t.id)),
  };
}
