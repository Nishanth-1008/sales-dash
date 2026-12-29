import React, { useEffect, useMemo, useRef } from 'react';
import ReactECharts from 'echarts-for-react';
import { registerTheme } from 'echarts/core';
import { useDatasetStore } from '../../state/datasetStore';
import { useSessionStore } from '../../state/sessionStore';
import { DEFAULT_THEME } from '../../engine/calc';
import { lift } from '../../engine/theme';

const TEXT = '#d5ddd9', MUTED = '#9aa6a0', GRID = '#2c3631';
const axis = { axisLine: { lineStyle: { color: GRID } }, axisTick: { lineStyle: { color: GRID } }, axisLabel: { color: MUTED }, splitLine: { lineStyle: { color: GRID } }, nameTextStyle: { color: MUTED } };
registerTheme('dash-dark', { backgroundColor: 'transparent', textStyle: { color: TEXT }, title: { textStyle: { color: TEXT } }, legend: { textStyle: { color: TEXT } }, categoryAxis: axis, valueAxis: axis, timeAxis: axis, logAxis: axis, tooltip: { backgroundColor: '#18211d', borderColor: GRID, textStyle: { color: TEXT } }, visualMap: { textStyle: { color: TEXT } } });

const MAP = { '#174c33': 'primary', '#c99a21': 'accent', '#7aa38d': 'secondary' };
function themeize(o, t, dark) {
  if (typeof o === 'string') return MAP[o] ? (dark ? lift(t[MAP[o]]) : t[MAP[o]]) : dark && o === '#e5e8e6' ? '#2c3631' : o;
  if (Array.isArray(o)) return o.map((x) => themeize(x, t, dark));
  if (o && typeof o === 'object' && !(o instanceof Date)) { const r = {}; for (const k in o) r[k] = themeize(o[k], t, dark); return r; }
  return o;
}
function Chart({ option, onEvents, height = '100%' }) {
  const theme = useDatasetStore((s) => s.config?.theme) || DEFAULT_THEME; const dark = useSessionStore((s) => s.dark);
  const wrapRef = useRef(null); const chartRef = useRef(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { try { chartRef.current?.getEchartsInstance()?.resize(); } catch {} });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const opt = useMemo(() => ({ color: dark ? theme.palette.map((c) => lift(c)) : theme.palette, animation: false, textStyle: { fontFamily: 'var(--font), system-ui, sans-serif' }, ...themeize(option, theme, dark) }), [option, theme, dark]);
  return <div ref={wrapRef} style={{ width: '100%', height, minWidth: 0 }}><ReactECharts ref={chartRef} key={dark ? 'd' : 'l'} theme={dark ? 'dash-dark' : undefined} option={opt} onEvents={onEvents} style={{ height: '100%', width: '100%' }} notMerge lazyUpdate /></div>;
}
export default React.memo(Chart);
