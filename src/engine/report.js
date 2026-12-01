/** Validation + summary for a freshly parsed workbook, compared with the active one. Pure function. */
export function buildReport(ds, prev) {
  const errors = [], warnings = [...ds.warnings];
  const src = ds.tables.filter((t) => t.kind === 'source');
  if (!src.length) errors.push('No usable tables were found.');
  if (!ds.tables.some((t) => t.cols.some((c) => c.role === 'measure'))) warnings.push('No numeric measure columns were detected. Tables will load, but KPIs and charts will be limited.');
  const tables = ds.tables.map((t) => ({
    id: t.id, name: t.name, kind: t.kind, rows: t.rowCount, cols: t.cols.length,
    missingPct: t.quality.totalCells ? (t.quality.missingCells / t.quality.totalCells) * 100 : 0,
    duplicates: t.quality.duplicates, totalRows: t.totalRows?.length || 0, errorCells: t.quality.errorCells,
    measures: t.cols.filter((c) => c.role === 'measure').length, dims: t.cols.filter((c) => c.role === 'dimension').length,
    primaryKey: t.quality.primaryKey,
  }));
  tables.forEach((t) => {
    if (t.duplicates) warnings.push(`${t.name}: ${t.duplicates} exact duplicate row${t.duplicates > 1 ? 's' : ''} found (excluded from calculations by default).`);
    if (t.missingPct > 30) warnings.push(`${t.name}: ${t.missingPct.toFixed(0)}% of cells are empty.`);
    if (t.errorCells) warnings.push(`${t.name}: ${t.errorCells} Excel error cell(s) (e.g. #DIV/0!) treated as empty.`);
  });
  ds.relationships.filter((r) => r.status === 'uncertain').forEach((r) => warnings.push(`Uncertain relationship ${r.many.table}.${r.many.col} → ${r.one.table}.${r.one.col} left disabled; confirm it in Data Model.`));
  const diff = { addedTables: [], removedTables: [], changed: [], same: false };
  if (prev) {
    const pm = new Map(prev.tables.filter((t) => t.kind === 'source').map((t) => [t.name, t]));
    const nm = new Map(src.map((t) => [t.name, t]));
    diff.addedTables = [...nm.keys()].filter((k) => !pm.has(k));
    diff.removedTables = [...pm.keys()].filter((k) => !nm.has(k));
    for (const [name, t] of nm) {
      const p = pm.get(name); if (!p) continue;
      const pc = new Set(p.cols.map((c) => c.label)), nc = new Set(t.cols.map((c) => c.label));
      const added = [...nc].filter((c) => !pc.has(c)), removed = [...pc].filter((c) => !nc.has(c));
      const reordered = !added.length && !removed.length && p.cols.map((c) => c.label).join('|') !== t.cols.map((c) => c.label).join('|');
      if (added.length || removed.length || reordered) diff.changed.push({ table: name, added, removed, reordered, renamedGuess: added.length === removed.length ? removed.map((r, i) => [r, added[i]]) : [] });
    }
    diff.same = !diff.addedTables.length && !diff.removedTables.length && !diff.changed.length;
  }
  return { errors, warnings, tables, diff, relationships: ds.relationships, sheets: ds.sheets, fileName: ds.fileName, fileSize: ds.fileSize, signature: ds.signature, hasPrev: !!prev };
}
