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
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const opt = useMemo(() => {
    const base = themeize(option, theme, dark);
    const series = Array.isArray(base?.series) ? base.series.map((s) => {
      if (s?.type === 'bar') {
        return {
          ...s,
          itemStyle: {
            borderRadius: 6,
            borderColor: dark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.55)',
            borderWidth: 1,
            shadowBlur: 14,
            shadowColor: dark ? 'rgba(0,0,0,0.5)' : 'rgba(15,23,42,0.22)',
            shadowOffsetX: 3,
            shadowOffsetY: 6,
            ...(s.itemStyle || {}),
          },
        };
      }
      if (s?.type === 'line') {
        return {
          ...s,
          lineStyle: {
            width: 3,
            shadowBlur: 10,
            shadowColor: dark ? 'rgba(56,189,248,0.4)' : 'rgba(15,23,42,0.2)',
            shadowOffsetY: 5,
            ...(s.lineStyle || {}),
          },
        };
      }
      return s;
    }) : base?.series;
    return {
      color: dark ? theme.palette.map((c) => lift(c)) : theme.palette,
      animation: !reduced,
      animationDuration: 650,
      animationEasing: 'cubicOut',
      textStyle: { fontFamily: 'var(--font), system-ui, sans-serif' },
      tooltip: {
        backgroundColor: dark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)',
        borderColor: dark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(15, 23, 42, 0.08)',
        textStyle: { color: dark ? '#f8fafc' : '#0f172a', fontFamily: 'var(--font), sans-serif' },
        extraCssText: 'backdrop-filter: blur(12px); border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.16);',
      },
      ...base,
      ...(series ? { series } : {}),
    };
  }, [option, theme, dark, reduced]);
  return <div ref={wrapRef} style={{ width: '100%', height, minWidth: 0 }}><ReactECharts ref={chartRef} key={dark ? 'd' : 'l'} theme={dark ? 'dash-dark' : undefined} option={opt} onEvents={onEvents} style={{ height: '100%', width: '100%' }} notMerge lazyUpdate /></div>;
}
export default React.memo(Chart);
