import React from 'react';
import { useDashboardStore } from '../../store/dashboardStore';
import { TEXT_SIZES } from '../../engine/canvas';

export default function TextWidget({ w }) {
  const c = w.cfg || {}; const editing = useDashboardStore((s) => s.editMode && s.selectedWidget === w.id); const upd = useDashboardStore((s) => s.updateWidgetCfg);
  const fs = c.fontSize || TEXT_SIZES[c.size || 'p']; const heading = c.size === 'h1' || c.size === 'h2';
  const style = { fontSize: fs, fontWeight: c.weight || (c.bold || heading ? 700 : 400), fontStyle: c.italic ? 'italic' : 'normal', textDecoration: c.underline ? 'underline' : 'none', color: c.color || undefined, lineHeight: c.lineHeight || 1.4, fontFamily: c.family === 'serif' ? 'Georgia, serif' : c.family === 'mono' ? 'ui-monospace, Menlo, monospace' : undefined, textAlign: c.align || 'left', whiteSpace: 'pre-wrap', letterSpacing: c.spacing ? `${c.spacing}px` : undefined };
  return (
    <section className="panel text-w" data-editing={editing || undefined}>
      {editing
        ? <textarea className="text-edit" autoFocus style={style} value={c.text || ''} placeholder="Type here" onChange={(e) => upd(w.id, { text: e.target.value })} />
        : <div style={style}>{c.text || <span className="muted">Empty text block. Select it in Customize mode and type.</span>}</div>}
    </section>
  );
}
