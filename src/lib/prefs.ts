/* User preference helpers — reduced motion, persisted via localStorage */

const STORAGE_KEY = 'smtlp:prefs';

export interface UserPrefs {
  reducedMotion: boolean;
}

const defaultPrefs: UserPrefs = {
  reducedMotion: typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
};

export function loadPrefs(): UserPrefs {
  if (typeof window === 'undefined') return defaultPrefs;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...defaultPrefs, ...JSON.parse(raw) };
  } catch {
    // ignore parse errors, fall back to defaults
  }
  return defaultPrefs;
}

export function savePrefs(prefs: Partial<UserPrefs>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadPrefs();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {
    // ignore storage errors
  }
}

export function isReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
