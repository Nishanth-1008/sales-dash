/* Reusable meshes that make up "THE STACK" 3D object.
 * Each part is a labelled segment (Workbook, Model, Canvas, Widgets, Views)
 * rendered as a box with a top accent ring.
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

const PART_COLORS = ['#174c33', '#236b49', '#7aa38d', '#c99a21', '#1e5e40'];

interface StackPartProps {
  index: number;
  name: string;
  /** Target vertical offset (from pose interpolation). */
  targetY: number;
  /** Target rotation around X. */
  targetRotX: number;
  /** Whether this part is currently highlighted. */
  highlighted: boolean;
  onClick?: () => void;
}

export function StackPart({ index, name, targetY, targetRotX, highlighted, onClick }: StackPartProps) {
  const meshRef = useRef<Mesh>(null);
  const accentRef = useRef<Mesh>(null);

  // Smoothly follow pose-driven targets.
  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.position.y = THREE.MathUtils.lerp(mesh.position.y, targetY, 0.15);
    mesh.rotation.x = THREE.MathUtils.lerp(mesh.rotation.x, targetRotX, 0.15);
    const accent = accentRef.current;
    if (accent) {
      accent.position.y = 0.57;
      accent.scale.z = THREE.MathUtils.lerp(accent.scale.z, highlighted ? 1.15 : 1, 0.15);
    }
  });

  const color = PART_COLORS[index % PART_COLORS.length];

  return (
    <group position={[0, 0, index * 0.02]}>
      <mesh
        ref={meshRef}
        position={[0, 0, 0]}
        castShadow
        receiveShadow
        onPointerOver={(e: any) => e.stopPropagation()}
        onPointerDown={onClick}
      >
        <boxGeometry args={[0.95, 1.1, 0.95]} />
        <meshStandardMaterial
          color={highlighted ? '#c99a21' : color}
          roughness={0.25}
          metalness={0.2}
        />
      </mesh>
      <mesh ref={accentRef} position={[0, 0.57, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.48, 0.52, 32]} />
        <meshStandardMaterial color={highlighted ? '#b88b1e' : color} />
      </mesh>
      <TextSprite label={name} index={index} />
    </group>
  );
}

/* Billboard text sprite used as a per-part label in 3D space. */
interface TextSpriteProps {
  label: string;
  index: number;
}

export function TextSprite({ label, index }: TextSpriteProps) {
  const spriteRef = useRef<THREE.Sprite>(null);

  // Create canvas texture once.
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(246, 250, 247, 0.95)';
  ctx.font = 'bold 24px Fira Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 48);
  ctx.fillStyle = 'rgba(23, 76, 51, 0.9)';
  ctx.font = '12px Fira Sans, sans-serif';
  ctx.fillText(`PART ${index + 1}`, 128, 72);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;

  return (
    <sprite ref={spriteRef} position={[0, 0.85, 0.6]} scale={[1.6, 0.7, 1]}>
      <spriteMaterial map={tex} transparent opacity={0.95} />
    </sprite>
  );
}
