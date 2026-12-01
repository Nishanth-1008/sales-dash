import React, { useRef, useState } from 'react';
import { UploadCloud, X, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useDashboardStore } from '../store/dashboardStore';
import { SUPPORTED } from '../engine/parse';
import { fmtNum } from '../engine/util';

export default function UploadModal() {
  const { uploadOpen, staged, uploadBusy, uploadError, stageUpload, confirmUpload, cancelUpload, dataset, useDefaultWorkbook } = useDashboardStore();
  const ref = useRef(null); const [drag, setDrag] = useState(false);
  if (!uploadOpen) return null;
  const r = staged?.report;
  const pick = (f) => f && stageUpload(f);
  return (
    <div className="modal-backdrop" onClick={cancelUpload}>
      <div className="modal-card wide-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header"><div className="modal-title"><UploadCloud size={22} color="#155237" /><div><h3>Upload workbook</h3><p>The active dataset is replaced only after you validate and confirm.</p></div></div><button className="icon-btn-ghost" onClick={cancelUpload}><X size={18} /></button></div>
        <div className="modal-body">
          {!staged && <div className={`dropzone ${drag ? 'dropzone-active' : ''}`} onClick={() => ref.current.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}>
            <UploadCloud size={30} color="#155237" /><p className="drop-main-text">Drop a file here or click to browse</p><span className="drop-sub-text">{SUPPORTED.join('  ')} · all sheets are read automatically</span>
            <input ref={ref} type="file" hidden accept={SUPPORTED.join(',')} data-testid="file-input" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} /></div>}
          {uploadBusy && <div className="loading-bar-wrap"><div className="spinner" /> Reading and validating…</div>}
          {uploadError && <div className="validation-list errors"><h5>Could not use this file</h5><p style={{ margin: 0 }}>{uploadError}</p></div>}
          {r && <>
            <div className={`validation-summary-card ${r.errors.length ? 'failed' : 'success'}`}><div className="flex-row">{r.errors.length ? <XCircle size={18} /> : <CheckCircle2 size={18} />}<h4>{r.fileName} · {(r.fileSize / 1024).toFixed(1)} KB</h4></div>
              <div className="stats-row"><span>{r.sheets.length} sheet(s)</span><span>{r.tables.length} table(s) incl. derived</span><span>{fmtNum(r.tables.reduce((n, t) => n + t.rows, 0), 0)} rows</span><span>{r.relationships.length} relationship(s)</span></div></div>
            {r.errors.length > 0 && <div className="validation-list errors"><h5>Errors (blocking)</h5><ul>{r.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
            {r.warnings.length > 0 && <div className="validation-list warnings"><h5><AlertTriangle size={12} /> Warnings</h5><ul>{r.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
            {r.hasPrev && <div className="validation-list diff"><h5>Compared with the current dataset ({dataset.fileName})</h5>
              {r.diff.same ? <p style={{ margin: 0 }}>Same tables and columns.</p> : <ul>
                {r.diff.addedTables.map((t) => <li key={t}>New table: <b>{t}</b></li>)}{r.diff.removedTables.map((t) => <li key={t}>Missing table: <b>{t}</b></li>)}
                {r.diff.changed.map((c) => <li key={c.table}><b>{c.table}</b>: {c.added.length > 0 && <>added {c.added.join(', ')}. </>}{c.removed.length > 0 && <>removed {c.removed.join(', ')}. </>}{c.renamedGuess.length > 0 && <>Possibly renamed: {c.renamedGuess.map(([a, b]) => `${a} → ${b}`).join(', ')}. </>}{c.reordered && 'Columns reordered.'}</li>)}</ul>}
              <p className="hint" style={{ margin: '6px 0 0' }}>Mappings are re-detected from the new structure; nothing from the old data is kept.</p></div>}
            <div className="table-wrap" style={{ maxHeight: 220 }}><table><thead><tr><th>Table</th><th>Rows</th><th>Cols</th><th>Measures</th><th>Dims</th><th>Empty cells</th><th>Dupes</th><th>Total rows removed</th></tr></thead><tbody>
              {r.tables.map((t) => <tr key={t.id}><td>{t.name}{t.kind !== 'source' && <span className="tag">{t.kind}</span>}</td><td>{fmtNum(t.rows, 0)}</td><td>{t.cols}</td><td>{t.measures}</td><td>{t.dims}</td><td>{t.missingPct.toFixed(1)}%</td><td>{t.duplicates}</td><td>{t.totalRows}</td></tr>)}</tbody></table></div>
            {r.relationships.length > 0 && <div className="hint">Relationships: {r.relationships.map((x) => `${x.many.table}.${x.many.col} → ${x.one.table}.${x.one.col} (${x.status})`).join(' · ')}</div>}
          </>}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" style={{ marginRight: 'auto' }} onClick={useDefaultWorkbook} title="Discard any uploaded workbook and reload the bundled test22.xlsx">Use bundled workbook</button>
          {staged && <button className="btn-secondary" onClick={() => useDashboardStore.setState({ staged: null })}>Choose another file</button>}
          <button className="btn-secondary" onClick={cancelUpload}>Cancel</button>
          <button className="btn-primary" disabled={!staged || r.errors.length > 0} onClick={confirmUpload}>Replace dataset</button>
        </div>
      </div>
    </div>
  );
}
