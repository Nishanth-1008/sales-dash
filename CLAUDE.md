# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm install` — install dependencies
- `npm run dev` — start Vite dev server + the `/api/*` views API mounted as middleware (http://localhost:5173)
- `npm run build:start` — build (`vite build`) then serve on http://localhost:8787 (shareable with viewers)
- `ADMIN_PASSWORD=yourpassword npm start` — lock the admin side behind sign-in; without it anyone who can reach the server can edit
- `npm test` — run vitest (tests/**/*.spec.jsx) in jsdom
- `npx vitest run tests/<file>` — run a single test file
- `npm run typecheck` — `tsc --noEmit` (src, server, functions, api are included; old files may stay JS, allowJs is on)
- `npm run build` — `vite build`
- `npm run check` — typecheck + test + build (this is the gate a task must pass)

## Architecture (big picture)

**Stack:** React 18, Vite 6, zustand 5, ECharts 6 (via echarts-for-react), TanStack Table 8, SheetJS xlsx 0.18, pg, jose, zod, TypeScript. Server is one Node handler `handleApi(req, res)` used by Vite dev middleware, `server/index.mjs`, and Vercel `api/index.js`. Postgres (Neon) via `server/db.mjs`.

**Routes / entry points** (see `src/App.jsx` `parseRoute`):
- `/` — admin app: dashboard, Customize, Settings, Data Model, Views, Explorer
- `#/v/<slug>` — public read-only viewer (`src/PublicApp.jsx`)
- `#/preview/<id>` — admin preview of a saved view

**Key directories:**
- `src/engine/` — pure JS (no React/DOM/browser globals, so Node can import it): `parse.js` (SheetJS workbook parse → typed tables), `model.js` (buildModel: unpivots + relationships), `calc.js` (default config, metric eval, reconcileConfig), `query.js` (selection/filters/grouping), `canvas.js` (widget registry, canvas defaults, min sizes), `theme.js`, `util.js`, `report.js`, `storage.js` (IndexedDB workbook cache), `api.js` (client fetch to `/api/*`), `contract.ts` (schema contract types + validation). `parse.js` stays in engine but is imported by server code only.
- `src/store/dashboardStore.js` — Zustand store: dataset/config/filters/canvas/views/upload state; `applyDataset`, `applyRoles`, `reconcileConfig`, `loadPublic`, `saveViewFromCurrent`.
- `src/components/canvas/` — `Canvas.jsx`, `WidgetSettings.jsx`
- `src/components/panels/` — per-widget renderers (KpiWidget, Matrix, TargetComparison, DimChart, ChartWidget, TrendPanel, DailyPanel, PeriodChart, TableWidget, TextWidget) + `shared.js`
- `src/components/common/` — shared UI (Chart, MultiSelect, Panel, ThemeToggle)
- `src/views/` — admin pages (DashboardView, ModelView, SettingsView, ViewsView, QualityView, ExplorerView, AiInsightsView)
- `src/PublicApp.jsx` — public viewer; loads spec + projected data, strips admin controls
- `server/` — `api.mjs` (router + handlers), `db.mjs` (pg Pool + schema init), `snapshot.mjs` (gzip JSON encode/decode + projection), `storage.mjs` (object storage), `ai.mjs` (Groq insights), `index.mjs` (HTTP server), `migrate-workbooks.mjs`
- `tests/` — vitest specs (app.spec.jsx, features.spec.jsx, engine.test.mjs, sth.test.mjs)

**Data flow:** Admin uploads an xlsx → browser parses (`makeDataset = buildModel(parseWorkbook(...))`) → config stored in localStorage as `dash.config.<signature>`. A view pins a `workbook_id` and embeds a full `spec`; viewers get `GET /api/public/views/:slug` (spec) and `/:slug/data` (projected snapshot: only tables/columns the view uses). The bundled workbook is `public/STH_Working.xlsb`.

**Invariant (spec section 1):** the uploaded workbook keeps the same structure every day (sheets, blocks, headers, column order); only values and row counts change. Setup persists across uploads; uploads are validated against a frozen schema contract; structural deviations are errors, not silent adaptations.

**Spec:** `South MT Dashboard Engineering Spec v2.md` defines the target architecture across phases P0–P3, including the canvas migration (24×30 → 48×10), the part-based style model, server-side parse + contract validation + gzip snapshots, and Postgres tables (`dataset_series`, `datasets`, `views`, `workbooks`, `ai_reports`, `audit_logs`, `processing_jobs`). Baseline git commit is `8e85b9c`.

**Tests:** 17 tests currently pass. Do not delete tests (G8). `tests/engine.test.mjs` loads `public/STH_Working.xlsb` and exercises parse/model/calc/query.

## Notes

- `docs/DECISIONS.md` and `docs/css-removal.md` are created as work progresses per the spec migration map.
- `server/api.mjs` already contains partial P1 dataset endpoints (`/api/datasets`, `/api/datasets/latest/snapshot`) importing `src/engine/contract.ts` and `src/engine/snapshot.mjs`.
- `.env.local` holds `DATABASE_URL`, `NEON_AUTH_*`, AWS S3 creds, `GROQ_API_KEY` — keep out of git.
