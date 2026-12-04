import { describe, it, expect } from 'vitest';
import { migrateCanvasV1ToV2, defaultCanvasV2, deriveTablet, derivePhone, applyBreakpointOverrides, BREAKPOINTS, canvasPxHeight, clampWidget } from '../src/engine/canvas.ts';

const v1 = {
  cols: 24, rowHeight: 30, margin: 10, activePage: 'p1', locked: false,
  pages: [{
    id: 'p1', name: 'Overview',
    widgets: [
      { id: 'w1', type: 'kpi', title: 'KPI', cfg: {}, pos: { x: 0, y: 0, w: 5, h: 4 }, style: {} },
      { id: 'w2', type: 'matrix', title: 'Matrix', cfg: {}, pos: { x: 5, y: 1, w: 8, h: 10 }, style: {} },
      { id: 'w3', type: 'text', title: 'Text', cfg: {}, pos: { x: 18, y: 0, w: 6, h: 3 }, style: {} },
    ],
  }],
};

describe('canvas v2 migration (pixel-exact)', () => {
  it('migrates v1 24×30×10 to v2 48×10×10 with pixel-identical geometry', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    expect(v2.cols).toBe(48);
    expect(v2.rowHeight).toBe(10);
    expect(v2.margin).toBe(10);
    expect(v2.activePage).toBe('p1');

    // w1: v1 pos {0,0,5,4} → v2 pos {0,0,10,8}
    const w1 = v2.pages[0].widgets.find((w) => w.id === 'w1');
    expect(w1.pos).toEqual({ x: 0, y: 0, w: 10, h: 8 });

    // w2: v1 pos {5,1,8,10} → v2 pos {10,2,16,20}
    const w2 = v2.pages[0].widgets.find((w) => w.id === 'w2');
    expect(w2.pos).toEqual({ x: 10, y: 2, w: 16, h: 20 });

    // w3: v1 pos {18,0,6,3} → v2 pos {36,0,12,6}
    const w3 = v2.pages[0].widgets.find((w) => w.id === 'w3');
    expect(w3.pos).toEqual({ x: 36, y: 0, w: 12, h: 6 });
  });

  it('pixel height is identical: v1 h units = h*30+(h-1)*10 = 40h-10; v2 2h units = 2h*10+(2h-1)*10 = 40h-10', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    for (const w of v1.pages[0].widgets) {
      const v1h = canvasPxHeight(w.pos.h, { rowHeight: 30, margin: 10 });
      const w2 = v2.pages[0].widgets.find((x) => x.id === w.id);
      const v2h = canvasPxHeight(w2.pos.h, { rowHeight: 10, margin: 10 });
      expect(v2h).toBe(v1h);
    }
  });

  it('pixel width is identical: v1 w units = w*30+(w-1)*10 = 40w-10; v2 2w units = 2w*10+(2w-1)*10 = 40w-10', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    for (const w of v1.pages[0].widgets) {
      const v1w = canvasPxHeight(w.pos.w, { rowHeight: 30, margin: 10 });
      const w2 = v2.pages[0].widgets.find((x) => x.id === w.id);
      const v2w = canvasPxHeight(w2.pos.w, { rowHeight: 10, margin: 10 });
      expect(v2w).toBe(v1w);
    }
  });

  it('default canvas v2 is empty Overview page with 48×10×10', () => {
    const c = defaultCanvasV2();
    expect(c.cols).toBe(48); expect(c.rowHeight).toBe(10); expect(c.margin).toBe(10);
    expect(c.pages.length).toBe(1); expect(c.pages[0].name).toBe('Overview'); expect(c.pages[0].widgets).toEqual([]);
  });
});

describe('breakpoint derivation (spec 4.7)', () => {
  it('tablet halves x and w with floor/ceil, clamps into 24 cols', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    const t = deriveTablet(v2);
    expect(t.cols).toBe(BREAKPOINTS.tablet); // 24

    const w1 = t.pages[0].widgets.find((w) => w.id === 'w1');
    // x=floor(0/2)=0, w=max(2,ceil(10/2))=max(2,5)=5
    expect(w1.pos).toEqual({ x: 0, y: 0, w: 5, h: 8 });

    const w2 = t.pages[0].widgets.find((w) => w.id === 'w2');
    // x=floor(10/2)=5, w=max(2,ceil(16/2))=8 → x=5, w=8 fits (5+8=13 ≤ 24)
    expect(w2.pos).toEqual({ x: 5, y: 2, w: 8, h: 20 });

    const w3 = t.pages[0].widgets.find((w) => w.id === 'w3');
    // x=floor(36/2)=18, w=max(2,ceil(12/2))=6 → x=18, w=6 fits (18+6=24 ≤ 24)
    expect(w3.pos).toEqual({ x: 18, y: 0, w: 6, h: 6 });
  });

  it('tablet clamps x so widget stays within 24 columns', () => {
    const wide = migrateCanvasV1ToV2({
      cols: 24, rowHeight: 30, margin: 10, activePage: 'p1', locked: false,
      pages: [{ id: 'p1', name: 'Overview', widgets: [{ id: 'big', type: 'table', cfg: {}, pos: { x: 20, y: 0, w: 8, h: 4 } }] }],
    });
    const t = deriveTablet(wide);
    const big = t.pages[0].widgets[0];
    // x=floor(40/2)=20, w=max(2,ceil(16/2))=8 → 20+8=28 > 24, clamp x to 16
    expect(big.pos.x).toBe(16);
    expect(big.pos.w).toBe(8);
  });

  it('phone sorts by (y,x), w=4 if desktop w<=12 else 8, h=desktop h for kpi/text else max(h,28)', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    const p = derivePhone(v2);
    expect(p.cols).toBe(BREAKPOINTS.phone); // 8

    const w1 = p.pages[0].widgets.find((w) => w.id === 'w1'); // kpi, desktop w=10 <= 12 → w=4, h=8 (kpi keeps h)
    expect(w1.pos.w).toBe(4); expect(w1.pos.h).toBe(8);

    const w2 = p.pages[0].widgets.find((w) => w.id === 'w2'); // matrix, desktop w=16 > 12 → w=8, h=max(20,28)=28
    expect(w2.pos.w).toBe(8); expect(w2.pos.h).toBe(28);

    const w3 = p.pages[0].widgets.find((w) => w.id === 'w3'); // text, desktop w=12 <= 12 → w=4, h=6 (text keeps h)
    expect(w3.pos.w).toBe(4); expect(w3.pos.h).toBe(6);
  });

  it('phone stacks rows: two widgets per row, y advances', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    const p = derivePhone(v2);
    // sort by (y,x): w1(0,0), w3(0,36), w2(2,10) → row 0: w1(x=0,w=4), w3(x=4,w=4) → x=8, row advances by h=6
    // row 1: w2(x=0,w=8,h=28)
    const w1 = p.pages[0].widgets.find((w) => w.id === 'w1');
    const w2 = p.pages[0].widgets.find((w) => w.id === 'w2');
    const w3 = p.pages[0].widgets.find((w) => w.id === 'w3');
    expect(w1.pos.y).toBe(0); expect(w3.pos.y).toBe(0); expect(w2.pos.y).toBe(6);
  });

  it('applyBreakpointOverrides fills explicit overrides and leaves derived positions otherwise', () => {
    const v2 = migrateCanvasV1ToV2(v1);
    const withOverrides = {
      ...v2,
      pages: v2.pages.map((pg) => ({
        ...pg,
        breakpoints: { tablet: { w1: { x: 1, y: 1, w: 3, h: 4 } } },
      })),
    };
    const t = applyBreakpointOverrides(withOverrides, 'tablet');
    const w1 = t.pages[0].widgets.find((w) => w.id === 'w1');
    expect(w1.pos).toEqual({ x: 1, y: 1, w: 3, h: 4 });
    // w2 has no override → derived tablet position
    const w2 = t.pages[0].widgets.find((w) => w.id === 'w2');
    expect(w2.pos).toEqual({ x: 5, y: 2, w: 8, h: 20 });
  });
});
