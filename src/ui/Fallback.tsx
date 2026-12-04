/* Fallback — rendered when WebGL is unavailable. A rich animated SVG
 * representation of "THE STACK" so the page still shows the 3D object
 * concept without WebGL. Decorative elements are aria-hidden.
 */

import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';

const PART_COLORS = ['#174c33', '#236b49', '#7aa38d', '#c99a21', '#1e5e40'];
const PART_NAMES = ['Workbook', 'Model', 'Canvas', 'Widgets', 'Views'];
const PART_ROLES = [
  'Ingestion layer',
  'Relationship engine',
  'Layout grid',
  'Visual primitives',
  'Saved state',
];

export function Fallback() {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    // Subtle floating animation for the stack + leader lines.
    const ctx = gsap.context(() => {
      gsap.to('.stack-part', {
        y: -4,
        repeat: -1,
        yoyo: true,
        duration: 3,
        ease: 'sine.inOut',
        stagger: 0.15,
      });
      gsap.to('.leader-line', {
        strokeDashoffset: 0,
        repeat: -1,
        yoyo: true,
        duration: 2,
        ease: 'sine.inOut',
        stagger: 0.1,
      });
    }, svg);

    return () => ctx.revert();
  }, []);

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
      gap: 20,
    }}>
      <svg
        ref={svgRef}
        width="340"
        height="420"
        viewBox="0 0 340 420"
        role="img"
        aria-label="The Stack: five layered dashboard parts"
        style={{ display: 'block', filter: 'drop-shadow(0 20px 40px rgba(0,0,0,0.5))' }}
      >
        <defs>
          <linearGradient id="stackGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#174c33" stopOpacity={1} />
            <stop offset="100%" stopColor="#c99a21" stopOpacity={1} />
          </linearGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Base platform */}
        <rect x="70" y="330" width="200" height="14" rx="7" fill="#1a1a1a" stroke="var(--color-border)" />

        {/* The five stack parts */}
        {PART_NAMES.map((name, i) => {
          const y = 250 - i * 46;
          const color = PART_COLORS[i];
          return (
            <g key={name} className="stack-part" transform={`translate(120, ${y})`}>
              <rect
                x="0" y="0" width="100" height="40" rx="8"
                fill="url(#stackGrad)" stroke="#2a2a2a" strokeWidth="1"
              />
              <rect x="20" y="-4" width="60" height="6" rx="3" fill={color} opacity={0.9} />
              <circle cx="24" cy="4" r="3" fill={color} />
              <circle cx="92" cy="4" r="3" fill={color} />
            </g>
          );
        })}

        {/* Leader lines from each part to its label on the right */}
        {PART_NAMES.map((name, i) => {
          const y = 250 - i * 46 + 20;
          const color = PART_COLORS[i];
          const length = 90;
          return (
            <g key={`leader-${i}`}>
              <line
                className="leader-line"
                x1="220" y1={y} x2="220 + 90" y2={y}
                stroke={color} strokeWidth="2" strokeOpacity="0.5"
                strokeDasharray={length} strokeDashoffset={length}
              />
              <circle cx="220" cy={y} r="4" fill={color} />
            </g>
          );
        })}

        {/* Labels on the right */}
        {PART_NAMES.map((name, i) => {
          const y = 250 - i * 46 + 24;
          const color = PART_COLORS[i];
          return (
            <g key={`label-${i}`} transform={`translate(318, ${y - 8})`}>
              <rect x="0" y="0" width={98} height="20" rx="10" fill="#161616" stroke="var(--color-border)" strokeWidth="1" />
              <text x="4" y="14" fontFamily="Fira Sans, sans-serif" fontSize="12" fontWeight="700" fill={color}>{name}</text>
              <text x="4" y="30" fontFamily="Fira Sans, sans-serif" fontSize="10" fill="#7e8e84">{PART_ROLES[i]}</text>
            </g>
          );
        })}

        {/* Title */}
        <text x="170" y="400" fontFamily="Fira Sans, sans-serif" fontSize="15" fontWeight="800" fill="#f6faf7" textAnchor="middle" letterSpacing="-0.02em">THE STACK</text>
        <text x="170" y="416" fontFamily="Fira Sans, sans-serif" fontSize="11" fill="#7e8e84" textAnchor="middle">WebGL fallback view</text>
      </svg>

      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-text)' }}>The Stack (fallback)</div>
        <div style={{ fontSize: 13, color: 'var(--color-text-muted)', maxWidth: 300, lineHeight: 1.5, marginTop: 6 }}>
          WebGL is not available in this browser, so the 3D scene is shown as an animated SVG.
        </div>
      </div>
    </div>
  );
}
