/* Scene — R3F Canvas wrapper with error boundary falling back to Fallback.
 * Lazy-loaded behind Suspense in LandingPage.
 */

import React from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { Stack } from './Stack';
import { Fallback } from '../ui/Fallback';
import { poseAt } from '../story/progress';

interface SceneProps {
  /** Scroll progress (0-1) driving pose interpolation. */
  progress: number;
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

function Scene({ progress }: SceneProps) {
  // Interpolate the current pose from progress.
  const { pose } = poseAt(progress);

  return (
    <SceneErrorBoundary fallback={<Fallback />}>
      <div className="scene-wrap" style={{ width: '100%', height: '100%', position: 'relative' }}>
        <Canvas
          shadows
          camera={{ position: [0, 2, 6], fov: 45, near: 0.1, far: 100 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        >
          <ambientLight intensity={0.5} />
          <directionalLight position={[5, 10, 5]} intensity={1.2} castShadow />
          <pointLight position={[-5, 3, -5]} intensity={0.6} color="#c99a21" />
          <Stack pose={pose} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}

export default Scene;
