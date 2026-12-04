import { describe, it, expect } from 'vitest';
import { migrateCanvasV1ToV2, COLS2, ROW_HEIGHT2, MARGIN2, BREAKPOINTS, canvasPxHeight, defaultCanvasV2 } from '../src/engine/canvas.js';

const v1 = {
  cols: 24, rowHeight: 30, margin: 10, activePage: 'p1', locked: false,
  pages: [{ id: 'p1', name: 'Overview', widgets: [{ id: 'w1', type: 'kpi', pos: { x: 3, y: 2, w: 5, h: 40 } }] }],
};

describe('canvas v2 migration', () => {
  it('migrates to 48×10×10 with pixel-identical geometry (x*2, y*2, w*2, h*2)', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    expect(v2.cols).toBe(COLS2);
    expect(v2.rowHeight).toBe(ROW_HEIGHT2);
    expect(v2.margin).toBe(MARGIN2);
    expect(v2.activePage).toBe('p1');
    expect(v2.pages[0].widgets[0].pos).toEqual({ x: 6, y: 4, w: 10, h: 80 });
  });

  it('preserves pixel height: v1 40h−10 equals v2 20h−10 after doubling rows', () => {
    const v1h = canvasPxHeight(40, { rowHeight: 30, margin: 10 }); // 40*40 - 10 = 1590
    const v2h = canvasPxHeight(80, { rowHeight: 10, margin: 10 }); // 80*20 - 10 = 1590
    expect(v1h).toBe(1590);
    expect(v2h).toBe(1590);
    expect(v1h).toBe(v2h);
  });

  it('defines desktop 48 / tablet 24 / phone 8 breakpoints', () => {
    expect(BREAKPOINTS).toEqual({ desktop: 48, tablet: 24, phone: 8 });
  });

  it('defaultCanvasV2 is a 48×10×10 canvas with one empty page', () => {
    const d = defaultCanvasV2();
    expect(d.cols).toBe(48); expect(d.rowHeight).toBe(10); expect(d.margin).toBe(10);
    expect(d.pages.length).toBe(1); expect(d.pages[0].widgets.length).toBe(0);
  });
});
