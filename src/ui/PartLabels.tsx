/* PartLabels — 2D callout legend for "THE STACK" parts (accessible alternative to 3D labels). */

import React from 'react';

const PART_INFO = [
  { name: 'Workbook', role: 'Ingestion layer', desc: 'Sheets parsed and validated against a frozen schema contract.' },
  { name: 'Model', role: 'Relationship engine', desc: 'Unpivoted tables, measures, and relationships built from the workbook.' },
  { name: 'Canvas', role: 'Layout grid', desc: '48×10 part-based grid with per-breakpoint derived positions.' },
  { name: 'Widgets', role: 'Visual primitives', desc: 'KPI, Matrix, Target Comparison, charts, and tables.' },
  { name: 'Views', role: 'Saved state', desc: 'Pinned layouts with embedded specs and shareable public links.' },
] as const;

interface PartLabelsProps {
  className?: string;
}

export function PartLabels({ className }: PartLabelsProps = {}) {
  return (
    <div className={`part-labels ${className ?? ''}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginTop: 24 }}>
      {PART_INFO.map((part, i) => (
        <div key={part.name} className="part-card" style={{
          padding: '16px 18px',
          borderRadius: 10,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: ['#174c33', '#236b49', '#7aa38d', '#c99a21', '#1e5e40'][i] }} />
            <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-text)' }}>{part.name}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 4 }}>{part.role}</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-soft)', lineHeight: 1.5 }}>{part.desc}</div>
        </div>
      ))}
    </div>
  );
}
