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
  zone: number;
  /** Animation time (seconds). */
  time: number;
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

function Scene({ progress, zone, time }: SceneProps) {
  const { pose } = poseAt(progress);

  return (
    <SceneErrorBoundary fallback={<Fallback />}>
      <div className="scene-wrap" style={{ width: '100%', height: '100%', position: 'relative' }}>
        <Canvas
          shadows
          camera={{ position: [0, 2.2, 6.5], fov: 45, near: 0.1, far: 100 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        >
          <fog color="#0a0a0a" near={2} far={14} />
          <ambientLight intensity={0.35} />
          <hemisphereLight intensity={0.6} color="#0f2a1e" groundColor="#174c33" />
          <directionalLight position={[5, 10, 5]} intensity={1.1} castShadow />
          <pointLight position={[5, 8, 5]} intensity={0.8} color="#ffffff" />
          <pointLight position={[-5, 2, -5]} intensity={0.5} color="#c99a21" />
          <Stack pose={pose} zone={zone} time={time} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}

export default Scene;
