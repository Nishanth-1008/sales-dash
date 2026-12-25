import React, { useMemo, useRef, useState, useEffect } from 'react';
import { RefreshCw, UploadCloud, Search, Share2, Download, RotateCcw, BarChart3, LogOut } from 'lucide-react';
import { ThemeToggle } from './common/ThemeToggle';
import { useDatasetStore, useSelection, useMetrics } from '../state/datasetStore';
import { useDashboardStore } from '../state/dashboardStore';
import { tableToAoA, downloadXLSX, downloadCSV } from '../engine/exporters';
import { rowIdx } from '../engine/query';

const textCache = new WeakMap();
function haystack(t) { let h = textCache.get(t); if (!h) { h = t.rows.map((_, i) => t.cols.map((c) => c.keys[i]).join('\u0001').toLowerCase()); textCache.set(t, h); } return h; }

function useOutside(cb) { const ref = useRef(null); useEffect(() => { const h = (e) => { if (ref.current && !ref.current.contains(e.target)) cb(); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, [cb]); return ref; }

function SearchBox() {
  const ds = useDatasetStore((s) => s.dataset), openExplorer = useDashboardStore((s) => s.openExplorer);
  const [q, setQ] = useState(''); const [dq, setDq] = useState(''); const [open, setOpen] = useState(false);
  useEffect(() => { const id = setTimeout(() => setDq(q.trim().toLowerCase()), 250); return () => clearTimeout(id); }, [q]);
  const ref = useOutside(() => setOpen(false));
  const res = useMemo(() => (dq.length < 2 ? [] : ds.tables.map((t) => ({ t, n: haystack(t).reduce((n, h) => n + (h.includes(dq) ? 1 : 0), 0) })).filter((x) => x.n)), [dq, ds]);
  return (
    <div className="hsearch" ref={ref}><Search size={14} /><input placeholder="Search all sheets…" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && dq.length >= 2 && <div className="ms-pop right wide">{res.length ? res.map(({ t, n }) => <button key={t.id} className="search-hit" onClick={() => { openExplorer(t.id, q.trim()); setOpen(false); }}><b>{t.name}</b><small>{n} matching row{n > 1 ? 's' : ''}</small></button>) : <div className="ms-empty">No matches in any sheet</div>}</div>}
    </div>
  );
}
export function ExportMenu() {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config);
  const sel = useSelection(); const M = useMetrics(sel); const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false));
  const exportAll = () => { downloadXLSX(ds.tables.filter((t) => t.kind !== 'dimension').map((t) => ({ name: t.name, aoa: tableToAoA(t, rowIdx(sel, t, config.dedupe?.[t.id])) })), `${config.title} - filtered.xlsx`); setOpen(false); };
  const exportMetrics = () => { const rows = [['Metric', 'Value', 'Formula / source', 'Status']]; Object.entries(M).filter(([k]) => !k.startsWith('__')).forEach(([k, m]) => rows.push([m.def?.label || config.measures?.[k]?.label || k, m.value ?? '', m.def?.formula || (config.measures?.[k] ? `${config.measures[k].table}.${config.measures[k].col}` : 'parameter'), m.error || 'ok'])); downloadCSV(rows, `${config.title} - metrics.csv`); setOpen(false); };
  return (
    <div className="ms" ref={ref}><button className="action-btn" onClick={() => setOpen(!open)} title="Export"><Download size={18} /><span>Export</span></button>
      {open && <div className="ms-pop right wide"><button className="search-hit" onClick={exportAll}><b>Filtered data → Excel</b><small>Every table, rows matching the active filters</small></button><button className="search-hit" onClick={exportMetrics}><b>Metric summary → CSV</b><small>All KPIs and formulas under the active filters</small></button><div className="ms-empty">Per-sheet CSV / Excel: open Data Explorer.</div></div>}
    </div>
  );
}
export default function Header({ onOpenAi, onLogout }) {
  const { config, dataset, setUploadOpen, refresh, resetDashboard, loading } = useDatasetStore(); const setView = useDashboardStore((s) => s.setView);
  return (
    <header className="topbar">
      <div className="brand"><img src="/blue_angels.jpeg" alt="Blue Angels logo" className="brand-logo" /><span>Modern<br />Trade</span></div>
      <div className="topbar-center"><h1 title={config.title}>{config.title}</h1>
        <div className="meta-bar"><span className="user-tag" title={`${dataset.sheets.length} sheets · ${dataset.tables.length} tables`}>{dataset.fileName}</span><span className="sync-tag">Loaded {new Date(dataset.loadedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></div></div>
      <SearchBox />
      <div className="top-actions"><button className="action-btn" onClick={onOpenAi} title="Performance Brief"><BarChart3 size={18} /><span>Brief</span></button><button className="action-btn" onClick={() => setView('views')} title="Save and publish what viewers see"><Share2 size={18} /><span>Views</span></button><ExportMenu /><ThemeToggle />
        <button className="action-btn" onClick={resetDashboard} title="Reset filters and settings to auto-detected defaults"><RotateCcw size={18} /></button>
        <button className="action-btn upload-action-btn" onClick={() => setUploadOpen(true)}><UploadCloud size={18} /><span>Upload</span></button>
        <button className={`action-btn ${loading ? 'spin' : ''}`} onClick={refresh} title="Re-read the stored workbook"><RefreshCw size={18} /></button>
        {onLogout && <button className="action-btn" onClick={onLogout} title="Sign out"><LogOut size={18} /></button>}</div>
    </header>
  );
}
