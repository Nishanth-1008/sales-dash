import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import FilterBar from '../components/explorer/FilterBar';
import Canvas from '../components/canvas/Canvas';
import { useDatasetStore } from '../state/datasetStore';
import { useDashboardStore } from '../state/dashboardStore';

export default function DashboardView() {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config), setView = useDashboardStore((s) => s.setView);
  const notes = useMemo(() => {
    const n = [];
    ds.tables.forEach((t) => { if (t.totalRows?.length) n.push(`${t.name}: ${t.totalRows.length} total row excluded to avoid double-counting`); if (t.quality.duplicates && config.dedupe?.[t.id]) n.push(`${t.name}: ${t.quality.duplicates} duplicate row(s) excluded`); });
    return n;
  }, [ds, config.dedupe]);
  const uncertain = ds.relationships.filter((r) => r.status === 'uncertain' && !config.relationships.find((x) => x.id === r.id)?.enabled).length;
  return (
    <>
      {config.filterBar?.show !== false && <FilterBar />}
      {(notes.length > 0 || uncertain > 0) && <div className="notes"><Info size={14} />{notes.join(' · ')}{uncertain > 0 && ` · ${uncertain} uncertain relationship(s) disabled`} <button className="link-btn" onClick={() => setView('quality')}>details</button></div>}
      <Canvas />
    </>
  );
}
