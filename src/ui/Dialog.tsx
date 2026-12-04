import { useState } from 'react';

export type DialogKind = 'alert' | 'confirm' | 'prompt';
type DialogState = { kind: DialogKind; title: string; message: string; initialValue?: string; resolve: (result: string | boolean | null) => void } | null;

/** Replacement for window.alert / window.confirm / window.prompt. Returns a promise that resolves when the user acts. */
export function Dialog({ open, onClose, kind = 'alert', title = '', message = '', initialValue = '' }: { open: boolean; onClose: (result: string | boolean | null) => void; kind?: DialogKind; title?: string; message?: string; initialValue?: string }) {
  const [text, setText] = useState(initialValue);
  if (!open) return null;
  const ok = () => onClose(kind === 'prompt' ? text : true);
  const cancel = () => onClose(null);
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, background: 'rgba(0,0,0,0.45)', padding: 16 }} onClick={cancel}>
      <div style={{ background: '#fff', borderRadius: 10, padding: 18, minWidth: 260, boxShadow: '0 10px 40px rgba(0,0,0,0.3)', border: '1px solid rgba(0,0,0,0.08)' }} onClick={(e) => e.stopPropagation()}>
        {title && <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 10 }}>{title}</div>}
        <div style={{ color: '#333', marginBottom: 14 }}>{message}</div>
        {kind === 'prompt' && (<input defaultValue={initialValue} autoFocus style={{ width: '100%', padding: 7, marginBottom: 13, border: '1px solid #ccc', borderRadius: 6 }} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ok(); else if (e.key === 'Escape') cancel(); }} />)}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          {kind !== 'alert' && <button onClick={cancel} style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: 6, background: '#f5f5f5', cursor: 'pointer' }}>Cancel</button>}
          <button onClick={ok} style={{ padding: '6px 14px', borderRadius: 6, background: '#174c33', color: '#fff', border: 'none', cursor: 'pointer' }} autoFocus>OK</button>
        </div>
      </div>
    </div>
  );
}

export function useDialog() {
  const [st, setSt] = useState<DialogState>(null);
  const open = !!st;
  const confirm = (title: string, message = '') => new Promise<string | boolean | null>((resolve) => setSt({ kind: 'confirm', title, message, resolve }));
  const prompt = (title: string, message = '', initialValue = '') => new Promise<string | boolean | null>((resolve) => setSt({ kind: 'prompt', title, message, initialValue, resolve }));
  const alert = (title: string, message = '') => new Promise<string | boolean | null>((resolve) => setSt({ kind: 'alert', title, message, resolve }));
  const close = (result: string | boolean | null) => { const s = st; setSt(null); if (s) s.resolve(result); };
  return { open, kind: st?.kind ?? 'alert', title: st?.title ?? '', message: st?.message ?? '', initialValue: st?.initialValue ?? '', confirm, prompt, alert, close };
}
