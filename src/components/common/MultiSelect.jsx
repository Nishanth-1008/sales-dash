import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import { hapticTap } from '../../engine/haptics';

export default function MultiSelect({ label, options, selected, onChange, hint, single = false, minimal = false }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const ref = useRef(null); const popRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 12, mobile: false });
  useEffect(() => {
    const h = (e) => {
      if (ref.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const update = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const mobile = window.innerWidth <= 719;
      setPos({
        top: Math.min(r.bottom + 6, window.innerHeight - 240),
        left: mobile ? 12 : Math.max(8, Math.min(r.left, window.innerWidth - 268)),
        mobile,
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [open]);
  const shown = options.filter((o) => String(o.label ?? o.value).toLowerCase().includes(q.toLowerCase())).slice(0, 300);
  const active = selected.length > 0;
  const text = !active ? 'All' : selected.length === 1 ? (options.find((o) => o.value === selected[0])?.label ?? selected[0]) : `${selected.length} selected`;
  const toggle = (v) => { hapticTap(); return single ? (onChange(selected[0] === v ? [] : [v]), setOpen(false)) : onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]); };
  const pop = open ? (
    <div
      ref={popRef}
      className="ms-pop ms-pop-portal"
      style={pos.mobile
        ? { position: 'fixed', top: pos.top, left: 12, right: 12, width: 'auto', maxWidth: 'none', maxHeight: '60vh', zIndex: 2000 }
        : { position: 'fixed', top: pos.top, left: pos.left, zIndex: 2000 }}
    >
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
  ) : null;
  return (
    <div className={`ms ${active ? 'ms-active' : ''}`} ref={ref} title={hint}>
      <button type="button" className="ms-btn" onClick={() => { hapticTap(); setOpen(!open); }}><span className="ms-label">{label}</span><b>{text}</b>{active && !minimal ? <X size={13} onClick={(e) => { e.stopPropagation(); onChange([]); }} /> : <ChevronDown size={14} />}</button>
      {pop && typeof document !== 'undefined' ? createPortal(pop, document.body) : pop}
    </div>
  );
}
