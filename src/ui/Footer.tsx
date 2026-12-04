/* Footer — site footer with brand, links, and copyright. */

import React from 'react';
import { FOOTER } from '../content';

export function Footer() {
  return (
    <footer className="lp-footer" style={{
      borderTop: '1px solid var(--color-border)',
      background: 'var(--color-surface)',
      padding: '48px 0 32px',
      marginTop: 64,
    }}>
      <div className="container">
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 40, marginBottom: 32 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>{FOOTER.brand}</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{FOOTER.tagline}</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
            {FOOTER.links.map((link) => (
              <a key={link.label} href={link.href} style={{ color: 'var(--color-text-soft)', fontSize: 13 }}>
                {link.label}
              </a>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 24, borderTop: '1px solid var(--color-border-soft)' }}>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{FOOTER.copyright}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Internal Modern Trade tool</div>
        </div>
      </div>
    </footer>
  );
}
