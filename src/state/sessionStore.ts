import { create } from 'zustand';
import { api } from '../engine/api';
import { loadThemeMode, saveThemeMode, resolveDark, type ThemeMode } from '../engine/theme';

const TOKEN = 'dash.admin.token';
const token = {
  get: () => { try { return localStorage.getItem(TOKEN) || ''; } catch { return ''; } },
  set: (t: string) => { try { t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN); } catch { /* ignore */ } },
};

export interface SessionState {
  mode: 'admin' | 'public';
  themeMode: ThemeMode;
  dark: boolean;
  toast: string | null;
  setMode: (mode: 'admin' | 'public') => void;
  setThemeMode: (themeMode: ThemeMode) => void;
  setDark: (dark: boolean) => void;
  notify: (msg: string) => void;
  login: (password: string) => Promise<any>;
  logout: () => void;
  session: () => Promise<any>;
}

/** Session concerns: admin/public mode, theme and toast notifications. Pure engine imports only (G1). */
export const useSessionStore = create<SessionState>((set, get) => ({
  mode: 'admin',
  themeMode: (loadThemeMode() || 'system') as ThemeMode,
  dark: false,
  toast: null,

  setMode: (mode) => set({ mode }),
  setThemeMode: (themeMode) => {
    saveThemeMode(themeMode, get().mode === 'public' ? 'dash.themeMode.public' : 'dash.themeMode');
    set({ themeMode, dark: resolveDark(themeMode) });
  },
  setDark: (dark) => set({ dark }),
  notify: (msg) => {
    set({ toast: msg });
    setTimeout(() => { if (get().toast === msg) set({ toast: null }); }, 3500);
  },
  login: async (password) => api.login(password),
  logout: async () => { await api.logout(); set({ mode: 'admin' }); },
  session: async () => api.session(),
}));
