/* Leader-line labels: projects 3D part positions to 2D screen space via
 * Vector3.project and draws connector lines plus text labels. Decorative
 * only — aria-hidden, no semantic information. */

import React, { useRef, useState, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Object3D } from 'three';
import type { RefObject } from 'react';

const STACK_PART_COUNT = 5;
const LABELS = ['Workbook', 'Model', 'Canvas', 'Widgets', 'Views'];

interface LeaderLabelsProps {
  partRefs: RefObject<Object3D>[];
}

export function LeaderLabels({ partRefs }: LeaderLabelsProps) {
  const { size, camera } = useThree();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const [width, setWidth] = useState(size.width);
  const [height, setHeight] = useState(size.height);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.width = width * window.devicePixelRatio;
    c.height = height * window.devicePixelRatio;
    const ctx = c.getContext('2d')!;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    ctxRef.current = ctx;
  }, [width, height]);

  const screenPos = new THREE.Vector3();

  useFrame(() => {
    const ctx = ctxRef.current;
    if (!ctx || !camera) return;

    ctx.clearRect(0, 0, width, height);

    partRefs.forEach((ref, i) => {
      const part = ref?.current;
      if (!part) return;

      // Get world position of the part.
      const worldPos = new THREE.Vector3();
      part.getWorldPosition(worldPos);

      // Project to normalized device coordinates (-1 to 1), then to screen.
      screenPos.copy(worldPos).project(camera);
      const x = ((screenPos.x + 1) / 2) * width;
      const y = ((1 - screenPos.y) / 2) * height;

      // Skip if behind camera.
      if (screenPos.z < -1 || screenPos.z > 1) return;

      const label = LABELS[i] ?? `Part ${i + 1}`;
      const lineY = y - 24;

      // Leader line from label to part position.
      ctx.beginPath();
      ctx.moveTo(x, lineY);
      ctx.lineTo(x, y - 8);
      ctx.strokeStyle = 'rgba(201, 154, 33, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Label dot.
      ctx.beginPath();
      ctx.arc(x, y - 8, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#c99a21';
      ctx.fill();

      // Label text.
      ctx.font = 'bold 12px Fira Sans, sans-serif';
      ctx.fillStyle = '#f6faf7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, lineY - 6);

      // Small label background pill.
      ctx.fillStyle = 'rgba(10, 10, 10, 0.75)';
      ctx.beginPath();
      ctx.roundRect(x - 42, lineY - 16, 84, 20, 6);
      ctx.fill();
    });
  });

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    />
  );
}
