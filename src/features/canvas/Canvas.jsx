import React, { useState } from 'react';
import ReactGridLayout, { useContainerWidth, verticalCompactor } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { Settings2, Copy, Trash2, GripVertical, Plus, Lock, Unlock, LayoutGrid, Pencil, X, Check } from 'lucide-react';
import { useDashboardStore } from '../../store/dashboardStore';
import { WIDGET_TYPES, minSize, widgetStyleVars } from '../../engine/canvas';
import KpiWidget from '../widgets/KpiWidget';
import Matrix from '../widgets/Matrix';
import TargetComparison from '../widgets/TargetComparison';
import DimChart from '../widgets/DimChart';
import TrendPanel from '../widgets/TrendPanel';
import DailyPanel from '../widgets/DailyPanel';
import PeriodChart from '../widgets/PeriodChart';
import ChartWidget from '../widgets/ChartWidget';
import TableWidget from '../widgets/TableWidget';
import TextWidget from '../widgets/TextWidget';
import WidgetSettings from './WidgetSettings';
import Dialog from '../../ui/Dialog';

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

function PageTabs() {
  const { config, editMode, setActivePage, addPage, renamePage, deletePage } = useDashboardStore();
  const [pageDialog, setPageDialog] = useState(null);
  const { pages, activePage } = config.canvas;
  if (pages.length < 2 && !editMode) return null;
  return (
    <>
      <div className="page-tabs">{pages.map((p) => (
        <div key={p.id} className={`ptab ${p.id === activePage ? 'on' : ''}`} onClick={() => setActivePage(p.id)}>
          <span onDoubleClick={() => { if (!editMode) return; setPageDialog({ type: 'prompt', title: 'Rename page', message: 'Enter new name:', placeholder: p.name, pageId: p.id, onConfirm: (n) => { if (n) renamePage(p.id, n); setPageDialog(null); }, onCancel: () => setPageDialog(null) }); }}>{p.name}</span>
          {editMode && p.id === activePage && <><Pencil size={12} onClick={() => setPageDialog({ type: 'prompt', title: 'Rename page', message: 'Enter new name:', placeholder: p.name, pageId: p.id, onConfirm: (n) => { if (n) renamePage(p.id, n); setPageDialog(null); }, onCancel: () => setPageDialog(null) })} />{pages.length > 1 && <X size={13} onClick={(e) => { e.stopPropagation(); setPageDialog({ type: 'confirm', title: 'Delete page', message: `Delete page "${p.name}" and its widgets?`, pageId: p.id, onConfirm: () => { deletePage(p.id); setPageDialog(null); }, onCancel: () => setPageDialog(null) }); }} />}</>}
        </div>))}
        {editMode && <button className="ptab add" onClick={() => addPage()}><Plus size={13} /> Page</button>}
      </div>
      {pageDialog && <Dialog open type={pageDialog.type} title={pageDialog.title} message={pageDialog.message} placeholder={pageDialog.placeholder} onConfirm={pageDialog.onConfirm} onCancel={pageDialog.onCancel} onClose={() => setPageDialog(null)} />}
    </>
  );
}

function AddMenu() {
  const [open, setOpen] = useState(false); const { dataset: ds, config, addWidget } = useDashboardStore();
  return (
    <div className="ms"><button className="btn-primary sm-btn" onClick={() => setOpen(!open)}><Plus size={14} /> Add widget</button>
      {open && <div className="ms-pop wide add-pop">{Object.entries(WIDGET_TYPES).map(([type, t]) => <button key={type} className="search-hit" onClick={() => { addWidget(type, defaultWidgetCfg(type, ds, config)); setOpen(false); }}><b>{t.name}</b><small>{t.desc}</small></button>)}</div>}
    </div>
  );
}

export default function Canvas({ readOnly = false }) {
  const { config, editMode: storeEdit, setEditMode, selectedWidget, selectWidget, setLayout, duplicateWidget, removeWidget, resetCanvas, patchCanvas, rev } = useDashboardStore();
  const editMode = storeEdit && !readOnly; const { width, containerRef, mounted } = useContainerWidth();
  const cv = config.canvas; const page = cv.pages.find((p) => p.id === cv.activePage) || cv.pages[0];
  const narrow = readOnly && mounted && width < 720; // phones: one widget per row, in reading order
  const [resetDialog, setResetDialog] = useState(null);
  const ordered = narrow ? [...page.widgets].sort((p, q) => p.pos.y - q.pos.y || p.pos.x - q.pos.x) : page.widgets;
  const layout = ordered.map((w, n) => (narrow ? { i: w.id, x: 0, y: n * 100, w: 4, h: w.pos.h, minW: 4, minH: 1 } : { i: w.id, x: w.pos.x, y: w.pos.y, w: w.pos.w, h: w.pos.h, ...(() => { const m = minSize(w, cv); return { minW: m.w, minH: m.h }; })() }));
  const canMove = editMode && !cv.locked && !readOnly;
  return (
    <div className={`canvas-wrap ${editMode ? 'editing' : ''}`}>
      <div className="canvas-bar">
        <PageTabs />
        <div className="canvas-actions">
          {!readOnly && editMode && <><AddMenu />
            <button className="btn-secondary sm" onClick={() => patchCanvas((c) => ({ ...c, locked: !c.locked }))} title="Lock positions while still editing widget options">{cv.locked ? <Lock size={13} /> : <Unlock size={13} />} {cv.locked ? 'Locked' : 'Unlocked'}</button>
            <button className="btn-secondary sm" onClick={() => setResetDialog({ type: 'confirm', title: 'Reset layout', message: 'Reset to the auto-generated layout? Your widgets and pages will be replaced.', onConfirm: () => { resetCanvas(); setResetDialog(null); }, onCancel: () => setResetDialog(null) })}><LayoutGrid size={13} /> Reset layout</button></>}
          {!readOnly && <button className={`btn-${editMode ? 'primary' : 'secondary'} sm-btn`} onClick={() => setEditMode(!editMode)} data-testid="customize">{editMode ? <><Check size={14} /> Done</> : <><Settings2 size={14} /> Customize</>}</button>}
        </div>
      </div>
      {editMode && <div className="edit-hint">Drag a widget by its header and resize from the bottom-right corner. Click a widget to edit it on the right; text blocks can be typed into directly. Charts do not filter while editing. Widgets cannot shrink below the size that fits their content.</div>}
      <div ref={containerRef} className="canvas-grid">
        {mounted && (
          <ReactGridLayout width={width} layout={layout} gridConfig={{ cols: narrow ? 4 : cv.cols, rowHeight: cv.rowHeight, margin: [cv.margin, cv.margin], containerPadding: [0, 0] }} dragConfig={{ enabled: canMove, handle: '.widget-drag' }} resizeConfig={{ enabled: canMove }} compactor={verticalCompactor} onLayoutChange={readOnly ? undefined : setLayout}>
            {page.widgets.map((w) => {
              const R = RENDER[w.type]; if (!R) return <div key={w.id} />;
              return (
                <div key={w.id} className={`wcell ${selectedWidget === w.id && editMode ? 'selected' : ''}`} onClick={() => editMode && selectWidget(w.id)}>
                  {editMode && <div className="wbar"><span className={`widget-drag ${canMove ? '' : 'nodrag'}`}><GripVertical size={14} />{w.title || WIDGET_TYPES[w.type].name}</span>
                    <button title="Settings" onClick={(e) => { e.stopPropagation(); selectWidget(w.id); }}><Settings2 size={14} /></button><button title="Duplicate" onClick={(e) => { e.stopPropagation(); duplicateWidget(w.id); }}><Copy size={14} /></button><button title="Delete" onClick={(e) => { e.stopPropagation(); removeWidget(w.id); }}><Trash2 size={14} /></button></div>}
                  <div className={`wbody ${w.style?.hideTitle ? 'no-title' : ''} ${w.type === 'text' && selectedWidget === w.id ? 'live' : ''}`} style={widgetStyleVars(w.style)}><Boundary k={`${rev}-${w.id}`}><R w={w} /></Boundary></div>
                </div>);
            })}
          </ReactGridLayout>)}
        {!page.widgets.length && <div className="panel empty-canvas">{readOnly ? 'This page has no content yet.' : editMode ? 'This page is empty. Use “Add widget” to place KPIs, charts, matrices or tables.' : 'This page has no widgets. Click Customize to add some.'}</div>}
      </div>
      {editMode && !readOnly && <WidgetSettings />}
      {resetDialog && <Dialog open type={resetDialog.type} title={resetDialog.title} message={resetDialog.message} onConfirm={resetDialog.onConfirm} onCancel={resetDialog.onCancel} onClose={() => setResetDialog(null)} />}
    </div>
  );
}
