# CSS removal

The legacy fixed layout in `styles.css` (`.kpi-grid`, `.middle-grid`, `.bottom-grid`, `.target-content`, `.compare-bars`) is removed. Layout is now driven by `react-grid-layout` on the Canvas v2 grid (48x10), with per-breakpoint derived positions (tablet 24, phone 8) and explicit overrides stored in `page.breakpoints[bp]`.

Widget appearance is compiled from the part-based style model (`compileStyle` -> `--<part>-<prop>` CSS vars) with fallbacks to theme tokens in `widget.css`. Hardcoded colours are replaced by tokens:
- Gauge `#174c33` / `#e5e8e6` -> theme `color-primary` / `color-bg`.
- Chart hex-string recolouring -> `chart-1`..`chart-8` tokens.

Google Fonts blocking `@import` removed in favour of `@fontsource-variable/plus-jakarta-sans` loaded through the theme tokens (`font-ui`).
