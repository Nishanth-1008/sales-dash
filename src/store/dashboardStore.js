import { create } from 'zustand';
import { useMemo } from 'react';
import { parseWorkbook } from '../engine/parse';
import { buildModel } from '../engine/model';
import { buildDefaultConfig, computeMetrics, reconcileConfig } from '../engine/calc';
import { WIDGET_TYPES, newId, clampCanvas, clampWidget } from '../engine/canvas';
import { api } from '../engine/api';
import { resolveDark, loadThemeMode, saveThemeMode } from '../engine/theme';
import { setFmt } from '../engine/util';
import { computeSelection } from '../engine/query';
import { buildReport } from '../engine/report';
import { saveFile, loadFile, clearFile, ls } from '../engine/storage';

const DEFAULT_FILE = `${import.meta.env.BASE_URL}STH_Working.xlsb`;
const tick = () => new Promise((r) => setTimeout(r, 30));

const isPublic = () => useDashboardStore.getState().mode === 'public';
const save = (k, v) => { if (!isPublic()) ls.set(k, v); };
const drop = (k) => { if (!isPublic()) ls.del(k); };

function applyRoles(ds, config) {
  // Clone tables and columns so the source dataset is never mutated (D7).
  const tables = ds.tables.map((t) => ({
    ...t,
    origName: t.origName ?? t.name,
    name: config.tableLabels?.[t.id] || t.name,
    detectedRole: t.detectedRole ?? t.modelRole,
    modelRole: config.tableRoles?.[t.id] || t.detectedRole,
    cols: t.cols.map((c) => ({
      ...c,
      origLabel: c.origLabel ?? c.label,
      role: config.roleOverrides?.[`${t.id}::${c.key}`] || c.detectedRole,
      label: config.columnLabels?.[`${t.id}::${c.key}`] || c.origLabel,
    })),
  }));
  setFmt(config.format);
  const measures = {};
  for (const [id, m] of Object.entries(config.measures || {})) measures[id] = { ...m, label: tables.find((t) => t.id === m.table)?.cols.find((c) => c.key === m.col)?.label || m.label };
  return { ...config, measures, tables };
}
function makeDataset(buffer, name, size) { return buildModel(parseWorkbook(new Uint8Array(buffer), name, size)); }
function sanitizeFilters(ds, filters) {
  const out = {};
  for (const [tid, fs] of Object.entries(filters || {})) {
    const t = ds.tables.find((x) => x.id === tid); if (!t) continue;
    for (const [k, f] of Object.entries(fs)) if (t.cols.some((c) => c.key === k)) (out[tid] ||= {})[k] = f;
  }
  return out;
}

export const useDashboardStore = create((set, get) => ({
  dataset: null, config: null, filters: {}, rev: 0,
  loading: true, loadingMsg: 'Loading workbook…', error: null,
  view: 'dashboard', explorerTable: null, explorerSearch: '',
  staged: null, uploadOpen: false, uploadBusy: false, uploadError: null,
  toast: null, buffer: null, source: null,
  mode: 'admin', views: [], viewsBusy: false, publicView: null, lockedFilters: {}, workbookIds: {},
  themeMode: loadThemeMode() || 'system', dark: false,

  setView: (view) => set({ view }),
  openExplorer: (tableId, search = '') => set({ view: 'explorer', explorerTable: tableId, explorerSearch: search }),
  setUploadOpen: (uploadOpen) => set({ uploadOpen, staged: null, uploadError: null }),
  notify: (msg) => { set({ toast: msg }); setTimeout(() => get().toast === msg && set({ toast: null }), 3500); },

  /* ───── dataset lifecycle ───── */
  init: async () => {
    set({ loading: true, error: null, loadingMsg: 'Loading workbook…' });
    try {
      const stored = await loadFile();
      let buffer, name, size;
      if (stored) { buffer = stored.buffer; name = stored.name; size = buffer.byteLength; }
      else {
        const res = await fetch(DEFAULT_FILE); if (!res.ok) throw new Error(`Could not load the bundled workbook (HTTP ${res.status}). Upload a workbook to begin.`);
        buffer = await res.arrayBuffer(); name = 'STH_Working.xlsb'; size = buffer.byteLength;
      }
      await tick();
      get().applyDataset(makeDataset(buffer, name, size), buffer);
    } catch (e) { set({ error: e.message, loading: false }); }
  },
  applyDataset: (ds, buffer) => {
    const saved = ls.get(`dash.config.${ds.signature}`, null) || ls.get('dash.config.last', null);
    const { config: rc, dropped } = reconcileConfig(ds, saved);
    const config = applyRoles(ds, rc); ds.tables = config.tables; config.canvas = clampCanvas(config.canvas);
    const { tables: _, ...cfg } = config;
    save(`dash.config.${ds.signature}`, cfg); save('dash.config.last', cfg);
    const filters = sanitizeFilters(ds, ls.get(`dash.filters.${ds.signature}`, {}));
    set((s) => ({ dataset: ds, config, filters, buffer, loading: false, error: null, rev: s.rev + 1, explorerTable: ds.tables[0].id, explorerSearch: '', editMode: false, selectedWidget: null }));
    if (dropped.length) get().notify(`Layout kept from the previous setup. ${dropped.length} item(s) no longer match this workbook and were removed.`);
  },
  refresh: async () => {
    const { buffer, dataset } = get(); if (!buffer) return;
    set({ loading: true, loadingMsg: 'Refreshing data…' }); await tick();
    try { get().applyDataset(makeDataset(buffer, dataset.fileName, dataset.fileSize), buffer); get().notify('Data refreshed from the stored workbook.'); }
    catch (e) { set({ loading: false, error: e.message }); }
  },
  stageUpload: async (file) => {
    set({ uploadBusy: true, uploadError: null, staged: null }); await tick();
    try {
      const buffer = await file.arrayBuffer();
      const ds = makeDataset(buffer, file.name, file.size);
      const report = buildReport(ds, get().dataset);
      set({ staged: { ds, buffer, report }, uploadBusy: false });
    } catch (e) { set({ uploadError: e.message, uploadBusy: false }); }
  },
  confirmUpload: async () => {
    const { staged } = get(); if (!staged || staged.report.errors.length) return;
    set({ loading: true, loadingMsg: 'Applying new dataset…', uploadOpen: false }); await tick();
    await saveFile(staged.ds.fileName, staged.buffer);
    get().applyDataset(staged.ds, staged.buffer);
    set({ staged: null, view: 'dashboard' });
    get().notify(`Loaded ${staged.ds.fileName}. The previous dataset was fully replaced.`);
  },
  cancelUpload: () => set({ staged: null, uploadOpen: false, uploadError: null }),
  useDefaultWorkbook: async () => { await clearFile(); await get().init(); get().notify('Restored the bundled workbook.'); },

  /* ───── filters ───── */
  persistFilters: () => { const { dataset, filters } = get(); if (dataset) save(`dash.filters.${dataset.signature}`, filters); },
  setIn: (table, col, values) => {
    if (get().lockedFilters[table]?.[col]) return;
    set((s) => {
      const f = { ...s.filters }; const tf = { ...(f[table] || {}) };
      if (!values.length) delete tf[col]; else tf[col] = { kind: 'in', values };
      if (Object.keys(tf).length) f[table] = tf; else delete f[table];
      return { filters: f };
    }); get().persistFilters();
  },
  toggleValue: (table, col, value, additive = false) => {
    const cur = get().filters[table]?.[col]?.values || [];
    let next;
    if (additive) next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    else next = cur.length === 1 && cur[0] === value ? [] : [value];
    get().setIn(table, col, next);
  },
  setRange: (table, col, from, to) => {
    if (get().lockedFilters[table]?.[col]) return;
    set((s) => {
      const f = { ...s.filters }; const tf = { ...(f[table] || {}) };
      if (from == null && to == null) delete tf[col]; else tf[col] = { kind: 'range', from, to };
      if (Object.keys(tf).length) f[table] = tf; else delete f[table];
      return { filters: f };
    }); get().persistFilters();
  },
  clearFilter: (table, col) => get().setIn(table, col, []),
  clearAll: () => { set({ filters: structuredClone(get().lockedFilters) }); get().persistFilters(); },
  setFilters: (filters) => { set({ filters }); get().persistFilters(); },

  /* ───── appearance ───── */
  setThemeMode: (themeMode) => { saveThemeMode(themeMode, isPublic() ? 'dash.themeMode.public' : 'dash.themeMode'); set({ themeMode, dark: resolveDark(themeMode) }); },
  setDark: (dark) => set({ dark }),

  /* ───── views (stored in the server's SQLite file) ───── */
  loadViews: async () => { set({ viewsBusy: true }); try { set({ views: await api.listViews(), viewsBusy: false }); } catch (e) { set({ viewsBusy: false }); get().notify(e.message); } },
  /** Create a view from the dashboard as it is now, or re-snapshot an existing one when meta.id is set. */
  saveViewFromCurrent: async (meta) => {
    const { dataset, buffer, config, filters, workbookIds } = get(); if (!buffer) throw new Error('No workbook is loaded.');
    const wkey = `${dataset.signature}:${buffer.byteLength}`;
    let workbookId = workbookIds[wkey];
    if (!workbookId) { workbookId = (await api.uploadWorkbook(buffer, dataset.fileName)).id; set((s) => ({ workbookIds: { ...s.workbookIds, [wkey]: workbookId } })); }
    const spec = { v: 1, signature: dataset.signature, fileName: dataset.fileName, config, filters: meta.useCurrentFilters ? filters : {}, pageIds: meta.pageIds, options: meta.options };
    const body = { name: meta.name, slug: meta.slug, description: meta.description, published: meta.published, listed: meta.listed, workbookId, spec };
    const v = meta.id ? await api.updateView(meta.id, body) : await api.createView(body);
    await get().loadViews(); get().notify(meta.id ? `Updated “${v.name}”.` : `Saved “${v.name}”.`); return v;
  },
  patchView: async (id, patch) => { try { await api.updateView(id, patch); await get().loadViews(); } catch (e) { get().notify(e.message); } },
  deleteView: async (id) => { try { await api.deleteView(id); await get().loadViews(); } catch (e) { get().notify(e.message); } },
  /** Public side: open a published view (or, for the admin preview, any view by id). */
  loadPublic: async ({ slug, previewId }) => {
    set({ mode: 'public', loading: true, loadingMsg: 'Opening view…', error: null, themeMode: loadThemeMode('dash.themeMode.public') || 'system' });
    try {
      const view = previewId ? await api.getView(previewId) : await api.getPublic(slug);
      const buf = await api.workbook(view.workbookId); await tick();
      const ds = makeDataset(buf, view.spec.fileName || 'workbook.xlsx', buf.byteLength);
      const { config: rc } = reconcileConfig(ds, view.spec.config); let config = applyRoles(ds, rc); ds.tables = config.tables;
      const opt = view.spec.options || {}; const kf = (f) => `${f.table}::${f.col}`;
      let pages = config.canvas.pages.filter((p) => !view.spec.pageIds?.length || view.spec.pageIds.includes(p.id)); if (!pages.length) pages = config.canvas.pages;
      const defaults = sanitizeFilters(ds, view.spec.filters); const lockedFilters = {};
      if (opt.filterIds) for (const [t, fs] of Object.entries(defaults)) for (const [c, f] of Object.entries(fs)) if (!opt.filterIds.includes(`${t}::${c}`)) (lockedFilters[t] ||= {})[c] = f;
      config = { ...config, filters: opt.filterIds ? config.filters.filter((f) => opt.filterIds.includes(kf(f))) : config.filters, canvas: clampCanvas({ ...config.canvas, pages, locked: true, activePage: pages.find((p) => p.id === config.canvas.activePage)?.id || pages[0].id }) };
      const mode = loadThemeMode('dash.themeMode.public') || opt.theme || 'system';
      set((s) => ({ dataset: ds, config, filters: defaults, lockedFilters, buffer: buf, publicView: view, loading: false, rev: s.rev + 1, view: 'dashboard', themeMode: mode, dark: resolveDark(mode) }));
    } catch (e) { set({ error: e.message, loading: false }); }
  },

  /* ───── configuration ───── */
  setConfig: (patch) => {
    const { dataset } = get();
    const merged = { ...get().config, ...(typeof patch === 'function' ? patch(get().config) : patch) };
    const config = applyRoles(dataset, merged); dataset.tables = config.tables;
    const prev = get().config;
    const changed = JSON.stringify(config) !== JSON.stringify(prev);
    const { tables: _, ...cfg } = config;
    save(`dash.config.${dataset.signature}`, cfg); save('dash.config.last', cfg);
    set((s) => ({ config, rev: changed ? s.rev + 1 : s.rev }));
  },
  resetConfig: () => { const { dataset } = get(); drop(`dash.config.${dataset.signature}`); drop('dash.config.last'); const c = applyRoles(dataset, buildDefaultConfig(dataset)); dataset.tables = c.tables; set((s) => ({ config: c, rev: s.rev + 1 })); },
  resetDashboard: () => { const { dataset } = get(); drop(`dash.filters.${dataset.signature}`); get().resetConfig(); set({ filters: {} }); get().notify('Dashboard reset to auto-detected settings.'); },

  /* ───── canvas ───── */
  editMode: false, selectedWidget: null,
  setEditMode: (editMode) => set({ editMode, selectedWidget: editMode ? get().selectedWidget : null }),
  selectWidget: (selectedWidget) => set({ selectedWidget }),
  page: () => { const c = get().config.canvas; return c.pages.find((p) => p.id === c.activePage) || c.pages[0]; },
  patchCanvas: (fn) => get().setConfig((c) => ({ canvas: fn(c.canvas) })),
  patchPage: (fn) => get().patchCanvas((cv) => { const id = cv.pages.find((p) => p.id === cv.activePage)?.id || cv.pages[0].id; return { ...cv, pages: cv.pages.map((p) => (p.id === id ? fn(p) : p)) }; }),
  setActivePage: (id) => get().patchCanvas((cv) => ({ ...cv, activePage: id })),
  addPage: (name) => { const id = `p${Date.now().toString(36)}`; get().patchCanvas((cv) => ({ ...cv, activePage: id, pages: [...cv.pages, { id, name: name || `Page ${cv.pages.length + 1}`, widgets: [] }] })); },
  renamePage: (id, name) => get().patchCanvas((cv) => ({ ...cv, pages: cv.pages.map((p) => (p.id === id ? { ...p, name } : p)) })),
  deletePage: (id) => get().patchCanvas((cv) => { if (cv.pages.length < 2) return cv; const pages = cv.pages.filter((p) => p.id !== id); return { ...cv, pages, activePage: cv.activePage === id ? pages[0].id : cv.activePage }; }),
  addWidget: (type, cfg = {}, title = '') => {
    const id = newId(); const t = WIDGET_TYPES[type]; const cv = get().config.canvas;
    get().patchPage((p) => ({ ...p, widgets: [...p.widgets, clampWidget({ id, type, title, cfg, pos: { x: 0, y: p.widgets.reduce((m, w) => Math.max(m, w.pos.y + w.pos.h), 0), w: t.w, h: t.h } }, cv)] }));
    set({ selectedWidget: id, editMode: true }); return id;
  },
  updateWidget: (id, patch) => { const cv = get().config.canvas; get().patchPage((p) => ({ ...p, widgets: p.widgets.map((w) => (w.id === id ? clampWidget({ ...w, ...patch, cfg: patch.cfg ? { ...w.cfg, ...patch.cfg } : w.cfg, style: patch.style ? { ...(w.style || {}), ...patch.style } : w.style }, cv) : w)) })); },
  updateWidgetCfg: (id, cfg) => get().updateWidget(id, { cfg }),
  removeWidget: (id) => { get().patchPage((p) => ({ ...p, widgets: p.widgets.filter((w) => w.id !== id) })); set({ selectedWidget: null }); },
  duplicateWidget: (id) => { const nid = newId(); get().patchPage((p) => { const w = p.widgets.find((x) => x.id === id); if (!w) return p; return { ...p, widgets: [...p.widgets, { ...w, id: nid, cfg: { ...w.cfg }, pos: { ...w.pos, y: w.pos.y + w.pos.h } }] }; }); set({ selectedWidget: nid }); },
  setLayout: (layout) => {
    const page = get().page(); const by = new Map(layout.map((l) => [l.i, l]));
    const changed = page.widgets.some((w) => { const l = by.get(w.id); return l && (l.x !== w.pos.x || l.y !== w.pos.y || l.w !== w.pos.w || l.h !== w.pos.h); });
    if (!changed) return;
    get().patchPage((p) => ({ ...p, widgets: p.widgets.map((w) => { const l = by.get(w.id); return l ? { ...w, pos: { x: l.x, y: l.y, w: l.w, h: l.h } } : w; }) }));
  },
  resetCanvas: () => { const { dataset, config } = get(); const d = buildDefaultConfig(dataset); get().setConfig({ canvas: clampCanvas({ ...d.canvas, cols: config.canvas.cols }) }); get().notify('Canvas reset to the auto-generated layout.'); },
  importConfig: (cfg) => { const ds = get().dataset; const { config } = reconcileConfig(ds, cfg); get().setConfig(config); },
}));

/* ───── derived hooks (memoised on dataset / relationships / filters) ───── */
export function useSelection(exclude) {
  const ds = useDashboardStore((s) => s.dataset), rels = useDashboardStore((s) => s.config?.relationships), filters = useDashboardStore((s) => s.filters), rev = useDashboardStore((s) => s.rev);
  const ek = exclude ? [].concat(exclude).map((e) => `${e.table}|${e.col}`).join(',') : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => computeSelection(ds, rels, filters, exclude), [ds, rels, filters, rev, ek]);
}
export function useMetrics(sel) {
  const ds = useDashboardStore((s) => s.dataset), config = useDashboardStore((s) => s.config), rev = useDashboardStore((s) => s.rev);
  return useMemo(() => computeMetrics(ds, config, sel), [ds, config, sel, rev]);
}
