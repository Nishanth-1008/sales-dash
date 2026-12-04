/* Pose definitions and scroll-progress math for the scroll-driven story.
 *
 * Each pose describes a target configuration of "THE STACK" 3D object at a
 * given point in the scroll range. As the user scrolls through the story
 * section, the stack interpolates between poses (including an "explode"
 * state where parts separate).
 */

export type PoseName = 'intake' | 'model' | 'canvas' | 'view' | 'insight';

export interface Pose {
  name: PoseName;
  /** Scroll progress (0-1) at which this pose becomes the target. */
  at: number;
  /** Explode factor: 0 = stacked tight, 1 = fully separated. */
  explode: number;
  /** Overall stack scale. */
  scale: number;
  /** Rotation around Y (radians). */
  rotY: number;
  /** Per-part vertical offsets (indexed by part index). */
  partY: number[];
  /** Per-part rotation around X (radians). */
  partRotX: number[];
}

/** Poses ordered by scroll progress. The stack interpolates between adjacent poses. */
export const POSES: Pose[] = [
  {
    name: 'intake',
    at: 0.00,
    explode: 0.0,
    scale: 1.0,
    rotY: 0.0,
    partY: [-0.84, -0.42, 0, 0.42, 0.84],
    partRotX: [0, 0, 0, 0, 0],
  },
  {
    name: 'model',
    at: 0.25,
    explode: 0.35,
    scale: 1.03,
    rotY: 0.35,
    partY: [-1.15, -0.57, 0, 0.57, 1.15],
    partRotX: [0.03, 0.015, 0, -0.015, -0.03],
  },
  {
    name: 'canvas',
    at: 0.50,
    explode: 0.65,
    scale: 1.06,
    rotY: 0.75,
    partY: [-1.45, -0.72, 0, 0.72, 1.45],
    partRotX: [0.05, 0.025, 0, -0.025, -0.05],
  },
  {
    name: 'view',
    at: 0.75,
    explode: 0.85,
    scale: 1.08,
    rotY: 1.2,
    partY: [-1.75, -0.88, 0, 0.88, 1.75],
    partRotX: [0.06, 0.03, 0, -0.03, -0.06],
  },
  {
    name: 'insight',
    at: 1.00,
    explode: 1.0,
    scale: 1.1,
    rotY: 1.65,
    partY: [-2.05, -1.02, 0, 1.02, 2.05],
    partRotX: [0.08, 0.04, 0, -0.04, -0.08],
  },
];

/** Number of parts in the stack. */
export const STACK_PART_COUNT = 5;

/** Clamp a value between min and max. */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

/** Linear interpolation between a and b by factor t (0-1). */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Given a scroll progress (0-1), return the interpolated pose and the index
 *  of the active zone (the pose whose `at` is <= progress and closest to it). */
export function poseAt(progress: number): {
  pose: Pose;
  zone: number;
  t: number; // interpolation factor between zone and zone+1 (0-1)
} {
  const p = clamp(progress, 0, 1);
  let zone = 0;
  for (let i = POSES.length - 1; i >= 0; i--) {
    if (p >= POSES[i].at) {
      zone = i;
      break;
    }
  }
  const next = zone + 1;
  let t = 0;
  if (next < POSES.length) {
    const segStart = POSES[zone].at;
    const segEnd = POSES[next].at;
    const segLen = segEnd - segStart;
    t = segLen > 0 ? clamp((p - segStart) / segLen, 0, 1) : 0;
  }
  const pose = next < POSES.length ? interpolatePose(POSES[zone], POSES[next], t) : POSES[zone];
  return { pose, zone, t };
}

/** Interpolate between two poses by factor t (0-1). */
export function interpolatePose(a: Pose, b: Pose, t: number): Pose {
  const eased = t * t * (3 - 2 * t); // smoothstep
  return {
    name: b.name,
    at: b.at,
    explode: lerp(a.explode, b.explode, eased),
    scale: lerp(a.scale, b.scale, eased),
    rotY: lerp(a.rotY, b.rotY, eased),
    partY: a.partY.map((y, i) => lerp(y, b.partY[i], eased)),
    partRotX: a.partRotX.map((r, i) => lerp(r, b.partRotX[i], eased)),
  };
}
