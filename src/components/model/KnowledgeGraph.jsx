import React, { useMemo, useState } from 'react';
import Chart from '../common/Chart';
import { useDatasetStore } from '../../state/datasetStore';
import { useDashboardStore } from '../../state/dashboardStore';
import { useSessionStore } from '../../state/sessionStore';
import { buildKnowledgeGraph, GRAPH_CATEGORIES } from '../../engine/graph';
import { fmtNum } from '../../engine/util';

const COLORS = ['#244f8f', '#c99a21', '#8a5fb5', '#2c7a4f', '#c0617a', '#6b7f7a'];
const SIZE = { 0: 30, 1: 24, 2: 12, 3: 18, 4: 18, 5: 14 };
export default function KnowledgeGraph() {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config), setConfig = useDatasetStore((s) => s.setConfig), setActivePage = useDatasetStore((s) => s.setActivePage), selectWidget = useDatasetStore((s) => s.selectWidget), setEditMode = useDatasetStore((s) => s.setEditMode);
  const dark = useSessionStore((s) => s.dark);
  const setView = useDashboardStore((s) => s.setView), openExplorer = useDashboardStore((s) => s.openExplorer);
  const [layers, setLayers] = useState({ columns: false, measures: true, widgets: false }); const [pick, setPick] = useState(null);
  const g = useMemo(() => buildKnowledgeGraph(ds, config, layers), [ds, config, layers]);
  const text = dark ? '#d5ddd9' : '#1d2a24';
  const option = useMemo(() => ({
    tooltip: { formatter: (p) => (p.dataType === 'edge' ? p.data.title : `<b>${p.data.name}</b><br/>${p.data.detail}`) },
    legend: [{ data: GRAPH_CATEGORIES.filter((_, i) => g.nodes.some((n) => n.cat === i)).map((c) => c.name), textStyle: { color: text }, top: 0 }],
    series: [{
      type: 'graph', layout: 'force', roam: true, draggable: true, categories: GRAPH_CATEGORIES.map((c, i) => ({ name: c.name, itemStyle: { color: COLORS[i] } })),
      force: { repulsion: layers.columns || layers.widgets ? 320 : 520, edgeLength: [90, 200], gravity: 0.08 }, edgeSymbol: ['none', 'arrow'], edgeSymbolSize: 7,
      label: { show: true, position: 'right', fontSize: 11, color: text }, emphasis: { focus: 'adjacency', lineStyle: { width: 4 } },
      data: g.nodes.map((n) => ({ id: n.id, name: n.name, category: n.cat, symbolSize: n.kind === 'table' ? SIZE[n.cat] + Math.min(22, Math.log10(Math.max(10, n.rows)) * 4) : SIZE[n.cat], symbol: n.kind === 'widget' ? 'roundRect' : n.kind === 'metric' ? 'diamond' : 'circle', itemStyle: n.isolated ? { borderColor: '#b9822a', borderWidth: 3, borderType: 'dashed' } : undefined, detail: n.kind === 'table' ? `${fmtNum(n.rows, 0)} rows${n.isolated ? ' · no enabled relationship' : ''}` : n.kind, _n: n })),
      links: g.edges.map((e) => ({ source: e.source, target: e.target, _e: e, title: e.kind === 'relationship' ? `${e.label}${e.matchedPct != null ? ` · ${fmtNum(e.matchedPct, 1)}% matched` : ''}${e.enabled ? '' : ' (off)'}` : e.kind,
        label: e.kind === 'relationship' ? { show: true, formatter: e.label, fontSize: 10, color: text } : undefined,
        lineStyle: e.kind === 'relationship' ? { width: e.enabled ? 2.5 : 1.5, type: e.enabled ? 'solid' : 'dashed', color: e.enabled ? (e.status === 'valid' ? '#2c7a4f' : '#b9822a') : '#8a948f', curveness: 0.1 } : { width: 1, type: e.kind === 'uses' ? 'dotted' : 'solid', color: dark ? '#4a5750' : '#b8c2bd', opacity: 0.8 } })),
    }],
  }), [g, text, dark, layers]);
  const onEvents = { click: (p) => setPick(p.dataType === 'edge' ? { edge: p.data._e } : { node: p.data._n }) };
  const rels = config.relationships; const upd = (id, patch) => setConfig({ relationships: rels.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const T = (id) => ds.tables.find((t) => t.id === id);
  const relsOf = (tid) => rels.filter((r) => !r.ignored && (r.many.table === tid || r.one.table === tid));
  const stat = { tables: ds.tables.length, on: rels.filter((r) => r.enabled && !r.ignored).length, off: rels.filter((r) => !r.enabled && !r.ignored).length, iso: g.nodes.filter((n) => n.isolated).length };
  const inspector = () => {
    if (!pick) return <p className="hint">Click a node or a line to inspect it. Drag nodes to rearrange and scroll to zoom. A dashed amber outline marks a table that no enabled relationship reaches, so filters on other tables never touch it.</p>;
    if (pick.edge?.kind === 'relationship') {
      const r = rels.find((x) => x.id === pick.edge.rel); if (!r) return null;
      return <div className="insp"><h4>Relationship</h4><p><b>{T(r.many.table)?.name}</b>.{r.many.col}<br />→ <b>{T(r.one.table)?.name}</b>.{r.one.col}</p><p className="hint">{r.cardinality}{r.via ? ` · ${r.via}` : ''} · {fmtNum(r.matchedPct, 1)}% matched · {r.unmatchedRows} unmatched rows</p>
        <label className="check wf-chk"><input type="checkbox" checked={r.enabled} onChange={(e) => upd(r.id, { enabled: e.target.checked })} />Filters flow through this relationship</label>
        <label className="wf"><span>Direction</span><select value={r.direction} onChange={(e) => upd(r.id, { direction: e.target.value })}><option value="both">both ways</option><option value="single">dimension → fact</option></select></label></div>;
    }
    const n = pick.node; if (!n) return <p className="hint">That line only shows ownership. Select a node or a relationship.</p>;
    if (n.kind === 'table') {
      const t = T(n.ref);
      return <div className="insp"><h4>{t.name}</h4><p className="hint">{t.modelRole} · {fmtNum(t.rowCount, 0)} rows · {t.cols.length} columns{t.quality.primaryKey ? ` · key ${t.quality.primaryKey.join(' + ')}` : ''}</p>
        {relsOf(t.id).map((r) => <label key={r.id} className="check wf-chk"><input type="checkbox" checked={r.enabled} onChange={(e) => upd(r.id, { enabled: e.target.checked })} />{T(r.many.table)?.name}.{r.many.col} → {T(r.one.table)?.name}.{r.one.col}</label>)}
        {!relsOf(t.id).length && <p className="hint err">No relationships. Filters on other tables do not reach this one.</p>}
        <button className="btn-secondary sm" onClick={() => openExplorer(t.id)}>Open in Data Explorer</button></div>;
    }
    if (n.kind === 'metric') return <div className="insp"><h4>{n.name}</h4><p className="hint">Formula</p><code>{n.formula}</code></div>;
    if (n.kind === 'measure') { const m = config.measures[n.ref]; return <div className="insp"><h4>{n.name}</h4><p className="hint">Variable <code>{n.ref}</code> reads {T(m.table)?.name}.{m.col}</p></div>; }
    if (n.kind === 'widget') return <div className="insp"><h4>{n.name}</h4><p className="hint">{n.wtype} widget on “{n.page}”</p><button className="btn-secondary sm" onClick={() => { setActivePage(n.pageId); setView('dashboard'); setEditMode(true); selectWidget(n.ref); }}>Edit on the dashboard</button></div>;
    return <div className="insp"><h4>{n.name}</h4><p className="hint">Key column of {T(n.table)?.name}</p></div>;
  };
  return (
    <div className="kg">
      <div className="kg-stats"><span><b>{stat.tables}</b> tables</span><span><b>{stat.on}</b> relationships on</span><span><b>{stat.off}</b> off</span><span className={stat.iso ? 'warn' : ''}><b>{stat.iso}</b> unreachable</span>
        <span className="kg-layers">{[['columns', 'Key columns'], ['measures', 'Measures and metrics'], ['widgets', 'Widgets']].map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })} />{l}</label>)}</span></div>
      <div className="kg-body"><div className="kg-canvas"><Chart option={option} onEvents={onEvents} height="540px" /></div><aside className="kg-side">{inspector()}</aside></div>
    </div>
  );
}
