/** Project a parsed workbook down to only the tables/columns a view uses.
 * Viewers never download the xlsx; they get a projected snapshot.
 */
export function projectSnapshot(doc, viewSpec) {
  const { tables } = doc;
  const spec = viewSpec || {};
  const config = spec.config || {};
  const filters = spec.filters || {};
  const pageIds = spec.pageIds || [];

  // Collect all table/col references from the view's canvas pages + filters
  const used = new Set();
  const addRef = (t, c) => { if (t && c) used.add(`${t}::${c}`); };

  (config.canvas || {}).pages?.forEach((page) => {
    (page.widgets || []).forEach((w) => {
      const c = w.cfg || {};
      addRef(c.table, c.col);
      addRef(c.table, c.dim);
      addRef(c.table, c.x);
      addRef(c.table, c.split);
      (c.dims || []).forEach((d) => c.table && addRef(c.table, d));
      (c.measures || []).forEach((m) => m.col && c.table && addRef(c.table, m.col));
      (c.cols || []).forEach((k) => c.table && addRef(c.table, k));
    });
  });

  Object.entries(filters).forEach(([tid, fs]) => {
    Object.keys(fs).forEach((k) => addRef(tid, k));
  });

  // Build projected tables
  const tableById = new Map(tables.filter((t) => t.kind === 'source').map((t) => [t.id, t]));
  const projected = [];
  const usedTableIds = new Set();
  used.forEach((ref) => {
    const [tid, ckey] = ref.split('::');
    const t = tableById.get(tid);
    if (!t || usedTableIds.has(tid)) return;
    usedTableIds.add(tid);
    const col = t.cols.find((c) => c.key === ckey);
    if (!col) return;
    projected.push({ table: t.id, name: t.name, sheet: t.sheet, columns: [col.key] });
  });

  return { tables: projected, signature: doc.signature, fileName: doc.fileName };
}

export { projectSnapshot as createProjection };
