import React, { useMemo } from 'react';
import Panel from '../../ui/Panel';
import DataTable from '../../components/explorer/DataTable';
import { useDashboardStore, useSelection } from '../../store/dashboardStore';
import { tableById } from '../../engine/query';

/** Lean by default: search, rows and a pager. Everything else is opt-in from the widget settings. */
export const TABLE_LEAN = { showSearch: true, showCount: true, showPager: true, showPageSize: false, showColumns: false, showExport: false, showFilterRow: false, zebra: false, wrap: false, stickyHeader: true, fontSize: 13, rowPad: 5, headerBg: '', headerFg: '', align: 'auto' };
export default function TableWidget({ w }) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config);
  const sel = useSelection(); const t = tableById(ds, w.cfg.table);
  const idx = useMemo(() => { if (!t) return []; const b = sel[t.id] ?? t.allIdx; return config.dedupe?.[t.id] ? b.filter((i) => !t.dupMask[i]) : b; }, [sel, t, config.dedupe]);
  if (!t) return <Panel title="Data table" w={w}><div className="no-data">Pick a table in the widget settings.</div></Panel>;
  return <Panel title={t.name} w={w} tableId={t.id} className="table-widget"><DataTable table={t} rowIdx={idx} colKeys={w.cfg.cols} pageSize={w.cfg.pageSize} exportName={t.name} opts={{ ...TABLE_LEAN, ...(w.cfg.opts || {}) }} colLabels={w.cfg.colLabels} /></Panel>;
}
