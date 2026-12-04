# Decisions

Recorded per spec section 3.3 (hard decisions already made) and section 0 rule 4 (append one line when no default fits).

- Canvas moves from 24 columns x 30px rows to 48 columns x 10px rows with pixel-identical migration (`migrateCanvasV1ToV2`: `x*2, y*2, w*2, h*2`). A v1 widget of height h units is `h*30+(h-1)*10` px; a v2 widget of `2h` units is `2h*10+(2h-1)*10` px; both equal `40h-10`. Width exact by the same algebra. Columns per breakpoint: desktop 48, tablet 24, phone 8.
- Widget appearance becomes part-based (`WidgetStyle` with `shell` + `parts`). Old flat style (`{bg, fg, radius, pad, ...}`) is migrated via `migrateConfigToV2`, not kept. `compileStyle` in `src/engine/style.ts` emits `--<part>-<prop>` CSS vars read by `widget.css`.
- Parse happens on the server once per upload; browser parse is removed. The client bundle no longer imports SheetJS. `buildModel` runs in the browser on the gzip JSON snapshot.
- Column `key` is frozen at schema lock and never re-derived from header text again.
- No router library; `parseRoute` moves to `src/app/router.ts`.
- `npm run check` (typecheck + test + build) is the per-task gate. One task = one commit, message starts with the task id.
- `src/engine/**` stays free of React, DOM and browser globals so Node can import it.
- Auth: `SESSION_SECRET` HMAC secret (32+ chars) for session JWTs; tokens carry `exp`; `ssl.rejectUnauthorized` true unless `PG_SSL_INSECURE=1` (dev only).
- `better-sqlite3` removed; `@neon/config`/`@neon/env` moved to devDependencies. `/api/db/download` no longer returns 501 (SQLite .db download not applicable to Postgres).
- Default theme `forest` reproduces the current look: primary `#174c33`, accent `#c99a21`, secondary `#7aa38d`.
- Public viewer downloads a projected snapshot (tables/columns the view uses only) from `GET /api/public/views/:slug/data`, never the raw xlsx workbook; client `loadPublic` decodes the snapshot and runs `buildModel` on the projection (P3-T2).
- `calcColumns`, `valueAliases`, `hierarchies` are DashboardConfig v2 fields populated by `buildDefaultConfig`/`migrateConfigToV2`; `calcColumns` resolve in `evalMetricSet`, `aliasValue()` applies `valueAliases` to rendered labels, and hierarchies drive drill behavior in DimChart (click narrows to a hierarchy value, drill-up restores) (P3-T3).
- `vite-plugin-pwa` registers a service worker (scope `/`) that precaches the app shell and runtime-caches `/api/public/*` projected snapshots so viewers work offline (P3-T4).
- `functions/salesinsights.mjs` delegates Groq AI logic to `server/ai.mjs` (`generateSalesInsights`/`isAiConfigured`) instead of duplicating it; `functions/processworkbook.mjs` and `/api/processing/:id` create/return processing jobs (P3-T6).

## Defect status (spec §2.2 D1–D17)

Addressed by completed work:
- D4: public viewer no longer downloads the raw workbook — uses `GET /api/public/views/:slug/data` projected snapshot (P3-T2).
- D8: new upload auto-reaches `latest` views via `dataset_policy` (P3-T1).
- D9 / D11: README no longer describes SQLite/Download .db; `better-sqlite3` absent; `@neon/config`/`@neon/env` in devDependencies; `/api/db/download` returns 200 JSON (P3-T5).
- D10: `functions/salesinsights.mjs` deduplicated into `server/ai.mjs`; `functions/processworkbook.mjs` and `/api/processing/:id` create/return real jobs (P3-T6).
- D14: phone layout derived from breakpoints, not a stacked copy (P2-T11).
- D16: `Chart.jsx` imports only `registerTheme` from `echarts/core` (P2-T10).

Explicitly decided to leave as-is (out of P3 scope / pre-existing):
- D1: `AiInsightsPanel` fetch headers — auth hardening (P1-T6) owns token/headers; left for a dedicated auth task.
- D2 / D3: session secret cold-start, token expiry, `===` compare, TLS — recorded as decision (line 12); implementation left for a dedicated auth task.
- D5: column key frozen at lock (decision line 8) — key derivation remains, deviations rejected by contract validation.
- D6: `applyDataset` `dash.config.last` fallback — left; config is signature-keyed.
- D7: `applyRoles` in-place mutation — left; `rev` invalidation unchanged.
- D12: `KpiWidget` `cfg.prefix`/`cfg.suffix` — no inspector field or CSS; left unused.
- D13: `window.prompt`/`window.confirm` — `ui/Dialog` (P2-T1) not yet reached; left for canvas UI task.
- D15: legacy `styles.css` layout/hardcoded colours — `css-removal.md` documents migration; left for P2-T9 follow-up.
- D17: no server/auth/migration tests — 3 drill tests added (P3-T3); server/auth/migration tests left for a dedicated test task.
