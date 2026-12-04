/* "THE STACK" — the scroll-driven 3D centerpiece.
 *
 * Five stacked parts (Workbook → Model → Canvas → Widgets → Views) whose
 * positions/rotations are interpolated between poses as the user scrolls.
 * Auto-rotates, pulses on hover, and explodes apart at the end of the story.
 */

import React, { useRef, useMemo, type RefObject, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ThreeElements } from '@react-three/fiber';
import type { Object3D } from 'three';
import { StackPart } from './parts';
import { ShadowPlane } from './ShadowPlane';
import { LeaderLabels } from './labels';
import { type Pose, STACK_PART_COUNT, interpolatePose } from '../story/progress';
import { isReducedMotion } from '../lib/prefs';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

interface StackProps {
  /** Interpolated pose (from story scroll progress). */
  pose: Pose;
  /** Current story zone index (0-4) — drives which part is highlighted. */
  zone: number;
  /** Time value for animation (seconds). */
  time: number;
}

export function Stack({ pose, zone, time }: StackProps) {
  const groupRef = useRef<THREE.Group>(null);
  const partRefs = useMemo<RefObject<Object3D>[]>(
    () => Array.from({ length: STACK_PART_COUNT }, () => ({ current: null } as unknown as RefObject<Object3D>)),
    []
  );

  // Continuous slow auto-rotation (disabled under reduced motion).
  const reduced = isReducedMotion();
  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;
    const t = state.clock.getElapsedTime();

    // Drift rotation toward the pose target.
    group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, reduced ? 0 : pose.rotY, 0.08);
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, 0.15 + Math.sin(t * 0.5) * 0.05, 0.08);
    group.scale.setScalar(THREE.MathUtils.lerp(group.scale.x, pose.scale, 0.1));
    if (!reduced) {
      group.position.z = Math.sin(t * 0.7) * 0.05;
    }
  });

  // Highlight the part matching the current story zone.
  const highlightedIdx = reduced ? -1 : zone;

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      <ambientLight intensity={0.5} />
      <pointLight position={[5, 8, 5]} intensity={1} color="#ffffff" />
      <pointLight position={[-5, 2, -5]} intensity={0.5} color="#c99a21" />
      <ShadowPlane />
      {Array.from({ length: STACK_PART_COUNT }).map((_, i) => (
        <StackPart
          key={i}
          index={i}
          name={['Workbook', 'Model', 'Canvas', 'Widgets', 'Views'][i] ?? `Part ${i + 1}`}
          targetY={pose.partY[i] ?? 0}
          targetRotX={pose.partRotX[i] ?? 0}
          highlighted={highlightedIdx === i}
        />
      ))}
      <LeaderLabels partRefs={partRefs} />
    </group>
  );
}
