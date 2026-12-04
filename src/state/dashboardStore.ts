import { useDatasetStore } from './datasetStore';

const HISTORY_LIMIT = 50;

type ConfigPatch = (prev: any) => any;

interface UndoEntry {
  prev: any;
  next: any;
}

const history: UndoEntry[] = [];
let historyIndex = -1;

function capture(prev: any, next: any) {
  history.splice(historyIndex + 1);
  history.push({ prev, next });
  if (history.length > HISTORY_LIMIT) history.shift();
  else historyIndex++;
}

/** Dashboard store layer: config + undo history over datasetStore. */
export const useDashboardStore = {
  subscribe: (listener: () => void) => useDatasetStore.subscribe(listener),

  getState: () => useDatasetStore.getState(),

  setConfig: (patch: ConfigPatch | any) => {
    const prev = useDatasetStore.getState().config;
    useDatasetStore.getState().setConfig(patch);
    const next = useDatasetStore.getState().config;
    capture(prev, next);
  },

  undo: () => {
    if (historyIndex < 0) return;
    const entry = history[historyIndex];
    useDatasetStore.getState().setConfig(entry.prev);
    historyIndex--;
  },

  redo: () => {
    if (historyIndex + 1 >= history.length) return;
    historyIndex++;
    const entry = history[historyIndex];
    useDatasetStore.getState().setConfig(entry.next);
  },

  canUndo: () => historyIndex >= 0,
  canRedo: () => historyIndex + 1 < history.length,

  /* Canvas operations delegated to datasetStore */
  page: () => useDatasetStore.getState().page(),
  patchCanvas: (fn: (cv: any) => any) => useDatasetStore.getState().patchCanvas(fn),
  patchPage: (fn: (p: any) => any) => useDatasetStore.getState().patchPage(fn),
  setActivePage: (id: string) => useDatasetStore.getState().setActivePage(id),
  addPage: (name?: string) => useDatasetStore.getState().addPage(name),
  renamePage: (id: string, name: string) => useDatasetStore.getState().renamePage(id, name),
  deletePage: (id: string) => useDatasetStore.getState().deletePage(id),
  addWidget: (type: string, cfg?: any, title?: string) => useDatasetStore.getState().addWidget(type, cfg, title),
  updateWidget: (id: string, patch: any) => useDatasetStore.getState().updateWidget(id, patch),
  updateWidgetCfg: (id: string, cfg: any) => useDatasetStore.getState().updateWidgetCfg(id, cfg),
  removeWidget: (id: string) => useDatasetStore.getState().removeWidget(id),
  duplicateWidget: (id: string) => useDatasetStore.getState().duplicateWidget(id),
  setLayout: (layout: any[]) => useDatasetStore.getState().setLayout(layout),
  resetCanvas: () => useDatasetStore.getState().resetCanvas(),
  importConfig: (cfg: any) => useDatasetStore.getState().importConfig(cfg),
};
