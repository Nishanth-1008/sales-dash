/* Nav — sticky top navigation with focus rings. */

import React from 'react';
import { NAV, SITE_NAME } from '../content';

interface NavProps {
  onDashboardClick?: () => void;
}

export function Nav({ onDashboardClick }: NavProps = {}) {
  return (
    <nav className="lp-nav" style={{ position: 'sticky', top: 0, zIndex: 50 }}>
      <div className="nav-inner">
        <a
          href="#"
          className="nav-brand"
          style={{
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'var(--color-text)',
          }}
        >
          {SITE_NAME}
        </a>
        <div className="nav-links">
          {NAV.map((item) => (
            <a
              key={item.label}
              href={item.href}
              className="nav-link"
              style={{
                color: 'var(--color-text-soft)',
                fontSize: 14,
                marginLeft: 24,
              }}
            >
              {item.label}
            </a>
          ))}
          <a href="#dashboard" className="nav-cta" onClick={onDashboardClick} style={{ marginLeft: 28 }}>
            Open Dashboard
          </a>
        </div>
      </div>
    </nav>
  );
}
