import React, { useMemo, useState } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import Panel from '../common/Panel';
import MultiSelect from '../common/MultiSelect';
import { useDatasetStore, useSelection, useMetrics } from '../../state/datasetStore';
import { groupSum, rowIdx, tableById } from '../../engine/query';
import { evalMetricSet } from '../../engine/calc';
import { measureCols, fmtMetric, fmtVal, ruleStyle, useWCfg } from './shared';

export function defaultMatrixCols(config) {
  return [...['target', 'ly', 'actual'].filter((i) => config.measures?.[i]), ...['ach', 'growth'].filter((m) => config.metrics.some((x) => x.id === m))];
}
export default function Matrix({ w }) {
  const ds = useDatasetStore((s) => s.dataset), config = useDatasetStore((s) => s.config), filters = useDatasetStore((s) => s.filters);
  const toggle = useDatasetStore((s) => s.toggleValue);
  const t = tableById(ds, config.primaryTable);
  const [dims, setDims] = useWCfg(w, 'dims', []);
  const [colsCfg] = useWCfg(w, 'cols', null);
  const [freezeFirstCol] = useWCfg(w, 'freezeFirstCol', false);
  const [mobileCards] = useWCfg(w, 'mobileCards', false);
  const [d1, d2] = dims.filter((d) => t.cols.some((c) => c.key === d));
  const sel = useSelection(dims.map((d) => ({ table: t.id, col: d })));
  const totals = useMetrics(useSelection());
  const baseMc = measureCols(config, t);
  const mc = { ...baseMc };
  (colsCfg || []).forEach((c) => {
    if (typeof c === 'string' && c.startsWith('col:')) {
      const key = c.slice(4);
      if (t.cols.some((col) => col.key === key)) mc[c] = key;
    }
  });
  const ids = Object.keys(mc);
  const [sort, setSort] = useState({ key: 'actual', dir: -1 }); const [open, setOpen] = useState({});
  const showCols = (colsCfg || defaultMatrixCols(config)).filter((c) => ids.includes(c) || config.metrics.some((m) => m.id === c));
  const isMetric = (id) => config.metrics.some((m) => m.id === id);
  const evalRow = (vals) => evalMetricSet(config, Object.fromEntries(ids.map((id, j) => [id, vals[j]])));
  const rows = useMemo(() => {
    if (!ids.length || !d1) return [];
    const idx = rowIdx(sel, t, config.dedupe?.[t.id]); const mk = ids.map((i) => mc[i]);
    const top = groupSum(t, idx, [d1], mk).map((g) => ({ key: g.parts[0], vals: g.vals, m: evalRow(g.vals) }));
    const child = d2 ? new Map() : null;
    if (d2) groupSum(t, idx, [d1, d2], mk).forEach((g) => { const a = child.get(g.parts[0]) || child.set(g.parts[0], []).get(g.parts[0]); a.push({ key: g.parts[1], vals: g.vals, m: evalRow(g.vals) }); });
    const val = (r) => (isMetric(sort.key) ? r.m[sort.key]?.value : r.vals[ids.indexOf(sort.key)]) ?? -1e308;
    const cmp = (a, b) => (sort.key === 'name' ? String(a.key).localeCompare(String(b.key), undefined, { numeric: true }) * sort.dir * -1 : (val(b) - val(a)) * (-sort.dir));
    top.sort(cmp); child && child.forEach((a) => a.sort(cmp));
    return top.map((r) => ({ ...r, children: child?.get(r.key) || [] }));
  }, [sel, t, ids.join(), sort, d1, d2, config]); // eslint-disable-line
  const maxActual = Math.max(1, ...rows.map((r) => r.vals[ids.indexOf('actual')] || 0));
  const label = (id) => config.measures?.[id]?.label || config.metrics.find((m) => m.id === id)?.label || (id.startsWith('col:') ? t.cols.find((c) => c.key === id.slice(4))?.label : null) || id;
  const dimOpts = t.cols.filter((c) => c.role === 'dimension').map((c) => ({ value: c.key, label: c.label }));
  const cur1 = filters[t.id]?.[d1]?.values || [], cur2 = d2 ? filters[t.id]?.[d2]?.values || [] : [];
  const th = (key) => <th key={key} onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }))} className="sortable">{label(key)}{sort.key === key ? (sort.dir < 0 ? ' ▼' : ' ▲') : ''}</th>;
  const cell = (r, id) => (isMetric(id) ? <span style={ruleStyle(config, id, r.m[id]?.value)}>{fmtMetric(r.m[id], config)}</span> : fmtVal(r.vals[ids.indexOf(id)], config));
  const title = dims.map((d) => t.cols.find((c) => c.key === d)?.label || d).join(' & ') + ' Wise';
  return (
    <Panel title={title} w={w} tableId={t.id} className={`matrix-panel ${mobileCards ? 'matrix-use-cards' : ''}`}
      right={<div className="inline-ms"><MultiSelect single minimal label="Rows" options={dimOpts} selected={d1 ? [d1] : []} onChange={(v) => v[0] && setDims([v[0], ...(d2 && d2 !== v[0] ? [d2] : [])])} />
        <MultiSelect single minimal label="Then" options={[{ value: '', label: '(none)' }, ...dimOpts.filter((o) => o.value !== d1)]} selected={d2 ? [d2] : ['']} onChange={(v) => d1 && setDims(v[0] ? [d1, v[0]] : [d1])} /></div>}>
      {!ids.length ? <div className="no-data">No target/actual columns mapped — see Settings → Measures.</div> : !d1 ? <div className="no-data">Choose a row dimension.</div> : (<>
        <div className={`table-wrap matrix-desktop ${freezeFirstCol ? 'freeze-first' : ''}`}><table><thead><tr><th onClick={() => setSort((s) => ({ key: 'name', dir: s.key === 'name' ? -s.dir : -1 }))} className="sortable">{t.cols.find((c) => c.key === d1)?.label}</th>{showCols.map(th)}</tr></thead>
          <tbody>
            <tr className="total-row"><td>Total</td>{showCols.map((id) => <td key={id}>{isMetric(id) ? <span style={ruleStyle(config, id, totals[id]?.value)}>{fmtMetric(totals[id], config)}</span> : fmtVal(id.startsWith('col:') ? rows.reduce((s, r) => s + (r.vals[ids.indexOf(id)] || 0), 0) : totals[id]?.value, config)}</td>)}</tr>
            {rows.map((r) => (
              <React.Fragment key={r.key}>
                <tr className={cur1.includes(r.key) ? 'row-selected' : ''} onClick={(e) => toggle(t.id, d1, r.key, e.ctrlKey || e.metaKey || e.shiftKey)} style={{ cursor: 'pointer' }}>
                  <td>{d2 && <span className="exp" onClick={(e) => { e.stopPropagation(); setOpen((o) => ({ ...o, [r.key]: !o[r.key] })); }}>{open[r.key] ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</span>}{r.key}</td>
                  {showCols.map((id) => <td key={id}>{id === 'actual' ? <span className="bar-cell"><i style={{ width: `${((r.vals[ids.indexOf('actual')] || 0) / maxActual) * 100}%` }} /><span>{cell(r, id)}</span></span> : cell(r, id)}</td>)}
                </tr>
                {open[r.key] && r.children.map((c) => (
                  <tr key={r.key + c.key} className={`child-row ${cur2.includes(c.key) ? 'row-selected' : ''}`} onClick={() => { toggle(t.id, d1, r.key, false); toggle(t.id, d2, c.key, true); }} style={{ cursor: 'pointer' }}>
                    <td style={{ paddingLeft: 26 }}>{c.key}</td>{showCols.map((id) => <td key={id}>{cell(c, id)}</td>)}
                  </tr>))}
              </React.Fragment>))}
            {!rows.length && <tr><td colSpan={showCols.length + 1} className="no-data">No rows for the current filters</td></tr>}
          </tbody></table></div>
        <div className="matrix-mobile">
          <div className="matrix-summary">
            <div><span>Total Tgt</span><b>{fmtVal(totals.target?.value, config)}</b></div>
            <div><span>{label('actual')}</span><b style={{ color: 'var(--primary)' }}>{fmtVal(totals.actual?.value, config)}</b></div>
            <div><span>{label('ach')}</span><b>{fmtMetric(totals.ach, config)}</b></div>
            <div><span>{label('growth')}</span><b style={ruleStyle(config, 'growth', totals.growth?.value)}>{fmtMetric(totals.growth, config)}</b></div>
          </div>
          {rows.map((r) => {
            const actVal = r.vals[ids.indexOf('actual')] || 0;
            const tgtVal = r.vals[ids.indexOf('target')] || 0;
            const pct = Math.min(100, Math.max(0, (actVal / maxActual) * 100));
            return (
              <div key={r.key} className={`matrix-card ${cur1.includes(r.key) ? 'active' : ''}`} onClick={(e) => toggle(t.id, d1, r.key, e.ctrlKey || e.metaKey || e.shiftKey)}>
                <div className="matrix-card-top">
                  <span className="matrix-card-name">{r.key}</span>
                  <div className="matrix-card-badges">
                    {r.m.growth && <span style={ruleStyle(config, 'growth', r.m.growth?.value)}>{fmtMetric(r.m.growth, config)}</span>}
                    {r.m.ach && <span className="matrix-card-pill" style={ruleStyle(config, 'ach', r.m.ach?.value)}>{fmtMetric(r.m.ach, config)}</span>}
                  </div>
                </div>
                <div className="matrix-card-bar"><i style={{ width: `${pct}%` }} /></div>
                <div className="matrix-card-sub">
                  <span>{label('actual')} <b>{fmtVal(actVal, config)}</b></span>
                  <span>Tgt {fmtVal(tgtVal, config)}</span>
                </div>
              </div>
            );
          })}
          {!rows.length && <div className="no-data">No rows for the current filters</div>}
        </div>
      </>)}
    </Panel>
  );
}
