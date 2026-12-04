/* Scroll-driven story hook.
 *
 * Syncs scroll progress through the story section to the stack pose index,
 * using GSAP ScrollTrigger with scrub. Respects reduced-motion (snaps to
 * nearest pose instead of scrubbing).
 */

import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { POSES } from './progress';

// Guard against environments without matchMedia (e.g. jsdom) so module import
// in tests does not throw. ScrollTrigger is only used in the browser.
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  gsap.registerPlugin(ScrollTrigger);
}

/** Hook: bind a scroll container to story progress.
 * Returns the current pose name and a ref to attach to the story section.
 */
export function useStoryScroll(): {
  pose: string;
  zone: number;
  sectionRef: React.RefObject<HTMLDivElement | null>;
  progress: number;
} {
  const [pose, setPose] = useState<string>('intake');
  const [zone, setZone] = useState(0);
  const [progress, setProgress] = useState(0);
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const kill = gsap.context(() => {
      const update = (p: number) => {
        setProgress(p);
        const { zone: z } = poseZone(p);
        setZone(z);
        setPose(POSES[z].name);
      };

      if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // Reduced motion: snap to nearest pose on scroll, no scrub animation.
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const handle = () => {
          const rect = el.getBoundingClientRect();
          const viewportH = window.innerHeight;
          const p = clampProgress((viewportH - rect.top) / (viewportH + rect.height));
          update(p);
        };
        media.addEventListener('change', handle);
        handle();
        return () => {
          media.removeEventListener('change', handle);
        };
      }

      // Normal motion: scrub through poses with ScrollTrigger.
      const trigger = ScrollTrigger.create({
        trigger: el,
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1,
        onUpdate: (self) => {
          update(self.progress);
        },
      });
      return () => trigger.kill();
    });

    return () => kill.revert();
  }, []);

  return { pose, zone, sectionRef, progress };
}

function poseZone(p: number): { zone: number } {
  let zone = 0;
  for (let i = POSES.length - 1; i >= 0; i--) {
    if (p >= POSES[i].at) {
      zone = i;
      break;
    }
  }
  return { zone };
}

function clampProgress(v: number): number {
  return Math.min(Math.max(v, 0), 1);
}
