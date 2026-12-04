/** Style model (spec 4.5). Compiles a WidgetStyle into React CSS properties.
 * Pure function: emit CSS custom properties --<part>-<prop>.
 */
import type { WidgetStyle, ColorRef, Fill, Edge } from './types';

type CSSVars = Record<string, string | number | undefined>;

/** Resolve a ColorRef: token:name -> var(--color-name), else as-is. */
export function resolveColor(ref: ColorRef | undefined): string | undefined {
  if (!ref) return undefined;
  if (ref.startsWith('token:')) return `var(--color-${ref.slice(6)})`;
  return ref;
}

/** Resolve a Fill to a CSS background value. */
export function resolveFill(fill: Fill | undefined): string | undefined {
  if (!fill) return undefined;
  if (fill.kind === 'solid') return resolveColor(fill.color);
  const stops = fill.stops.map((s) => `${resolveColor(s.color)} ${(s.at * 100).toFixed(0)}%`).join(', ');
  return `linear-gradient(${fill.angle}deg, ${stops})`;
}

/** Resolve an Edge to CSS border properties. */
export function resolveEdge(edge: Edge | undefined): { width?: string; color?: string; style?: string } {
  if (!edge) return {};
  return {
    width: `${edge.width}px`,
    color: resolveColor(edge.color),
    style: edge.style,
  };
}

/** Compile a WidgetStyle into CSS custom properties. */
export function compileStyle(style: WidgetStyle): CSSVars {
  const css: CSSVars = {};

  // Shell-level
  if (style.shell === 'card') css['--w-shell'] = 'card';
  else if (style.shell === 'flat') css['--w-shell'] = 'flat';
  else if (style.shell === 'outline') css['--w-shell'] = 'outline';
  else if (style.shell === 'glass') css['--w-shell'] = 'glass';
  else css['--w-shell'] = 'bare';

  // Parts
  for (const [part, ps] of Object.entries(style.parts)) {
    const p = (k: string, v: string | number | undefined) => { if (v !== undefined) css[`--${part}-${k}`] = String(v); };

    if (ps.font) p('font', ps.font);
    if (ps.size !== undefined) p('size', `${ps.size}px`);
    if (ps.weight !== undefined) p('weight', String(ps.weight));
    if (ps.italic !== undefined) p('italic', ps.italic ? 'italic' : 'normal');
    if (ps.underline !== undefined) p('underline', ps.underline ? 'underline' : 'none');
    if (ps.letterSpacing !== undefined) p('letter-spacing', `${ps.letterSpacing}px`);
    if (ps.lineHeight !== undefined) p('line-height', String(ps.lineHeight));
    if (ps.color !== undefined) p('color', resolveColor(ps.color) ?? '');
    if (ps.opacity !== undefined) p('opacity', String(ps.opacity));
    if (ps.align) p('align', ps.align);
    if (ps.fill !== undefined) {
      const bg = resolveFill(ps.fill);
      if (bg) p('fill', bg);
    }
    if (ps.border) {
      const edges = ['top', 'right', 'bottom', 'left'] as const;
      for (const e of edges) {
        const edge = ps.border[e];
        if (!edge) continue;
        const resolved = resolveEdge(edge);
        p(`border-${e}-width`, resolved.width);
        p(`border-${e}-color`, resolved.color);
        p(`border-${e}-style`, resolved.style);
      }
    }
    if (ps.radius !== undefined) p('radius', typeof ps.radius === 'number' ? `${ps.radius}px` : ps.radius.map((r) => `${r}px`).join(' '));
    if (ps.shadow) p('shadow', `var(--shadow-${ps.shadow})`);
    if (ps.padding !== undefined) p('padding', typeof ps.padding === 'number' ? `${ps.padding}px` : ps.padding.map((p) => `${p}px`).join(' '));
    if (ps.hidden !== undefined) p('hidden', ps.hidden ? 'none' : '');
  }

  return css;
}
