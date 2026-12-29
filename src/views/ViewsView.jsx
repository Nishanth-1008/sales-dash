import React, { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { Copy, ExternalLink, Eye, EyeOff, Trash2, Pencil, RefreshCw, Database, Plus, Globe, FileClock, LayoutGrid, Lock, Unlock, History } from 'lucide-react';
import { useDatasetStore } from '../state/datasetStore';
import { useDashboardStore } from '../state/dashboardStore';
import { useSessionStore } from '../state/sessionStore';
import { api } from '../engine/api';
import { tableById } from '../engine/query';
import { Dialog, useDialog } from '../ui/Dialog';

const link = (slug) => `${location.origin}${location.pathname}#/v/${slug}`;
const slugOf = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const fk = (f) => `${f.table}::${f.col}`;

function Editor({ initial, onClose }) {
  const { config, dataset: ds, filters, saveViewFromCurrent } = useDatasetStore(); const notify = useSessionStore((s) => s.notify);
  const pages = config.canvas.pages; const nFilters = Object.values(filters).reduce((n, f) => n + Object.keys(f).length, 0);
  const [f, setF] = useState(() => initial || { name: '', slug: '', description: '', pageIds: pages.map((p) => p.id), filterIds: config.filters.map(fk), useCurrentFilters: false, showFilterBar: true, showTitle: true, allowExport: false, theme: 'system', listed: true, published: false, datasetPolicy: 'latest' });
  const [busy, setBusy] = useState(false); const set = (p) => setF((x) => ({ ...x, ...p }));
  const toggle = (key, id) => set({ [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] });
  const save = async () => {
    setBusy(true);
    try { await saveViewFromCurrent({ id: f.id, name: f.name, slug: f.slug || slugOf(f.name), description: f.description, published: f.published, listed: f.listed, pageIds: f.pageIds, useCurrentFilters: f.useCurrentFilters, datasetPolicy: f.datasetPolicy, options: { filterIds: f.filterIds, showFilterBar: f.showFilterBar, showTitle: f.showTitle, allowExport: f.allowExport, theme: f.theme } }); onClose(); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const Chk = ({ k, label }) => <label className="check wf-chk"><input type="checkbox" checked={!!f[k]} onChange={(e) => set({ [k]: e.target.checked })} />{label}</label>;
  return (
    <div className="panel view-editor">
      <div className="panel-head"><h2>{f.id ? 'Edit view' : 'New view'}</h2><span className="hint">A view freezes the pages, layout, formulas, theme and workbook as they are now. Later changes to the admin dashboard do not reach viewers until you update the view.</span></div>
      <div className="form-grid">
        <label className="wf"><span>Name</span><input value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></label>
        <label className="wf"><span>Link name</span><input value={f.slug} placeholder={slugOf(f.name) || 'automatic'} onChange={(e) => set({ slug: slugOf(e.target.value) })} /></label>
        <label className="wf wide"><span>Description (shown on the start page)</span><input value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
      </div>
      <h3 className="sub">Pages viewers can open</h3>
      <div className="chips">{pages.map((p) => <label key={p.id} className={`chip ${f.pageIds.includes(p.id) ? 'chip-on' : ''}`}><input hidden type="checkbox" checked={f.pageIds.includes(p.id)} onChange={() => toggle('pageIds', p.id)} />{p.name} <em>{p.widgets.length}</em></label>)}</div>
      <h3 className="sub">Filters viewers can change</h3>
      <div className="chips">{config.filters.map((x) => { const c = tableById(ds, x.table)?.cols.find((k) => k.key === x.col); return <label key={fk(x)} className={`chip ${f.filterIds.includes(fk(x)) ? 'chip-on' : ''}`}><input hidden type="checkbox" checked={f.filterIds.includes(fk(x))} onChange={() => toggle('filterIds', fk(x))} />{c?.label || x.col}</label>; })}{!config.filters.length && <span className="hint">No filters are set up on the dashboard.</span>}</div>
      <p className="hint">Unticked filters stay hidden. If the starting selection below sets a value on one of them, it stays applied and viewers cannot change it.</p>
      <h3 className="sub">Starting selection and options</h3>
      <div className="opt-grid">
        <label className="check wf-chk"><input type="checkbox" checked={f.useCurrentFilters} onChange={(e) => set({ useCurrentFilters: e.target.checked })} />Start with the current filter selection ({nFilters} active)</label>
        <Chk k="showFilterBar" label="Show the filter bar" /><Chk k="showTitle" label="Show the dashboard title" /><Chk k="allowExport" label="Let viewers export filtered data" /><Chk k="listed" label="List on the start page (otherwise link only)" /><Chk k="published" label="Published (visible to anyone with the link)" />
        <label className="wf"><span>Default theme</span><select value={f.theme} onChange={(e) => set({ theme: e.target.value })}><option value="system">Follow the device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label className="wf"><span>Dataset policy</span><select value={f.datasetPolicy} onChange={(e) => set({ datasetPolicy: e.target.value })}><option value="latest">Latest (auto-refresh on new upload)</option><option value="snapshot">Snapshot (fixed at save time)</option></select></label>
      </div>
      <div className="editor-foot"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.name.trim() || !f.pageIds.length} onClick={save}>{busy ? 'Saving…' : f.id ? 'Save changes' : 'Save view'}</button></div>
    </div>
  );
}

export default function ViewsView() {
  const { views, viewsBusy, config, loadViews, patchView, deleteView, saveViewFromCurrent, setConfig } = useDatasetStore(); const notify = useSessionStore((s) => s.notify); const setView = useDashboardStore((s) => s.setView);
  const [edit, setEdit] = useState(null);
  const [histView, setHistView] = useState(null);
  const [versions, setVersions] = useState([]);
  const [histBusy, setHistBusy] = useState(false);
  const dia = useDialog();
  useEffect(() => { loadViews(); }, [loadViews]);
  const openHistory = async (v) => {
    setHistView(v); setHistBusy(true); setVersions([]);
    try { setVersions(await api.listViewVersions(v.id)); }
    catch (e) { notify(e.message); }
    finally { setHistBusy(false); }
  };
  const restoreVersion = async (ver) => {
    if (!histView) return;
    if (histView.locked) { notify('Unlock this view first before restoring.'); return; }
    try {
      await api.restoreViewVersion(histView.id, ver.id);
      await loadViews();
      notify(`Restored “${histView.name}” to snapshot from ${new Date(ver.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`);
      setHistView(null);
    } catch (e) { notify(e.message); }
  };
  const fromView = (v) => ({ id: v.id, name: v.name, slug: v.slug, description: v.description, published: v.published, listed: v.listed, pageIds: v.spec.pageIds || [], filterIds: v.spec.options?.filterIds || v.spec.config.filters.map(fk), useCurrentFilters: Object.keys(v.spec.filters || {}).length > 0, showFilterBar: v.spec.options?.showFilterBar !== false, showTitle: v.spec.options?.showTitle !== false, allowExport: !!v.spec.options?.allowExport, theme: v.spec.options?.theme || 'system', datasetPolicy: v.datasetPolicy ?? 'latest' });
  const resnap = async (v) => {
    const res = await Swal.fire({
      title: `Update “${v.name}” from dashboard?`,
      text: 'This will overwrite this view’s layout, theme, formulas, and workbook snapshot with your current admin dashboard.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, update view',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#b45309',
      cancelButtonColor: '#64748b',
    });
    if (!res.isConfirmed) return;
    try {
      const f = fromView(v);
      const curPageIds = config?.canvas?.pages?.map((p) => p.id) || f.pageIds;
      const curFilterIds = config?.filters?.map(fk) || f.filterIds;
      await saveViewFromCurrent({ ...f, pageIds: curPageIds, useCurrentFilters: f.useCurrentFilters, options: { filterIds: curFilterIds, showFilterBar: f.showFilterBar, showTitle: f.showTitle, allowExport: f.allowExport, theme: f.theme } });
      notify(`Updated “${v.name}” from current dashboard.`);
    } catch (e) { notify(e.message); }
  };
  const applyToDashboard = (v) => {
    if (v.spec?.config) setConfig(v.spec.config);
    if (v.spec?.filters) useDatasetStore.setState({ filters: v.spec.filters });
    setView('dashboard');
    notify(`Applied “${v.name}” settings and layout to dashboard.`);
  };
  const copy = async (v) => { try { await navigator.clipboard.writeText(link(v.slug)); notify('Link copied.'); } catch { notify(link(v.slug)); } };
  const sorted = useMemo(() => [...views].sort((a, b) => b.updatedAt - a.updatedAt), [views]);
  return (
    <div className="view-stack">
      {dia.open && <Dialog open={dia.open} onClose={dia.close} kind={dia.kind} title={dia.title} message={dia.message} initialValue={dia.initialValue} />}
      <div className="panel"><div className="panel-head"><h2>Views</h2>
        <div className="inline-ms"><button className="btn-primary sm-btn" onClick={() => setEdit({})}><Plus size={14} /> Save current dashboard as view</button><button className="btn-secondary sm-btn" onClick={() => api.downloadDb().catch((e) => notify(e.message))} title="Server data lives in Neon Postgres; there is no single .db file to download"><Database size={14} /> Server data</button><button className={`btn-secondary sm-btn ${viewsBusy ? 'spin' : ''}`} onClick={loadViews}><RefreshCw size={14} /></button></div></div>
        <p className="hint">Views and snapshots live in Neon Postgres; viewers get only the pages, filters and charts you choose here.</p></div>
      {edit && <Editor initial={edit.id ? fromView(edit) : null} onClose={() => setEdit(null)} />}
      {histView && (
        <div className="panel view-editor">
          <div className="panel-head"><h2>Version history — {histView.name}</h2><button className="btn-secondary sm" onClick={() => setHistView(null)}>Close</button></div>
          <p className="hint">A backup snapshot is automatically saved before every edit, update, or restore.</p>
          {histBusy ? <p className="hint">Loading versions…</p> : (
            <div className="table-wrap" style={{ maxHeight: 260, marginTop: 8 }}>
              <table>
                <thead><tr><th>Saved at</th><th>Reason</th><th>Widgets</th><th>Action</th></tr></thead>
                <tbody>
                  {versions.map((ver) => (
                    <tr key={ver.id}>
                      <td>{new Date(ver.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td>
                      <td>{ver.note || 'Snapshot'}</td>
                      <td>{ver.widgets}</td>
                      <td><button className="btn-secondary sm" disabled={histView.locked} title={histView.locked ? 'Unlock view first' : 'Restore this version'} onClick={() => restoreVersion(ver)}>Restore</button></td>
                    </tr>
                  ))}
                  {!versions.length && <tr><td colSpan={4} className="no-data">No previous versions recorded yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <div className="views-grid">
        {sorted.map((v) => (
          <div className="panel vcard" key={v.id}>
            <div className="vcard-h"><b>{v.name}</b><div className="inline-ms" style={{ gap: 6 }}>{v.locked && <span className="status gold"><Lock size={11} style={{ verticalAlign: -1, marginRight: 3 }} />Locked</span>}<span className={`status ${v.published ? '' : 'gold'}`}>{v.published ? 'Published' : 'Draft'}</span></div></div>
            {v.description && <p className="hint">{v.description}</p>}
            <small className="hint">{v.spec.pageIds?.length || 0} page(s) · {v.spec.fileName} · updated {new Date(v.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{!v.listed && ' · link only'}</small>
            {v.published && <code className="vlink" title={link(v.slug)}>{link(v.slug)}</code>}
            <div className="vcard-actions">
              {v.published ? <><button className="btn-secondary sm" onClick={() => copy(v)}><Copy size={13} /> Copy link</button><a className="btn-secondary sm" href={`#/v/${v.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a></> : <a className="btn-secondary sm" href={`#/preview/${v.id}`} target="_blank" rel="noreferrer"><FileClock size={13} /> Preview</a>}
              <button className="btn-secondary sm" onClick={() => patchView(v.id, { locked: !v.locked })} title={v.locked ? 'Unlock view to allow edits' : 'Lock view to prevent accidental overwrites'}>{v.locked ? <><Unlock size={13} /> Unlock</> : <><Lock size={13} /> Lock</>}</button>
              <button className="btn-secondary sm" disabled={v.locked} onClick={() => patchView(v.id, { published: !v.published })}>{v.published ? <><EyeOff size={13} /> Unpublish</> : <><Globe size={13} /> Publish</>}</button>
              <button className="btn-secondary sm" disabled={v.locked} title={v.locked ? 'Unlock view to edit' : 'Edit view'} onClick={() => setEdit(v)}><Pencil size={13} /> Edit</button>
              <button className="btn-secondary sm" onClick={() => openHistory(v)} title="View previous snapshots and restore"><History size={13} /> History</button>
              <button className="btn-secondary sm danger" disabled={v.locked} title={v.locked ? 'Unlock view to delete' : 'Delete view'} onClick={async () => { if (await dia.confirm(`Delete “${v.name}”? Its link stops working.`)) deleteView(v.id); }}><Trash2 size={13} /></button>
            </div>
            <div className="vcard-sync-actions">
              <button className="btn-secondary sm btn-apply-view" onClick={() => applyToDashboard(v)} title="Load this view's settings and layout into the admin dashboard"><LayoutGrid size={13} /> Apply to dashboard</button>
              <button className="btn-secondary sm btn-update-view" disabled={v.locked} onClick={() => resnap(v)} title={v.locked ? 'Locked — unlock this view before updating from dashboard' : 'Replace the layout, theme, formulas and workbook with the current admin dashboard'}><RefreshCw size={13} /> Update from dashboard</button>
            </div>
          </div>))}
        {!sorted.length && !viewsBusy && <div className="panel empty-canvas"><Eye size={20} /><p>No views yet. Arrange the dashboard the way viewers should see it, then choose “Save current dashboard as view”.</p></div>}
      </div>
    </div>
  );
}
