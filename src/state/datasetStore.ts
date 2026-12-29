import { create } from 'zustand';
import { useMemo } from 'react';
import { parseWorkbook } from '../engine/parse';
import { buildModel } from '../engine/model';
import { buildDefaultConfig, computeMetrics, reconcileConfig } from '../engine/calc';
import { WIDGET_TYPES, newId, clampCanvas, clampWidget } from '../engine/canvas';
import { api } from '../engine/api';
import { getCachedView, setCachedView } from '../engine/offlineCache';
import { ls, clearFile, saveFile } from '../engine/storage';
import { setFmt } from '../engine/util';
import { migrateConfigToV2 } from '../engine/migrate';
import { migrateStyleToV2 } from '../engine/style';
import { useSessionStore } from './sessionStore';
import { loadThemeMode, type ThemeMode } from '../engine/theme';
import { computeSelection } from '../engine/query';
import { buildReport } from '../engine/report';

const tick = () => new Promise((r) => setTimeout(r, 30));
const notify = (msg: string) => useSessionStore.getState().notify(msg);
const isPublic = () => useSessionStore.getState().mode === 'public';
const save = (k: string, v: any) => { if (!isPublic()) ls.set(k, v); };
const drop = (k: string) => { if (!isPublic()) ls.del(k); };
function syncConfigToDb(signature: string, measures: any, metrics: any) {
  if (isPublic() || !signature) return;
  api.saveConfig({ signature, measures, metrics }).catch((e) => console.warn('Could not save measures/metrics to DB:', e?.message || e));
}
async function loadRemoteConfig(ds: any, set: any, get: any) {
  try {
    const remote: any = await api.getConfig(ds.signature);
    const cur = get().config;
    if (!cur) return;
    if (!remote || (!remote.measures && !remote.metrics)) {
      syncConfigToDb(ds.signature, cur.measures, cur.metrics);
      return;
    }
    const mergedInput = { ...cur, ...(remote.measures && Object.keys(remote.measures).length ? { measures: remote.measures } : {}), ...(Array.isArray(remote.metrics) && remote.metrics.length ? { metrics: remote.metrics } : {}) };
    const { config: reconciled } = reconcileConfig(ds, mergedInput);
    const config = applyRoles(ds, reconciled);
    save(`dash.config.${ds.signature}`, config); save('dash.config.last', config);
    set((s: any) => ({ config, rev: s.rev + 1 }));
  } catch { /* offline or no remote config yet */ }
}

function applyRoles(ds: any, config: any) {
  ds.tables.forEach((t: any) => { t.origName ??= t.name; t.name = config.tableLabels?.[t.id] || t.origName; t.detectedRole ??= t.modelRole; t.modelRole = config.tableRoles?.[t.id] || t.detectedRole; });
  ds.tables.forEach((t: any) => t.cols.forEach((c: any) => {
    c.role = config.roleOverrides?.[`${t.id}::${c.key}`] || c.detectedRole;
    c.origLabel ??= c.label;
    c.label = config.columnLabels?.[`${t.id}::${c.key}`] || c.origLabel;
  }));
  const measures: Record<string, any> = {};
  for (const [id, m] of Object.entries(config.measures || {}) as [string, any][]) measures[id] = { ...m, label: ds.tables.find((t: any) => t.id === m.table)?.cols.find((c: any) => c.key === m.col)?.label || m.label };
  setFmt(config.format);
  return { ...config, measures };
}
function makeDataset(buffer: any, name: string, size: number) { return buildModel(parseWorkbook(new Uint8Array(buffer), name, size)); }
function sanitizeFilters(ds: any, filters: any) {
  const out: Record<string, any> = {};
  for (const [tid, fs] of Object.entries(filters || {})) {
    const t = ds.tables.find((x: any) => x.id === tid); if (!t) continue;
    for (const [k, f] of Object.entries(fs as any)) if (t.cols.some((c: any) => c.key === k)) (out[tid] ||= {})[k] = f;
  }
  return out;
}

interface DatasetState {
  dataset: any;
  config: any;
  filters: Record<string, any>;
  rev: number;
  loading: boolean;
  loadingMsg: string;
  error: string | null;
  datasetId: any;
  workbookId: any;
  businessDate: any;
  source: string | null;
  buffer: any;
  uploadOpen: boolean;
  uploadBusy: boolean;
  uploadError: string | null;
  staged: any;
  views: any[];
  viewsBusy: boolean;
  publicView: any | null;
  lockedFilters: Record<string, any>;
  workbookIds: Record<string, any>;
  editMode: boolean;
  selectedWidget: string | null;
  /** Hierarchy-driven drill: stack of narrowed (table, col, value) levels. */
  drillStack: { table: string; col: string; value: any; label: string; prev: any }[];
  drilled: { table: string; col: string; value: any; label: string } | null;
  drillDown: (table: string, col: string, value: any, label?: string) => void;
  drillUp: () => void;
  clearDrill: () => void;
  getDrillDownOptions: (table: string, col: string) => { child: string; label: string }[];
  setEditMode: (editMode: boolean) => void;
  selectWidget: (id: string | null) => void;
  setUploadOpen: (uploadOpen: boolean) => void;
  init: () => Promise<void>;
  applyDataset: (ds: any, buffer: any) => void;
  refresh: () => Promise<void>;
  stageUpload: (file: File) => Promise<void>;
  confirmUpload: () => Promise<void>;
  cancelUpload: () => void;
  useDefaultWorkbook: () => Promise<void>;
  persistFilters: () => void;
  setIn: (table: string, col: string, values: any[]) => void;
  toggleValue: (table: string, col: string, value: any, additive?: boolean) => void;
  setRange: (table: string, col: string, from: any, to: any) => void;
  clearFilter: (table: string, col: string) => void;
  clearAll: () => void;
  setFilters: (filters: Record<string, any>) => void;
  loadViews: () => Promise<void>;
  saveViewFromCurrent: (meta: any) => Promise<any>;
  writeView: (meta: any) => Promise<any>;
  patchView: (id: string, patch: any) => Promise<void>;
  deleteView: (id: string) => Promise<void>;
  loadPublic: (opts: { slug?: string; previewId?: string }) => Promise<void>;
  setConfig: (patch: any) => void;
  resetConfig: () => void;
  resetDashboard: () => void;
  page: () => any;
  patchCanvas: (fn: (cv: any) => any) => void;
  patchPage: (fn: (p: any) => any) => void;
  setActivePage: (id: string) => void;
  addPage: (name?: string) => void;
  renamePage: (id: string, name: string) => void;
  deletePage: (id: string) => void;
  addWidget: (type: string, cfg?: any, title?: string) => string;
  updateWidget: (id: string, patch: any) => void;
  updateWidgetCfg: (id: string, cfg: any) => void;
  removeWidget: (id: string) => void;
  duplicateWidget: (id: string) => void;
  setLayout: (layout: any[]) => void;
  resetCanvas: () => void;
  importConfig: (cfg: any) => void;
}

/** Dataset lifecycle, config, filters, canvas and upload UI. Depends on sessionStore only (mode/notify/theme). */
export const useDatasetStore = create<DatasetState>((set, get) => ({
  dataset: null, config: null, filters: {}, rev: 0,
  loading: true, loadingMsg: 'Loading workbook…', error: null,
  datasetId: null, workbookId: null, businessDate: null,
  source: null, buffer: null,
  uploadOpen: false, uploadBusy: false, uploadError: null, staged: null,
  views: [], viewsBusy: false, publicView: null, lockedFilters: {}, workbookIds: {},
  editMode: false, selectedWidget: null,
  drillStack: [], drilled: null,

  setUploadOpen: (uploadOpen) => set({ uploadOpen, staged: null, uploadError: null }),

  init: async () => {
    set({ loading: true, error: null, loadingMsg: 'Loading workbook…' });
    try {
      await tick();
      const latest = await api.latestSnapshot();
      if (!latest) {
        set({ loading: false, error: 'No dataset uploaded yet. Upload a workbook to begin.' });
        return;
      }
      const { parsed, datasetId, workbookId, businessDate } = latest;
      const ds = buildModel(parsed);
      get().applyDataset(ds, null);
      set({ datasetId, workbookId, businessDate, source: 'server', loading: false, error: null });
      void loadRemoteConfig(ds, set, get);
    } catch (e: any) { set({ error: e.message, loading: false }); }
  },
  applyDataset: (ds, buffer) => {
    const saved = ls.get(`dash.config.${ds.signature}`, null) || ls.get('dash.config.last', null);
    const { config: rc, dropped } = reconcileConfig(ds, saved);
    const config = applyRoles(ds, migrateConfigToV2(rc, ds)); config.canvas = clampCanvas(config.canvas);
    save(`dash.config.${ds.signature}`, config); save('dash.config.last', config);
    const filters = sanitizeFilters(ds, ls.get(`dash.filters.${ds.signature}`, {}));
    set((s) => ({ dataset: ds, config, filters, buffer, loading: false, error: null, rev: s.rev + 1, editMode: false, selectedWidget: null }));
    if (dropped.length) notify(`Layout kept from the previous setup. ${dropped.length} item(s) no longer match this workbook and were removed.`);
  },
  refresh: async () => {
    set({ loading: true, loadingMsg: 'Refreshing data…' }); await tick();
    try {
      const latest = await api.latestSnapshot();
      if (!latest) throw new Error('No dataset uploaded yet.');
      const { parsed, datasetId, workbookId, businessDate } = latest;
      const ds = buildModel(parsed);
      get().applyDataset(ds, null);
      set({ datasetId, workbookId, businessDate, source: 'server', loading: false, error: null });
      void loadRemoteConfig(ds, set, get);
      notify('Data refreshed from the latest snapshot.');
    } catch (e: any) { set({ loading: false, error: e.message }); }
  },
  stageUpload: async (file) => {
    set({ uploadBusy: true, uploadError: null }); await tick();
    try {
      const buffer = await file.arrayBuffer();
      const ds = makeDataset(buffer, file.name, file.size);
      const report = buildReport(ds, get().dataset);
      set({ staged: { ds, buffer, report }, uploadBusy: false });
    } catch (e: any) { set({ uploadError: e.message, uploadBusy: false }); }
  },
  confirmUpload: async () => {
    const { staged } = get(); if (!staged || staged.report.errors.length) return;
    set({ loading: true, loadingMsg: 'Applying new dataset…', uploadOpen: false }); await tick();
    try {
      // Persist workbook + gzip snapshot to the server so it survives a refresh.
      const { datasetId, workbookId, businessDate } = await api.createDataset(staged.buffer, staged.ds.fileName);
      await saveFile(staged.ds.fileName, staged.buffer);
      get().applyDataset(staged.ds, staged.buffer);
      set((s) => ({ datasetId, workbookId, businessDate, source: 'server', staged: null, rev: s.rev + 1 }));
      // P3-T1: every view pinned to dataset_policy 'latest' now serves the new dataset,
      // so re-save each with the freshly uploaded workbook/spec. No admin "Update" needed.
      try {
        const latestViews = (await api.listViews()).filter((v: any) => v.datasetPolicy === 'latest');
        for (const v of latestViews) {
          const spec = v.spec || {};
          await get().writeView({
            id: v.id, name: v.name, slug: v.slug, description: v.description,
            published: v.published, listed: v.listed,
            pageIds: spec.pageIds || [],
            useCurrentFilters: !!Object.keys(spec.filters || {}).length,
            options: spec.options || {},
            datasetPolicy: 'latest',
          });
        }
        await get().loadViews();
        if (latestViews.length) notify(`Refreshed ${latestViews.length} view(s) tracking the latest dataset.`);
      } catch (e: any) { notify(`Dataset loaded, but auto-refreshing latest views failed: ${e.message}`); }
      notify(`Loaded ${staged.ds.fileName}. The previous dataset was fully replaced.`);
    } catch (e: any) { set({ loading: false, error: e.message, uploadBusy: false }); }
  },
  cancelUpload: () => set({ staged: null, uploadOpen: false, uploadError: null }),
  setEditMode: (editMode) => set({ editMode }),
  selectWidget: (id) => set({ selectedWidget: id }),
  useDefaultWorkbook: async () => { await clearFile(); await get().init(); notify('Restored the bundled workbook.'); },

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
    const cur = get().filters[table]?.[col]?.values || []; let next;
    if (additive) next = cur.includes(value) ? cur.filter((v: any) => v !== value) : [...cur, value];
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

  /** Narrow the dataset to a hierarchy value and record the drill level. */
  drillDown: (table, col, value, label = String(value)) => {
    const s = get();
    const stack = [...s.drillStack, { table, col, value, label, prev: s.filters[table]?.[col] ?? null }];
    const f = { ...s.filters }; const tf = { ...(f[table] || {}) }; tf[col] = { kind: 'in', values: [value] };
    f[table] = tf;
    set({ filters: f, drillStack: stack, drilled: { table, col, value, label } });
    get().persistFilters();
  },
  /** Pop the last drill level and restore its previous filter. */
  drillUp: () => {
    const s = get();
    if (!s.drillStack.length) return;
    const top = s.drillStack[s.drillStack.length - 1];
    const stack = s.drillStack.slice(0, -1);
    const f = { ...s.filters };
    const tf = { ...(f[top.table] || {}) };
    if (top.prev) tf[top.col] = top.prev; else delete tf[top.col];
    if (Object.keys(tf).length) f[top.table] = tf; else delete f[top.table];
    set({ filters: f, drillStack: stack, drilled: stack.length ? stack[stack.length - 1] : null });
    get().persistFilters();
  },
  /** Clear every drill level and restore filters. */
  clearDrill: () => {
    const s = get();
    if (!s.drillStack.length) return;
    let f = { ...s.filters };
    for (const d of s.drillStack) { const tf = { ...(f[d.table] || {}) }; if (d.prev) tf[d.col] = d.prev; else delete tf[d.col]; if (Object.keys(tf).length) f[d.table] = tf; else delete f[d.table]; }
    set({ filters: f, drillStack: [], drilled: null });
    get().persistFilters();
  },
  /** Hierarchies where `col` is a parent → the child columns available to drill into. */
  getDrillDownOptions: (table, col) => {
    const s = get();
    return (s.config?.hierarchies || []).filter((h: any) => h.table === table && h.parent === col).map((h: any) => ({ child: h.child, label: h.child }));
  },

  loadViews: async () => { set({ viewsBusy: true }); try { set({ views: await api.listViews(), viewsBusy: false }); } catch (e: any) { set({ viewsBusy: false }); notify(e.message); } },
  /** Persist one view (create or update). datasetPolicy defaults to 'latest' (spec P3-T1). No notify/loadViews here. */
  writeView: async (meta: any) => {
    const { dataset, config, filters, workbookId, datasetId, businessDate } = get();
    if (!dataset || !workbookId) throw new Error('No dataset is loaded. Upload a workbook first.');
    const spec = { v: 1, datasetId, workbookId, businessDate, config, filters: meta.useCurrentFilters ? filters : {}, pageIds: meta.pageIds, options: meta.options };
    const policy = meta.datasetPolicy ?? 'latest';
    const body = { name: meta.name, slug: meta.slug, description: meta.description, published: meta.published, listed: meta.listed, workbookId, spec, datasetPolicy: policy };
    return meta.id ? await api.updateView(meta.id, body) : await api.createView(body);
  },
  saveViewFromCurrent: async (meta) => {
    const v = await get().writeView(meta);
    await get().loadViews(); notify(meta.id ? `Updated “${v.name}”.` : `Saved “${v.name}”.`); return v;
  },
  patchView: async (id, patch) => { try { await api.updateView(id, patch); await get().loadViews(); } catch (e: any) { notify(e.message); } },
  deleteView: async (id) => { try { await api.deleteView(id); await get().loadViews(); } catch (e: any) { notify(e.message); } },
  loadPublic: async ({ slug, previewId }) => {
    useSessionStore.getState().setMode('public');
    const cacheKey = `public:${previewId ? `preview:${previewId}` : slug}`;
    const hydrate = async (view: any, projected: any, offlineCachedAt: number | null = null) => {
      const ds = buildModel(projected);
      const { config: rc } = reconcileConfig(ds, view.spec.config); let config = applyRoles(ds, migrateConfigToV2(rc, ds));
      const opt = view.spec.options || {}; const kf = (f: any) => `${f.table}::${f.col}`;
      let pages = config.canvas.pages.filter((p: any) => !view.spec.pageIds?.length || view.spec.pageIds.includes(p.id)); if (!pages.length) pages = config.canvas.pages;
      const defaults = sanitizeFilters(ds, view.spec.filters); const lockedFilters: Record<string, any> = {};
      if (opt.filterIds) for (const [t, fs] of Object.entries(defaults)) for (const [c, f] of Object.entries(fs)) if (!opt.filterIds.includes(`${t}::${c}`)) (lockedFilters[t] ||= {})[c] = f;
      config = { ...config, filters: opt.filterIds ? config.filters.filter((f: any) => opt.filterIds.includes(kf(f))) : config.filters, canvas: clampCanvas({ ...config.canvas, pages, locked: true, activePage: pages.find((p: any) => p.id === config.canvas.activePage)?.id || pages[0].id }) };
      const mode = loadThemeMode('dash.themeMode.public') || opt.theme || 'system';
      useSessionStore.getState().setThemeMode(mode as ThemeMode);
      set((s) => ({ dataset: ds, config, filters: defaults, lockedFilters, publicView: view, offlineCachedAt, loading: false, rev: s.rev + 1 } as any));
    };

    // Instant cold start: hydrate immediately from IndexedDB if available
    const cached = await getCachedView(cacheKey);
    const hasCache = !!(cached?.view && cached?.projected);
    if (hasCache) {
      await hydrate(cached.view, cached.projected, null);
    } else {
      set({ loading: true, error: null, loadingMsg: 'Loading view…', offlineCachedAt: null } as any);
    }

    try {
      const view = previewId ? await api.getView(previewId) : await api.getPublic(slug!);
      const changed = !hasCache
        || view.updatedAt !== cached.view.updatedAt
        || view.spec?.datasetId !== cached.view.spec?.datasetId
        || view.spec?.businessDate !== cached.view.spec?.businessDate;
      if (changed) {
        // P3-T2: viewers download the projected snapshot (tables/columns the view uses), never the xlsx.
        const projected = await api.getPublicData(slug!); await tick();
        await setCachedView(cacheKey, { view, projected, cachedAt: Date.now() });
        await hydrate(view, projected, null);
      }
    } catch (e: any) {
      if (hasCache) {
        set({ offlineCachedAt: cached.cachedAt || Date.now() } as any);
      } else {
        set({ error: e.message, loading: false });
      }
    }
  },

  setConfig: (patch) => {
    const { dataset, config: prev } = get();
    const nextPatch = typeof patch === 'function' ? patch(prev) : patch;
    const merged = { ...prev, ...nextPatch };
    const config = applyRoles(dataset, merged);
    save(`dash.config.${dataset.signature}`, config); save('dash.config.last', config);
    set((s) => ({ config, rev: s.rev + 1 }));
    if (nextPatch?.measures !== undefined || nextPatch?.metrics !== undefined) {
      syncConfigToDb(dataset.signature, config.measures, config.metrics);
    }
  },
  resetConfig: () => { const { dataset } = get(); drop(`dash.config.${dataset.signature}`); drop('dash.config.last'); const c = applyRoles(dataset, buildDefaultConfig(dataset)); set((s) => ({ config: c, rev: s.rev + 1 })); syncConfigToDb(dataset.signature, c.measures, c.metrics); },
  resetDashboard: () => { const { dataset } = get(); drop(`dash.filters.${dataset.signature}`); get().resetConfig(); set({ filters: {} }); notify('Dashboard reset to auto-detected settings.'); },

  page: () => { const c = get().config.canvas; return c.pages.find((p: any) => p.id === c.activePage) || c.pages[0]; },
  patchCanvas: (fn) => get().setConfig((c: any) => ({ canvas: fn(c.canvas) })),
  patchPage: (fn) => get().patchCanvas((cv: any) => { const id = cv.pages.find((p: any) => p.id === cv.activePage)?.id || cv.pages[0].id; return { ...cv, pages: cv.pages.map((p: any) => (p.id === id ? fn(p) : p)) }; }),
  setActivePage: (id) => get().patchCanvas((cv: any) => ({ ...cv, activePage: id })),
  addPage: (name) => { const id = `p${Date.now().toString(36)}`; get().patchCanvas((cv: any) => ({ ...cv, activePage: id, pages: [...cv.pages, { id, name: name || `Page ${cv.pages.length + 1}`, widgets: [] }] })); },
  renamePage: (id, name) => get().patchCanvas((cv: any) => ({ ...cv, pages: cv.pages.map((p: any) => (p.id === id ? { ...p, name } : p)) })),
  deletePage: (id) => get().patchCanvas((cv: any) => { if (cv.pages.length < 2) return cv; const pages = cv.pages.filter((p: any) => p.id !== id); return { ...cv, pages, activePage: cv.activePage === id ? pages[0].id : cv.activePage }; }),
  addWidget: (type, cfg = {}, title = '') => {
    const id = newId(); const t = WIDGET_TYPES[type]; const cv = get().config.canvas;
    get().patchPage((p: any) => ({ ...p, widgets: [...p.widgets, clampWidget({ id, type, title, cfg, pos: { x: 0, y: p.widgets.reduce((m: number, w: any) => Math.max(m, w.pos.y + w.pos.h), 0), w: t.w, h: t.h } }, cv)] }));
    set({ selectedWidget: id, editMode: true }); return id;
  },
  updateWidget: (id, patch) => { const cv = get().config.canvas; get().patchPage((p: any) => ({ ...p, widgets: p.widgets.map((w: any) => (w.id === id ? clampWidget({ ...w, ...patch, cfg: patch.cfg ? { ...w.cfg, ...patch.cfg } : w.cfg, style: patch.style ? { ...migrateStyleToV2(w.style), ...patch.style } : w.style }, cv) : w)) })); },
  updateWidgetCfg: (id, cfg) => get().updateWidget(id, { cfg }),
  removeWidget: (id) => { get().patchPage((p: any) => ({ ...p, widgets: p.widgets.filter((w: any) => w.id !== id) })); set({ selectedWidget: null }); },
  duplicateWidget: (id) => { const nid = newId(); get().patchPage((p: any) => { const w = p.widgets.find((x: any) => x.id === id); if (!w) return p; return { ...p, widgets: [...p.widgets, { ...w, id: nid, cfg: { ...w.cfg }, pos: { ...w.pos, y: w.pos.y + w.pos.h } }] }; }); set({ selectedWidget: nid }); },
  setLayout: (layout) => {
    const page = get().page(); const by = new Map(layout.map((l: any) => [l.i, l]));
    const changed = page.widgets.some((w: any) => { const l = by.get(w.id); return l && (l.x !== w.pos.x || l.y !== w.pos.y || l.w !== w.pos.w || l.h !== w.pos.h); });
    if (!changed) return;
    get().patchPage((p: any) => ({ ...p, widgets: p.widgets.map((w: any) => { const l = by.get(w.id); return l ? { ...w, pos: { x: l.x, y: l.y, w: l.w, h: l.h } } : w; }) }));
  },
  resetCanvas: () => { const { dataset, config } = get(); const d = buildDefaultConfig(dataset); get().setConfig({ canvas: clampCanvas({ ...d.canvas, cols: config.canvas.cols } as any) }); notify('Canvas reset to the auto-generated layout.'); },
  importConfig: (cfg) => { const ds = get().dataset; const { config } = reconcileConfig(ds, cfg); get().setConfig(config); },
}));

/* ───── derived hooks (memoised on dataset / relationships / filters) ───── */
export function useSelection(exclude: any) {
  const ds = useDatasetStore((s) => s.dataset), rels = useDatasetStore((s) => s.config?.relationships), filters = useDatasetStore((s) => s.filters), rev = useDatasetStore((s) => s.rev);
  const ek = exclude ? [].concat(exclude).map((e: any) => `${e.table}|${e.col}`).join(',') : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => computeSelection(ds, rels, filters, exclude), [ds, rels, filters, rev, ek]);
}
export function useMetrics(sel: any) {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config), rev = useDatasetStore((s) => s.rev);
  return useMemo(() => computeMetrics(ds, config, sel), [ds, config, sel, rev]);
}
