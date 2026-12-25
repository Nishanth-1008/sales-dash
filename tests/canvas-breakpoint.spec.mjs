import { describe, it, expect } from 'vitest';
import { derivePhone, deriveTablet, applyBreakpointOverrides, BREAKPOINTS } from '../src/engine/canvas';

const canvas = { cols: 48, rowHeight: 10, margin: 10, activePage: 'p1', locked: false, pages: [{ id: 'p1', name: 'Overview', widgets: [{ id: 'w1', type: 'kpi', title: 'x', cfg: {}, pos: { x: 40, y: 0, w: 8, h: 4 }, style: undefined }] }] };

describe('canvas breakpoints', () => {
  it('derives a phone (8-col) layout that clamps widgets into 8 cols', () => {
    const out = derivePhone(canvas);
    expect(out.cols).toBe(8);
    expect(out.pages[0].widgets[0].pos.w).toBeLessThanOrEqual(8);
    expect(out.pages[0].widgets[0].pos.x).toBeLessThanOrEqual(0);
  });
  it('derives a tablet (24-col) layout that halves positions and clamps', () => {
    const out = deriveTablet(canvas);
    expect(out.cols).toBe(24);
    expect(out.pages[0].widgets[0].pos.x).toBe(20);
    expect(out.pages[0].widgets[0].pos.w).toBe(4);
  });
  it('applyBreakpointOverrides falls back to derived positions when no overrides stored', () => {
    const out = applyBreakpointOverrides(canvas, 'phone');
    expect(out.cols).toBe(8);
  });
});
