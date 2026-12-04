/* Fallback — rendered when WebGL is unavailable. SVG-based representation
 * of "THE STACK" with decorative styling, aria-hidden. */

import React from 'react';

export function Fallback() {
  return (
    <div className="fallback" style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(circle at 50% 40%, #161616 0%, #0a0a0a 100%)',
      border: '1px solid var(--color-border)',
      borderRadius: 24,
      padding: 32,
      gap: 16,
    }}>
      <svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true" role="img">
        <defs>
          <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: '#174c33', stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: '#c99a21', stopOpacity: 1 }} />
          </linearGradient>
        </defs>
        <rect x="60" y="40" width="100" height="140" rx="8" fill="var(--color-surface-2)" stroke="var(--color-border)" />
        <rect x="70" y="50" width="80" height="24" rx="4" fill="url(#grad1)" />
        <rect x="70" y="82" width="80" height="24" rx="4" fill="url(#grad1)" />
        <rect x="70" y="114" width="80" height="24" rx="4" fill="url(#grad1)" />
        <rect x="70" y="146" width="80" height="24" rx="4" fill="url(#grad1)" />
        <rect x="70" y="178" width="80" height="24" rx="4" fill="url(#grad1)" />
        <line x1="110" y1="40" x2="160" y2="20" stroke="rgba(201,154,33,0.5)" strokeWidth="2" />
        <line x1="110" y1="82" x2="170" y2="60" stroke="rgba(201,154,33,0.5)" strokeWidth="2" />
        <line x1="110" y1="114" x2="170" y2="100" stroke="rgba(201,154,33,0.5)" strokeWidth="2" />
        <line x1="110" y1="146" x2="170" y2="140" stroke="rgba(201,154,33,0.5)" strokeWidth="2" />
        <line x1="110" y1="178" x2="170" y2="180" stroke="rgba(201,154,33,0.5)" strokeWidth="2" />
        <text x="110" y="210" fontFamily="Fira Sans, sans-serif" fontSize="11" fill="#7e8e84" textAnchor="middle">WebGL fallback view</text>
      </svg>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-text)' }}>The Stack (fallback)</div>
        <div style={{ fontSize: 13, color: 'var(--color-text-muted)', maxWidth: 260, lineHeight: 1.5 }}>
          3D scene unavailable — WebGL is not supported in this browser.
        </div>
      </div>
    </div>
  );
}
