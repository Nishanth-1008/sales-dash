import { create } from 'zustand';

export interface DashboardState {
  view: string;
  explorerTable: string | null;
  explorerSearch: string;
  setView: (view: string) => void;
  openExplorer: (tableId: string, search?: string) => void;
}

/** Dashboard navigation state (active view / data explorer). Data lives in datasetStore; session in sessionStore. */
export const useDashboardStore = create<DashboardState>((set) => ({
  view: 'dashboard',
  explorerTable: null,
  explorerSearch: '',
  setView: (view) => set({ view }),
  openExplorer: (tableId, search = '') => set({ view: 'explorer', explorerTable: tableId, explorerSearch: search }),
}));
