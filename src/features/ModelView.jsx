import React, { useState, useMemo } from 'react';
import { Trash2, RotateCcw, Undo2 } from 'lucide-react';
import { useDashboardStore } from '../store/dashboardStore';
import { validatePair, unmatchedSample } from '../engine/model';
import { tableById } from '../engine/query';
import { fmtNum } from '../engine/util';
import KnowledgeGraph from '../components/model/KnowledgeGraph';
import { COL_FORMATS } from '../components/explorer/DataTable';
import Dialog from '../ui/Dialog';

const TABS = [['graph', 'Knowledge graph'], ['tables', 'Tables'], ['relationships', 'Relationships'], ['columns', 'Columns']];
const Pick = ({ ds, v, set }) => (<><select value={v.table} onChange={(e) => set({ table: e.target.value, col: tableById(ds, e.target.value).cols[0].key })}>{ds.tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><select value={v.col} onChange={(e) => set({ ...v, col: e.target.value })}>{tableById(ds, v.table).cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></>);

function Tables({ ds, config, setConfig }) {
  const openExplorer = useDashboardStore((s) => s.openExplorer);
  const lab = config.tableLabels || {}; const roles = config.tableRoles || {};
  const put = (key, id, val) => { const o = { ...(config[key] || {}) }; if (val) o[id] = val; else delete o[id]; setConfig({ [key]: o }); };
  return <div className="model-grid">{ds.tables.map((t) => (
    <div className={`mcard ${t.modelRole}`} key={t.id}>
      <div className="mcard-h"><input className="name-in" value={lab[t.id] ?? t.name} onChange={(e) => put('tableLabels', t.id, e.target.value.trim() && e.target.value !== t.origName ? e.target.value : '')} aria-label="Table display name" /><span className={`tag ${t.modelRole}`}>{t.modelRole}</span>{t.kind !== 'source' && <span className="tag">{t.kind}</span>}</div>
      <small className="hint">{t.sheet && t.sheet !== '(derived)' ? `Sheet ${t.sheet} · ` : ''}{fmtNum(t.rowCount, 0)} rows{t.quality.primaryKey ? ` · key: ${t.quality.primaryKey.join(' + ')}` : ' · no unique key'}</small>
      <div className="mcard-row"><label className="wf"><span>Role</span><select value={roles[t.id] || ''} onChange={(e) => put('tableRoles', t.id, e.target.value)}><option value="">Automatic ({t.detectedRole})</option><option value="fact">Fact</option><option value="dimension">Dimension</option></select></label>
        {t.quality.duplicates > 0 && <label className="check wf-chk"><input type="checkbox" checked={!!config.dedupe?.[t.id]} onChange={(e) => setConfig({ dedupe: { ...config.dedupe, [t.id]: e.target.checked } })} />Skip {t.quality.duplicates} duplicate rows</label>}</div>
      <div className="chips">{t.cols.map((c) => <span key={c.key} className={`col-chip r-${c.role}`} title={`${c.type} · ${c.role}`}>{c.label}</span>)}</div>
      {t.note && <p className="hint">{t.note}</p>}
      <button className="btn-secondary sm" onClick={() => openExplorer(t.id)}>Browse rows</button>
    </div>))}</div>;
}

function Relationships({ ds, config, setConfig }) {
  const rels = config.relationships; const rev = useDashboardStore((s) => s.rev);
  const upd = (id, patch) => setConfig({ relationships: rels.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const name = (id) => tableById(ds, id)?.name || id;
  const [a, setA] = useState({ table: ds.tables[0].id, col: ds.tables[0].cols[0].key }); const [b, setB] = useState({ table: ds.tables[ds.tables.length - 1].id, col: ds.tables[ds.tables.length - 1].cols[0].key }); const [redetectDialog, setRedetectDialog] = useState(null);
  const cols = (p) => { const t = tableById(ds, p.table); const c = t?.cols.find((x) => x.key === p.col); return t && c ? { table: t, col: c } : null; };
  const check = useMemo(() => { const x = cols(a), y = cols(b); return x && y ? validatePair(x, y) : null; }, [a, b, ds, rev]); // eslint-disable-line
  const sample = useMemo(() => (check?.ok ? unmatchedSample(check.many, check.one) : []), [check]);
  const add = () => { const m = check.many, o = check.one; setConfig({ relationships: [...rels, { id: `m_${Date.now()}`, many: { table: m.table.id, col: m.col.key }, one: { table: o.table.id, col: o.col.key }, cardinality: check.cardinality, direction: 'both', source: 'manual', status: 'valid', enabled: true, matchedPct: check.stats.matchedPct, unmatchedRows: check.stats.unmatchedRows }] }); };
  const [err, setErr] = useState('');
  const reroute = (r, side, v) => {
    const next = { many: r.many, one: r.one, [side]: v }; const x = cols(next.many), y = cols(next.one); const res = x && y ? validatePair(x, y) : null;
    if (!res?.ok) { setErr(res?.reason || 'Those columns cannot be joined.'); return; }
    setErr(''); upd(r.id, { many: { table: res.many.table.id, col: res.many.col.key }, one: { table: res.one.table.id, col: res.one.col.key }, cardinality: res.cardinality, matchedPct: res.stats.matchedPct, unmatchedRows: res.stats.unmatchedRows, source: 'manual' });
  };
  const redetect = () => setRedetectDialog({ type: 'confirm', title: 'Reset detected relationships', message: 'Reset detected relationships to what the workbook suggests? Manual ones stay.', onConfirm: () => { setConfig({ relationships: [...ds.relationships.map((r) => ({ ...r })), ...rels.filter((r) => r.source === 'manual')] }); setRedetectDialog(null); }, onCancel: () => setRedetectDialog(null) });
  const live = rels.filter((r) => !r.ignored), ignored = rels.filter((r) => r.ignored);
  return <>
    <div className="panel-head"><h3 className="sub" style={{ margin: 0 }}>Relationships</h3><div className="inline-ms"><button className="btn-secondary sm" onClick={redetect}><RotateCcw size={13} /> Re-detect</button></div></div>
    <p className="hint">Filters flow only through enabled relationships. A join is checked against the real values in both columns, never against matching names. Changing a column re-checks the join and refuses it when no valid join exists.</p>
    {err && <p className="hint err">{err}</p>}
    <div className="table-wrap"><table><thead><tr><th>Many side</th><th>One side</th><th>Type</th><th>Matched</th><th>Unmatched</th><th>Label</th><th>Direction</th><th>On</th><th /></tr></thead><tbody>
      {live.map((r) => <tr key={r.id}>
        <td><Pick ds={ds} v={r.many} set={(v) => reroute(r, 'many', v)} /></td><td><Pick ds={ds} v={r.one} set={(v) => reroute(r, 'one', v)} /></td>
        <td>{r.cardinality}{r.via ? ` · ${r.via}` : ''}<br /><span className={`status ${r.status === 'valid' ? '' : 'gold'}`}>{r.source === 'manual' ? 'manual' : r.status}</span></td><td>{fmtNum(r.matchedPct, 1)}%</td><td>{r.unmatchedRows}</td>
        <td><input value={r.label || ''} placeholder="optional" onChange={(e) => upd(r.id, { label: e.target.value })} /></td>
        <td><select value={r.direction} onChange={(e) => upd(r.id, { direction: e.target.value })}><option value="both">both ways</option><option value="single">dimension → fact</option></select></td>
        <td><input type="checkbox" checked={r.enabled} onChange={(e) => upd(r.id, { enabled: e.target.checked })} /></td>
        <td><button className="chip-x" title={r.source === 'manual' ? 'Delete' : 'Hide this detected relationship'} onClick={() => (r.source === 'manual' ? setConfig({ relationships: rels.filter((x) => x.id !== r.id) }) : upd(r.id, { ignored: true, enabled: false }))}><Trash2 size={14} /></button></td></tr>)}
      {!live.length && <tr><td colSpan={9} className="no-data">No relationships between the tables of this workbook.</td></tr>}</tbody></table></div>
    {ignored.length > 0 && <details><summary>{ignored.length} hidden relationship(s)</summary>{ignored.map((r) => <div className="fl-row" key={r.id}><code>{name(r.many.table)}.{r.many.col} → {name(r.one.table)}.{r.one.col}</code><button className="btn-secondary sm" onClick={() => upd(r.id, { ignored: false })}><Undo2 size={13} /> Restore</button></div>)}</details>}
    <h3 className="sub">Add a relationship</h3>
    <div className="rel-form"><Pick ds={ds} v={a} set={setA} /><span>↔</span><Pick ds={ds} v={b} set={setB} /><button className="btn-primary" disabled={!check?.ok} onClick={add}>Add</button></div>
    {check && <p className={`hint ${check.ok ? '' : 'err'}`}>{check.ok ? `Valid ${check.cardinality}: ${name(check.many.table.id)}.${check.many.col.label} → ${name(check.one.table.id)}.${check.one.col.label}. ${fmtNum(check.stats.matchedPct, 1)}% of rows match; ${check.stats.unmatchedRows} do not.` : check.reason}</p>}
    {check?.ok && sample.length > 0 && <p className="hint">Values on the many side with no match: {sample.map((v) => <code key={v} className="val">{v}</code>)}{check.stats.unmatchedRows > sample.length ? ' …' : ''}</p>}
    {redetectDialog && <Dialog open type={redetectDialog.type} title={redetectDialog.title} message={redetectDialog.message} onConfirm={redetectDialog.onConfirm} onCancel={redetectDialog.onCancel} onClose={() => setRedetectDialog(null)} />}
  </>;
}

function Columns({ ds, config, setConfig }) {
  const [tid, setTid] = useState(ds.tables.find((t) => t.kind !== 'dimension')?.id || ds.tables[0].id); const t = tableById(ds, tid);
  const meta = config.columnMeta || {}; const lab = config.columnLabels || {};
  const putMeta = (key, patch) => { const o = { ...meta, [key]: { ...(meta[key] || {}), ...patch } }; Object.keys(o[key]).forEach((k) => (o[key][k] === '' || o[key][k] === false) && delete o[key][k]); if (!Object.keys(o[key]).length) delete o[key]; setConfig({ columnMeta: o }); };
  return <>
    <div className="panel-head"><select value={tid} onChange={(e) => setTid(e.target.value)}>{ds.tables.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><span className="hint">Rename, retype, format, describe or hide each column. Names apply everywhere; formats apply to tables; hidden columns start unticked in table widgets and the Data Explorer.</span></div>
    <div className="table-wrap"><table><thead><tr><th>Source</th><th>Display name</th><th>Role</th><th>Number format</th><th>Description</th><th>Hidden</th><th>Values</th></tr></thead><tbody>
      {t.cols.map((c) => { const k = `${t.id}::${c.key}`; const m = meta[k] || {}; return <tr key={c.key}>
        <td>{c.origLabel || c.label}<br /><small className="hint">{c.type}</small></td>
        <td><input value={lab[k] ?? ''} placeholder={c.origLabel} onChange={(e) => { const o = { ...lab }; if (e.target.value.trim()) o[k] = e.target.value; else delete o[k]; setConfig({ columnLabels: o }); }} /></td>
        <td><select value={config.roleOverrides?.[k] || ''} onChange={(e) => { const o = { ...(config.roleOverrides || {}) }; if (e.target.value) o[k] = e.target.value; else delete o[k]; setConfig({ roleOverrides: o }); }}><option value="">auto ({c.detectedRole})</option>{['dimension', 'measure', 'id', 'date', 'day', 'ignore'].filter((r) => r !== c.detectedRole).map((r) => <option key={r}>{r}</option>)}</select></td>
        <td>{c.type === 'number' ? <select value={m.format || ''} onChange={(e) => putMeta(k, { format: e.target.value })}>{COL_FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select> : <small className="hint">–</small>}</td>
        <td><input value={m.desc || ''} placeholder="shown on header hover" onChange={(e) => putMeta(k, { desc: e.target.value })} /></td>
        <td><input type="checkbox" checked={!!m.hidden} onChange={(e) => putMeta(k, { hidden: e.target.checked })} /></td>
        <td><small className="hint">{fmtNum(c.stats?.distinct ?? 0, 0)} distinct</small></td></tr>; })}</tbody></table></div>
  </>;
}

export default function ModelView() {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), setConfig = useDashboardStore((s) => s.setConfig);
  const [tab, setTab] = useState('graph'); const Active = { graph: KnowledgeGraph, tables: Tables, relationships: Relationships, columns: Columns }[tab];
  return (
    <div className="view-stack"><div className="page-tabs">{TABS.map(([id, n]) => <button key={id} className={`ptab ${id === tab ? 'on' : ''}`} onClick={() => setTab(id)}>{n}</button>)}</div>
      <div className="panel" style={{ borderTopLeftRadius: 0 }}><Active ds={ds} config={config} setConfig={setConfig} /></div></div>
  );
}
