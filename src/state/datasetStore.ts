import { create } from 'zustand';
import { parseWorkbook } from '../engine/parse';
import { buildModel } from '../engine/model';
import { buildDefaultConfig, reconcileConfig } from '../engine/calc';
import { WIDGET_TYPES, newId, clampCanvas, clampWidget } from '../engine/canvas';
import { buildReport } from '../engine/report';
import { saveFile, loadFile, clearFile, ls } from '../engine/storage';
import { setFmt } from '../engine/util';

declare const importMetaEnv: { BASE_URL: string };
const DEFAULT_FILE = `${(import.meta as unknown as { env: { BASE_URL: string } }).env.BASE_URL}STH_Working.xlsb`;
const tick = () => new Promise((r) => setTimeout(r, 30));

const isPublic = () => useDatasetStore.getState().mode === 'public';
const save = (k: string, v: unknown) => { if (!isPublic()) ls.set(k, v); };
const drop = (k: string) => { if (!isPublic()) ls.del(k); };

export interface UploadState {
  staged: any | null;
  uploadOpen: boolean;
  uploadBusy: boolean;
  uploadError: string | null;
}

export interface DatasetState {
  dataset: any | null;
  config: any | null;
  filters: Record<string, any>;
  buffer: ArrayBuffer | null;
  loading: boolean;
  loadingMsg: string;
  error: string | null;
  view: string;
  rev: number;
  mode: 'admin' | 'public';
  toast: string | null;
  notify: (msg: string) => void;
  source: string | null;
  themeMode: string;
  dark: boolean;
  views: any[];
  viewsBusy: boolean;
  publicView: any | null;
  lockedFilters: Record<string, any>;
  workbookIds: Record<string, string>;
  editMode: boolean;
  selectedWidget: string | null;
  explorerTable: string | null;
  explorerSearch: string;
  staged: any | null;
  uploadOpen: boolean;
  uploadBusy: boolean;
  uploadError: string | null;

  /* dataset lifecycle */
  init: () => Promise<void>;
  applyDataset: (ds: any, buffer: ArrayBuffer) => void;
  refresh: () => Promise<void>;
  stageUpload: (file: File) => Promise<void>;
  confirmUpload: () => Promise<void>;
  cancelUpload: () => void;
  useDefaultWorkbook: () => Promise<void>;

  /* filters */
  persistFilters: () => void;
  setIn: (table: string, col: string, values: any[]) => void;
  toggleValue: (table: string, col: string, value: any, additive?: boolean) => void;
  setRange: (table: string, col: string, from: number | null, to: number | null) => void;
  clearFilter: (table: string, col: string) => void;
  clearAll: () => void;
  setFilters: (filters: Record<string, any>) => void;

  /* config */
  setConfig: (patch: any) => void;
  resetConfig: () => void;
  resetDashboard: () => void;

  /* canvas */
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

function applyRoles(ds: any, config: any) {
  ds.tables.forEach((t: any) => { t.origName ??= t.name; t.name = config.tableLabels?.[t.id] || t.origName; t.detectedRole ??= t.modelRole; t.modelRole = config.tableRoles?.[t.id] || t.detectedRole; });
  ds.tables.forEach((t: any) => t.cols.forEach((c: any) => {
    c.role = config.roleOverrides?.[`${t.id}::${c.key}`] || c.detectedRole;
    c.origLabel ??= c.label;
    c.label = config.columnLabels?.[`${t.id}::${c.key}`] || c.origLabel;
  }));
  setFmt(config.format);
  const measures: Record<string, any> = {};
  for (const [id, m] of Object.entries((config.measures || {}) as Record<string, any>)) {
    measures[id] = { ...m, label: ds.tables.find((t: any) => t.id === m.table)?.cols.find((c: any) => c.key === m.col)?.label || m.label };
  }
  return { ...config, measures };
}

function makeDataset(buffer: ArrayBuffer, name: string, size: number) {
  return buildModel(parseWorkbook(new Uint8Array(buffer), name, size));
}

function sanitizeFilters(ds: any, filters: any) {
  const out: Record<string, any> = {};
  for (const [tid, fs] of Object.entries(filters || {})) {
    const t = ds.tables.find((x: any) => x.id === tid); if (!t) continue;
    for (const [k, f] of Object.entries(fs as Record<string, any>)) if (t.cols.some((c: any) => c.key === k)) (out[tid] ||= {})[k] = f;
  }
  return out;
}

export const useDatasetStore = create<DatasetState>((set, get) => ({
  dataset: null, config: null, filters: {},
  loading: true, loadingMsg: 'Loading workbook…', error: null,
  view: 'dashboard', rev: 0,
  mode: 'admin', views: [], viewsBusy: false, publicView: null, lockedFilters: {}, workbookIds: {},
  themeMode: 'system', dark: false,
  toast: null, buffer: null, source: null,
  staged: null, uploadOpen: false, uploadBusy: false, uploadError: null,
  editMode: false, selectedWidget: null,
  explorerTable: null, explorerSearch: '',

  setView: (view: string) => set({ view }),

  notify: (msg: string) => { set({ toast: msg }); setTimeout(() => get().toast === msg && set({ toast: null }), 3500); },

  init: async () => {
    set({ loading: true, error: null, loadingMsg: 'Loading workbook…' });
    try {
      const stored = await loadFile();
      let buffer: ArrayBuffer, name: string, size: number;
      if (stored) { buffer = stored.buffer; name = stored.name; size = buffer.byteLength; }
      else {
        const res = await fetch(DEFAULT_FILE); if (!res.ok) throw new Error(`Could not load the bundled workbook (HTTP ${res.status}). Upload a workbook to begin.`);
        buffer = await res.arrayBuffer(); name = 'STH_Working.xlsb'; size = buffer.byteLength;
      }
      await tick();
      get().applyDataset(makeDataset(buffer, name, size), buffer);
    } catch (e: any) { set({ error: e.message, loading: false }); }
  },

  applyDataset: (ds: any, buffer: ArrayBuffer) => {
    const saved = ls.get(`dash.config.${ds.signature}`, null) || ls.get('dash.config.last', null);
    const { config: rc, dropped } = reconcileConfig(ds, saved);
    const config = applyRoles(ds, rc); config.canvas = clampCanvas(config.canvas);
    const filters = sanitizeFilters(ds, ls.get(`dash.filters.${ds.signature}`, {}));
    set((s) => ({ dataset: ds, config, filters, buffer, loading: false, error: null, rev: s.rev + 1, explorerTable: ds.tables[0].id, explorerSearch: '', editMode: false, selectedWidget: null }));
    if (dropped.length) get().notify(`Layout kept from the previous setup. ${dropped.length} item(s) no longer match this workbook and were removed.`);
  },

  refresh: async () => {
    const { buffer, dataset } = get(); if (!buffer) return;
    set({ loading: true, loadingMsg: 'Refreshing data…' }); await tick();
    try { get().applyDataset(makeDataset(buffer, dataset.fileName, dataset.fileSize), buffer); get().notify('Data refreshed from the stored workbook.'); }
    catch (e: any) { set({ loading: false, error: e.message }); }
  },

  stageUpload: async (file: File) => {
    set({ uploadBusy: true, uploadError: null, staged: null }); await tick();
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
    await saveFile(staged.ds.fileName, staged.buffer);
    get().applyDataset(staged.ds, staged.buffer);
    set({ staged: null, view: 'dashboard' });
    get().notify(`Loaded ${staged.ds.fileName}. The previous dataset was fully replaced.`);
  },

  cancelUpload: () => set({ staged: null, uploadOpen: false, uploadError: null }),
  useDefaultWorkbook: async () => { await clearFile(); await get().init(); get().notify('Restored the bundled workbook.'); },

  persistFilters: () => { const { dataset, filters } = get(); if (dataset) save(`dash.filters.${dataset.signature}`, filters); },

  setIn: (table: string, col: string, values: any[]) => {
    if (get().lockedFilters[table]?.[col]) return;
    set((s) => {
      const f = { ...s.filters }; const tf = { ...(f[table] || {}) };
      if (!values.length) delete tf[col]; else tf[col] = { kind: 'in', values };
      if (Object.keys(tf).length) f[table] = tf; else delete f[table];
      return { filters: f };
    }); get().persistFilters();
  },

  toggleValue: (table: string, col: string, value: any, additive = false) => {
    const cur = get().filters[table]?.[col]?.values || [];
    let next: any[];
    if (additive) next = cur.includes(value) ? cur.filter((v: any) => v !== value) : [...cur, value];
    else next = cur.length === 1 && cur[0] === value ? [] : [value];
    get().setIn(table, col, next);
  },

  setRange: (table: string, col: string, from: number | null, to: number | null) => {
    if (get().lockedFilters[table]?.[col]) return;
    set((s) => {
      const f = { ...s.filters }; const tf = { ...(f[table] || {}) };
      if (from == null && to == null) delete tf[col]; else tf[col] = { kind: 'range', from, to };
      if (Object.keys(tf).length) f[table] = tf; else delete f[table];
      return { filters: f };
    }); get().persistFilters();
  },

  clearFilter: (table: string, col: string) => get().setIn(table, col, []),

  clearAll: () => { set({ filters: structuredClone(get().lockedFilters) }); get().persistFilters(); },

  setFilters: (filters: Record<string, any>) => { set({ filters }); get().persistFilters(); },

  setConfig: (patch: any) => {
    const { dataset } = get();
    const merged = { ...get().config, ...(typeof patch === 'function' ? patch(get().config) : patch) };
    const config = applyRoles(dataset, merged);
    save(`dash.config.${dataset.signature}`, config); save('dash.config.last', config);
    set((s) => ({ config, rev: s.rev + 1 }));
  },

  resetConfig: () => { const { dataset } = get(); drop(`dash.config.${dataset.signature}`); drop('dash.config.last'); const c = applyRoles(dataset, buildDefaultConfig(dataset)); set((s) => ({ config: c, rev: s.rev + 1 })); },

  resetDashboard: () => { const { dataset } = get(); drop(`dash.filters.${dataset.signature}`); get().resetConfig(); set({ filters: {} }); get().notify('Dashboard reset to auto-detected settings.'); },

  page: () => { const c = get().config.canvas; return c.pages.find((p: any) => p.id === c.activePage) || c.pages[0]; },
  patchCanvas: (fn: (cv: any) => any) => get().setConfig((c: any) => ({ canvas: fn(c.canvas) })),
  patchPage: (fn: (p: any) => any) => get().patchCanvas((cv: any) => { const id = cv.pages.find((p: any) => p.id === cv.activePage)?.id || cv.pages[0].id; return { ...cv, pages: cv.pages.map((p: any) => (p.id === id ? fn(p) : p)) }; }),
  setActivePage: (id: string) => get().patchCanvas((cv: any) => ({ ...cv, activePage: id })),
  addPage: (name?: string) => { const id = `p${Date.now().toString(36)}`; get().patchCanvas((cv: any) => ({ ...cv, activePage: id, pages: [...cv.pages, { id, name: name || `Page ${cv.pages.length + 1}`, widgets: [] }] })); },
  renamePage: (id: string, name: string) => get().patchCanvas((cv: any) => ({ ...cv, pages: cv.pages.map((p: any) => (p.id === id ? { ...p, name } : p)) })),
  deletePage: (id: string) => get().patchCanvas((cv: any) => { if (cv.pages.length < 2) return cv; const pages = cv.pages.filter((p: any) => p.id !== id); return { ...cv, pages, activePage: cv.activePage === id ? pages[0].id : cv.activePage }; }),
  addWidget: (type: string, cfg = {}, title = '') => {
    const id = newId(); const t = (WIDGET_TYPES as any)[type]; const cv = get().config.canvas;
    get().patchPage((p: any) => ({ ...p, widgets: [...p.widgets, clampWidget({ id, type, title, cfg, pos: { x: 0, y: p.widgets.reduce((m: any, w: any) => Math.max(m, w.pos.y + w.pos.h), 0), w: t.w, h: t.h } }, cv)] }));
    set({ selectedWidget: id, editMode: true }); return id;
  },
  updateWidget: (id: string, patch: any) => { const cv = get().config.canvas; get().patchPage((p: any) => ({ ...p, widgets: p.widgets.map((w: any) => (w.id === id ? clampWidget({ ...w, ...patch, cfg: patch.cfg ? { ...w.cfg, ...patch.cfg } : w.cfg, style: patch.style ? { ...(w.style || {}), ...patch.style } : w.style }, cv) : w)) })); },
  updateWidgetCfg: (id: string, cfg: any) => get().updateWidget(id, { cfg }),
  removeWidget: (id: string) => { get().patchPage((p: any) => ({ ...p, widgets: p.widgets.filter((w: any) => w.id !== id) })); set({ selectedWidget: null }); },
  duplicateWidget: (id: string) => { const nid = newId(); get().patchPage((p: any) => { const w = p.widgets.find((x: any) => x.id === id); if (!w) return p; return { ...p, widgets: [...p.widgets, { ...w, id: nid, cfg: { ...w.cfg }, pos: { ...w.pos, y: w.pos.y + w.pos.h } }] }; }); set({ selectedWidget: nid }); },
  setLayout: (layout: any[]) => {
    const page = get().page(); const by = new Map(layout.map((l: any) => [l.i, l]));
    const changed = page.widgets.some((w: any) => { const l = by.get(w.id); return l && (l.x !== w.pos.x || l.y !== w.pos.y || l.w !== w.pos.w || l.h !== w.pos.h); });
    if (!changed) return;
    get().patchPage((p: any) => ({ ...p, widgets: p.widgets.map((w: any) => { const l = by.get(w.id); return l ? { ...w, pos: { x: l.x, y: l.y, w: l.w, h: l.h } } : w; }) }));
  },
  resetCanvas: () => { const { dataset, config } = get(); const d = buildDefaultConfig(dataset); get().setConfig({ canvas: clampCanvas({ ...d.canvas, cols: config.canvas.cols }) }); get().notify('Canvas reset to the auto-generated layout.'); },
  importConfig: (cfg: any) => { const ds = get().dataset; const { config } = reconcileConfig(ds, cfg); get().setConfig(config); },
}));
