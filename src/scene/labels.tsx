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
  const { size, camera, gl } = useThree();
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const width = size.width;
  const height = size.height;

  useEffect(() => {
    const parent = gl.domElement.parentElement;
    if (!parent) return;
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.position = 'absolute';
    c.style.top = '0';
    c.style.left = '0';
    c.style.width = '100%';
    c.style.height = '100%';
    c.style.pointerEvents = 'none';
    const dpr = window.devicePixelRatio || 1;
    c.width = width * dpr;
    c.height = height * dpr;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctxRef.current = ctx;
    }
    parent.appendChild(c);
    return () => {
      ctxRef.current = null;
      c.remove();
    };
  }, [gl, width, height]);

  const worldPos = useRef(new THREE.Vector3());
  const screenPos = useRef(new THREE.Vector3());

  useFrame(() => {
    const ctx = ctxRef.current;
    if (!ctx || !camera) return;

    ctx.clearRect(0, 0, width, height);

    partRefs.forEach((ref, i) => {
      const part = ref?.current;
      if (!part) return;

      part.getWorldPosition(worldPos.current);
      screenPos.current.copy(worldPos.current).project(camera);
      const x = ((screenPos.current.x + 1) / 2) * width;
      const y = ((1 - screenPos.current.y) / 2) * height;

      if (screenPos.current.z < -1 || screenPos.current.z > 1) return;

      const label = LABELS[i] ?? `Part ${i + 1}`;
      const side = i % 2 === 0 ? -1 : 1;
      const labelX = x + side * 165;
      const labelY = y;

      // Leader line from part center to fanned-out label.
      ctx.beginPath();
      ctx.moveTo(x + side * 34, y);
      ctx.lineTo(labelX - side * 44, labelY);
      ctx.strokeStyle = 'rgba(201, 154, 33, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Anchor dot.
      ctx.beginPath();
      ctx.arc(x + side * 34, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#c99a21';
      ctx.fill();

      // Label background pill (drawn before text).
      ctx.fillStyle = 'rgba(12, 22, 17, 0.88)';
      ctx.beginPath();
      ctx.roundRect(labelX - 44, labelY - 12, 88, 24, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(201, 154, 33, 0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Label text.
      ctx.font = '600 12px Fira Sans, sans-serif';
      ctx.fillStyle = '#f6faf7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, labelX, labelY);
    });
  });

  return null;
}
