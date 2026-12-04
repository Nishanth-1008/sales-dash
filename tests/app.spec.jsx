import React from 'react';
import fs from 'fs';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../src/engine/parse.js';
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

const charts = [];
vi.mock('echarts-for-react', () => ({ default: (p) => { charts.push(p); return <div data-testid="chart" />; } }));
const sthBuf = fs.readFileSync('public/STH_Working.xlsb');
const sthParsed = parseWorkbook(new Uint8Array(sthBuf), 'STH_Working.xlsb', sthBuf.byteLength);
const sthSnapshot = { datasetId: 'ds1', workbookId: 'wb1', businessDate: '2026-12-01', parsed: sthParsed };
beforeAll(() => {
  globalThis.fetch = vi.fn(async (url, opts) => {
    const u = String(url);
    const method = (opts && opts.method) || 'GET';
    if (u.includes('/api/datasets/latest/snapshot')) {
      return { ok: true, status: 200, json: async () => sthSnapshot };
    }
    // POST /api/datasets — server persists workbook + gzip snapshot
    if (u.includes('/api/datasets') && method === 'POST') {
      return { ok: true, status: 200, json: async () => ({ ok: true, datasetId: 'ds-new', workbookId: 'wb-new', businessDate: '2026-12-04', report: { stats: { tables: [] } } }) };
    }
    return { ok: true, arrayBuffer: async () => sthBuf.buffer.slice(sthBuf.byteOffset, sthBuf.byteOffset + sthBuf.byteLength) };
  });
  File.prototype.arrayBuffer = File.prototype.arrayBuffer || function () { return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsArrayBuffer(this); }); };
});
import App from '../src/App';
import { useDatasetStore } from '../src/state/datasetStore';
import { useDashboardStore } from '../src/state/dashboardStore';
import { computeSelection } from '../src/engine/query';
import { defaultWidgetCfg } from '../src/components/canvas/Canvas';
import { WIDGET_TYPES } from '../src/engine/canvas';
import { fmtNum, setFmt } from '../src/engine/util';

const S = () => useDatasetStore.getState();
const errors = []; const origErr = console.error; console.error = (...a) => { errors.push(a.join(' ')); origErr(...a); };
const sumSeries = (c) => c.option.series.reduce((s, x) => s + x.data.reduce((a, v) => a + ((typeof v === 'object' && v ? v.value : v) ?? 0), 0), 0);
const lastChart = (f) => [...charts].reverse().find(f);
const isTrend = (c) => /^\d{4} /.test(String(c.option?.xAxis?.data?.[0]));
const isDaily = (c) => c.option?.xAxis?.data?.[0] === '01';

describe('STH dashboard', () => {
  it('loads the .xlsb template and renders KPIs from CY MTD', async () => {
    render(<App />);
    await waitFor(() => expect(S().dataset?.fileName).toBe('STH_Working.xlsb'), { timeout: 60000 });
    await waitFor(() => expect(document.body.textContent).toContain('67.0%'));
    expect(document.body.textContent).toContain('4,278'); expect(S().config.measures.actual.col).toBe('CY MTD');
    expect(S().dataset.tables.filter((t) => t.kind === 'source').map((t) => t.id)).toEqual(['overall', 'month', 'day_wise']);
  });
  it('TM filter flows through shared dimensions to all three tables', async () => {
    const tm = S().dataset.tables.find((t) => t.id === 'overall').cols.find((c) => c.key === 'TM').keys[0];
    const before = { trend: sumSeries(lastChart(isTrend)), daily: sumSeries(lastChart(isDaily)) };
    act(() => S().setIn('overall', 'TM', [tm]));
    const sel = computeSelection(S().dataset, S().config.relationships, S().filters);
    expect(sel.month.length).toBeLessThan(953); expect(sel.day_wise.length).toBeLessThan(1086); expect(sel.overall.length).toBeLessThan(11006);
    await waitFor(() => expect(sumSeries(lastChart(isTrend))).toBeLessThan(before.trend));
    await waitFor(() => expect(sumSeries(lastChart(isDaily))).toBeLessThan(before.daily));
    act(() => S().clearAll());
  });
  it('chart click cross-filters', async () => {
    const dim = [...charts].reverse().find((c) => c.onEvents?.click && c.option?.xAxis?.data?.length > 2 && c.option.series?.[0]?.type === 'bar' && c.option.xAxis.data[0] !== 'Target' && !/^\d/.test(c.option.xAxis.data[0]));
    expect(dim).toBeTruthy(); const name = dim.option.xAxis.data[0];
    act(() => dim.onEvents.click({ name, event: { event: {} } }));
    await waitFor(() => expect(Object.values(S().filters.overall || {})[0]?.values).toEqual([name]));
    act(() => S().clearAll());
  });
  it('explorer opens every table', async () => {
    act(() => useDashboardStore.getState().setView('explorer'));
    for (const t of S().dataset.tables) { act(() => useDashboardStore.getState().openExplorer(t.id)); await waitFor(() => expect(document.querySelector('.dt-head h2').textContent).toBe(t.name)); }
  });
  it('all settings tabs and views render', async () => {
    for (const v of ['model', 'quality']) { act(() => useDashboardStore.getState().setView(v)); await waitFor(() => expect(document.querySelector('.err-panel')).toBeNull()); }
    act(() => useDashboardStore.getState().setView('settings'));
    for (const name of ['General', 'Appearance', 'Numbers', 'Measures & metrics', 'Filters', 'Conditional formatting', 'Columns', 'Data & template']) { fireEvent.click(screen.getAllByText(name).find((e) => e.classList.contains('ptab'))); await waitFor(() => expect(document.querySelector('.err-panel')).toBeNull()); }
    act(() => useDashboardStore.getState().setView('dashboard'));
  });
  it('canvas: every widget type renders; add / edit / duplicate / remove / pages / layout persist', async () => {
    act(() => S().setEditMode(true));
    const n0 = S().page().widgets.length;
    for (const type of Object.keys(WIDGET_TYPES)) act(() => { S().addWidget(type, defaultWidgetCfg(type, S().dataset, S().config)); });
    await waitFor(() => expect(S().page().widgets.length).toBe(n0 + Object.keys(WIDGET_TYPES).length));
    expect(document.querySelector('.w-err')).toBeNull();
    const chart = S().page().widgets.find((w) => w.type === 'chart');
    act(() => S().updateWidget(chart.id, { title: 'My chart', cfg: { type: 'donut', topN: 5 } }));
    await waitFor(() => expect(document.body.textContent).toContain('My chart'));
    const donut = lastChart((c) => c.option?.series?.[0]?.type === 'pie' && c.option.series[0].data.length <= 5); expect(donut).toBeTruthy();
    act(() => S().setLayout(S().page().widgets.map((w) => ({ i: w.id, x: w.pos.x, y: w.pos.y, w: w.id === chart.id ? 10 : w.pos.w, h: w.pos.h }))));
    expect(S().page().widgets.find((w) => w.id === chart.id).pos.w).toBe(10);
    act(() => S().duplicateWidget(chart.id)); expect(S().page().widgets.filter((w) => w.type === 'chart').length).toBe(2);
    act(() => S().removeWidget(chart.id)); expect(S().page().widgets.some((w) => w.id === chart.id)).toBe(false);
    act(() => S().addPage('Second')); expect(S().config.canvas.pages.length).toBe(2); expect(S().page().widgets.length).toBe(0);
    act(() => S().setActivePage('p1')); expect(S().page().name).toBe('Overview');
    const saved = JSON.parse(localStorage.getItem('dash.config.last')); expect(saved.canvas.pages.length).toBe(2);
    act(() => S().setEditMode(false));
  });
  it('theme, number format and conditional rules apply', async () => {
    act(() => S().setConfig({ theme: { ...S().config.theme, primary: '#123456' } }));
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--primary')).toBe('#123456'));
    act(() => S().setConfig({ format: { ...S().config.format, compact: 'lakh', decimals: 2 } })); expect(fmtNum(1234567.891)).toBe('12.35L');
    act(() => S().setConfig({ format: { ...S().config.format, compact: 'none', decimals: 'auto' } }));
    act(() => S().setConfig({ rules: [{ metric: 'ach', op: '>=', value: 50, color: '#00aa00' }] }));
    await waitFor(() => expect([...document.querySelectorAll('[style*="rgb(0, 170, 0)"]')].length).toBeGreaterThan(0));
    act(() => S().setConfig({ rules: [] })); setFmt({});
  });
  it('re-upload with an extra column keeps layout (template carry-over) and does not mix data', async () => {
    act(() => S().addWidget('text', { text: 'KEEP ME', size: 'h2' })); act(() => S().setEditMode(false));
    const wb = XLSX.read(sthBuf, { type: 'buffer' }); wb.Sheets.Month.H1 = { t: 's', v: 'Notes' }; wb.Sheets.Month['!ref'] = 'A1:H954';
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const sig = S().dataset.signature;
    await act(async () => { await S().stageUpload(new File([out], 'STH_Working_v2.xlsx')); });
    expect(S().staged.report.errors).toEqual([]); expect(S().staged.report.diff.changed.some((c) => c.added.includes('Notes'))).toBe(true);
    expect(S().dataset.signature).toBe(sig);
    await act(async () => { await S().confirmUpload(); });
    expect(S().dataset.fileName).toBe('STH_Working_v2.xlsx'); expect(S().dataset.signature).not.toBe(sig);
    expect(S().page().widgets.some((w) => w.type === 'text' && w.cfg.text === 'KEEP ME')).toBe(true);
    expect(S().config.theme.primary).toBe('#123456');
  });
  it('different-structure workbook replaces everything and bad files are rejected', async () => {
    const wb = XLSX.utils.book_new(); const rows = []; for (let i = 0; i < 60; i++) rows.push({ OrderID: i + 1, Region_Code: ['N', 'S', 'E'][i % 3], Revenue: 10 + i, Budget: 20 + i }); rows.push({ ...rows[0] });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Orders');
    await act(async () => { await S().stageUpload(new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'second.xlsx')); });
    await act(async () => { await S().confirmUpload(); });
    expect(S().dataset.tables.map((t) => t.id)).toEqual(['orders']); expect(S().config.measures.actual.col).toBe('Revenue');
    await waitFor(() => expect(document.body.textContent).toContain('Revenue')); expect(document.body.textContent).not.toContain('CY MTD');
    expect(document.querySelector('.err-panel')).toBeNull();
    const sig = S().dataset.signature;
    await act(async () => { await S().stageUpload(new File(['x'], 'bad.pdf')); });
    expect(S().uploadError).toMatch(/Unsupported/); expect(S().dataset.signature).toBe(sig);
  });
  it('no React runtime errors', () => { expect(errors.filter((e) => !/not wrapped in act|ReactDOMTestUtils/.test(e))).toEqual([]); });
});
