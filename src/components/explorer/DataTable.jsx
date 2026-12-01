import React, { useMemo, useState, useEffect } from 'react';
import { useReactTable, getCoreRowModel, getSortedRowModel, getFilteredRowModel, getPaginationRowModel, flexRender } from '@tanstack/react-table';
import { Download, Columns3, ArrowUp, ArrowDown, Search, X } from 'lucide-react';
import { fmtCell, fmtNum, keyOf } from '../../engine/util';
import { tableToAoA, downloadCSV, downloadXLSX } from '../../engine/exporters';
import { useDashboardStore } from '../../store/dashboardStore';

const FULL = { showSearch: true, showCount: true, showPager: true, showPageSize: true, showColumns: true, showExport: true, showFilterRow: true, stickyHeader: true, align: 'auto' };
export const COL_FORMATS = [['', 'Automatic'], ['int', 'Whole number'], ['d1', '1 decimal'], ['d2', '2 decimals'], ['pct_ratio', 'Percent (0.25 → 25%)'], ['pct_plain', 'Percent (25 → 25%)'], ['text', 'Show as text']];
export function fmtByMeta(v, col, meta) {
  if (typeof v !== 'number' || !meta?.format) return fmtCell(v, col);
  const L = { maximumFractionDigits: 0 };
  switch (meta.format) {
    case 'int': return v.toLocaleString(undefined, L);
    case 'd1': return v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    case 'd2': return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'pct_ratio': return `${(v * 100).toFixed(1)}%`;
    case 'pct_plain': return `${v.toFixed(1)}%`;
    case 'text': return String(v);
    default: return fmtCell(v, col);
  }
}

const numFilter = (row, id, v) => {
  const raw = row.getValue(id); const q = String(v).trim();
  if (!q) return true;
  const m = q.match(/^(>=|<=|>|<|=)?\s*(-?\d+(\.\d+)?)$/); const r = q.match(/^(-?\d+(\.\d+)?)\s*\.\.\s*(-?\d+(\.\d+)?)$/);
  if (typeof raw === 'number') {
    if (r) return raw >= +r[1] && raw <= +r[3];
    if (m) { const n = +m[2]; switch (m[1]) { case '>': return raw > n; case '<': return raw < n; case '>=': return raw >= n; case '<=': return raw <= n; default: return raw === n; } }
  }
  return fmtCell(raw).toLowerCase().includes(q.toLowerCase());
};

export default function DataTable({ table, rowIdx, initialSearch = '', exportName, colKeys, pageSize = 25, opts, colLabels }) {
  const o = { ...FULL, ...(opts || {}) }; const colMeta = useDashboardStore((s) => s.config?.columnMeta) || {};
  const meta = (c) => colMeta[`${table.id}::${c.key}`];
  const data = useMemo(() => rowIdx.map((i) => table.rows[i]), [table, rowIdx]);
  const columns = useMemo(() => table.cols.map((c) => ({
    id: c.key, header: colLabels?.[c.key] || c.label, accessorFn: (r) => r[c.key], meta: { col: c },
    cell: (info) => { const v = info.getValue(); return <span className={c.type === 'number' ? 'num' : ''} style={o.align !== 'auto' && o.align ? { textAlign: o.align, display: 'block' } : undefined}>{fmtByMeta(v, c, colMeta[`${table.id}::${c.key}`])}</span>; },
    filterFn: c.type === 'number' ? numFilter : (row, id, v) => fmtCell(row.getValue(id)).toLowerCase().includes(String(v).toLowerCase()),
    sortingFn: c.type === 'date' ? (a, b, id) => (a.getValue(id)?.getTime?.() ?? 0) - (b.getValue(id)?.getTime?.() ?? 0) : 'auto',
  })), [table, colLabels, colMeta, o.align]);
  const [sorting, setSorting] = useState([]); const [colFilters, setColFilters] = useState([]); const [global, setGlobal] = useState(initialSearch);
  const initVis = () => (colKeys?.length ? Object.fromEntries(table.cols.filter((c) => !colKeys.includes(c.key)).map((c) => [c.key, false])) : Object.fromEntries(table.cols.filter((c) => colMeta[`${table.id}::${c.key}`]?.hidden).map((c) => [c.key, false])));
  const [vis, setVis] = useState(initVis); const [showCols, setShowCols] = useState(false); const [pagination, setPagination] = useState({ pageIndex: 0, pageSize });
  useEffect(() => { setSorting([]); setColFilters([]); setVis(initVis()); setGlobal(initialSearch); setPagination((p) => ({ ...p, pageIndex: 0 })); }, [table.id, initialSearch, (colKeys || []).join()]);
  const tbl = useReactTable({
    data, columns, state: { sorting, columnFilters: colFilters, globalFilter: global, columnVisibility: vis, pagination },
    onSortingChange: setSorting, onColumnFiltersChange: setColFilters, onGlobalFilterChange: setGlobal, onColumnVisibilityChange: setVis, onPaginationChange: setPagination,
    globalFilterFn: (row, _id, v) => { const q = String(v).toLowerCase(); return table.cols.some((c) => { const x = row.original[c.key]; return x != null && keyOf(x).toLowerCase().includes(q); }); },
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel(), autoResetPageIndex: true,
  });
  const filtered = tbl.getFilteredRowModel().rows.length; const visCols = tbl.getVisibleLeafColumns();
  const exportRows = () => { const rows = tbl.getSortedRowModel().rows; const keys = visCols.map((c) => c.id); const cols = table.cols.filter((c) => keys.includes(c.key)); return [cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => { const v = r.original[c.key]; return v instanceof Date ? keyOf(v) : v ?? ''; }))]; };
  const base = (exportName || table.name).replace(/[^\w\- ]+/g, '_');
  const pageCount = tbl.getPageCount();
  return (
    <div className="dt">
      {(o.showSearch || o.showCount || o.showColumns || o.showExport) && <div className="dt-bar">
        {o.showSearch && <div className="dt-search"><Search size={14} /><input placeholder={`Search ${table.name}…`} value={global} onChange={(e) => setGlobal(e.target.value)} />{global && <X size={14} onClick={() => setGlobal('')} />}</div>}
        {o.showCount && <span className="dt-count">{fmtNum(filtered, 0)} of {fmtNum(table.rowCount, 0)} rows{rowIdx.length !== table.rowCount ? ` (dashboard filters: ${fmtNum(rowIdx.length, 0)})` : ''} · {visCols.length} of {table.cols.length} columns</span>}
        {(o.showColumns || o.showExport) && <div className="dt-actions">
          {o.showColumns && <div className="ms"><button className="btn-secondary sm" onClick={() => setShowCols(!showCols)}><Columns3 size={14} /> Columns</button>
            {showCols && <div className="ms-pop right"><div className="ms-actions"><button onClick={() => tbl.toggleAllColumnsVisible(true)}>Show all</button><button onClick={() => tbl.toggleAllColumnsVisible(false)}>Hide all</button></div><div className="ms-list">{tbl.getAllLeafColumns().map((c) => <label className="ms-item" key={c.id}><input type="checkbox" checked={c.getIsVisible()} onChange={c.getToggleVisibilityHandler()} /><span>{c.columnDef.header}</span></label>)}</div></div>}</div>}
          {o.showExport && <><button className="btn-secondary sm" onClick={() => downloadCSV(exportRows(), `${base}.csv`)} title="Exports the current search/filter/sort and visible columns"><Download size={14} /> CSV</button>
          <button className="btn-secondary sm" onClick={() => downloadXLSX([{ name: table.name, aoa: exportRows() }], `${base}.xlsx`)} title="Exports the current search/filter/sort and visible columns"><Download size={14} /> Excel</button>
          <button className="btn-secondary sm" onClick={() => downloadXLSX([{ name: table.name, aoa: tableToAoA(table, table.allIdx) }], `${base} - full.xlsx`)} title="Entire sheet, ignoring all filters">Full sheet</button></>}
        </div>}
      </div>}
      <div className="dt-scroll" style={{ '--dt-fs': `${o.fontSize || 12.5}px`, '--dt-pad': `${o.rowPad ?? 4}px`, '--dt-head-bg': o.headerBg || undefined, '--dt-head-fg': o.headerFg || undefined }}>
        <table className={`dt-table ${o.zebra ? 'zebra' : ''} ${o.wrap ? 'wrap' : ''} ${o.stickyHeader === false ? 'no-stick' : ''}`}><thead>
          {tbl.getHeaderGroups().map((hg) => <React.Fragment key={hg.id}>
            <tr>{hg.headers.map((h) => <th key={h.id} onClick={h.column.getToggleSortingHandler()} className="sortable" title={colMeta[`${table.id}::${h.column.id}`]?.desc || `${h.column.columnDef.meta.col.type} · ${h.column.columnDef.meta.col.role}`}>{flexRender(h.column.columnDef.header, h.getContext())}{h.column.getIsSorted() === 'asc' ? <ArrowUp size={12} /> : h.column.getIsSorted() === 'desc' ? <ArrowDown size={12} /> : null}</th>)}</tr>
            {o.showFilterRow && <tr className="filter-row">{hg.headers.map((h) => <th key={h.id}><input placeholder={h.column.columnDef.meta.col.type === 'number' ? '>10, 1..5' : 'filter'} value={h.column.getFilterValue() ?? ''} onChange={(e) => h.column.setFilterValue(e.target.value || undefined)} /></th>)}</tr>}
          </React.Fragment>)}
        </thead>
          <tbody>{tbl.getRowModel().rows.map((r) => <tr key={r.id}>{r.getVisibleCells().map((c) => <td key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}</tr>)}</tbody></table>
        {!tbl.getRowModel().rows.length && <div className="no-data">{table.rowCount === 0 ? 'This sheet has no rows.' : rowIdx.length === 0 ? 'No rows match the active dashboard filters.' : 'No rows match the search or column filters.'}</div>}
      </div>
      {o.showPager && <div className="dt-pager">
        {o.showPageSize && <button className="btn-secondary sm" disabled={!tbl.getCanPreviousPage()} onClick={() => tbl.setPageIndex(0)}>« First</button>}
        <button className="btn-secondary sm" disabled={!tbl.getCanPreviousPage()} onClick={() => tbl.previousPage()}>‹ Prev</button>
        <span>Page {pageCount ? pagination.pageIndex + 1 : 0} of {pageCount}</span>
        <button className="btn-secondary sm" disabled={!tbl.getCanNextPage()} onClick={() => tbl.nextPage()}>Next ›</button>
        {o.showPageSize && <button className="btn-secondary sm" disabled={!tbl.getCanNextPage()} onClick={() => tbl.setPageIndex(pageCount - 1)}>Last »</button>}
        {o.showPageSize && <select value={pagination.pageSize} onChange={(e) => tbl.setPageSize(+e.target.value)}>{[...new Set([pageSize, 10, 25, 50, 100, 250])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} / page</option>)}</select>}
      </div>}
    </div>
  );
}
