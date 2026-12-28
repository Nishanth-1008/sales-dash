import React from 'react';
import { X } from 'lucide-react';
import MultiSelect from '../common/MultiSelect';
import { useDatasetStore } from '../../state/datasetStore';
import { WIDGET_TYPES, minSize } from '../../engine/canvas';
import { TABLE_LEAN } from '../panels/TableWidget';
import { AGGS, tableById } from '../../engine/query';
import { CHART_TYPES } from '../panels/ChartWidget';
import { defaultMatrixCols } from '../panels/Matrix';

const F = ({ label, children, wide }) => <label className={`wf ${wide ? 'wide' : ''}`}><span>{label}</span>{children}</label>;
const Sel = ({ label, value, onChange, options, empty }) => <F label={label}><select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>{empty !== undefined && <option value="">{empty}</option>}{options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}</select></F>;
const Num = ({ label, value, onChange, min, max, step = 1, ph }) => <F label={label}><input type="number" min={min} max={max} step={step} placeholder={ph} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : +e.target.value)} /></F>;
const Col = ({ label, value, onChange }) => <label className="color-in"><input type="color" value={value || '#ffffff'} onChange={(e) => onChange(e.target.value)} />{label}{value && <button className="chip-x" onClick={() => onChange('')} title="Back to the default">×</button>}</label>;
const Chk = ({ label, value, onChange }) => <label className="check wf-chk"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;

export default function WidgetSettings() {
  const { dataset: ds, config, selectedWidget, selectWidget, updateWidget, removeWidget, duplicateWidget } = useDatasetStore();
  const page = config.canvas.pages.find((p) => p.id === config.canvas.activePage) || config.canvas.pages[0];
  const w = page.widgets.find((x) => x.id === selectedWidget);
  if (!w) return null;
  const c = w.cfg || {}; const set = (patch) => updateWidget(w.id, { cfg: patch }); const T = tableById(ds, c.table || config.primaryTable);
  const tOpts = ds.tables.filter((t) => t.kind !== 'dimension').map((t) => ({ value: t.id, label: t.name }));
  const dimCols = (t) => (t?.cols || []).filter((x) => ['dimension', 'day', 'date', 'id'].includes(x.role)).map((x) => ({ value: x.key, label: x.label }));
  const numCols = (t) => (t?.cols || []).filter((x) => x.type === 'number').map((x) => ({ value: x.key, label: x.label }));
  const allCols = (t) => (t?.cols || []).map((x) => ({ value: x.key, label: x.label }));
  const monthTables = ds.tables.filter((t) => t.cols.some((x) => x.isMonth) && !t.hasDerived).map((t) => ({ value: t.id, label: t.name }));
  const dayTables = ds.tables.filter((t) => t.cols.some((x) => x.role === 'day') && !t.hasDerived).map((t) => ({ value: t.id, label: t.name }));
  const metricIds = [...Object.keys(config.measures).map((k) => ({ value: k, label: `${config.measures[k].label} (measure)` })), ...config.metrics.map((m) => ({ value: m.id, label: m.label }))];
  const measures = c.measures || [];
  const setM = (i, patch) => set({ measures: measures.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  let body = null;
  switch (w.type) {
    case 'kpi': body = <>
      <Sel label="Show" value={c.kind || 'preset'} onChange={(v) => set({ kind: v })} options={[{ value: 'preset', label: 'Preset card' }, { value: 'metric', label: 'A metric / measure' }, { value: 'column', label: 'Aggregate of any column' }]} />
      {(c.kind || 'preset') === 'preset' && <Sel label="Preset" value={c.preset || 'actual'} onChange={(v) => set({ preset: v })} options={[['actual', 'Actual vs target'], ['ach', 'Achievement'], ['ly', 'Last year & growth'], ['l3m', 'L3M'], ['pacing', 'Pacing & run rate']].map(([value, label]) => ({ value, label }))} />}
      {c.kind === 'metric' && <Sel label="Metric" value={c.id} onChange={(v) => set({ id: v })} options={metricIds} />}
      {c.kind === 'column' && <><Sel label="Table" value={c.table} onChange={(v) => set({ table: v, col: tableById(ds, v).cols[0].key })} options={tOpts} /><Sel label="Column" value={c.col} onChange={(v) => set({ col: v })} options={allCols(tableById(ds, c.table))} /><Sel label="Aggregation" value={c.agg || 'sum'} onChange={(v) => set({ agg: v })} options={AGGS} /></>}
      <Num label="Value size (px)" min={14} max={96} value={c.valueSize} ph="automatic" onChange={(v) => set({ valueSize: v })} />
      <Sel label="Align" value={c.align || ''} onChange={(v) => set({ align: v })} options={[{ value: '', label: 'Centre' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} />
      <F label="Note under the value" wide><input value={c.note || ''} onChange={(e) => set({ note: e.target.value })} /></F><Chk label="Hide the detail line" value={c.hideSub} onChange={(v) => set({ hideSub: v })} /></>; break;
    case 'matrix': {
      const mappedKeys = new Set(Object.values(config.measures || {}).map((m) => m.col));
      const extraCols = (T?.cols || []).filter((col) => col.type === 'number' && !mappedKeys.has(col.key)).map((col) => ({ value: `col:${col.key}`, label: col.label }));
      const all = [...Object.keys(config.measures).map((k) => ({ value: k, label: config.measures[k].label })), ...config.metrics.map((m) => ({ value: m.id, label: m.label })), ...extraCols];
      body = <><F label="Row dimension"><MultiSelect single minimal label="" options={dimCols(T).filter((o) => T.cols.find((x) => x.key === o.value).role === 'dimension')} selected={c.dims?.[0] ? [c.dims[0]] : []} onChange={(v) => v[0] && set({ dims: [v[0], ...(c.dims?.[1] && c.dims[1] !== v[0] ? [c.dims[1]] : [])] })} /></F>
        <F label="Then by"><MultiSelect single minimal label="" options={[{ value: '', label: '(none)' }, ...dimCols(T).filter((o) => o.value !== c.dims?.[0] && T.cols.find((x) => x.key === o.value).role === 'dimension')]} selected={[c.dims?.[1] || '']} onChange={(v) => set({ dims: v[0] ? [c.dims[0], v[0]] : [c.dims[0]] })} /></F>
        <F label="Columns" wide><MultiSelect minimal label="" options={all} selected={c.cols || defaultMatrixCols(config)} onChange={(v) => set({ cols: v })} /></F>
        <Chk label="Freeze first column" value={c.freezeFirstCol} onChange={(v) => set({ freezeFirstCol: v })} />
        <Chk label="Use card layout on mobile" value={c.mobileCards} onChange={(v) => set({ mobileCards: v })} /></>; break; }
    case 'dim': body = <>
      <Sel label="Table" value={c.table} onChange={(v) => set({ table: v, dim: dimCols(tableById(ds, v))[0]?.value, measure: undefined })} options={tOpts} />
      <Sel label="Category" value={c.dim} onChange={(v) => set({ dim: v })} options={dimCols(T)} />
      <Sel label="Type" value={c.type || 'bar'} onChange={(v) => set({ type: v })} options={[{ value: 'bar', label: 'Column' }, { value: 'hbar', label: 'Bar (horizontal)' }, { value: 'donut', label: 'Donut' }]} />
      <Sel label="Measure" value={c.measure ?? ''} onChange={(v) => set({ measure: v || undefined })} empty="Mapped Actual" options={numCols(T)} />
      <Chk label="Compare with target when available" value={c.target !== false} onChange={(v) => set({ target: v })} /></>; break;
    case 'chart': body = <>
      <Sel label="Table" value={c.table} onChange={(v) => { const t = tableById(ds, v); set({ table: v, x: dimCols(t)[0]?.value, measures: [{ col: numCols(t)[0]?.value || '*', agg: numCols(t).length ? 'sum' : 'count' }], split: '' }); }} options={tOpts} />
      <Sel label="Category (X)" value={c.x} onChange={(v) => set({ x: v })} options={dimCols(T)} />
      <Sel label="Chart type" value={c.type || 'bar'} onChange={(v) => set({ type: v })} options={CHART_TYPES.map(([value, label]) => ({ value, label }))} />
      {measures.map((m, i) => <div className="mrow" key={i}><select value={m.col} onChange={(e) => setM(i, { col: e.target.value })}><option value="*">Count of rows</option>{numCols(T).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>{m.col !== '*' && <select value={m.agg || 'sum'} onChange={(e) => setM(i, { agg: e.target.value })}>{AGGS.map((a) => <option key={a}>{a}</option>)}</select>}<input placeholder="label" value={m.label || ''} onChange={(e) => setM(i, { label: e.target.value })} />{measures.length > 1 && <button className="chip-x" onClick={() => set({ measures: measures.filter((_, j) => j !== i) })}>×</button>}</div>)}
      {measures.length < 4 && <button className="btn-secondary sm" onClick={() => set({ measures: [...measures, { col: numCols(T)[0]?.value || '*', agg: 'sum' }] })}>+ Measure</button>}
      <Sel label="Split series by (single measure)" value={c.split ?? ''} onChange={(v) => set({ split: v })} empty="(none)" options={dimCols(T).filter((o) => o.value !== c.x)} />
      <Sel label="Sort" value={c.sort || 'desc'} onChange={(v) => set({ sort: v })} options={[{ value: 'desc', label: 'Largest first' }, { value: 'asc', label: 'Smallest first' }, { value: 'natural', label: 'Data order' }]} />
      <F label="Show top N"><input type="number" min="1" max="200" value={c.topN || 15} onChange={(e) => set({ topN: +e.target.value || 15 })} /></F>
      <Chk label="Show value labels" value={c.labels} onChange={(v) => set({ labels: v })} /></>; break;
    case 'trend': { const tt = tableById(ds, c.table || monthTables[0]?.value); body = <>
      <Sel label="Table" value={c.table ?? ''} onChange={(v) => set({ table: v, measure: '', split: '' })} empty="Auto" options={monthTables} />
      <Sel label="Measure" value={c.measure ?? ''} onChange={(v) => set({ measure: v })} empty="Auto" options={numCols(tt)} />
      <Sel label="Style" value={c.style || 'line'} onChange={(v) => set({ style: v })} options={['line', 'area', 'bar']} />
      <Sel label="Window" value={c.win || '13'} onChange={(v) => set({ win: v })} options={[{ value: '13', label: 'Last 13 periods' }, { value: 'all', label: 'All' }]} /></>; break; }
    case 'daily': body = <><Sel label="Table" value={c.table ?? ''} onChange={(v) => set({ table: v, series: null, split: '' })} empty="Auto" options={dayTables} /><Chk label="Show required run-rate line" value={c.showRR !== false} onChange={(v) => set({ showRR: v })} /><p className="hint">Series and stacking are chosen on the chart itself.</p></>; break;
    case 'period': body = <><F label="Columns to compare" wide><MultiSelect minimal label="" options={numCols(tableById(ds, config.primaryTable))} selected={c.cols || []} onChange={(v) => set({ cols: v })} /></F><p className="hint">Empty = auto-selected period columns.</p></>; break;
    case 'table': { const o = { ...TABLE_LEAN, ...(c.opts || {}) }; const so = (p) => set({ opts: { ...(c.opts || {}), ...p } }); const labels = c.colLabels || {}; const shown = c.cols?.length ? c.cols : allCols(T).map((x) => x.value);
      body = <><Sel label="Table" value={c.table} onChange={(v) => set({ table: v, cols: [], colLabels: {} })} options={ds.tables.map((t) => ({ value: t.id, label: t.name }))} /><F label="Columns (empty = all)" wide><MultiSelect minimal label="" options={allCols(T)} selected={c.cols || []} onChange={(v) => set({ cols: v })} /></F>
        <Num label="Rows per page" min={3} max={250} value={c.pageSize || 10} onChange={(v) => set({ pageSize: v || 10 })} />
        <h4 className="ws-sub wide">Show</h4>
        <div className="wf wide chk-grid"><Chk label="Search box" value={o.showSearch} onChange={(v) => so({ showSearch: v })} /><Chk label="Row count" value={o.showCount} onChange={(v) => so({ showCount: v })} /><Chk label="Pager" value={o.showPager} onChange={(v) => so({ showPager: v })} /><Chk label="Page size and jump buttons" value={o.showPageSize} onChange={(v) => so({ showPageSize: v })} /><Chk label="Column picker" value={o.showColumns} onChange={(v) => so({ showColumns: v })} /><Chk label="Export buttons" value={o.showExport} onChange={(v) => so({ showExport: v })} /><Chk label="Column filter row" value={o.showFilterRow} onChange={(v) => so({ showFilterRow: v })} /></div>
        <h4 className="ws-sub wide">Format</h4>
        <Num label="Font size (px)" min={9} max={24} value={o.fontSize} onChange={(v) => so({ fontSize: v || 13 })} /><Num label="Row padding (px)" min={0} max={20} value={o.rowPad} onChange={(v) => so({ rowPad: v ?? 5 })} />
        <Sel label="Number alignment" value={o.align || 'auto'} onChange={(v) => so({ align: v })} options={[{ value: 'auto', label: 'Numbers right' }, 'left', 'center', 'right']} />
        <Col label="Header background" value={o.headerBg} onChange={(v) => so({ headerBg: v })} /><Col label="Header text" value={o.headerFg} onChange={(v) => so({ headerFg: v })} />
        <div className="wf wide chk-grid"><Chk label="Striped rows" value={o.zebra} onChange={(v) => so({ zebra: v })} /><Chk label="Wrap long text" value={o.wrap} onChange={(v) => so({ wrap: v })} /><Chk label="Pin header" value={o.stickyHeader} onChange={(v) => so({ stickyHeader: v })} /></div>
        <h4 className="ws-sub wide">Column names in this table</h4>
        {shown.map((k) => <div className="fl-row" key={k}><code>{T.cols.find((x) => x.key === k)?.label}</code><input placeholder="rename" value={labels[k] || ''} onChange={(e) => { const n = { ...labels }; if (e.target.value) n[k] = e.target.value; else delete n[k]; set({ colLabels: n }); }} /></div>)}</>; break; }
    case 'text': body = <>
      <F label="Text (or type straight into the block)" wide><textarea rows={4} value={c.text || ''} onChange={(e) => set({ text: e.target.value })} /></F>
      <Sel label="Preset" value={c.size || 'p'} onChange={(v) => set({ size: v, fontSize: undefined })} options={[{ value: 'h1', label: 'Heading' }, { value: 'h2', label: 'Sub-heading' }, { value: 'p', label: 'Paragraph' }]} />
      <Num label="Font size (px)" min={8} max={96} value={c.fontSize} ph="from preset" onChange={(v) => set({ fontSize: v })} />
      <Sel label="Font" value={c.family || ''} onChange={(v) => set({ family: v })} options={[{ value: '', label: 'Dashboard font' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Monospace' }]} />
      <Sel label="Weight" value={c.weight || ''} onChange={(v) => set({ weight: v ? +v : undefined })} options={[{ value: '', label: 'From preset' }, { value: 400, label: 'Regular' }, { value: 600, label: 'Semi-bold' }, { value: 800, label: 'Extra bold' }]} />
      <Num label="Line height" min={1} max={3} step={0.1} value={c.lineHeight} ph="1.4" onChange={(v) => set({ lineHeight: v })} />
      <Num label="Letter spacing (px)" min={-2} max={10} step={0.5} value={c.spacing} onChange={(v) => set({ spacing: v })} />
      <Sel label="Align" value={c.align || 'left'} onChange={(v) => set({ align: v })} options={['left', 'center', 'right']} />
      <Col label="Text colour" value={c.color} onChange={(v) => set({ color: v })} />
      <div className="wf wide fmt-row"><Chk label="Bold" value={c.bold} onChange={(v) => set({ bold: v })} /><Chk label="Italic" value={c.italic} onChange={(v) => set({ italic: v })} /><Chk label="Underline" value={c.underline} onChange={(v) => set({ underline: v })} /></div></>; break;
    default: body = <p className="hint">This widget uses the mapped Target / Actual / LY / L3M measures from Settings.</p>;
  }
  const st = (w.style && w.style.shell ? w.style.shell : w.style) || {}; const sset = (p) => { const { hideTitle, ...rest } = p; updateWidget(w.id, { style: { shell: { ...(w.style && w.style.shell ? w.style.shell : {}), ...rest }, parts: w.style?.parts || {}, ...(hideTitle !== undefined ? { hideTitle } : w.style?.hideTitle !== undefined ? { hideTitle: w.style.hideTitle } : {}) } }); }; const mn = minSize(w, config.canvas);
  return (
    <aside className="wsettings">
      <div className="ws-head"><b>{WIDGET_TYPES[w.type].name}</b><button className="icon-btn-ghost" onClick={() => selectWidget(null)}><X size={16} /></button></div>
      <div className="ws-body">
        {w.type !== 'text' && <F label="Title (blank = automatic)" wide><input value={w.title || ''} onChange={(e) => updateWidget(w.id, { title: e.target.value })} /></F>}
        {body}
        <h4 className="ws-sub wide">Appearance</h4>
        <Col label="Background" value={st.bg} onChange={(v) => sset({ bg: v })} /><Col label="Text colour" value={st.fg} onChange={(v) => sset({ fg: v })} />
        <Num label="Corner radius (px)" min={0} max={32} value={st.radius} ph="theme" onChange={(v) => sset({ radius: v })} /><Num label="Padding (px)" min={0} max={40} value={st.pad} ph="theme" onChange={(v) => sset({ pad: v })} />
        {w.type !== 'text' && <><Num label="Title size (px)" min={10} max={40} value={st.titleSize} ph="theme" onChange={(v) => sset({ titleSize: v })} /><Sel label="Title align" value={st.titleAlign || ''} onChange={(v) => sset({ titleAlign: v })} options={[{ value: '', label: 'Default' }, 'left', 'center', 'right']} /><Chk label="Hide the title" value={w.style?.hideTitle ?? st.hideTitle} onChange={(v) => sset({ hideTitle: v })} /><Chk label="Show filters & controls" value={w.cfg?.showFilters !== false} onChange={(v) => set({ showFilters: v })} /></>}
        <Sel label="Border" value={st.border || ''} onChange={(v) => sset({ border: v })} options={[{ value: '', label: 'Theme default' }, { value: 'none', label: 'None' }, { value: 'accent', label: 'Accent' }]} /><Chk label="Drop shadow" value={st.shadow !== false} onChange={(v) => sset({ shadow: v })} />
        <button className="btn-secondary sm" onClick={() => updateWidget(w.id, { style: { shell: {}, parts: {} } })}>Reset appearance</button>
        <h4 className="ws-sub wide">Size</h4>
        <div className="ws-size"><F label={`Width (min ${mn.w}, max ${config.canvas.cols})`}><input type="number" min={mn.w} max={String(config.canvas.cols)} value={w.pos.w} onChange={(e) => updateWidget(w.id, { pos: { ...w.pos, w: Math.min(config.canvas.cols, Math.max(mn.w, +e.target.value || mn.w)) } })} /></F><F label={`Height (min ${mn.h})`}><input type="number" min={mn.h} max="40" value={w.pos.h} onChange={(e) => updateWidget(w.id, { pos: { ...w.pos, h: Math.min(40, Math.max(mn.h, +e.target.value || mn.h)) } })} /></F></div>
      </div>
      <div className="ws-foot"><button className="btn-secondary sm" onClick={() => duplicateWidget(w.id)}>Duplicate</button><button className="btn-secondary sm danger" onClick={() => removeWidget(w.id)}>Delete</button></div>
    </aside>
  );
}
