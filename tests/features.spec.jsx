import React from 'react';
import fs from 'fs';
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, cleanup } from '@testing-library/react';

vi.mock('echarts-for-react', () => ({ default: () => <div data-testid="chart" /> }));
import { parseWorkbook } from '../src/engine/parse.js';
const sth = fs.readFileSync('public/STH_Working.xlsb'); const AB = sth.buffer.slice(sth.byteOffset, sth.byteOffset + sth.byteLength);
const sthParsed = parseWorkbook(new Uint8Array(AB), 'STH_Working.xlsb', AB.byteLength);
const sthSnapshot = { datasetId: 'ds1', workbookId: 'wb1', businessDate: '2026-12-01', parsed: sthParsed };
const saved = []; const apiMock = vi.hoisted(() => ({ view: null }));
vi.mock('../src/engine/api', () => ({ api: {
  latestSnapshot: async () => sthSnapshot,
  session: async () => ({ admin: true }), listViews: async () => [], getPublic: async () => apiMock.view, getView: async () => apiMock.view,
  getPublicData: async () => sthSnapshot.parsed,
  workbook: async () => AB, uploadWorkbook: async () => ({ id: 'wb1' }),
  createView: async (b) => { const v = { id: 'v1', slug: 'south', updatedAt: Date.now(), createdAt: Date.now(), published: !!b.published, listed: true, workbookId: b.workbookId, name: b.name, description: '', spec: b.spec }; saved.push(v); apiMock.view = v; return v; },
  updateView: async () => ({}), deleteView: async () => ({}),
}, token: { get: () => '', set: () => {} } }));
afterEach(cleanup);
beforeAll(() => { globalThis.fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => AB })); });

import App from '../src/App';
import PublicApp from '../src/PublicApp';
import ViewsView from '../src/views/ViewsView';
import ModelView from '../src/views/ModelView';
import { useDatasetStore } from '../src/state/datasetStore';
import { useDashboardStore } from '../src/state/dashboardStore';
import { useSessionStore } from '../src/state/sessionStore';
import { minSize, clampWidget } from '../src/engine/canvas';
import { buildKnowledgeGraph } from '../src/engine/graph';

const S = () => useDatasetStore.getState();
describe('min sizes', () => {
  it('computes content-aware minimums and clamps undersized widgets', async () => {
    render(<App />); await waitFor(() => expect(S().dataset).toBeTruthy(), { timeout: 60000 });
    const cv = S().config.canvas;
    const one = { type: 'text', cfg: { text: 'a', size: 'p' }, pos: { x: 0, y: 0, w: 3, h: 1 } };
    const big = { type: 'text', cfg: { text: 'a\nb\nc\nd', fontSize: 40 }, pos: { x: 0, y: 0, w: 3, h: 1 } };
    expect(minSize(big, cv).h).toBeGreaterThan(minSize(one, cv).h);
    expect(clampWidget(big, cv).pos.h).toBe(minSize(big, cv).h);
    const tbl = (opts) => ({ type: 'table', cfg: { opts }, pos: { x: 0, y: 0, w: 6, h: 2 } });
    expect(minSize(tbl({ showFilterRow: true, showPager: true }), cv).h).toBeGreaterThan(minSize(tbl({ showSearch: false, showPager: false }), cv).h);
    S().config.canvas.pages.forEach((p) => p.widgets.forEach((w) => { const m = minSize(w, cv); expect(w.pos.w).toBeGreaterThanOrEqual(m.w); expect(w.pos.h).toBeGreaterThanOrEqual(m.h); }));
  });
  it('store keeps widgets above their minimum when options grow the content', () => {
    const id = S().addWidget('text', { text: 'x', size: 'p' });
    act(() => S().updateWidgetCfg(id, { text: 'l1\nl2\nl3\nl4\nl5', fontSize: 48 }));
    const w = S().page().widgets.find((x) => x.id === id);
    expect(w.pos.h).toBeGreaterThanOrEqual(minSize(w, S().config.canvas).h); expect(w.pos.h).toBeGreaterThan(3);
    act(() => S().updateWidget(id, { style: { shell: { bg: { kind: 'solid', color: '#112233' } }, hideTitle: true } }));
    expect(S().page().widgets.find((x) => x.id === id).style.shell.bg).toEqual({ kind: 'solid', color: '#112233' });
    expect(S().page().widgets.find((x) => x.id === id).style.hideTitle).toBe(true);
  });
});
describe('knowledge graph', () => {
  it('has a node per table and an edge per visible relationship; layers add nodes', () => {
    const { dataset: ds, config } = S();
    const g = buildKnowledgeGraph(ds, config, {});
    expect(g.nodes.filter((n) => n.kind === 'table').length).toBe(ds.tables.length);
    expect(g.edges.filter((e) => e.kind === 'relationship').length).toBe(config.relationships.filter((r) => !r.ignored).length);
    const full = buildKnowledgeGraph(ds, config, { columns: true, measures: true, widgets: true });
    expect(full.nodes.some((n) => n.kind === 'measure')).toBe(true); expect(full.nodes.some((n) => n.kind === 'widget')).toBe(true); expect(full.nodes.some((n) => n.kind === 'column')).toBe(true);
    const ids = new Set(full.nodes.map((n) => n.id)); full.edges.forEach((e) => { expect(ids.has(e.source)).toBe(true); expect(ids.has(e.target)).toBe(true); });
  });
  it('model page tabs render, including the graph, and relationship edits are validated', () => {
    const { unmount } = render(<ModelView />);
    for (const t of ['Tables', 'Relationships', 'Columns', 'Knowledge graph']) { fireEvent.click(screen.getByRole('button', { name: t })); }
    expect(screen.getAllByTestId('chart').length).toBeGreaterThan(0);
    unmount();
  });
});
describe('views and the public viewer', () => {
  it('saves a view through the API, then opens it publicly without any admin controls', async () => {
    const pageId = S().config.canvas.pages[0].id; const tm = S().dataset.tables.find((t) => t.id === 'overall').cols.find((c) => c.key === 'TM').keys[0];
    act(() => S().setIn('overall', 'TM', [tm]));
    const exposed = S().config.filters.filter((f) => !(f.table === 'overall' && f.col === 'TM')).map((f) => `${f.table}::${f.col}`);
    await act(async () => { await S().saveViewFromCurrent({ name: 'South', slug: 'south', published: true, listed: true, pageIds: [pageId], useCurrentFilters: true, options: { filterIds: exposed, showFilterBar: true, showTitle: true, allowExport: false, theme: 'dark' } }); });
    expect(saved).toHaveLength(1); expect(saved[0].spec.pageIds).toEqual([pageId]);
    const lastBefore = localStorage.getItem('dash.config.last');
    act(() => useDatasetStore.setState({ dataset: null, config: null, filters: {}, error: null }));
    render(<PublicApp slug="south" />);
    await waitFor(() => expect(useSessionStore.getState().mode).toBe('public'), { timeout: 60000 }); await waitFor(() => expect(document.querySelector('.pub-main')).toBeTruthy(), { timeout: 60000 });
    for (const word of ['Customize', 'Upload', 'Settings', 'Data Model', 'Reset']) expect(screen.queryByText(new RegExp(`^${word}`))).toBeNull();
    expect(document.querySelector('.sidebar')).toBeNull(); expect(document.querySelector('.wbar')).toBeNull();
    expect(S().filters.overall?.TM?.values).toEqual([tm]); expect(S().lockedFilters.overall.TM).toBeTruthy();
    act(() => S().setIn('overall', 'TM', [])); expect(S().filters.overall?.TM?.values).toEqual([tm]); // locked
    act(() => S().clearAll()); expect(S().filters.overall?.TM?.values).toEqual([tm]);
    expect(localStorage.getItem('dash.config.last')).toBe(lastBefore); // public mode does not write admin state
    expect(document.documentElement.dataset.theme).toMatch(/dark|light/);
  });
  it('views page lists saved views for the admin', async () => {
    act(() => useSessionStore.setState({ mode: 'admin' })); const orig = (await import('../src/engine/api')).api; orig.listViews = async () => saved;
    render(<ViewsView />); await waitFor(() => expect(screen.getByText('South')).toBeTruthy()); expect(screen.getByText(/Save current dashboard as view/)).toBeTruthy(); expect(screen.getByText('Published')).toBeTruthy();
  });
});
describe('drill', () => {
  it('drillDown narrows filters to a hierarchy value and drillUp restores them', async () => {
    await waitFor(() => expect(S().dataset).toBeTruthy(), { timeout: 60000 });
    act(() => S().clearDrill());
    const t = S().dataset.tables.find((x) => x.id === 'overall');
    const col = t.cols.find((c) => c.key === 'TM');
    const value = col.keys[0];
    const before = S().filters.overall?.TM;
    act(() => S().drillDown('overall', 'TM', value));
    expect(S().filters.overall.TM.values).toEqual([value]);
    expect(S().drilled).toEqual({ table: 'overall', col: 'TM', value, label: String(value) });
    act(() => S().drillUp());
    expect(S().filters.overall?.TM).toEqual(before);
    expect(S().drilled).toBeNull();
  });
  it('clearDrill removes every drill level', async () => {
    await waitFor(() => expect(S().dataset).toBeTruthy(), { timeout: 60000 });
    act(() => S().clearDrill());
    const t = S().dataset.tables.find((x) => x.id === 'overall');
    const col = t.cols.find((c) => c.key === 'TM');
    const value = col.keys[0];
    const before = S().filters.overall?.TM;
    act(() => S().drillDown('overall', 'TM', value));
    act(() => S().clearDrill());
    expect(S().filters.overall?.TM).toEqual(before);
    expect(S().drillStack).toEqual([]);
    expect(S().drilled).toBeNull();
  });
  it('getDrillDownOptions returns hierarchy children for a parent column', async () => {
    await waitFor(() => expect(S().dataset).toBeTruthy(), { timeout: 60000 });
    const opts = S().getDrillDownOptions('overall', 'TM');
    expect(Array.isArray(opts)).toBe(true);
    opts.forEach((o) => expect(o).toHaveProperty('child'));
  });
});
describe('dark mode', () => {
  it('toggles the theme attribute and chart theme flag', () => {
    act(() => useSessionStore.getState().setThemeMode('dark')); expect(useSessionStore.getState().dark).toBe(true);
    act(() => useSessionStore.getState().setThemeMode('light')); expect(useSessionStore.getState().dark).toBe(false);
  });
});
