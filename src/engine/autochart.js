const measureOf = (t) => t.cols.find((c) => c.label === 'Value' && c.role === 'measure') || t.cols.find((c) => c.role === 'measure' && !c.ratio);
const usable = (ds) => ds.tables.filter((t) => !t.hasDerived && t.kind !== 'dimension');
export function findTrendTable(ds, tableId, measureKey) {
  const cands = usable(ds).filter((t) => !tableId || t.id === tableId).map((t) => {
    const m = t.cols.find((c) => c.isMonth && c.role === 'dimension');
    const meas = (measureKey && t.cols.find((c) => c.key === measureKey && c.role === 'measure')) || measureOf(t);
    if (!m || !meas) return null;
    const timeCols = t.cols.filter((c) => c.role === 'dimension' && c.index <= m.index);
    const splitCols = t.cols.filter((c) => c.role === 'dimension' && c.index > m.index);
    return { table: t, monthCol: m, timeCols, splitCols, measure: meas, score: (t.kind === 'derived' ? 1000 : 0) + t.rowCount };
  }).filter(Boolean);
  return cands.sort((a, b) => b.score - a.score)[0] || null;
}
export function findDailyTable(ds, tableId) {
  const cands = usable(ds).filter((t) => !tableId || t.id === tableId).map((t) => {
    const d = t.cols.find((c) => c.role === 'day'); const meas = measureOf(t);
    if (!d || !meas) return null;
    return { table: t, dayCol: d, splitCols: t.cols.filter((c) => c.role === 'dimension'), measure: meas, measures: t.cols.filter((c) => c.role === 'measure' && !c.ratio), score: (t.kind === 'derived' ? 1000 : 0) + t.rowCount };
  }).filter(Boolean);
  return cands.sort((a, b) => b.score - a.score)[0] || null;
}
