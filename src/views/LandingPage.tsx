import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, type ThreeElements, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}
import { motion } from 'motion/react';
import gsap from 'gsap';
import { ArrowRight, BarChart3, Layers, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { useDashboardStore } from '../state/dashboardStore';
import { useDatasetStore } from '../state/datasetStore';

interface BarSpec {
  id: number;
  x: number;
  z: number;
  baseHeight: number;
  color: string;
  phase: number;
}

const PALETTE = ['#174c33', '#236b49', '#7aa38d', '#c99a21', '#1e5e40'];

function DataSculpture() {
  const groupRef = useRef<THREE.Group>(null);
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const bars = useMemo<BarSpec[]>(() => {
    const specs: BarSpec[] = [];
    const grid = 5;
    let id = 0;
    for (let gx = 0; gx < grid; gx++) {
      for (let gz = 0; gz < grid; gz++) {
        const x = (gx - (grid - 1) / 2) * 0.72;
        const z = (gz - (grid - 1) / 2) * 0.72;
        const dist = Math.hypot(x, z);
        const baseHeight = Math.max(0.45, 2.2 - dist * 0.55 + ((gx * 3 + gz) % 4) * 0.18);
        specs.push({
          id,
          x,
          z,
          baseHeight,
          color: PALETTE[(gx + gz) % PALETTE.length],
          phase: gx * 0.5 + gz * 0.7,
        });
        id++;
      }
    }
    return specs;
  }, []);

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y = t * 0.16 + pointer.x * 0.35;
      groupRef.current.rotation.x = 0.32 + pointer.y * 0.12;
    }
    bars.forEach((bar, idx) => {
      const mesh = meshRefs.current[idx];
      if (!mesh) return;
      const wave = Math.sin(t * 1.4 + bar.phase) * 0.18;
      const boost = hoveredId === bar.id ? 1.28 : 1;
      const targetScaleY = (bar.baseHeight + wave) * boost;
      mesh.scale.y = THREE.MathUtils.lerp(mesh.scale.y, targetScaleY, 0.1);
      mesh.position.y = mesh.scale.y / 2 - 0.65;
    });
  });

  return (
    <group ref={groupRef}>
      {bars.map((bar, idx) => (
        <mesh
          key={bar.id}
          ref={(el: THREE.Mesh | null) => {
            meshRefs.current[idx] = el;
          }}
          position={[bar.x, bar.baseHeight / 2 - 0.65, bar.z]}
          scale={[1, bar.baseHeight, 1]}
          onPointerOver={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            setHoveredId(bar.id);
          }}
          onPointerOut={() => setHoveredId(null)}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.42, 1, 0.42]} />
          <meshStandardMaterial
            color={hoveredId === bar.id ? '#c99a21' : bar.color}
            roughness={0.28}
            metalness={0.18}
          />
        </mesh>
      ))}
      <mesh position={[0, -0.72, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[0.4, 2.75, 48]} />
        <meshStandardMaterial color="#7aa38d" opacity={0.18} transparent side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export default function LandingPage() {
  const setView = useDashboardStore((s) => s.setView);
  const dataset = useDatasetStore((s) => s.dataset);
  const rootRef = useRef<HTMLDivElement>(null);

  const rowCount = dataset?.rows?.length ?? 0;
  const kpiTargets = useMemo(
    () => [
      { label: 'Active Records', value: rowCount || 12480, suffix: '' },
      { label: 'Regional Coverage', value: 100, suffix: '%' },
      { label: 'Live Views', value: 7, suffix: '' },
    ],
    [rowCount],
  );

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.lp-stagger', {
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: 'power3.out',
      });

      gsap.utils.toArray<HTMLElement>('.lp-counter').forEach((el) => {
        const target = Number(el.dataset.target || 0);
        const suffix = el.dataset.suffix || '';
        const proxy = { val: 0 };
        gsap.to(proxy, {
          val: target,
          duration: 1.3,
          ease: 'power2.out',
          onUpdate: () => {
            el.textContent = `${Math.round(proxy.val).toLocaleString()}${suffix}`;
          },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, [kpiTargets]);

  return (
    <div ref={rootRef} className="landing-page" style={{ padding: '24px 28px 40px', maxWidth: 1280, margin: '0 auto' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: 28,
          alignItems: 'center',
          background: 'linear-gradient(135deg, #ffffff 0%, #f3f7f4 100%)',
          border: '1px solid var(--border, #dfe6e1)',
          borderRadius: 20,
          padding: '36px 34px',
          boxShadow: '0 14px 40px rgba(23, 76, 51, 0.07)',
        }}
      >
        <div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'rgba(23, 76, 51, 0.09)',
              color: '#174c33',
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              marginBottom: 16,
            }}
          >
            <Sparkles size={14} />
            South MT Intelligence Platform
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            style={{
              fontSize: 'clamp(28px, 3.6vw, 44px)',
              lineHeight: 1.12,
              fontWeight: 700,
              color: '#12261c',
              margin: '0 0 14px',
            }}
          >
            Executive Sales &amp; Channel Telemetry in Real Time
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16 }}
            style={{
              fontSize: 15,
              lineHeight: 1.6,
              color: '#46594f',
              margin: '0 0 24px',
              maxWidth: 520,
            }}
          >
            Explore Modern Trade performance across South India with interactive KPI slices, saved workspace views,
            and AI-assisted performance briefs.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.24 }}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}
          >
            <button
              type="button"
              onClick={() => setView('dashboard')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '12px 20px',
                borderRadius: 10,
                border: 'none',
                background: '#174c33',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Open Dashboard
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => setView('ai')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '12px 18px',
                borderRadius: 10,
                border: '1px solid #c9d6ce',
                background: '#ffffff',
                color: '#174c33',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              <BarChart3 size={16} />
              Performance Brief
            </button>
          </motion.div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 14,
              marginTop: 28,
              paddingTop: 22,
              borderTop: '1px solid rgba(23, 76, 51, 0.12)',
            }}
          >
            {kpiTargets.map((item) => (
              <div key={item.label} className="lp-stagger">
                <div
                  className="lp-counter"
                  data-target={item.value}
                  data-suffix={item.suffix}
                  style={{ fontSize: 22, fontWeight: 700, color: '#174c33' }}
                >
                  0{item.suffix}
                </div>
                <div style={{ fontSize: 12, color: '#5c6f65', marginTop: 2 }}>{item.label}</div>
              </div>
            ))}
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.12 }}
          style={{
            height: 380,
            borderRadius: 16,
            overflow: 'hidden',
            background: 'radial-gradient(circle at 50% 35%, #eef5f0 0%, #dce8e0 100%)',
            border: '1px solid rgba(23, 76, 51, 0.12)',
            position: 'relative',
          }}
        >
          <CanvasErrorBoundary
            fallback={
              <div
                style={{
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#174c33',
                  fontWeight: 600,
                }}
              >
                3D Telemetry Preview
              </div>
            }
          >
            <Canvas shadows camera={{ position: [3.6, 3.2, 4.4], fov: 42 }}>
              <ambientLight intensity={0.75} />
              <directionalLight position={[5, 8, 5]} intensity={1.15} castShadow />
              <pointLight position={[-4, 3, -3]} intensity={0.6} color="#c99a21" />
              <DataSculpture />
            </Canvas>
          </CanvasErrorBoundary>
          <div
            style={{
              position: 'absolute',
              bottom: 12,
              left: 14,
              padding: '5px 10px',
              borderRadius: 8,
              background: 'rgba(255, 255, 255, 0.85)',
              fontSize: 11,
              fontWeight: 600,
              color: '#174c33',
              pointerEvents: 'none',
            }}
          >
            Interactive 3D Channel Matrix · Hover bars to highlight
          </div>
        </motion.div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 16,
          marginTop: 22,
        }}
      >
        {[
          {
            icon: TrendingUp,
            title: 'KPI & Variance Tracking',
            desc: 'Monitor CY MTD vs LY MTD achievement, run-rate pacing, and account-level contributions.',
            target: 'dashboard',
          },
          {
            icon: Layers,
            title: 'Saved Workspace Views',
            desc: 'Switch curated layouts and filter presets across teams or apply a saved view directly.',
            target: 'views',
          },
          {
            icon: ShieldCheck,
            title: 'Data Quality & Explorer',
            desc: 'Inspect raw ingestion snapshots, schema health, and row-level anomalies.',
            target: 'quality',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <motion.button
              key={card.title}
              type="button"
              className="lp-stagger"
              whileHover={{ y: -4 }}
              transition={{ duration: 0.2 }}
              onClick={() => setView(card.target)}
              style={{
                textAlign: 'left',
                padding: '20px 22px',
                borderRadius: 14,
                border: '1px solid var(--border, #dfe6e1)',
                background: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'rgba(201, 154, 33, 0.14)',
                  color: '#9c740f',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon size={18} />
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#12261c' }}>{card.title}</div>
              <div style={{ fontSize: 13, lineHeight: 1.5, color: '#53665c' }}>{card.desc}</div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
