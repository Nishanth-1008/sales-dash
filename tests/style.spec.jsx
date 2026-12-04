import { describe, it, expect } from 'vitest';
import { compileStyle, resolveColor } from '../src/engine/style.js';

describe('compileStyle (part-based style model)', () => {
  const shell = { bg: { kind: 'solid', color: '#174c33' }, radius: 8, pad: 12, shadow: false, titleSize: 19, titleAlign: 'center' };

  it('emits --shell-<prop> vars with units and fallbacks', () => {
    const out = compileStyle({ shell, parts: {} });
    expect(out['--shell-bg']).toBe('#174c33');
    expect(out['--shell-radius']).toBe('8px');
    expect(out['--shell-pad']).toBe('12px');
    expect(out['--shell-shadow']).toBe('none');
    expect(out['--shell-title-fs']).toBe('19px');
    expect(out['--shell-title-align']).toBe('center');
  });

  it('resolves token:name → var(--color-name)', () => {
    expect(resolveColor({ kind: 'token', name: 'brand' })).toBe('var(--color-brand)');
    const out = compileStyle({ shell: { fg: { kind: 'token', name: 'ink' } }, parts: {} });
    expect(out['--shell-fg']).toBe('var(--color-ink)');
  });

  it('resolves gradient colorRef', () => {
    const g = { kind: 'gradient', stops: [{ offset: '0%', color: '#174c33' }, { offset: '100%', color: '#c99a21' }] };
    expect(resolveColor(g)).toBe('linear-gradient(#174c33 0%, #c99a21 100%)');
    const out = compileStyle({ shell: { border: { width: 2, color: g, style: 'dashed' } }, parts: {} });
    expect(out['--shell-border']).toBe('2px dashed linear-gradient(#174c33 0%, #c99a21 100%)');
  });

  it('applies per-part styles with --<part>-<prop> prefix and border none fallback', () => {
    const out = compileStyle({
      shell: { bg: { kind: 'solid', color: '#fff' } },
      parts: { kpi: { border: 'none', pad: 4 }, title: { fg: { kind: 'solid', color: '#000' } } },
    });
    expect(out['--kpi-border']).toBe('1px solid transparent');
    expect(out['--kpi-pad']).toBe('4px');
    expect(out['--title-fg']).toBe('#000');
  });

  it('omits unset props and is deterministic/pure', () => {
    const a = compileStyle({ shell: { bg: { kind: 'solid', color: '#174c33' } }, parts: {} });
    const b = compileStyle({ shell: { bg: { kind: 'solid', color: '#174c33' } }, parts: {} });
    expect(a).toEqual(b);
    expect(Object.keys(a).length).toBe(1); // only --shell-bg
  });
});
