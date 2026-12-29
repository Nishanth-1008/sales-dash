import React, { useEffect, useRef, useState } from 'react';
import { api } from '../engine/api';
import { useDatasetStore, useSelection, useMetrics } from '../state/datasetStore';
import { useDashboardStore } from '../state/dashboardStore';
import { useSessionStore } from '../state/sessionStore';
import { parseExpr, formulaIds, DEFAULT_THEME } from '../engine/calc';
import { tableById } from '../engine/query';
import { downloadCSV, downloadTemplate } from '../engine/exporters';
import { fmtNum, setFmt, FMT } from '../engine/util';

const PRESETS = { Forest: ['#174c33', '#c99a21', '#4f8a69', '#a84949', '#7aa38d', '#8d6e2f', '#2f6f8f', '#b57b9b', '#6b7f3a', '#555d57'], Ocean: ['#0b4f6c', '#f2a65a', '#20a4f3', '#c44536', '#6aa6b8', '#7d5ba6', '#2e8b57', '#d17a22', '#4a6fa5', '#555d57'], Slate: ['#334155', '#f59e0b', '#64748b', '#dc2626', '#0ea5e9', '#16a34a', '#a855f7', '#ea580c', '#475569', '#94a3b8'], Sunset: ['#7c2d12', '#f59e0b', '#be123c', '#0f766e', '#b45309', '#6d28d9', '#1d4ed8', '#4d7c0f', '#9a3412', '#57534e'] };
const Row = ({ label, children, hint }) => <label className="wf"><span>{label}</span>{children}{hint && <small className="hint">{hint}</small>}</label>;

function FormulaRow({ m, config, setConfig, live }) {
  let err = ''; try { parseExpr(m.formula); const known = new Set([...Object.keys(config.measures), ...Object.keys(config.params), ...config.metrics.map((x) => x.id)]); const bad = formulaIds(m.formula).filter((i) => !known.has(i) && !['max', 'min', 'abs', 'round', 'iff'].includes(i)); if (bad.length) err = `Unknown: ${bad.join(', ')}`; } catch (e) { err = e.message; }
  const upd = (patch) => setConfig({ metrics: config.metrics.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) });
  const valStr = live?.value == null ? (live?.error || 'N/A') : m.format === 'percent' ? `${fmtNum(live.value, 1)}%` : fmtNum(live.value);
  return (
    <tr><td><input value={m.label} onChange={(e) => upd({ label: e.target.value })} /></td><td><code>{m.id}</code></td>
      <td><input className={err ? 'bad' : ''} value={m.formula} onChange={(e) => upd({ formula: e.target.value })} />{err && <div className="err-inline">{err}</div>}</td>
      <td><b>{valStr}</b></td>
      <td><select value={m.format} onChange={(e) => upd({ format: e.target.value })}><option value="number">number</option><option value="percent">percent</option></select></td>
      <td title={m.note}><label className="check"><input type="checkbox" checked={m.confirmed !== false} onChange={(e) => upd({ confirmed: e.target.checked })} />confirmed</label></td>
      <td><button className="chip-x" onClick={() => setConfig({ metrics: config.metrics.filter((x) => x.id !== m.id) })}>×</button></td></tr>
  );
}
const Color = ({ label, value, onChange }) => <label className="color-in"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} />{label}</label>;

function General({ ds, config, setConfig, pt }) {
  const { resetConfig, importConfig } = useDatasetStore(); const notify = useSessionStore((s) => s.notify); const fileRef = useRef(null);
  const setPrimary = (id) => { const t = tableById(ds, id); setConfig({ primaryTable: id, measures: {}, filters: t.cols.filter((c) => c.role === 'dimension').slice(0, 6).map((c) => ({ table: id, col: c.key })) }); notify('Main table changed — re-map measures, or use "Re-detect everything".'); };
  const exportCfg = () => { const b = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `dashboard-config.json`; a.click(); };
  const today = () => { const d = new Date(); setConfig({ params: { daysInMonth: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), daysElapsed: d.getDate() } }); };
  return <>
    <div className="panel-head"><h2>General</h2><div className="inline-ms"><button className="btn-secondary sm" onClick={exportCfg}>Export config (JSON)</button><button className="btn-secondary sm" onClick={() => fileRef.current.click()}>Import config</button><button className="btn-secondary sm" onClick={() => { resetConfig(); notify('Re-detected all settings from the workbook.'); }}>Re-detect everything</button>
      <input ref={fileRef} type="file" hidden accept=".json" onChange={async (e) => { try { importConfig(JSON.parse(await e.target.files[0].text())); notify('Configuration imported.'); } catch (x) { notify(x.message); } e.target.value = ''; }} /></div></div>
    <div className="form-grid"><Row label="Dashboard title"><input value={config.title} onChange={(e) => setConfig({ title: e.target.value })} /></Row><Row label="Unit label (e.g. L, Cr)"><input value={config.unit || ''} onChange={(e) => setConfig({ unit: e.target.value })} /></Row>
      <Row label="Main fact table"><select value={config.primaryTable} onChange={(e) => setPrimary(e.target.value)}>{ds.tables.filter((t) => t.kind !== 'dimension').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Row>
      <Row label="Days in month"><input type="number" min="1" max="31" value={config.params.daysInMonth} onChange={(e) => setConfig({ params: { ...config.params, daysInMonth: +e.target.value } })} /></Row>
      <Row label="Days elapsed" hint="Suggested from the latest day with data."><input type="number" min="0" max="31" value={config.params.daysElapsed} onChange={(e) => setConfig({ params: { ...config.params, daysElapsed: +e.target.value } })} /></Row></div>
    <button className="btn-secondary sm" style={{ marginTop: 8 }} onClick={today}>Set days from today's date</button>
    <label className="check" style={{ marginLeft: 0, marginTop: 10 }}><input type="checkbox" checked={config.filterBar?.show !== false} onChange={(e) => setConfig({ filterBar: { ...config.filterBar, show: e.target.checked } })} /> Show the filter bar on the dashboard</label>
  </>;
}
function Appearance({ config, setConfig }) {
  const th = config.theme; const set = (p) => setConfig({ theme: { ...th, ...p } }); const cv = config.canvas;
  return <>
    <div className="panel-head"><h2>Appearance</h2><button className="btn-secondary sm" onClick={() => set({ ...DEFAULT_THEME })}>Reset appearance</button></div>
    <div className="form-grid"><Color label="Primary (header, bars)" value={th.primary} onChange={(v) => set({ primary: v, palette: [v, ...th.palette.slice(1)] })} /><Color label="Accent (target, highlights)" value={th.accent} onChange={(v) => set({ accent: v, palette: [th.palette[0], v, ...th.palette.slice(2)] })} /><Color label="Secondary" value={th.secondary} onChange={(v) => set({ secondary: v })} /><Color label="Page background" value={th.bg} onChange={(v) => set({ bg: v })} /></div>
    <h3 className="sub">Chart colour palette</h3>
    <div className="swatches">{Object.entries(PRESETS).map(([n, p]) => <div key={n} className={`swatch ${p.join() === th.palette.join() ? 'on' : ''}`} title={n} onClick={() => set({ palette: p, primary: p[0], accent: p[1] })}>{p.slice(0, 5).map((c) => <i key={c} style={{ background: c }} />)}</div>)}</div>
    <div className="form-grid">{th.palette.map((c, i) => <Color key={i} label={`Series ${i + 1}`} value={c} onChange={(v) => set({ palette: th.palette.map((x, j) => (j === i ? v : x)) })} />)}</div>
    <h3 className="sub">Layout</h3>
    <div className="form-grid"><Row label={`Corner radius: ${th.radius}px`}><input type="range" min="0" max="24" value={th.radius} onChange={(e) => set({ radius: +e.target.value })} /></Row><Row label={`Text size: ${th.fontScale}%`}><input type="range" min="80" max="125" step="5" value={th.fontScale} onChange={(e) => set({ fontScale: +e.target.value })} /></Row>
      <Row label="Density"><select value={th.density} onChange={(e) => set({ density: e.target.value })}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></Row>
      <Row label="Panel style"><select value={th.panelStyle || 'card'} onChange={(e) => set({ panelStyle: e.target.value })}><option value="card">Card (shadow)</option><option value="flat">Flat (border)</option></select></Row>
      <Row label={`Canvas row height: ${cv.rowHeight}px`} hint="Taller rows make every widget taller."><input type="range" min="20" max="60" step="2" value={cv.rowHeight} onChange={(e) => setConfig({ canvas: { ...cv, rowHeight: +e.target.value } })} /></Row>
      <Row label={`Gap between widgets: ${cv.margin}px`}><input type="range" min="0" max="30" value={cv.margin} onChange={(e) => setConfig({ canvas: { ...cv, margin: +e.target.value } })} /></Row></div>
    <p className="hint">Rearranging, resizing and adding widgets is done on the dashboard with the Customize button.</p>
  </>;
}
function Numbers({ config, setConfig }) {
  const f = config.format; const set = (p) => { setFmt({ ...f, ...p }); setConfig({ format: { ...f, ...p } }); };
  return <>
    <div className="panel-head"><h2>Number format</h2></div>
    <div className="form-grid">
      <Row label="Locale (separators)"><select value={f.locale} onChange={(e) => set({ locale: e.target.value })}>{[['en-IN', '1,23,456.78 (India)'], ['en-US', '123,456.78 (US)'], ['en-GB', '123,456.78 (UK)'], ['de-DE', '123.456,78 (Germany)'], ['fr-FR', '123 456,78 (France)']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
      <Row label="Large numbers"><select value={f.compact} onChange={(e) => set({ compact: e.target.value })}>{[['none', 'Full numbers'], ['k', 'Thousands (K)'], ['lakh', 'Lakhs (L)'], ['crore', 'Crores (Cr)'], ['million', 'Millions (M)'], ['billion', 'Billions (B)']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
      <Row label="Decimals"><select value={f.decimals} onChange={(e) => set({ decimals: e.target.value === 'auto' ? 'auto' : +e.target.value })}><option value="auto">Automatic</option>{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></Row>
      <Row label="Percent decimals"><select value={f.pct} onChange={(e) => set({ pct: +e.target.value })}>{[0, 1, 2].map((n) => <option key={n} value={n}>{n}</option>)}</select></Row></div>
    <p className="hint">Preview: {fmtNum(1234567.891)} · {fmtNum(42.5678)} · {fmtNum(0.0456)} · {(67.0345).toFixed(FMT.pct)}%</p>
  </>;
}
const CORE_MEASURES = [['target', 'Target'], ['actual', 'Actual / current MTD'], ['ly', 'Last-year MTD'], ['l3m', 'L3M']];
const CORE_IDS = new Set(CORE_MEASURES.map(([id]) => id));
const slugId = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, '_$1');

function Measures({ config, setConfig, pt }) {
  const numCols = pt.cols.filter((c) => c.type === 'number');
  const liveMetrics = useMetrics(useSelection());
  const [mCol, setMCol] = useState('');
  const [mId, setMId] = useState('');
  const [nLabel, setNLabel] = useState('');
  const [nid, setNid] = useState('');
  const [nFormula, setNFormula] = useState('');
  const [nFormat, setNFormat] = useState('number');
  const [nidTouched, setNidTouched] = useState(false);

  const setMeasure = (id, key) => {
    const next = { ...config.measures };
    if (!key) delete next[id];
    else next[id] = { table: pt.id, col: key, label: pt.cols.find((c) => c.key === key)?.label || id };
    setConfig({ measures: next });
  };

  const customMeasures = Object.entries(config.measures || {}).filter(([id]) => !CORE_IDS.has(id));
  const mIdValid = mId && !/^\d/.test(mId) && !(mId in (config.measures || {})) && !config.metrics.some((m) => m.id === mId) && !(mId in (config.params || {}));
  const nIdValid = nid && !/^\d/.test(nid) && !config.metrics.some((m) => m.id === nid) && !(nid in (config.measures || {})) && !(nid in (config.params || {}));

  const addMeasure = () => {
    if (!mCol || !mIdValid) return;
    setMeasure(mId, mCol);
    setMCol('');
    setMId('');
  };

  const addMetric = () => {
    if (!nIdValid) return;
    setConfig({
      metrics: [...config.metrics, { id: nid, label: nLabel.trim() || nid, formula: nFormula.trim() || 'actual', format: nFormat, confirmed: true }],
    });
    setNLabel('');
    setNid('');
    setNFormula('');
    setNFormat('number');
    setNidTouched(false);
  };

  const varList = [...Object.keys(config.measures || {}), 'daysInMonth', 'daysElapsed', ...config.metrics.map((m) => m.id)];
  const varVal = (v) => {
    if (v === 'daysInMonth') return config.params?.daysInMonth;
    if (v === 'daysElapsed') return config.params?.daysElapsed;
    const m = liveMetrics[v];
    if (!m || m.value == null) return null;
    const isPct = config.metrics.find((x) => x.id === v)?.format === 'percent';
    return isPct ? `${fmtNum(m.value, 1)}%` : fmtNum(m.value);
  };

  return <>
    <div className="panel-head"><h2>Measures (column mapping)</h2><span className="hint">Variables for formulas. Detected automatically from <b>{pt.name}</b>.</span></div>
    <div className="form-grid measure-grid">
      {CORE_MEASURES.map(([id, lab]) => (
        <Row key={id} label={<>{lab} <code>{id}</code></>}>
          <select value={config.measures[id]?.col || ''} onChange={(e) => setMeasure(id, e.target.value)}>
            <option value="">— not mapped —</option>
            {numCols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Row>
      ))}
      {customMeasures.map(([id, m]) => (
        <Row key={id} label={<span className="measure-custom-label"><span>{m.label || id} <code>{id}</code></span><button type="button" className="chip-x" title="Remove measure" onClick={() => setMeasure(id, '')}>×</button></span>}>
          <select value={m.col || ''} onChange={(e) => setMeasure(id, e.target.value)}>
            {numCols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Row>
      ))}
    </div>

    <div className="add-measure-bar">
      <select value={mCol} onChange={(e) => { const v = e.target.value; setMCol(v); const col = numCols.find((c) => c.key === v); if (col && !mId) setMId(slugId(col.label)); }}>
        <option value="">Add measure from column…</option>
        {numCols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select>
      <input placeholder="variable_id" value={mId} onChange={(e) => setMId(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))} />
      <button type="button" className="btn-secondary" disabled={!mCol || !mIdValid} onClick={addMeasure}>+ Add measure</button>
    </div>

    <h3 className="sub">Metric formulas</h3>
    <div className="var-chips" title="Click a variable to insert it into the new metric formula">
      <span className="hint">Variables:</span>
      {varList.map((v) => {
        const val = varVal(v);
        return (
          <button key={v} type="button" className="var-chip" onClick={() => setNFormula((f) => (f ? `${f} ${v}` : v))}>
            <code>{v}</code>{val != null && <small style={{ marginLeft: 4, opacity: 0.75 }}>= {val}</small>}
          </button>
        );
      })}
    </div>
    <p className="hint">Functions: <code>max</code>, <code>min</code>, <code>abs</code>, <code>round</code>, <code>iff</code>. A metric whose inputs are missing shows &ldquo;N/A&rdquo; with the reason.</p>

    <div className="table-wrap formula-table"><table><thead><tr><th>Label</th><th>Id</th><th>Formula</th><th>Live value</th><th>Format</th><th>Definition</th><th /></tr></thead><tbody>{config.metrics.map((m) => <FormulaRow key={m.id} m={m} config={config} setConfig={setConfig} live={liveMetrics[m.id]} />)}</tbody></table></div>

    <div className="metric-add-bar">
      <input placeholder="Metric label (e.g. Net Margin)" value={nLabel} onChange={(e) => { const v = e.target.value; setNLabel(v); if (!nidTouched) setNid(slugId(v)); }} />
      <input placeholder="metric_id" value={nid} onChange={(e) => { setNidTouched(true); setNid(e.target.value.replace(/[^A-Za-z0-9_]/g, '')); }} />
      <input className="metric-formula-in" placeholder="Formula (e.g. actual / target * 100)" value={nFormula} onChange={(e) => setNFormula(e.target.value)} />
      <select value={nFormat} onChange={(e) => setNFormat(e.target.value)}>
        <option value="number">number</option>
        <option value="percent">percent</option>
        <option value="currency">currency</option>
        <option value="integer">integer</option>
      </select>
      <button type="button" className="btn-primary sm" disabled={!nIdValid} onClick={addMetric}>+ Add metric</button>
    </div>
    <p className="hint">CR and RR are company-specific. They start with the definitions from the previous dashboard version (flagged &ldquo;unconfirmed&rdquo;) — edit them to match your business rule.</p>
  </>;
}
function Filters({ ds, config, setConfig }) {
  const fs = config.filters; const fb = config.filterBar || {};
  const move = (i, d) => { const a = [...fs]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setConfig({ filters: a }); };
  const setFb = (k, key, v) => setConfig({ filterBar: { ...fb, [k]: { ...(fb[k] || {}), [key]: v } } });
  const avail = ds.tables.flatMap((t) => t.cols.filter((c) => ['dimension', 'date', 'day'].includes(c.role)).map((c) => ({ table: t.id, col: c.key, range: c.role !== 'dimension', label: `${c.label} (${t.name})` }))).filter((a) => !fs.some((f) => f.table === a.table && f.col === a.col));
  return <>
    <div className="panel-head"><h2>Filters</h2><span className="hint">Order, rename and choose single or multi-select. Add any column as a filter.</span></div>
    {fs.map((f, i) => { const t = tableById(ds, f.table); const c = t?.cols.find((x) => x.key === f.col); const k = `${f.table}::${f.col}`; return (
      <div className="fl-row" key={k}><code>{c?.label} <small>({t?.name})</small></code><input placeholder="display name" value={fb.labels?.[k] || ''} onChange={(e) => setFb('labels', k, e.target.value)} />
        {!f.range && <label className="check"><input type="checkbox" checked={!!fb.single?.[k]} onChange={(e) => setFb('single', k, e.target.checked)} />single choice</label>}
        <button className="btn-secondary sm" onClick={() => move(i, -1)} disabled={!i}>↑</button><button className="btn-secondary sm" onClick={() => move(i, 1)} disabled={i === fs.length - 1}>↓</button>
        <button className="chip-x" onClick={() => setConfig({ filters: fs.filter((x) => x !== f) })}>×</button></div>); })}
    <div className="rel-form"><select id="addFilter" defaultValue=""><option value="">Add a filter…</option>{avail.map((a) => <option key={`${a.table}::${a.col}`} value={`${a.table}::${a.col}`}>{a.label}</option>)}</select>
      <button className="btn-secondary" onClick={() => { const v = document.getElementById('addFilter').value; if (!v) return; const a = avail.find((x) => `${x.table}::${x.col}` === v); setConfig({ filters: [...fs, { table: a.table, col: a.col, range: a.range }] }); }}>Add</button></div>
  </>;
}
const OPS = [
  { value: 'gte', label: '≥' }, { value: 'gt', label: '>' }, { value: 'lte', label: '≤' }, { value: 'lt', label: '<' },
  { value: 'eq', label: '=' }, { value: 'neq', label: '≠' }, { value: 'between', label: 'between' },
  { value: 'contains', label: 'contains' }, { value: 'empty', label: 'is empty' },
];
function Rules({ config, setConfig }) {
  const rules = config.rules || []; const ids = [...config.metrics.map((m) => ({ id: m.id, label: m.label }))];
  const upd = (i, p) => setConfig({ rules: rules.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  return <>
    <div className="panel-head"><h2>Conditional formatting</h2><span className="hint">Colour a metric's value when it meets a condition. No thresholds are assumed — you set them. Applies to KPI cards and matrix columns. The first matching rule wins.</span></div>
    {rules.map((r, i) => <div className="rules-row" key={i}><span>If</span><select value={r.metric} onChange={(e) => upd(i, { metric: e.target.value })}>{ids.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
      <select value={r.op} onChange={(e) => upd(i, { op: e.target.value })}>{OPS.map((o) => <option key={o.value}>{o.label}</option>)}</select>
      {r.op !== 'empty' && <><input type="number" value={r.value == null ? '' : r.value} onChange={(e) => upd(i, { value: e.target.value === '' ? null : +e.target.value })} />{r.op === 'between' && <><span>and</span><input type="number" value={r.value2 == null ? '' : r.value2} onChange={(e) => upd(i, { value2: e.target.value === '' ? null : +e.target.value })} /></>}</>}
      <input type="color" value={r.color || '#1a7f45'} onChange={(e) => upd(i, { color: e.target.value })} /><button className="chip-x" onClick={() => setConfig({ rules: rules.filter((_, j) => j !== i) })}>×</button></div>)}
    <button className="btn-secondary" disabled={!ids.length} onClick={() => setConfig({ rules: [...rules, { metric: ids[0].id, op: 'gte', value: 100, color: '#1a7f45' }] })}>+ Add rule</button>
    {!rules.length && <p className="hint">No rules yet. Example: Achievement % ≥ 100 → green; Growth % &lt; 0 → red.</p>}
  </>;
}
function Columns({ ds, config, setConfig }) {
  const lab = config.columnLabels || {};
  return <>
    <div className="panel-head"><h2>Columns</h2><span className="hint">Rename columns everywhere (tables, charts, filters) and override how each is treated (dimension = filterable category, measure = summable number).</span></div>
    {ds.tables.filter((t) => t.kind !== 'dimension').map((t) => <details key={t.id}><summary>{t.name} <small className="hint">({t.cols.length} columns)</small></summary><div className="table-wrap"><table><thead><tr><th>Source name</th><th>Display name</th><th>Role</th></tr></thead><tbody>{t.cols.map((c) => { const k = `${t.id}::${c.key}`; return <tr key={c.key}><td>{c.origLabel || c.label}</td>
      <td><input value={lab[k] ?? ''} placeholder={c.origLabel} onChange={(e) => { const o = { ...lab }; if (e.target.value.trim()) o[k] = e.target.value; else delete o[k]; setConfig({ columnLabels: o }); }} /></td>
      <td><select value={config.roleOverrides?.[k] || ''} onChange={(e) => { const o = { ...(config.roleOverrides || {}) }; if (e.target.value) o[k] = e.target.value; else delete o[k]; setConfig({ roleOverrides: o }); }}><option value="">auto ({c.detectedRole})</option>{['dimension', 'measure', 'id', 'date', 'day', 'ignore'].filter((r) => r !== c.detectedRole).map((r) => <option key={r}>{r}</option>)}</select></td></tr>; })}</tbody></table></div></details>)}
  </>;
}
function Data({ ds, config }) {
  const { setUploadOpen, useDefaultWorkbook } = useDatasetStore(); const setView = useDashboardStore((s) => s.setView); const notify = useSessionStore((s) => s.notify);
  return <>
    <div className="panel-head"><h2>Data & template</h2></div>
    <div className="info-grid"><div><small>Active workbook</small><b>{ds.fileName}</b></div><div><small>Tables</small><b>{ds.tables.filter((t) => t.kind === 'source').map((t) => `${t.name} (${t.rowCount.toLocaleString()})`).join(', ')}</b></div><div><small>Relationships</small><b>{config.relationships.filter((r) => r.enabled).length} enabled</b></div></div>
    <p className="hint">Your layout, theme, formulas and filters are kept when you upload a newer workbook with the same sheets and columns. Anything that no longer exists is dropped and reported.</p>
    <div className="inline-ms" style={{ gap: 8, marginTop: 8 }}><button className="btn-primary sm-btn" onClick={() => setUploadOpen(true)}>Upload a workbook</button><button className="btn-secondary sm-btn" onClick={() => downloadTemplate(ds, 'data-template.xlsx')}>Download blank data template</button><button className="btn-secondary sm-btn" onClick={() => setView('model')}>Open data model</button><button className="btn-secondary sm-btn" onClick={useDefaultWorkbook}>Use bundled workbook</button></div>
    <p className="hint">The blank template contains the sheet and column names of the current workbook, ready to fill.</p>
    <button className="btn-secondary sm" onClick={() => downloadCSV([['Item', 'Value'], ['Main table', config.primaryTable], ...Object.entries(config.measures).map(([k, m]) => [`Measure ${k}`, `${m.table}.${m.col}`]), ...config.metrics.map((m) => [`Metric ${m.id}`, m.formula]), ...config.relationships.map((r) => [`Relationship ${r.id}`, `${r.many.table}.${r.many.col} -> ${r.one.table}.${r.one.col} (${r.enabled ? 'on' : 'off'})`])], 'dashboard-configuration.csv')}>Download configuration summary (CSV)</button>
  </>;
}
function Security() {
  const notify = useSessionStore((s) => s.notify);
  const [info, setInfo] = useState(null);
  const [vData, setVData] = useState({ viewerAuthRequired: false, users: [], activity: [] });
  const [uname, setUname] = useState(''); const [upw, setUpw] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [actFilter, setActFilter] = useState('all');
  const [userFilter, setUserFilter] = useState('');
  const [sort, setSort] = useState({ key: 'created_at', dir: -1 });
  const load = async () => {
    api.session().then(setInfo).catch(() => {});
    api.getViewerSecurity().then(setVData).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  const signOut = async () => { setBusy(true); await api.logout(); location.reload(); };
  const signOutAll = async () => {
    setBusy(true);
    try { await api.logoutAll(); notify('All sessions revoked.'); location.reload(); }
    catch (e) { notify(e.message); setBusy(false); }
  };
  const toggleReq = async (checked) => {
    try { await api.setViewerAuthRequired(checked); setVData((d) => ({ ...d, viewerAuthRequired: checked })); notify(checked ? 'Public views now require viewer login.' : 'Public views are open without login.'); }
    catch (e) { notify(e.message); }
  };
  const addUser = async (e) => {
    e.preventDefault();
    try { await api.createViewerUser(uname, upw); setUname(''); setUpw(''); notify('Viewer user added.'); load(); }
    catch (err) { notify(err.message); }
  };
  const fmtTs = (ts) => ts ? new Date(Number(ts)).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';
  const fmtDur = (ms) => {
    const s = Math.floor(Number(ms || 0) / 1000);
    if (s <= 0) return '—';
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
    return `${sec}s`;
  };
  const toggleSort = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }));
  const arrow = (key) => sort.key === key ? (sort.dir < 0 ? ' ▼' : ' ▲') : '';
  const filteredActivity = vData.activity
    .filter((a) => {
      if (actFilter !== 'all' && a.action !== actFilter) return false;
      if (userFilter && a.username !== userFilter) return false;
      if (q.trim()) {
        const ql = q.trim().toLowerCase();
        const label = a.action === 'login' ? 'signed in' : 'opened view';
        if (!`${a.username} ${label} ${a.view_slug || ''}`.toLowerCase().includes(ql)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const k = sort.key;
      if (k === 'created_at' || k === 'duration_ms') return (Number(a[k] || 0) - Number(b[k] || 0)) * sort.dir;
      return String(a[k] || '').localeCompare(String(b[k] || '')) * sort.dir;
    });
  return <>
    <div className="panel-head"><h2>Security</h2><span className="hint">Admin authentication, public view access, and viewer activity logs.</span></div>
    <div className="info-grid">
      <div><small>Admin Password</small><b>{!info ? 'Checking…' : info.authRequired ? 'Configured' : 'Not set (open access)'}</b></div>
      <div><small>Two-Factor Auth (TOTP)</small><b>{!info ? 'Checking…' : info.mfaEnabled ? 'Enabled' : 'Not configured'}</b></div>
      <div><small>Session Storage</small><b>HttpOnly Cookie · SameSite=Strict</b></div>
    </div>
    <div className="inline-ms" style={{ gap: 8, marginTop: 12 }}>
      {info?.authRequired && <button className="btn-secondary sm-btn" disabled={busy} onClick={signOut}>Sign out</button>}
      {info?.authRequired && <button className="btn-primary sm-btn" disabled={busy} onClick={signOutAll}>Sign out all devices</button>}
      <button className="btn-secondary sm-btn" disabled={busy} onClick={async () => { try { const r = await api.testPush(); notify(r.error ? `Push: ${r.error}` : r.sent === 0 && r.errors?.length ? `Push failed: ${r.errors[0]}` : `Test notification sent (${r.sent}/${r.total} devices).`); } catch (e) { notify(e.message || 'Failed to send test notification'); } }}>Send Test Notification</button>
    </div>

    <hr style={{ margin: '18px 0', border: 0, borderTop: '1px solid var(--border)' }} />
    <div className="panel-head"><h3>Public View Login</h3><span className="hint">Username &amp; password only (no 2FA) for shared view links.</span></div>
    <label className="check" style={{ marginLeft: 0, marginBottom: 12 }}>
      <input type="checkbox" checked={vData.viewerAuthRequired} onChange={(e) => toggleReq(e.target.checked)} /> Require login for public views
    </label>

    <form onSubmit={addUser} className="rel-form" style={{ marginBottom: 14 }}>
      <input placeholder="Username" value={uname} onChange={(e) => setUname(e.target.value)} />
      <input type="password" placeholder="Password (min 4 chars)" value={upw} onChange={(e) => setUpw(e.target.value)} />
      <button className="btn-primary sm-btn" disabled={!uname.trim() || upw.length < 4}>Add viewer</button>
    </form>

    <div className="table-wrap" style={{ maxHeight: 260 }}>
      <table>
        <thead><tr><th>Username</th><th>Status</th><th>Last opened</th><th>Last view</th><th>Total time</th><th>Actions</th></tr></thead>
        <tbody>
          {vData.users.map((u) => (
            <tr key={u.id}>
              <td><b>{u.username}</b></td>
              <td><span className={`status ${u.active ? '' : 'red'}`}>{u.active ? 'Active' : 'Disabled'}</span></td>
              <td>{fmtTs(u.last_seen_at || u.last_login_at)}</td>
              <td>{u.last_view_slug || '—'}</td>
              <td>{fmtDur(u.total_time_ms)}</td>
              <td className="inline-ms" style={{ gap: 6 }}>
                <button className="btn-secondary sm" onClick={async () => { await api.updateViewerUser(u.id, { active: !u.active }); load(); }}>{u.active ? 'Disable' : 'Enable'}</button>
                <button className="btn-secondary sm" onClick={async () => { const p = prompt(`New password for ${u.username} (min 4 chars):`); if (p && p.length >= 4) { await api.updateViewerUser(u.id, { password: p }); notify('Password updated.'); } }}>Reset pw</button>
                <button className="chip-x" title="Delete user" onClick={async () => { if (confirm(`Delete viewer "${u.username}"?`)) { await api.deleteViewerUser(u.id); load(); } }}>×</button>
              </td>
            </tr>
          ))}
          {!vData.users.length && <tr><td colSpan={6} className="no-data">No viewer users added yet.</td></tr>}
        </tbody>
      </table>
    </div>

    <div className="panel-head" style={{ marginTop: 18 }}>
      <h3>Recent Viewer Activity <small className="hint">({filteredActivity.length})</small></h3>
      <div className="inline-ms" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input placeholder="Search user, view…" value={q} onChange={(e) => setQ(e.target.value)} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }} />
        <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }}>
          <option value="">All users</option>
          {[...new Set(vData.activity.map((a) => a.username))].sort().map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select value={actFilter} onChange={(e) => setActFilter(e.target.value)} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }}>
          <option value="all">All actions</option>
          <option value="view.open">Opened view</option>
          <option value="login">Signed in</option>
        </select>
        <button className="btn-secondary sm" onClick={load}>Refresh</button>
      </div>
    </div>
    <div className="table-wrap" style={{ maxHeight: 280 }}>
      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort('username')}>User{arrow('username')}</th>
            <th className="sortable" onClick={() => toggleSort('action')}>Activity{arrow('action')}</th>
            <th className="sortable" onClick={() => toggleSort('view_slug')}>View{arrow('view_slug')}</th>
            <th className="sortable" onClick={() => toggleSort('duration_ms')}>Time spent{arrow('duration_ms')}</th>
            <th className="sortable" onClick={() => toggleSort('created_at')}>Date &amp; Time{arrow('created_at')}</th>
          </tr>
        </thead>
        <tbody>
          {filteredActivity.map((a) => (
            <tr key={a.id}>
              <td><b>{a.username}</b></td>
              <td>{a.action === 'login' ? 'Signed in' : 'Opened view'}</td>
              <td>{a.view_slug || '—'}</td>
              <td>{fmtDur(a.duration_ms)}</td>
              <td>{fmtTs(a.created_at)}</td>
            </tr>
          ))}
          {!filteredActivity.length && <tr><td colSpan={5} className="no-data">No matching viewer activity.</td></tr>}
        </tbody>
      </table>
    </div>
  </>;
}
const TABS = [['general', 'General', General], ['appearance', 'Appearance', Appearance], ['numbers', 'Numbers', Numbers], ['measures', 'Measures & metrics', Measures], ['filters', 'Filters', Filters], ['rules', 'Conditional formatting', Rules], ['columns', 'Columns', Columns], ['data', 'Data & template', Data], ['security', 'Security', Security]];
export default function SettingsView() {
  const { dataset: ds, config, setConfig } = useDatasetStore(); const [tab, setTab] = useState('general');
  const pt = tableById(ds, config.primaryTable); const Active = TABS.find((t) => t[0] === tab)[2];
  return (
    <div className="view-stack"><div className="page-tabs">{TABS.map(([id, name]) => <button key={id} className={`ptab ${id === tab ? 'on' : ''}`} onClick={() => setTab(id)}>{name}</button>)}</div>
      <div className="panel" style={{ borderTopLeftRadius: 0 }}><Active ds={ds} config={config} setConfig={setConfig} pt={pt} /></div></div>
  );
}
