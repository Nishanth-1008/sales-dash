import React, { useState } from 'react';
import { X } from 'lucide-react';

/** Modal dialog that replaces window.confirm / window.prompt (G7 rule).
 *  type 'confirm' shows OK/Cancel; type 'prompt' adds a text input.
 */
export default function Dialog({ open, title, message, type = 'confirm', placeholder, onConfirm, onCancel, onClose }) {
  const [inputValue, setInputValue] = useState(placeholder || '');

  if (!open) return null;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <h2>{title}</h2>
          <button className="btn-secondary sm" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="panel-body" style={{ padding: '0 16px 16px 16px' }}>
          <p>{message}</p>
          {type === 'prompt' && (
            <div style={{ marginTop: 12 }}>
              <input
                type="text"
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={placeholder || ''}
                style={{ width: '100%', padding: '6px 10px', border: '1px solid var(--border)', borderRadius: '7px', background: 'var(--surface)', color: 'var(--text)', font: '13px var(--font)' }}
              />
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
          <button className="btn-secondary sm" onClick={() => { onCancel?.(); onClose?.(); }}>Cancel</button>
          <button className="btn-primary sm" onClick={() => { onConfirm?.(inputValue); onClose?.(); }}>OK</button>
        </div>
      </div>
    </div>
  );
}
