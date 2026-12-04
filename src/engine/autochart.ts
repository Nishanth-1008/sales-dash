const measureOf = (t: any) => t.cols.find((c: any) => c.label === 'Value' && c.role === 'measure') || t.cols.find((c: any) => c.role === 'measure' && !c.ratio);
const usable = (ds: any) => ds.tables.filter((t: any) => !t.hasDerived && t.kind !== 'dimension');
export function findTrendTable(ds: any, tableId: string | undefined, measureKey: string | undefined) {
  const cands = usable(ds).filter((t: any) => !tableId || t.id === tableId).map((t: any) => {
    const m = t.cols.find((c: any) => c.isMonth && c.role === 'dimension');
    const meas = (measureKey && t.cols.find((c: any) => c.key === measureKey && c.role === 'measure')) || measureOf(t);
    if (!m || !meas) return null;
    const timeCols = t.cols.filter((c: any) => c.role === 'dimension' && c.index <= m.index);
    const splitCols = t.cols.filter((c: any) => c.role === 'dimension' && c.index > m.index);
    return { table: t, monthCol: m, timeCols, splitCols, measure: meas, score: (t.kind === 'derived' ? 1000 : 0) + t.rowCount };
  }).filter(Boolean);
  return cands.sort((a: any, b: any) => b.score - a.score)[0] || null;
}
export function findDailyTable(ds: any, tableId: string | undefined) {
  const cands = usable(ds).filter((t: any) => !tableId || t.id === tableId).map((t: any) => {
    const d = t.cols.find((c: any) => c.role === 'day'); const meas = measureOf(t);
    if (!d || !meas) return null;
    return { table: t, dayCol: d, splitCols: t.cols.filter((c: any) => c.role === 'dimension'), measure: meas, measures: t.cols.filter((c: any) => c.role === 'measure' && !c.ratio), score: (t.kind === 'derived' ? 1000 : 0) + t.rowCount };
  }).filter(Boolean);
  return cands.sort((a: any, b: any) => b.score - a.score)[0] || null;
}
