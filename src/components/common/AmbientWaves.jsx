import React from 'react';

export default function AmbientWaves() {
  return (
    <div className="ambient-waves" aria-hidden="true">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ambWave1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.12" />
            <stop offset="50%" stopColor="#7c5cff" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="ambWave2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.1" />
            <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.14" />
          </linearGradient>
        </defs>
        <g className="wave-layer wave-a">
          <path d="M-100,240 C260,120 560,360 920,210 C1200,90 1380,260 1560,170" fill="none" stroke="url(#ambWave1)" strokeWidth="2.5" />
          <path d="M-100,520 C280,410 620,630 960,480 C1220,370 1390,540 1560,440" fill="none" stroke="url(#ambWave2)" strokeWidth="2" />
        </g>
        <g className="wave-layer wave-b">
          <path d="M-100,360 C320,480 640,220 980,350 C1240,450 1400,290 1560,360" fill="none" stroke="url(#ambWave2)" strokeWidth="2" />
          <path d="M-100,700 C300,580 640,790 980,660 C1240,560 1400,720 1560,640" fill="none" stroke="url(#ambWave1)" strokeWidth="1.8" />
        </g>
      </svg>
    </div>
  );
}
