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

const PART_COLORS = ['#174c33', '#236b49', '#7aa38d', '#c99a21', '#1e5e40'];

interface StackPartProps {
  index: number;
  name: string;
  /** Target vertical offset (from pose interpolation). */
  targetY: number;
  /** Target rotation around X. */
  targetRotX: number;
  /** Whether this part is currently highlighted (story-driven). */
  highlighted: boolean;
  onClick?: () => void;
}

export function StackPart({ index, name, targetY, targetRotX, highlighted, onClick }: StackPartProps) {
  const meshRef = useRef<Mesh>(null);
  const accentRef = useRef<Mesh>(null);
  const isHovered = useRef(false);

  const color = PART_COLORS[index % PART_COLORS.length];
  const baseY = targetY;

  // Smooth springs: follow pose targets, breathe on hover, glow when highlighted.
  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = state.clock.getElapsedTime();

    // Breathe: gentle scale pulse when hovered or highlighted.
    const breathe = (isHovered.current || highlighted) ? 1 + Math.sin(t * 4) * 0.04 : 1;
    const targetScaleY = breathe;

    mesh.position.y = THREE.MathUtils.lerp(mesh.position.y, baseY, 0.15);
    mesh.rotation.x = THREE.MathUtils.lerp(mesh.rotation.x, targetRotX, 0.15);
    mesh.scale.z = THREE.MathUtils.lerp(mesh.scale.z, targetScaleY, 0.15);
    mesh.scale.x = THREE.MathUtils.lerp(mesh.scale.x, targetScaleY, 0.15);

    const accent = accentRef.current;
    if (accent) {
      accent.position.y = 0.57;
      accent.scale.z = THREE.MathUtils.lerp(accent.scale.z, highlighted || isHovered.current ? 1.25 : 1, 0.15);
      // Hover glow: shift material color toward accent gold.
      const mat = accent.material as THREE.MeshStandardMaterial;
      mat.color.setHex(isHovered.current || highlighted ? 0xb88b1e : (color as unknown as number));
    }
  });

  const handleOver = () => {
    isHovered.current = true;
    const mat = meshRef.current?.material as THREE.MeshStandardMaterial | undefined;
    if (mat) mat.color.set('#c99a21');
  };
  const handleOut = () => {
    isHovered.current = false;
    const mat = meshRef.current?.material as THREE.MeshStandardMaterial | undefined;
    if (mat) mat.color.set(color);
  };

  return (
    <group position={[0, 0, index * 0.02]}>
      <mesh
        ref={meshRef}
        position={[0, 0, 0]}
        castShadow
        receiveShadow
        onPointerOver={handleOver}
        onPointerOut={handleOut}
        onPointerDown={(e: any) => {
          e.stopPropagation();
          onClick?.();
        }}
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
  ctx.font = 'bold 26px Fira Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 48);
  ctx.fillStyle = 'rgba(23, 76, 51, 0.9)';
  ctx.font = '13px Fira Sans, sans-serif';
  ctx.fillText(`PART ${index + 1}`, 128, 72);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;

  return (
    <sprite ref={spriteRef} position={[0, 0.85, 0.6]} scale={[1.7, 0.75, 1]}>
      <spriteMaterial map={tex} transparent opacity={0.95} />
    </sprite>
  );
}
