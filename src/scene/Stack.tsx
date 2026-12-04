/* "THE STACK" — the scroll-driven 3D centerpiece.
 *
 * Renders five stacked parts (Workbook → Model → Canvas → Widgets → Views)
 * whose positions/rotations are interpolated between poses as the user
 * scrolls. An "explode" factor separates the parts at the end of the story.
 */

import React, { useRef, useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ThreeElements } from '@react-three/fiber';
import type { Object3D } from 'three';
import { StackPart } from './parts';
import { ShadowPlane } from './ShadowPlane';
import { LeaderLabels } from './labels';
import { type Pose, STACK_PART_COUNT } from '../story/progress';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

interface StackProps {
  /** Interpolated pose (from story scroll progress). */
  pose: Pose;
}

export function Stack({ pose }: StackProps) {
  const groupRef = useRef<THREE.Group>(null);
  const partRefs = useMemo<RefObject<Object3D>[]>(
    () => Array.from({ length: STACK_PART_COUNT }, () => ({ current: null } as unknown as RefObject<Object3D>)),
    []
  );

  useFrame(() => {
    const group = groupRef.current;
    if (group) {
      group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, pose.rotY, 0.1);
      group.scale.setScalar(THREE.MathUtils.lerp(group.scale.x, pose.scale, 0.1));
    }
  });

  return (
    <group ref={groupRef} position={[0, 0, 0]}>
      <ambientLight intensity={0.6} />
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
          highlighted={false}
        />
      ))}
      <LeaderLabels partRefs={partRefs} />
    </group>
  );
}
