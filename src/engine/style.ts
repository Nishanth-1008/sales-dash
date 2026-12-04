/** Part-based style model (spec 4.4/4.5). Pure — no React/DOM/browser globals (G1). */

/** A color: a literal CSS color, a theme token, or a gradient. */
export type ColorRef =
  | { kind: 'solid'; color: string }
  | { kind: 'token'; name: string }
  | { kind: 'gradient'; stops: Array<{ offset: string; color: string }> };
export interface Fill { color: ColorRef; }
export interface Edge { width: number; color: ColorRef; style: 'solid' | 'dashed' | 'dotted'; }
export interface PartStyle {
  bg?: ColorRef; fg?: ColorRef; radius?: number; pad?: number;
  border?: Edge | 'none'; shadow?: boolean; titleSize?: number; titleAlign?: string;
}
export interface WidgetStyle { shell: PartStyle; parts: Record<string, PartStyle>; }

/** Resolve one ColorRef to a CSS value. token:name → var(--color-name). */
export function resolveColor(c: ColorRef): string {
  if (c.kind === 'token') return `var(--color-${c.name})`;
  if (c.kind === 'solid') return c.color;
  return `linear-gradient(${c.stops.map((s) => `${s.color} ${s.offset}`).join(', ')})`;
}

/** Compile a WidgetStyle into `--<part>-<prop>` CSS custom properties with fallbacks. Pure. */
export function compileStyle(style: WidgetStyle): Record<string, string> {
  const vars: Record<string, string> = {};
  const set = (part: string, prop: string, val: string | null | undefined) => { if (val != null && val !== '') vars[`--${part}-${prop}`] = val; };
  const part = (name: string, p: PartStyle | undefined) => {
    if (!p) return;
    set(name, 'bg', resolveColorMaybe(p.bg));
    set(name, 'fg', resolveColorMaybe(p.fg));
    if (p.radius != null) set(name, 'radius', `${p.radius}px`);
    if (p.pad != null) set(name, 'pad', `${p.pad}px`);
    if (p.border === 'none') set(name, 'border', '1px solid transparent');
    else if (p.border) set(name, 'border', `${p.border.width}px ${p.border.style} ${resolveColor(p.border.color)}`);
    if (p.shadow === false) set(name, 'shadow', 'none');
    if (p.titleSize) set(name, 'title-fs', `${p.titleSize}px`);
    if (p.titleAlign) set(name, 'title-align', p.titleAlign);
  };
  part('shell', style.shell);
  for (const [name, p] of Object.entries(style.parts || {})) part(name, p);
  return vars;
}
function resolveColorMaybe(c: ColorRef | undefined): string | null { return c ? resolveColor(c) : null; }
