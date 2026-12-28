import React from 'react';
import { useDatasetStore } from '../../state/datasetStore';
import { useSessionStore } from '../../state/sessionStore';
import { isConnected } from '../../engine/graph';

export default function Panel({ title, w, children, className = '', right, tableId, style }) {
  const config = useDatasetStore((s) => s.config);
  const ds = useDatasetStore((s) => s.dataset);
  const hasFilters = useDatasetStore((s) => Object.keys(s.filters).length > 0);
  const pub = useSessionStore((s) => s.mode === 'public');
  const independent = !pub && tableId && config && hasFilters && !isConnected(config.relationships, tableId, config.primaryTable);
  const tn = tableId && ds.tables.find((t) => t.id === tableId)?.name;
  const showFilters = w?.cfg?.showFilters !== false;
  const hideHead = !!w?.style?.hideTitle && !showFilters && !independent;
  return (
    <section className={`panel ${className}`} style={style}>
      {!hideHead && (
        <div className="panel-head">
          <h2 title={w?.title || title}>{w?.title || title}</h2>
          {(independent || (showFilters && right)) && (
            <div className="panel-right">
              {independent && <span className="badge-indep" title={`${tn} has no enabled relationship to ${ds.tables.find((t) => t.id === config.primaryTable)?.name}, so filters on the main table do not apply here. Only filters on its own columns do.`}>not linked</span>}
              {showFilters && right}
            </div>
          )}
        </div>
      )}
      <div className="panel-body"><div className="panel-fill">{children}</div></div>
    </section>
  );
}
