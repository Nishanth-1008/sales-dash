/* Scene — R3F Canvas wrapper with error boundary falling back to Fallback.
 * Fog, animated lights, and shadows. Lazy-loaded behind Suspense in LandingPage.
 */

import React from 'react';
import { Canvas } from '@react-three/fiber';
import { Stack } from './Stack';
import { Fallback } from '../ui/Fallback';
import { poseAt } from '../story/progress';

interface SceneProps {
  /** Scroll progress (0-1) driving pose interpolation. */
  progress: number;
  /** Current story zone index. */
  zone?: number;
  /** Animation time (seconds). */
  time?: number;
}

class SceneErrorBoundary extends React.Component<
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

function Scene({ progress, zone, time = 0 }: SceneProps) {
  const { pose, zone: computedZone } = poseAt(progress);
  const activeZone = zone ?? computedZone;

  return (
    <SceneErrorBoundary fallback={<Fallback />}>
      <div className="scene-wrap" style={{ width: '100%', height: '100%', position: 'relative' }}>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [3.1, 2.1, 5.4], fov: 38, near: 0.1, far: 100 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        >
          <fog attach="fog" args={['#0a0f0c', 8.5, 22]} />
          <ambientLight intensity={0.75} />
          <hemisphereLight intensity={0.95} color="#eef7f1" groundColor="#174c33" />
          <directionalLight
            position={[5, 8, 5]}
            intensity={1.55}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0005}
          />
          <pointLight position={[-4.5, 3, -3.5]} intensity={1.1} color="#e5b842" />
          <pointLight position={[0, -2, 4]} intensity={0.5} color="#7aa38d" />
          <Stack pose={pose} zone={activeZone} time={time} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}

export default Scene;
