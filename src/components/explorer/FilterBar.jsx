import React, { useMemo } from 'react';
import { Plus, Eraser } from 'lucide-react';
import MultiSelect from '../common/MultiSelect';
import { useDashboardStore } from '../../store/dashboardStore';
import { distinctValues, tableById } from '../../engine/query';
import { keyOf } from '../../engine/util';

function Cat({ f }) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), sel = useDashboardStore((s) => s.filters[f.table]?.[f.col]?.values), setIn = useDashboardStore((s) => s.setIn);
  const t = tableById(ds, f.table); const col = t?.cols.find((c) => c.key === f.col);
  const opts = useMemo(() => (t && col ? distinctValues(t, f.col).map(([v, n]) => ({ value: v, count: n })) : []), [t, col, f.col]);
  if (!t || !col) return null;
  return <MultiSelect single={!!config.filterBar?.single?.[`${f.table}::${f.col}`]} label={config.filterBar?.labels?.[`${f.table}::${f.col}`] || col.label + (f.table !== config.primaryTable ? ` · ${t.name.slice(0, 18)}` : '')} options={opts} selected={sel || []} onChange={(v) => setIn(f.table, f.col, v)} hint={`${t.name}.${col.label}`} />;
}
function Range({ f }) {
  const config = useDashboardStore((s) => s.config);
  const ds = useDashboardStore((s) => s.dataset), cur = useDashboardStore((s) => s.filters[f.table]?.[f.col]), setRange = useDashboardStore((s) => s.setRange);
  const t = tableById(ds, f.table); const col = t?.cols.find((c) => c.key === f.col); if (!col) return null;
  const isDate = col.type === 'date';
  const toIn = (ms) => (ms == null ? '' : isDate ? new Date(ms).toISOString().slice(0, 10) : ms);
  const fromIn = (v, end) => (v === '' ? null : isDate ? new Date(v + (end ? 'T23:59:59Z' : 'T00:00:00Z')).getTime() : Number(v));
  const bad = cur && cur.from != null && cur.to != null && cur.from > cur.to;
  return (
    <div className={`range ${cur ? 'ms-active' : ''}`} title={`${t.name}.${col.label}`}>
      <span className="ms-label">{config.filterBar?.labels?.[`${f.table}::${f.col}`] || col.label}</span>
      <input type={isDate ? 'date' : 'number'} min={isDate ? undefined : 1} max={isDate ? undefined : 31} placeholder="from" value={toIn(cur?.from)} onChange={(e) => setRange(f.table, f.col, fromIn(e.target.value, false), cur?.to ?? null)} />
      <span>–</span>
      <input type={isDate ? 'date' : 'number'} min={isDate ? undefined : 1} max={isDate ? undefined : 31} placeholder="to" value={toIn(cur?.to)} onChange={(e) => setRange(f.table, f.col, cur?.from ?? null, fromIn(e.target.value, true))} />
      {cur && <button className="chip-x" onClick={() => setRange(f.table, f.col, null, null)}>×</button>}
      {bad && <span className="err-inline">from &gt; to</span>}
    </div>
  );
}
export default function FilterBar({ readOnly = false }) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), filters = useDashboardStore((s) => s.filters), clearAll = useDashboardStore((s) => s.clearAll), setConfig = useDashboardStore((s) => s.setConfig), rev = useDashboardStore((s) => s.rev);
  const active = Object.values(filters).reduce((n, f) => n + Object.keys(f).length, 0);
  const has = (t, c) => config.filters.some((f) => f.table === t && f.col === c);
  const addable = useMemo(() => ds.tables.filter((t) => t.kind !== 'dimension' || true).flatMap((t) => t.cols.filter((c) => ['dimension', 'date', 'day'].includes(c.role)).map((c) => ({ value: `${t.id}\u0001${c.key}`, label: `${c.label}  (${t.name})` }))), [ds, rev]);
  const chosen = config.filters.map((f) => `${f.table}\u0001${f.col}`);
  const onChange = (vals) => setConfig({ filters: vals.map((v) => { const [table, col] = v.split('\u0001'); const c = tableById(ds, table).cols.find((x) => x.key === col); const prev = config.filters.find((f) => f.table === table && f.col === col); return prev || { table, col, range: c.role === 'date' || c.role === 'day' }; }) });
  void has;
  return (
    <div className="filterbar">
      {config.filters.map((f) => (f.range ? <Range key={`${f.table}.${f.col}`} f={f} /> : <Cat key={`${f.table}.${f.col}`} f={f} />))}
      {!readOnly && <MultiSelect label="+ Filters" options={addable} selected={chosen} onChange={onChange} hint="Choose which columns appear as filters" />}
      <button className="btn-secondary sm clear-all" disabled={!active} onClick={clearAll}><Eraser size={14} /> Clear all{active ? ` (${active})` : ''}</button>
    </div>
  );
}
