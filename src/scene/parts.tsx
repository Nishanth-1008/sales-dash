/* Reusable meshes that make up "THE STACK" 3D object.
 * Each part is a labelled segment (Workbook, Model, Canvas, Widgets, Views)
 * rendered as a box with a top accent ring. Hover scales + glows; click highlights.
 */

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ThreeElements } from '@react-three/fiber';
import type { Mesh, Object3D } from 'three';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

const PART_COLORS = ['#174c33', '#1f6443', '#2e7d57', '#7aa38d', '#c99a21'];

interface StackPartProps {
  index: number;
  name: string;
  /** Target vertical offset (from pose interpolation). */
  targetY: number;
  /** Target rotation around X. */
  targetRotX: number;
  /** Whether this part is currently highlighted (story-driven). */
  highlighted: boolean;
  /** Callback ref to register Object3D for leader-line projection. */
  partRef?: (el: Object3D | null) => void;
  onClick?: () => void;
}

export function StackPart({ index, targetY, targetRotX, highlighted, partRef, onClick }: StackPartProps) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<Mesh>(null);
  const trimRef = useRef<Mesh>(null);
  const isHovered = useRef(false);

  const color = PART_COLORS[index % PART_COLORS.length];
  const width = 2.2 - index * 0.14;
  const depth = 1.5 - index * 0.08;
  const height = 0.24;

  // Smooth springs: follow pose targets, breathe on hover, glow when highlighted.
  useFrame((state) => {
    const group = groupRef.current;
    const mesh = meshRef.current;
    if (!group || !mesh) return;
    const t = state.clock.getElapsedTime();

    const active = isHovered.current || highlighted;
    const scaleTarget = active ? 1.045 + Math.sin(t * 4) * 0.015 : 1;

    group.position.y = THREE.MathUtils.lerp(group.position.y, targetY, 0.14);
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, targetRotX, 0.14);
    group.scale.x = THREE.MathUtils.lerp(group.scale.x, scaleTarget, 0.14);
    group.scale.z = THREE.MathUtils.lerp(group.scale.z, scaleTarget, 0.14);

    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.emissive.set(active ? '#c99a21' : '#000000');
    mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, active ? 0.22 : 0, 0.14);

    const trim = trimRef.current;
    if (trim) {
      const tMat = trim.material as THREE.MeshStandardMaterial;
      tMat.color.set(active ? '#f0c446' : '#c99a21');
    }
  });

  const handleOver = (e: any) => {
    e.stopPropagation();
    isHovered.current = true;
    document.body.style.cursor = 'pointer';
  };
  const handleOut = () => {
    isHovered.current = false;
    document.body.style.cursor = 'auto';
  };

  return (
    <group
      ref={(el: THREE.Group | null) => {
        (groupRef as React.MutableRefObject<THREE.Group | null>).current = el;
        partRef?.(el);
      }}
      position={[0, targetY, 0]}
    >
      <mesh
        ref={meshRef}
        castShadow
        receiveShadow
        onPointerOver={handleOver}
        onPointerOut={handleOut}
        onPointerDown={(e: any) => {
          e.stopPropagation();
          onClick?.();
        }}
      >
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial
          color={color}
          roughness={0.32}
          metalness={0.22}
        />
      </mesh>
      <mesh ref={trimRef} position={[0, height / 2 + 0.014, 0]}>
        <boxGeometry args={[width + 0.02, 0.022, depth + 0.02]} />
        <meshStandardMaterial color="#c99a21" roughness={0.25} metalness={0.65} />
      </mesh>
    </group>
  );
}

/* Billboard text sprite used as a per-part label in 3D space. */
interface TextSpriteProps {
  label: string;
  index: number;
}

export function TextSprite({ label: _label, index: _index }: TextSpriteProps) {
  return null;
}
