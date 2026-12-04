import React, { useMemo, useState } from 'react';
import DataTable from '../components/explorer/DataTable';
import FilterBar from '../components/explorer/FilterBar';
import { useDatasetStore, useSelection } from '../state/datasetStore';
import { useDashboardStore } from '../state/dashboardStore';

export default function ExplorerView() {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config), tid = useDashboardStore((s) => s.explorerTable), search = useDashboardStore((s) => s.explorerSearch), open = useDashboardStore((s) => s.openExplorer);
  const sel = useSelection(); const [apply, setApply] = useState(true);
  const t = ds.tables.find((x) => x.id === tid) || ds.tables[0];
  const idx = useMemo(() => { const base = apply ? sel[t.id] ?? t.allIdx : t.allIdx; return config.dedupe?.[t.id] && apply ? base.filter((i) => !t.dupMask[i]) : base; }, [apply, sel, t, config.dedupe]);
  const groups = useMemo(() => { const m = new Map(); ds.tables.forEach((x) => { const k = x.sheet; (m.get(k) || m.set(k, []).get(k)).push(x); }); return [...m.entries()]; }, [ds]);
  return (
    <>
      <FilterBar />
      <div className="sheet-tabs">{groups.map(([sheet, ts]) => <div className="sheet-group" key={sheet}><small>{sheet}</small><div>{ts.map((x) => <button key={x.id} className={`chip ${x.id === t.id ? 'chip-on' : ''}`} onClick={() => open(x.id)}>{x.kind === 'source' ? (ts.length > 1 ? x.name.replace(`${sheet} · `, '') : x.name) : x.name.replace(`${sheet} · `, '')} <em>{x.rowCount.toLocaleString()}</em>{x.kind !== 'source' && <span className="tag">{x.kind}</span>}</button>)}</div></div>)}</div>
      <div className="panel dt-panel">
        <div className="dt-head"><h2>{t.name}</h2><span className="hint">{t.range ? `Source range ${t.range} · ` : ''}{t.cols.length} columns{t.note ? ` · ${t.note}` : ''}</span>
          <label className="check"><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> Apply dashboard filters</label></div>
        <DataTable table={t} rowIdx={idx} initialSearch={search} exportName={t.name} />
      </div>
    </>
  );
}
