# South MT Sales Dashboard: Engineering Spec v2

Repo `Nishanth-1008/sales-dash` · baseline commit `8e85b9c` · written 3 Dec 2026 · audience: AI coding agents

## 0. How to use this document

**Normative words.** MUST, MUST NOT, SHOULD and MAY follow RFC 2119.

**Execution rules**

1. Work phase by phase (P0, P1, P2, P3). Inside a phase obey each task's `Depends on`.
2. One task = one commit. Commit message starts with the task id, e.g. `P1-T3: datasets upload API`.
3. A task is done only when every `Accept` item passes, `npm run check` passes (typecheck + test + build, created in P0-T6) and any README or docs the task touches are updated.
4. `VERIFY` means: open the named file first and confirm the fact. If reality differs from this spec, apply the defaults in section 14. If none fits, take the smaller change and append one line to `docs/DECISIONS.md`.
5. Do not ask the user questions. Every open choice has a default in section 14.
6. Do only what a task lists. Anything unlisted is out of scope.

**Global rules (G)**

- G1 `src/engine/**` MUST stay free of React, DOM and browser globals so Node can import it.
- G2 Hash URLs `#/`, `#/v/<slug>` and `#/preview/<id>` MUST keep working.
- G3 Add dependencies only as listed in 3.4.
- G4 New files are TypeScript (`.ts`, `.tsx`, strict). Old files may stay JS until a task touches them. tsconfig uses `allowJs`.
- G5 Server-owned data (config, datasets, views) MUST NOT live only in localStorage.
- G6 API errors are `{ error: string, code?: string }`. Never return or log secrets.
- G7 No `window.prompt`, `window.confirm` or `window.alert`. Use `ui/Dialog` (created in P2-T1; before that, keep the old calls).
- G8 Never delete a test. If behaviour changes on purpose, edit the test and explain in the commit body.
- G9 New colours, sizes, radii and shadows come from tokens or named constants, never inline literals.

## 1. Product context and the one invariant

Users: Dabur South Modern Trade (MT) sales team. The **admin** (analyst) builds and publishes. **Viewers** (managers) open read-only links `#/v/<slug>`, mostly on phones.

**Invariant I1. The workbook uploaded every day has the same structure: same sheets, blocks, headers and column order. Only values and row counts change.**

Consequences. Every task MUST respect them:

- C1 Setup work (column names, roles, formats, calculated columns, layout, styles) is done once and persists across uploads with no re-mapping.
- C2 An upload is VALIDATED against a frozen schema contract. It is not re-detected or guessed.
- C3 A structural deviation is an error shown to the admin. The app MUST NOT silently adapt, re-detect or drop widgets.
- C4 Published views follow the newest data automatically.
- C5 Each upload is a dated snapshot, so history across days is available.
- C6 The daily flow is three steps: Upload, confirm business date, done.

## 2. Verified current state (baseline 8e85b9c)

### 2.1 Facts

| Area | Fact | Where |
| --- | --- | --- |
| Stack | React 18, Vite 6, zustand 5, ECharts 6 via echarts-for-react, react-grid-layout 2, TanStack Table 8, SheetJS xlsx 0.18, lucide-react, pg, jose | `package.json` |
| Parse and model | Workbook is parsed and modelled in the browser (`makeDataset` = `buildModel(parseWorkbook(...))`) | `src/store/dashboardStore.js` |
| Engine | `src/engine/*` is pure JS (no React). Tests already import it in Node | `src/engine/`, `tests/engine.test.mjs` |
| Config | Stored in localStorage as `dash.config.<signature>` with fallback `dash.config.last` | `dashboardStore.js` `applyDataset` |
| Workbook cache | Active workbook bytes in IndexedDB (`dyn-dashboard`/`files`), else bundled `public/STH_Working.xlsb` | `src/engine/storage.js` |
| Canvas | 24 columns, rowHeight 30, margin 10, hard `minSize` per widget | `src/engine/canvas.js` |
| Widgets | 10 types: kpi, matrix, target, dim, chart, trend, daily, period, table, text | `WIDGET_TYPES`, `Canvas.jsx` `RENDER` |
| Widget style | Flat object `{bg, fg, radius, pad, titleSize, titleAlign, border, shadow, hideTitle}` compiled to CSS vars `--w-*` | `widgetStyleVars` |
| Column edits | Data Model, Columns tab: display name, role, number format, description, hidden. Stored as `columnLabels`, `roleOverrides`, `columnMeta` keyed `<tableId>::<colKey>` | `src/views/ModelView.jsx` |
| Views | Rows in Postgres. Each view pins one `workbook_id` and embeds full `spec` (config, filters, pageIds, options) | `server/api.mjs`, `server/db.mjs` |
| Server | One Node handler `handleApi(req, res)` used by Vite dev middleware, `server/index.mjs` and Vercel `api/index.js` | `server/api.mjs` |
| Auth | `ADMIN_PASSWORD` bearer token (HMAC) or Neon Auth JWT (jose, JWKS) | `getActor` in `server/api.mjs` |

### 2.2 Defects (referenced by task id)

| ID | Defect |
| --- | --- |
| D1 | `AiInsightsPanel.jsx` calls `fetch('/api/ai/reports')` and `fetch('/api/ai/insights')` directly with no `Authorization` header. With auth enabled both return 401. |
| D2 | `server/api.mjs`: `SECRET = randomBytes(32)` is created per process (tokens die on every serverless cold start), tokens never expire, password compared with `===`, no login rate limit. |
| D3 | `server/db.mjs`: `ssl: { rejectUnauthorized: false }` (certificate checks off). Same in `functions/processworkbook.mjs`. |
| D4 | `GET /api/workbooks/:id` returns the full raw workbook for any published view. Hidden pages, hidden filters and locked filters are cosmetic: any viewer can read every row and column. |
| D5 | `col.key` derives from header text (`keyOf` in `src/engine/util.js`). `reconcileConfig` (`src/engine/calc.js`) removes any widget whose column key is not found, silently. |
| D6 | `applyDataset` falls back to `dash.config.last`, so one file's layout can be applied to a different file. |
| D7 | `applyRoles` mutates dataset tables and columns in place. A global `rev` counter then invalidates every widget's memo on every config change. |
| D8 | Views pin `workbook_id`. A new daily upload does not reach viewers until the admin presses Update from dashboard. |
| D9 | README describes SQLite and Download .db. Code uses Postgres. `better-sqlite3` is an unused dependency. `/api/db/download` returns 501. |
| D10 | `functions/processworkbook.mjs` and `/api/processing/:id` are stubs (insert a completed job, do no work). `functions/salesinsights.mjs` duplicates the prompt in `server/ai.mjs`. |
| D11 | `@neon/config` and `@neon/env` are in `dependencies` instead of `devDependencies`. |
| D12 | `KpiWidget.jsx` reads `cfg.prefix` and `cfg.suffix` into `data-prefix`/`data-suffix`. No inspector field sets them and no CSS uses them. |
| D13 | `window.prompt` and `window.confirm` are used in `Canvas.jsx` and `ModelView.jsx`. |
| D14 | Phone layout exists only when `readOnly && width < 720`, as a stacked copy of the desktop order. Only 5 media queries exist, all for the legacy layout. |
| D15 | `styles.css` still holds the legacy fixed layout (`.kpi-grid`, `.middle-grid`, `.bottom-grid`, `.target-content`, `.compare-bars`). Hardcoded colours: `Gauge` in `KpiWidget.jsx` uses `#174c33` and `#e5e8e6`. `Chart.jsx` recolours charts by matching hex strings. Google Fonts are loaded with a blocking `@import`. |
| D16 | `Chart.jsx` imports the whole ECharts package (`import * as echarts from 'echarts'`), so the bundle includes every chart type. |
| D17 | Tests total 267 lines. No server, auth or migration tests. |

## 3. Target architecture

### 3.1 Data flow

1. **Admin upload**: `POST /api/datasets` (xlsx bytes + business date). Server parses with `src/engine/parse`, validates against the schema contract, stores the workbook and a gzip JSON snapshot, returns an `UploadReport`.
2. **Admin app** loads the latest snapshot (`GET /api/datasets/latest/snapshot`), runs `buildModel` in the browser and applies the server-stored dashboard config.
3. **Viewer** loads `GET /api/public/views/:slug` (spec) and `GET /api/public/views/:slug/data` (projected snapshot: only the tables and columns that view uses). Viewers never download the xlsx and the client bundle no longer contains SheetJS.
4. A new upload automatically becomes the data of every view whose `dataset_policy` is `latest` (default).

### 3.2 Target layout

```
src/
  app/        App.tsx, router.ts, providers.tsx, ErrorBoundary.tsx
  ui/         Button, IconButton, Dialog, Drawer, Popover, Tabs, Field, NumberField, SelectField,
              ColorField, Toggle, Segmented, Slider, Toast, InfoTip, EmptyState, Skeleton
  styles/     tokens.css, themes/light.css, themes/dark.css, base.css, widget.css
  engine/     pure TS: types, model, query, calc, contract, snapshot, style, rules, chartOption, migrate
              (parse.js stays here but is imported by server code only)
  state/      datasetStore.ts, dashboardStore.ts (config + undo history), sessionStore.ts (auth, theme, toast)
  features/   upload, model, canvas, widgets/<type>/, views, insights, explorer, settings, viewer
server/
  index.mjs, api.mjs (router only), auth.mjs, db.mjs, migrate.mjs, projection.mjs, snapshot.mjs, ai.mjs, storage.mjs
  routes/     session, datasets, schema, dashboards, views, ai
  migrations/ 001_baseline.sql ... 005_view_dataset_policy.sql
docs/         DECISIONS.md, css-removal.md
```

**Migration map (strangler: move a file only when a task touches it, except P2-T3):**

| Old | New |
| --- | --- |
| `src/store/dashboardStore.js` | `src/state/*` (split in P1-T5 and P2-T6) |
| `src/components/canvas/*` | `src/features/canvas/*` |
| `src/components/panels/*` | `src/features/widgets/<type>/View.tsx` |
| `src/views/*` | `src/features/<name>/` |
| `src/components/common/*` | `src/ui/*` |
| `src/engine/canvas.js` | `src/features/widgets/registry.ts` + `src/engine/migrate.ts` |

### 3.3 Hard decisions already made

- Parse on the server once per upload. Browser parse is removed (P1-T7).
- Column `key` is frozen at schema lock and never re-derived from header text again.
- Canvas moves from 24 columns x 30px rows to 48 columns x 10px rows with pixel-identical migration (4.4).
- Widget appearance becomes part-based (4.5). Old flat style is migrated, not kept.
- No router library. `parseRoute` moves to `src/app/router.ts`.

### 3.4 Dependencies

- ADD: `zod`, `typescript`, `@types/react`, `@types/react-dom`, `@types/node`, `@fontsource-variable/plus-jakarta-sans`. P3 only: `vite-plugin-pwa`.
- REMOVE: `better-sqlite3`. MOVE to `devDependencies`: `@neon/config` (and `@neon/env` if still used, else remove).
- KEEP everything else. After P1-T7, `xlsx` is imported only from `server/`.

### 3.5 Environment variables

| Name | Required | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon Postgres connection string |
| `ADMIN_PASSWORD` | no | Enables password sign-in |
| `SESSION_SECRET` | yes when `ADMIN_PASSWORD` is set and `NODE_ENV=production` | HMAC secret for session JWTs, 32+ chars |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` | no | Neon Auth (unchanged) |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `NEON_WORKBOOKS_BUCKET` | no | Object storage for workbooks (unchanged) |
| `GROQ_*` | no | AI insights (unchanged) |
| `PG_SSL_INSECURE` | no | `1` disables TLS verification (dev only) |
| `AUTO_MIGRATE` | no | `1` runs migrations on server start. Default on in dev, off in production |
| `BUSINESS_TZ` | no | Default `Asia/Kolkata`. Used to default the business date |

## 4. Data contracts

### 4.1 Schema contract (stored in `dataset_series.schema_contract`)

```ts
interface SchemaContract {
  v: 1; seriesId: string; lockedAt: number;
  tables: ContractTable[];
}
interface ContractTable {
  id: string;           // table id as produced by the current parser; frozen
  sheet: string;
  blockIndex: number;   // order of the block on the sheet, from detectBlocks
  cols: ContractCol[];  // order matters
}
interface ContractCol {
  key: string;          // FROZEN stable id = current col.key at lock time
  header: string;       // normalised header text at lock time
  aliases: string[];    // other header texts that map to this key
  type: 'number' | 'text' | 'date';
  required: boolean;    // default true
}
```

**Header normalisation:** trim, collapse inner whitespace, lowercase.

**Validation rules (run on every upload after the first lock):**

- V1 Each contract sheet exists, else `SHEET_MISSING` (error).
- V2 Each contract table (sheet + block) is found, else `TABLE_MISSING` (error).
- V3 Each required column is found by header or alias, else `COLUMN_MISSING` (error).
- V4 At least 95% of non-empty values parse as the contract type, else `TYPE_MISMATCH` (error).
- V5 Columns not in the contract: `EXTRA_COLUMN` (warning), ignored.
- V6 Row count differs by more than 50% from the previous active dataset: `ROW_COUNT_SHIFT` (warning).
- V7 Two columns share a normalised header: `DUPLICATE_HEADER` (error).
- V8 A contract table has zero rows: `EMPTY_TABLE` (error).

Errors block activation. Warnings do not.

```ts
interface Issue { code: string; table?: string; column?: string; message: string; hint?: string }
interface UploadReport {
  ok: boolean; needsLock: boolean;
  errors: Issue[]; warnings: Issue[];
  stats: { tables: { id: string; rows: number; prevRows: number | null }[] };
}
```

`hint` for `COLUMN_MISSING` MUST name any unmatched new header of the same type and position so the admin can add it as an alias.

VERIFY `src/engine/report.js` (`buildReport`) and extend it instead of writing a second report builder.

### 4.2 Snapshot (gzip JSON)

The snapshot is the return value of `parseWorkbook` (VERIFY its shape in `src/engine/parse.js`, document it as `ParsedWorkbook` in `src/engine/types.ts`). Dates are encoded as `{ $d: number }` (epoch ms) and revived on load. `buildModel` runs after load, on the client.

### 4.3 DashboardConfig v2

Existing config fields stay. Add: `schemaVersion: 2`, `canvas: CanvasV2`, `theme: ThemeConfig` (4.8), `stylePresets: { id: string; name: string; style: WidgetStyle }[]`, `calcColumns`, `valueAliases`, `hierarchies` (defined in P2-T14 and P3-T3). A migration function `migrateConfigToV2(config)` in `src/engine/migrate.ts` MUST be pure and idempotent.

### 4.4 Canvas v2

```ts
interface Pos { x: number; y: number; w: number; h: number }
interface CanvasV2 { v: 2; cols: 48; rowHeight: 10; margin: 10; activePage: string; locked: boolean; pages: PageV2[] }
interface PageV2 {
  id: string; name: string; widgets: WidgetV2[];
  breakpoints?: { tablet?: Record<string, Pos>; phone?: Record<string, Pos> };  // explicit overrides only
  compact?: 'vertical' | 'none';   // default 'vertical'
  fill?: Fill;
}
interface WidgetV2 {
  v: 2; id: string; type: string; title?: string;
  cfg: Record<string, unknown>; pos: Pos;
  style: WidgetStyle; rules: Rule[];
}
```

Columns per breakpoint: desktop 48, tablet 24, phone 8.

**`migrateCanvasV1ToV2`:** for every widget `x*2, y*2, w*2, h*2`; `cols` 24 to 48; `rowHeight` 30 to 10; `margin` stays 10. This is pixel-exact: a v1 widget of height h units is `h*30+(h-1)*10` px, a v2 widget of `2h` units is `2h*10+(2h-1)*10` px, and both equal `40h-10`. Width is exact by the same algebra. Test it (P2-T7).

### 4.5 Style model

```ts
type ColorRef = string;   // '#rrggbb' | 'rgba(...)' | 'token:<name>'
type Fill = { kind: 'solid'; color: ColorRef }
          | { kind: 'gradient'; angle: number; stops: { at: number; color: ColorRef }[] };
interface Edge { width: number; color: ColorRef; style: 'solid' | 'dashed' | 'dotted' }
interface PartStyle {
  font?: 'ui' | 'serif' | 'mono'; size?: number; weight?: 400 | 500 | 600 | 700 | 800;
  italic?: boolean; underline?: boolean; letterSpacing?: number; lineHeight?: number;
  color?: ColorRef; opacity?: number; align?: 'left' | 'center' | 'right';
  fill?: Fill;
  border?: { top?: Edge; right?: Edge; bottom?: Edge; left?: Edge };
  radius?: number | [number, number, number, number];
  shadow?: 'none' | 'xs' | 'sm' | 'md' | 'lg';
  padding?: number | [number, number, number, number];
  hidden?: boolean;
}
interface WidgetStyle { shell: 'card' | 'flat' | 'outline' | 'glass' | 'bare'; parts: Record<string, PartStyle> }
```

**Compile rule (`compileStyle(style): React.CSSProperties`, pure, in `src/engine/style.ts`):** emit CSS custom properties `--<part>-<prop>`. Components render elements with `data-part='<part>'`. `widget.css` reads the variables with fallbacks to theme defaults.

| Prop | CSS |
| --- | --- |
| size | `font-size: Npx` |
| weight, italic, underline | `font-weight`, `font-style`, `text-decoration` |
| letterSpacing | `letter-spacing: Npx` |
| lineHeight | `line-height` (unitless) |
| color | `color` |
| fill solid / gradient | `background` colour / `linear-gradient(<angle>deg, <color> <at*100>%, ...)` |
| border.\* | `border-top/right/bottom/left` |
| radius | `border-radius` (4 values if tuple) |
| shadow | `box-shadow: var(--shadow-<preset>)` |
| padding | `padding` |
| hidden | `display: none` |
| opacity | `opacity` |

**ColorRef resolution:** `token:name` becomes `var(--color-name)`. Any other string is used as given. Gradient stops and borders accept ColorRef.

### 4.6 Rule model (conditional formatting)

```ts
interface Rule {
  id: string;
  target: 'value' | 'delta' | 'row' | 'cell' | 'point';
  column?: string;   // col key, for cell/row/point
  when: { op: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'between' | 'contains' | 'empty'; value?: number | string; value2?: number };
  then: { color?: ColorRef; fill?: ColorRef; bold?: boolean; icon?: 'up' | 'down' | 'flat' | 'warn' | 'ok' | 'alert'; dataBar?: { color: ColorRef } };
}
```

First matching rule per target wins, in array order.

### 4.7 Layout derivation for breakpoints

- **Tablet (24 cols) derived:** `x = floor(x/2)`, `w = max(2, ceil(w/2))`, clamp into 24 columns, then vertical compaction.
- **Phone (8 cols) derived:** sort by (`y`, `x`). If desktop `w <= 12` set `w = 4` (two per row), else `w = 8`. Height: keep desktop `h` for kpi and text, `max(h, 28)` for charts, tables and matrices.
- Explicit edits made while a breakpoint is selected are stored in `page.breakpoints[bp][widgetId]`. A widget with no entry uses the derived position.

### 4.8 ThemeConfig and tokens

Tokens (each has a light and a dark value): `color-bg`, `color-surface`, `color-surface-2`, `color-text`, `color-text-muted`, `color-border`, `color-primary`, `color-accent`, `color-secondary`, `color-success`, `color-warning`, `color-danger`, `chart-1` to `chart-8`, `font-ui`, `font-serif`, `font-mono`, `radius-sm|md|lg`, `shadow-xs|sm|md|lg`, `space-1..8`, `density` (`compact|comfortable`).

The default theme `forest` MUST reproduce the current look: primary `#174c33`, accent `#c99a21`, secondary `#7aa38d` (current CSS variables).
