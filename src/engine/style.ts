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
  if (!c) return '';
  if (typeof c === 'string') return c;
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

/** Detect whether a style object is already in part-based WidgetStyle format. */
export function isWidgetStyleV2(s: Record<string, unknown> | undefined): boolean {
  return Boolean(s && (s.shell || s.parts));
}

/** Migrate a legacy flat style object `{bg, fg, radius, pad, titleSize, titleAlign, border, shadow, hideTitle}` to part-based WidgetStyle. Idempotent. */
export function migrateStyleToV2(s: Record<string, unknown> | undefined): WidgetStyle {
  if (!s) return { shell: {}, parts: {} };
  if (isWidgetStyleV2(s)) return s as unknown as WidgetStyle;
  const shell: PartStyle = {};
  if (s.bg) shell.bg = { kind: 'solid', color: String(s.bg) };
  if (s.fg) shell.fg = { kind: 'solid', color: String(s.fg) };
  if (s.radius != null) shell.radius = Number(s.radius);
  if (s.pad != null) shell.pad = Number(s.pad);
  if (s.titleSize) shell.titleSize = Number(s.titleSize);
  if (s.titleAlign) shell.titleAlign = String(s.titleAlign);
  if (s.border === 'none') shell.border = 'none';
  else if (s.border === 'accent') shell.border = { width: 2, color: { kind: 'token', name: 'accent' }, style: 'solid' };
  else if (s.border) shell.border = { width: 1, color: { kind: 'solid', color: String(s.border) }, style: 'solid' };
  if (s.shadow === false) shell.shadow = false;
  // hideTitle is a display toggle preserved on the style object for consumers.
  if (s.hideTitle !== undefined) { (shell as any).hideTitle = s.hideTitle; }
  const result: WidgetStyle = { shell, parts: {} };
  if (s.hideTitle !== undefined) (result as any).hideTitle = s.hideTitle;
  return result;
}
