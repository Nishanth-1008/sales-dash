export const MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = typeof MODES[number];
export const loadThemeMode = (key: string = 'dash.themeMode'): ThemeMode | null => {
  try { const v = localStorage.getItem(key); return MODES.includes(v as ThemeMode) ? (v as ThemeMode) : null; } catch { return null; }
};
export const saveThemeMode = (mode: ThemeMode, key: string = 'dash.themeMode') => { try { localStorage.setItem(key, mode); } catch { /* ignore */ } };
export const resolveDark = (mode: ThemeMode | null | undefined) => mode === 'dark' || (mode === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
/** Blend a hex colour toward white; used so dark-green brand colours stay readable on a dark page. */
export function lift(hex: string | null | undefined, amt = 0.4) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex ?? '';
  const n = parseInt(m[1], 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * amt));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
