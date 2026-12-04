/* Shadow plane — receives shadows cast by the stack, sits on the ground. */

import React from 'react';
import { ThreeElements } from '@react-three/fiber';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

export function ShadowPlane() {
  return (
    <mesh position={[0, -1.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[14, 14]} />
      <meshStandardMaterial color="#000000" opacity={0.25} transparent />
    </mesh>
  );
}
