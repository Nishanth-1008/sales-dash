import React, { useEffect } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useDatasetStore } from '../../state/datasetStore';
import { useSessionStore } from '../../state/sessionStore';
import { resolveDark } from '../../engine/theme';

const NEXT = { light: 'dark', dark: 'system', system: 'light' };
/** Applies theme colours and the light/dark attribute to <html>. Mount once per app shell. */
export function useAppearance() {
  const theme = useDatasetStore((s) => s.config?.theme), mode = useSessionStore((s) => s.themeMode), setDark = useSessionStore((s) => s.setDark);
  useEffect(() => {
    const apply = () => { const d = resolveDark(mode); document.documentElement.dataset.theme = d ? 'dark' : 'light'; setDark(d); };
    apply(); const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null; mq?.addEventListener?.('change', apply); return () => mq?.removeEventListener?.('change', apply);
  }, [mode, setDark]);
  const dark = useSessionStore((s) => s.dark);
  useEffect(() => {
    if (!theme) return; const r = document.documentElement.style;
    r.setProperty('--primary', theme.primary); r.setProperty('--accent', theme.accent); r.setProperty('--secondary', theme.secondary);
    if (dark) r.removeProperty('--page-bg'); else r.setProperty('--page-bg', theme.bg);
    r.setProperty('--radius', `${theme.radius}px`); r.setProperty('--fs', String((theme.fontScale || 100) / 100));
  }, [theme, dark]);
}
export function ThemeToggle() {
  const mode = useSessionStore((s) => s.themeMode), setMode = useSessionStore((s) => s.setThemeMode);
  const Icon = { light: Sun, dark: Moon, system: Monitor }[mode];
  return <button className="action-btn" onClick={() => setMode(NEXT[mode])} title={`Theme: ${mode}. Click to switch.`} data-testid="theme-toggle"><Icon size={18} /></button>;
}
