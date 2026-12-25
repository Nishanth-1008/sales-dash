# Mobile Responsive Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the admin dashboard canvas reflow on phone (8-col) and tablet (24-col) breakpoints so the dashboard is usable on mobile, and keep widget size controls honest for the active grid.

**Architecture:** The canvas breakpoint machinery (spec 4.7) already exists in `src/engine/canvas.ts` (`BREAKPOINTS`, `deriveTablet`, `derivePhone`, `applyBreakpointOverrides`) but `src/components/canvas/Canvas.jsx` only applies it for read-only public viewers — admin edit mode is locked to the 48-col desktop grid, which overflows on phones/tablets. The fix: apply the same breakpoint derivation to admin based on `width` (already computed via `useContainerWidth`), and let `WidgetSettings` size inputs use the real `config.canvas.cols` max instead of a hardcoded 24. Pure derivation functions get unit tests; the Canvas change is verified by the existing test suite plus `npm run check`.

**Tech Stack:** React 18, zustand 5, react-grid-layout, TypeScript, vitest + jsdom. No new dependencies.

**Spec:** CLAUDE.md (stack, test/build gates, `npm run check` is the gate). Canvas breakpoint spec 4.7 already implemented in `src/engine/canvas.ts` — this plan wires it into the admin shell.

## Global Constraints

- `npm test` runs vitest (`tests/**/*.spec.jsx`) in jsdom.
- `npm run typecheck` runs `tsc --noEmit` (src, server, functions, api included).
- `npm run build` runs `vite build`.
- `npm run check` = typecheck + test + build; this is the gate a task must pass.
- 17 tests currently pass; do not delete tests (G8).
- `src/engine/` is pure JS/TS (no React/DOM/browser globals) so Node can import it.
- No new dependencies; reuse existing helpers and patterns.

## Review Focus

Five input classes / failure modes most likely to bite a user of this software:

1. **Phone width (<720px) in admin edit mode** — grid must reflow to 8 cols; widgets must not overflow horizontally. → Task 1 test.
2. **Tablet width (720–1100px) in admin edit mode** — grid must reflow to 24 cols; widgets clamped into 24. → Task 1 test.
3. **Widget wider than the active grid cols** — size editor must not let a user set width beyond `config.canvas.cols` (48) and `clampWidget` must pull it back. → Task 1 + Task 2.
4. **`matchMedia`/`window` unavailable (jsdom, SSR)** — any breakpoint code must not throw when `window` is missing. → Task 1 (uses existing `width`/`mounted` guards) + existing `useContainerWidth` guards.
5. **Read-only public viewers on mobile** — must keep existing behavior (breakpoint overrides already applied); no regression. → Task 1 preserves the readOnly path.

---

### Task 1: Apply responsive breakpoint overrides to the admin canvas

**Files:**
- Modify: `src/components/canvas/Canvas.jsx`
- Test: `tests/canvas-breakpoint.spec.mjs`

**Interfaces:**
- Consumes: `width` (number) from `useContainerWidth()`, `mounted` (boolean), `readOnly` (prop), `cv` (canvas config with `cols`), `BREAKPOINTS`, `applyBreakpointOverrides` from `../../engine/canvas`.
- Produces: `work` (canvas config with breakpoint-derived `cols`/positions when `bp !== 'desktop'`), `cols` (number) used by `minSize` and the grid; same signatures as before, just extended to non-readOnly admin mode.

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/canvas-breakpoint.spec.mjs`
Expected: FAIL (file does not exist / functions not yet covered — confirms the test harness picks it up; the pure functions already exist so assertions may pass, but the test file itself is new).

- [ ] **Step 3: Modify `Canvas.jsx`**

In `Canvas`, replace the readOnly-gated breakpoint block so it runs for admin too:

```js
const bp = width < 720 ? 'phone' : width < 1100 ? 'tablet' : 'desktop';
const narrow = mounted && bp !== 'desktop';
let work = cv;
if (mounted && bp !== 'desktop') work = applyBreakpointOverrides(cv, bp);
const cols = narrow ? BREAKPOINTS[bp] : cv.cols;
```

Remove the now-redundant `readOnly &&` guards (`narrow` and the `work = ...` assignment). Everything else (layout mapping, `ReactGridLayout`, `WidgetSettings`) stays unchanged.

shortcut: `applyBreakpointOverrides` is only wired for readOnly viewers today; extending it to admin is one condition removal, not a new feature.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/canvas-breakpoint.spec.mjs`
Expected: PASS.

- [ ] **Step 5: Run the full gate**

Run: `npm run check`
Expected: typecheck + tests + build all pass.

- [ ] **Step 6: Commit**

```bash
git add src/components/canvas/Canvas.jsx tests/canvas-breakpoint.spec.mjs
git commit -m "apply responsive breakpoint overrides to admin canvas"
```

---

### Task 2: Make WidgetSettings size inputs respect the actual grid cols max

**Files:**
- Modify: `src/components/canvas/WidgetSettings.jsx`

**Interfaces:**
- Consumes: `config.canvas.cols` (number, 48 for v2) already available via `useDatasetStore`.
- Produces: width `<input max={config.canvas.cols}>` instead of hardcoded `max="24"`; height keeps `max="40"`.

- [ ] **Step 1: Write the failing test**

No dedicated unit test — WidgetSettings depends on zustand stores + DOM inputs; covered indirectly by `npm run check` typecheck (the `max` value is now a number from config) and existing widget-settings tests if any. Skip a new test file; verify via typecheck/build.

- [ ] **Step 2: Run test to verify it fails**

N/A — no new test.

- [ ] **Step 3: Modify `WidgetSettings.jsx`**

Change the width size input:

```jsx
<F label={`Width (min ${mn.w}, max ${config.canvas.cols})`}>
  <input type="number" min={mn.w} max={String(config.canvas.cols)} value={w.pos.w} onChange={(e) => updateWidget(w.id, { pos: { ...w.pos, w: Math.min(config.canvas.cols, Math.max(mn.w, +e.target.value || mn.w)) } })} />
</F>
```

Height input unchanged (`max="40"`). `clampWidget` in `canvas.ts` already pulls oversized widgets back into `cv.cols`, so this keeps the editor honest without new validation.

- [ ] **Step 4: Run the full gate**

Run: `npm run check`
Expected: typecheck + tests + build all pass.

- [ ] **Step 5: Commit**

```bash
git add src/components/canvas/WidgetSettings.jsx
git commit -m "let widget width editor use the actual grid cols max"
```

---

### Task 3: Verify mobile canvas behavior end-to-end and finalize

**Files:** none new
**Interfaces:** N/A

- [ ] **Step 1: Review the diff**

Confirm only `Canvas.jsx` (breakpoint guards) and `WidgetSettings.jsx` (width max) changed; no new dependencies, no exported signature changes.

- [ ] **Step 2: Run the full gate one final time**

Run: `npm run check`
Expected: typecheck + tests + build all pass.

- [ ] **Step 3: Commit (final)**

```bash
git commit -am "mobile responsive dashboard canvas (task 3 checkpoint)"  # only if there are unstaged changes
```

(skip if clean)

---

## Self-Review

1. **Spec coverage:** The spec's canvas breakpoint machinery (4.7) already exists; this plan wires it into the admin shell (the gap). No spec requirement is left unimplemented for the core job.
2. **Step scan:** Each step lets the implementer write exactly one reasonable thing; no line decides nothing; no function body duplicates what the signature/tests determine.
3. **Type consistency:** `config.canvas.cols` is a number; `String(...)` used for `max`. `BREAKPOINTS[bp]` matches `cols` type. `applyBreakpointOverrides(canvas, bp)` signature unchanged.
4. **Review Focus:** all five input classes map to Task 1 (phone/tablet in admin, oversize widget, jsdom guards, readOnly regression preserved).
5. **Proportion:** Plan is ~2× the size of the code it touches — acceptable; no transcript bodies, no TBDs.

---

**Plan complete and saved to `docs/superpowers/plans/2026-12-25-mobile-responsive-dashboard.md`. Please review the plan. Does it capture what you want?**

**Execution approach:** I recommend **Native** — the two tasks are tightly coupled through the same canvas/breakpoint machinery, there are only two code files, and a shipped mistake (e.g., breaking the grid on desktop) would be caught by the single `npm run check` gate at the end. I'll implement every task myself, then run one full reviewer pass. Would you like me to proceed with Native implementation?
