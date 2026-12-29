import React from 'react';
import { useDatasetStore, useMetrics, useSelection } from '../../state/datasetStore';
import { fmtNum } from '../../engine/util';

export default function DashHero({ title, subtitle, meta }) {
  const config = useDatasetStore((s) => s.config);
  const filters = useDatasetStore((s) => s.filters);
  const M = useMetrics(useSelection());
  const activeFilters = Object.values(filters || {}).reduce((n, cols) => n + Object.keys(cols || {}).length, 0);
  const actual = M.actual?.value;
  const target = M.target?.value;
  const ach = M.ach?.value;

  return (
    <section className="dash-hero">
      <svg className="dash-hero-waves" viewBox="0 0 1440 220" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="heroWaveA" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#a78bfa" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="heroWaveB" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.1" />
            <stop offset="60%" stopColor="#38bdf8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#c084fc" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <path d="M0,160 C260,80 520,210 820,120 C1080,45 1260,150 1440,85" fill="none" stroke="url(#heroWaveA)" strokeWidth="3" />
        <path d="M0,190 C320,120 600,220 900,145 C1150,80 1300,175 1440,120" fill="none" stroke="url(#heroWaveB)" strokeWidth="2" />
        <path d="M0,130 C280,195 560,65 860,150 C1120,210 1290,95 1440,55" fill="none" stroke="url(#heroWaveA)" strokeWidth="1.5" opacity="0.7" />
      </svg>
      <div className="dash-hero-inner">
        <div className="dash-hero-copy">
          <div className="dash-hero-title-row">
            <img src="/blue_angels.png" alt="" className="dash-hero-crest" />
            <div>
              <h1>{title || config.title}</h1>
              {subtitle && <p className="dash-hero-sub">{subtitle}</p>}
            </div>
          </div>
          <div className="dash-hero-meta">
            {meta && <span className="hero-pill">{meta}</span>}
            {activeFilters > 0 && <span className="hero-pill">{activeFilters} filter{activeFilters > 1 ? 's' : ''} active</span>}
          </div>
        </div>
        <div className="dash-hero-stats">
          {actual != null && (
            <div className="hero-glass-tile">
              <span>{config.measures?.actual?.label || 'CY MTD'}</span>
              <strong>{fmtNum(actual)}</strong>
            </div>
          )}
          {target != null && (
            <div className="hero-glass-tile">
              <span>{config.measures?.target?.label || 'Target'}</span>
              <strong>{fmtNum(target)}</strong>
            </div>
          )}
          {ach != null && (
            <div className="hero-glass-tile hero-glass-accent">
              <span>{M.ach?.def?.label || 'Ach %'}</span>
              <strong>{fmtNum(ach, 1)}%</strong>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
