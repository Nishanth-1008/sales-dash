import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

export default function MultiSelect({ label, options, selected, onChange, hint, single = false, minimal = false }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const ref = useRef(null);
  useEffect(() => { const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const shown = options.filter((o) => String(o.label ?? o.value).toLowerCase().includes(q.toLowerCase())).slice(0, 300);
  const active = selected.length > 0;
  const text = !active ? 'All' : selected.length === 1 ? (options.find((o) => o.value === selected[0])?.label ?? selected[0]) : `${selected.length} selected`;
  const toggle = (v) => (single ? (onChange(selected[0] === v ? [] : [v]), setOpen(false)) : onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]));
  return (
    <div className={`ms ${active ? 'ms-active' : ''}`} ref={ref} title={hint}>
      <button className="ms-btn" onClick={() => setOpen(!open)}><span className="ms-label">{label}</span><b>{text}</b>{active && !minimal ? <X size={13} onClick={(e) => { e.stopPropagation(); onChange([]); }} /> : <ChevronDown size={14} />}</button>
      {open && (
        <div className="ms-pop">
          {options.length > 8 && <input autoFocus className="ms-search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />}
          {!single && <div className="ms-actions"><button onClick={() => onChange(options.map((o) => o.value))}>Select all</button><button onClick={() => onChange([])}>Clear</button></div>}
          <div className="ms-list">
            {shown.map((o) => (
              <label key={o.value} className="ms-item"><input type={single ? 'radio' : 'checkbox'} checked={selected.includes(o.value)} onChange={() => toggle(o.value)} /><span>{o.label ?? o.value}</span>{o.count != null && <small>{o.count}</small>}</label>
            ))}
            {!shown.length && <div className="ms-empty">No matches</div>}
            {options.length > 300 && shown.length === 300 && <div className="ms-empty">Showing first 300 — refine the search</div>}
          </div>
        </div>
      )}
    </div>
  );
}
