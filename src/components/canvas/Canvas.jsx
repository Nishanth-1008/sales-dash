import React, { useState } from 'react';
import ReactGridLayout, { useContainerWidth, verticalCompactor } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { Settings2, Copy, Trash2, GripVertical, Plus, Lock, Unlock, LayoutGrid, Pencil, X, Check } from 'lucide-react';
import { useDatasetStore } from '../../state/datasetStore';
import { WIDGET_TYPES, minSize, applyBreakpointOverrides, BREAKPOINTS } from '../../engine/canvas';
import { compileStyle, migrateStyleToV2 } from '../../engine/style';
import KpiWidget from '../panels/KpiWidget';
import Matrix from '../panels/Matrix';
import TargetComparison from '../panels/TargetComparison';
import DimChart from '../panels/DimChart';
import TrendPanel from '../panels/TrendPanel';
import DailyPanel from '../panels/DailyPanel';
import PeriodChart from '../panels/PeriodChart';
import ChartWidget from '../panels/ChartWidget';
import TableWidget from '../panels/TableWidget';
import TextWidget from '../panels/TextWidget';
import WidgetSettings from './WidgetSettings';
import { Dialog, useDialog } from '../../ui/Dialog';

const RENDER = { kpi: KpiWidget, matrix: Matrix, target: TargetComparison, dim: DimChart, chart: ChartWidget, trend: TrendPanel, daily: DailyPanel, period: PeriodChart, table: TableWidget, text: TextWidget };

class Boundary extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(p) { if (p.k !== this.props.k && this.state.err) this.setState({ err: null }); }
  render() { return this.state.err ? <div className="panel w-err"><b>Widget error</b><small>{String(this.state.err.message)}</small><small>Open its settings (gear) to fix the mapping.</small></div> : this.props.children; }
}

export function defaultWidgetCfg(type, ds, config) {
  const pt = ds.tables.find((t) => t.id === config.primaryTable);
  const dim = pt.cols.find((c) => c.role === 'dimension')?.key; const num = pt.cols.find((c) => c.role === 'measure' && !c.ratio)?.key;
  switch (type) {
    case 'kpi': return config.metrics[0] ? { kind: 'metric', id: config.metrics[0].id } : { kind: 'column', table: pt.id, col: num, agg: 'sum' };
    case 'matrix': return { table: pt.id, dims: dim ? [dim] : [] };
    case 'dim': return { table: pt.id, dim, type: 'bar' };
    case 'chart': return { table: pt.id, x: dim, measures: [num ? { col: num, agg: 'sum' } : { col: '*', agg: 'count' }], type: 'bar', sort: 'desc', topN: 15 };
    case 'table': return { table: pt.id, pageSize: 10, cols: [], opts: {} };
    case 'text': return { text: 'Notes', size: 'h2' };
    default: return {};
  }
}

function PageTabs({ confirm, prompt }) {
  const { config, editMode, setActivePage, addPage, renamePage, deletePage } = useDatasetStore();
  const { pages, activePage } = config.canvas;
  if (pages.length < 2 && !editMode) return null;
  return (
    <div className="page-tabs">{pages.map((p) => (
      <div key={p.id} className={`ptab ${p.id === activePage ? 'on' : ''}`} onClick={() => setActivePage(p.id)}>
        <span onDoubleClick={async () => { if (!editMode) return; const n = await prompt('Rename page', p.name); if (n != null && n !== '') renamePage(p.id, n); }}>{p.name}</span>
        {editMode && p.id === activePage && <><Pencil size={12} onClick={async () => { const n = await prompt('Rename page', p.name); if (n != null && n !== '') renamePage(p.id, n); }} />{pages.length > 1 && <X size={13} onClick={async (e) => { e.stopPropagation(); if (await confirm(`Delete page "${p.name}" and its widgets?`)) deletePage(p.id); }} />}</>}
      </div>))}
      {editMode && <button className="ptab add" onClick={() => addPage()}><Plus size={13} /> Page</button>}
    </div>
  );
}

function AddMenu() {
  const [open, setOpen] = useState(false); const { dataset: ds, config, addWidget } = useDatasetStore();
  return (
    <div className="ms"><button className="btn-primary sm-btn" onClick={() => setOpen(!open)}><Plus size={14} /> Add widget</button>
      {open && <div className="ms-pop wide add-pop">{Object.entries(WIDGET_TYPES).map(([type, t]) => <button key={type} className="search-hit" onClick={() => { addWidget(type, defaultWidgetCfg(type, ds, config)); setOpen(false); }}><b>{t.name}</b><small>{t.desc}</small></button>)}</div>}
    </div>
  );
}

export default function Canvas({ readOnly = false }) {
  const { config, editMode: storeEdit, setEditMode, selectedWidget, selectWidget, setLayout, duplicateWidget, removeWidget, resetCanvas, patchCanvas, rev } = useDatasetStore();
  const editMode = storeEdit && !readOnly; const { width, containerRef, mounted } = useContainerWidth();
  React.useEffect(() => {
    const root = containerRef.current;
    if (!mounted || !root || typeof IntersectionObserver === 'undefined') return;
    const cells = [...root.querySelectorAll('.wcell')];
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in-view');
          e.target.classList.remove('reveal-wait');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.02, rootMargin: '40px 0px 40px 0px' });
    cells.forEach((el) => {
      if (el.getBoundingClientRect().top > window.innerHeight * 0.92) {
        el.classList.add('reveal-wait');
        io.observe(el);
      } else {
        el.classList.add('in-view');
      }
    });
    return () => io.disconnect();
  }, [mounted, rev, config.canvas.activePage]);
  const cv = config.canvas;
  const dia = useDialog();
  // Breakpoint derivation for read-only viewers (spec 4.7): phone 8-cols, tablet 24-cols,
  // desktop 48-cols. Derived positions (not a stacked copy) come from derivePhone/deriveTablet
  // via applyBreakpointOverrides, which also applies any explicit per-breakpoint overrides.
  const bp = width < 720 ? 'phone' : width < 1100 ? 'tablet' : 'desktop';
  const narrow = mounted && bp !== 'desktop';

  let work = cv;
  if (mounted && bp !== 'desktop') work = applyBreakpointOverrides(cv, bp);
  const page = work.pages.find((p) => p.id === cv.activePage) || work.pages[0];
  const cols = narrow ? BREAKPOINTS[bp] : cv.cols;
  const layout = page.widgets.map((w) => {
    const m = minSize(w, { cols, margin: cv.margin, rowHeight: cv.rowHeight });
    return { i: w.id, x: w.pos.x, y: w.pos.y, w: w.pos.w, h: w.pos.h, minW: m.w, minH: m.h };
  });
  const canMove = editMode && !cv.locked && !readOnly;
  return (
    <div className={`canvas-wrap ${editMode ? 'editing' : ''}`}>
      {dia.open && <Dialog open={dia.open} onClose={dia.close} kind={dia.kind} title={dia.title} message={dia.message} initialValue={dia.initialValue} />}
      <div className="canvas-bar">
        <PageTabs confirm={dia.confirm} prompt={dia.prompt} />
        <div className="canvas-actions">
          {!readOnly && editMode && <><AddMenu />
            <button className="btn-secondary sm" onClick={() => patchCanvas((c) => ({ ...c, locked: !c.locked }))} title="Lock positions while still editing widget options">{cv.locked ? <Lock size={13} /> : <Unlock size={13} />} {cv.locked ? 'Locked' : 'Unlocked'}</button>
            <button className="btn-secondary sm" onClick={async () => { if (await dia.confirm('Reset to the auto-generated layout? Your widgets and pages will be replaced.')) resetCanvas(); }}><LayoutGrid size={13} /> Reset layout</button></>}
          {!readOnly && <button className={`btn-${editMode ? 'primary' : 'secondary'} sm-btn`} onClick={() => setEditMode(!editMode)} data-testid="customize">{editMode ? <><Check size={14} /> Done</> : <><Settings2 size={14} /> Customize</>}</button>}
        </div>
      </div>
      {editMode && <div className="edit-hint">Drag a widget by its header and resize from the bottom-right corner. Click a widget to edit it on the right; text blocks can be typed into directly. Charts do not filter while editing. Widgets cannot shrink below the size that fits their content.</div>}
      <div ref={containerRef} className="canvas-grid">
        {mounted && (
          <ReactGridLayout width={width} layout={layout} gridConfig={{ cols, rowHeight: cv.rowHeight, margin: [cv.margin, cv.margin], containerPadding: [0, 0] }} dragConfig={{ enabled: canMove, handle: '.widget-drag' }} resizeConfig={{ enabled: canMove }} compactor={verticalCompactor} onLayoutChange={readOnly ? undefined : setLayout}>
            {page.widgets.map((w) => {
              const R = RENDER[w.type]; if (!R) return <div key={w.id} />;
              return (
                <div key={w.id} className={`wcell ${selectedWidget === w.id && editMode ? 'selected' : ''}`} onClick={() => editMode && selectWidget(w.id)}>
                  {editMode && <div className="wbar"><span className={`widget-drag ${canMove ? '' : 'nodrag'}`}><GripVertical size={14} />{w.title || WIDGET_TYPES[w.type].name}</span>
                    <button title="Settings" onClick={(e) => { e.stopPropagation(); selectWidget(w.id); }}><Settings2 size={14} /></button><button title="Duplicate" onClick={(e) => { e.stopPropagation(); duplicateWidget(w.id); }}><Copy size={14} /></button><button title="Delete" onClick={(e) => { e.stopPropagation(); removeWidget(w.id); }}><Trash2 size={14} /></button></div>}
                  <div className={`wbody ${w.style?.hideTitle ? 'no-title' : ''} ${w.type === 'text' && selectedWidget === w.id ? 'live' : ''}`} style={compileStyle(migrateStyleToV2(w.style))} data-part="shell"><Boundary k={`${rev}-${w.id}`}><R w={w} /></Boundary></div>
                </div>);
            })}
          </ReactGridLayout>)}
        {!page.widgets.length && <div className="panel empty-canvas">{readOnly ? 'This page has no content yet.' : editMode ? 'This page is empty. Use “Add widget” to place KPIs, charts, matrices or tables.' : 'This page has no widgets. Click Customize to add some.'}</div>}
      </div>
      {editMode && !readOnly && <WidgetSettings />}
    </div>
  );
}
