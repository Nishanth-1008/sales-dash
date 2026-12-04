import { create } from 'zustand';
import { loadThemeMode, saveThemeMode, resolveDark } from '../engine/theme';

export type ThemeMode = 'light' | 'dark' | 'system';

interface SessionState {
  themeMode: ThemeMode;
  dark: boolean;
  toast: string | null;
  setThemeMode: (mode: ThemeMode) => void;
  setDark: (dark: boolean) => void;
  notify: (msg: string) => void;
  clearToast: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  themeMode: (loadThemeMode() || 'system') as ThemeMode,
  dark: resolveDark((loadThemeMode() || 'system') as ThemeMode),
  toast: null,

  setThemeMode: (themeMode) => {
    saveThemeMode(themeMode);
    set({ themeMode, dark: resolveDark(themeMode) });
  },

  setDark: (dark) => set({ dark }),

  notify: (msg) => {
    set({ toast: msg });
    setTimeout(() => {
      const current = useSessionStore.getState().toast;
      if (current === msg) set({ toast: null });
    }, 3500);
  },

  clearToast: () => set({ toast: null }),
}));
