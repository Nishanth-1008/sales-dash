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
    <mesh position={[0, -1.45, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[6, 48]} />
      <meshStandardMaterial color="#0b1510" roughness={0.9} metalness={0.05} />
    </mesh>
  );
}
