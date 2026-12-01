import React, { useMemo, useState } from 'react';
import { useDashboardStore } from '../store/dashboardStore';
import { fmtNum } from '../engine/util';
import { sumCol } from '../engine/query';

export default function QualityView() {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), setConfig = useDashboardStore((s) => s.setConfig);
  const [open, setOpen] = useState({});
  const recon = useMemo(() => Object.fromEntries(ds.tables.filter((t) => t.totalRows?.length).map((t) => [t.id, t.cols.filter((c) => c.role === 'measure' && !c.ratio).map((c) => {
    const tr = t.totalRows[0].values[c.key]; if (typeof tr !== 'number') return null;
    const s = sumCol(t, t.allIdx, c.key) ?? 0; return { col: c.label, detail: s, total: tr, ok: Math.abs(s - tr) <= Math.max(1e-6, Math.abs(tr) * 1e-4) };
  }).filter(Boolean)])), [ds]);
  return (
    <div className="view-stack">
      <div className="panel"><div className="panel-head"><h2>Dataset</h2></div>
        <div className="info-grid"><div><small>File</small><b>{ds.fileName}</b></div><div><small>Size</small><b>{(ds.fileSize / 1024).toFixed(1)} KB</b></div><div><small>Last upload / load</small><b>{new Date(ds.loadedAt).toLocaleString()}</b></div><div><small>Sheets</small><b>{ds.sheets.map((s) => `${s.name} (${s.blocks || 0} block${s.blocks === 1 ? '' : 's'})`).join(', ')}</b></div><div><small>Tables</small><b>{ds.tables.length}</b></div><div><small>Relationships enabled</small><b>{config.relationships.filter((r) => r.enabled).length} of {config.relationships.length}</b></div></div>
        {ds.warnings.length > 0 && <ul className="warn-list">{ds.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}</div>
      {ds.tables.map((t) => {
        const q = t.quality; const pct = q.totalCells ? (q.missingCells / q.totalCells) * 100 : 0;
        return (
          <div className="panel" key={t.id}><div className="panel-head"><h2>{t.name}</h2><button className="link-btn" onClick={() => setOpen({ ...open, [t.id]: !open[t.id] })}>{open[t.id] ? 'Hide columns' : 'Show columns'}</button></div>
            <div className="info-grid"><div><small>Rows</small><b>{fmtNum(t.rowCount, 0)}</b></div><div><small>Columns</small><b>{t.cols.length}</b></div><div><small>Empty cells</small><b>{fmtNum(q.missingCells, 0)} ({pct.toFixed(1)}%)</b></div><div><small>Exact duplicate rows</small><b className={q.duplicates ? 'text-red' : ''}>{q.duplicates}</b></div><div><small>Excel error cells</small><b>{q.errorCells}</b></div><div><small>Unreadable numbers</small><b>{q.invalidNumbers}</b></div><div><small>Likely key</small><b>{q.primaryKey ? q.primaryKey.join(' + ') : 'none found'}</b></div></div>
            {q.duplicates > 0 && <label className="check"><input type="checkbox" checked={!!config.dedupe?.[t.id]} onChange={(e) => setConfig({ dedupe: { ...config.dedupe, [t.id]: e.target.checked } })} /> Exclude exact duplicate rows from KPIs, charts and matrices</label>}
            {t.totalRows?.length > 0 && <div className="recon"><b>Total row excluded</b> ({t.totalRows.map((r) => `row ${r.rowNumber} "${r.label}"`).join(', ')}) — reconciliation of detail rows vs. that total:
              <div className="chips">{recon[t.id].map((r) => <span key={r.col} className={`col-chip ${r.ok ? 'r-ok' : 'r-bad'}`} title={`detail ${fmtNum(r.detail)} vs total ${fmtNum(r.total)}`}>{r.col}: {r.ok ? 'matches' : `differs (${fmtNum(r.detail)} vs ${fmtNum(r.total)})`}</span>)}</div></div>}
            {open[t.id] && <div className="table-wrap" style={{ maxHeight: 320 }}><table><thead><tr><th>Column</th><th>Type</th><th>Role</th><th>Empty</th><th>Distinct</th><th>Min</th><th>Max</th></tr></thead><tbody>{t.cols.map((c) => <tr key={c.key}><td>{c.label}</td><td>{c.type}</td><td>{c.role}</td><td>{c.stats.missing} ({t.rowCount ? ((c.stats.missing / t.rowCount) * 100).toFixed(0) : 0}%)</td><td>{c.stats.distinct}</td><td>{c.type === 'date' ? (c.stats.min ? new Date(c.stats.min).toISOString().slice(0, 10) : '') : c.stats.min != null ? fmtNum(c.stats.min) : ''}</td><td>{c.type === 'date' ? (c.stats.max ? new Date(c.stats.max).toISOString().slice(0, 10) : '') : c.stats.max != null ? fmtNum(c.stats.max) : ''}</td></tr>)}</tbody></table></div>}
          </div>);
      })}
    </div>
  );
}
