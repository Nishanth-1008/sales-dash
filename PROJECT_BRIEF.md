# Project Brief: South MT Sales Dashboard

## 1. Executive Summary
The **South MT Sales Dashboard** (`south-mt-sales-dashboard` v1.0.0) is an interactive, self-service Business Intelligence (BI) web application built for **Dabur Modern Trade** (`South_MT Sales Performance`). It enables business analysts and territory managers to upload raw sales workbooks (`.xlsx`, `.xls`, `.xlsb`, `.csv`), automatically model them into an in-memory Star Schema, explore performance through Power BI-style cross-filtering, customize multi-page dashboard layouts, and publish read-only analytical views backed by **Neon Postgres** and **Neon Auth**.

---

## 2. Core Objectives & Capabilities
1. **Zero-ETL Workbook Ingestion**:
   - Bundled with `public/STH_Working.xlsb` as the default template.
   - Supports client-side parsing of `.xlsx`, `.xls`, `.xlsb`, and `.csv` files via SheetJS (`xlsx`).
   - Automatically detects multi-block sheets, excludes summary/total rows to prevent double-counting, infers column types/roles (`dimension`, `measure`, `date`, `day`), and deduplicates records.
2. **In-Memory Star Schema & Knowledge Graph**:
   - Models tables, primary/foreign keys, and validated relationships (`matchedPct`, `uncertain` status flags).
   - Provides an interactive **Data Model** view with a visual Knowledge Graph (`src/components/model/KnowledgeGraph.jsx`) and **Data Quality** diagnostics.
3. **Centralized Calculation Engine**:
   - Single source of truth (`src/engine/calc.js`) with a safe formula parser.
   - Computes core business metrics (`target`, `actual` / `CY MTD`, `ly` / `LY MTD`, `l3m`, `ach`, `growth`, `timelaps`, `cr`, `rr`) consistently across KPI cards, matrices, and charts.
   - Flags unconfirmed carried-over formulas (`CR`, `RR`) so admins can review and edit them in **Settings**.
4. **Power BI-Style Cross-Filtering**:
   - Global filter bar (e.g., `AH`, `TM`, `Name`, `Class`, `Chain Name`, `BU`, `Date`) and click-to-filter interactions on ECharts visuals and matrix rows propagate across all linked tables.
5. **Drag-and-Drop Canvas Customizer**:
   - Powered by `react-grid-layout` with content-aware minimum widget sizing (`minSize`, `clampWidget`).
   - Supports adding, duplicating, resizing, locking, and deleting widgets across multiple pages (`Overview`, etc.), plus template carry-over when a newer workbook is uploaded.
6. **Admin vs. Public Viewer Separation**:
   - **Admin (`/`)**: Full authoring access (Customize, Upload, Settings, Data Model, Data Quality, Data Explorer, Views publishing).
   - **Public Viewer (`/#/v/<slug>`)**: Read-only view (`src/PublicApp.jsx`) displaying only published pages, allowed filters, and optional locked starting filters.
7. **Cloud Persistence & Security**:
   - Stores uploaded workbooks (`BYTEA`) and published view specs (`JSON`) in **Neon Postgres**.
   - Supports **Neon Auth** JWT verification via JWKS (`jose`) alongside optional `ADMIN_PASSWORD` bearer-token auth.

---

## 3. Technology Stack

| Layer | Technology / Package | Version / Details |
| --- | --- | --- |
| **UI Framework** | React, React DOM | `^18.3.1` |
| **Build Tool** | Vite, `@vitejs/plugin-react` | `^6.0.5`, `^4.3.4` |
| **State Management** | Zustand | `^5.1.0` |
| **Charts** | Apache ECharts, `echarts-for-react` | `^6.1.0`, `^3.1.0` |
| **Tables & Matrices** | TanStack Table | `^8.21.3` |
| **Grid Layout** | `react-grid-layout` | `^2.3.0` |
| **Spreadsheet Parsing** | SheetJS (`xlsx`) | `^0.18.5` |
| **Icons** | Lucide React | `^0.468.0` |
| **Database** | Neon Postgres (`pg` / `node-postgres`) | Connected via `DATABASE_URL` |
| **Authentication** | Neon Auth (`jose` JWKS verification) | `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` |
| **Env Management** | `dotenv` | Loads `.env.local` and `.env` |
| **Testing** | Vitest, React Testing Library, jsdom, Playwright | `^5.1.2`, `^16.3.3`, `^31.0.1`, `^1.65.1` |

---

## 4. Project Structure

```text
south-mt-react-dashboard/
├── index.html                  # App entry HTML
├── package.json                # Scripts & dependencies
├── vite.config.js              # Vite config + dev/preview /api/* middleware
├── vitest.config.js            # Vitest jsdom test config
├── neon.ts                     # Neon project & services config (postgres, auth)
├── .env.local                  # Pulled Neon env vars (gitignored)
├── public/
│   └── STH_Working.xlsb        # Default bundled sales workbook
├── server/
│   ├── index.mjs               # Production HTTP server (serves dist/ + /api/* on port 8787)
│   ├── api.mjs                 # REST API handlers + Neon Auth JWT / password auth
│   └── db.mjs                  # Neon Postgres Pool + schema initialization
├── src/
│   ├── main.jsx                # React root mount
│   ├── App.jsx                 # Admin application shell
│   ├── PublicApp.jsx           # Read-only public viewer shell
│   ├── styles.css              # Dashboard & widget styling (light/dark themes)
│   ├── store/
│   │   └── dashboardStore.js   # Zustand store (dataset, config, filters, canvas, views)
│   ├── engine/
│   │   ├── parse.js            # Workbook parsing, block detection, type inference
│   │   ├── model.js            # Star Schema builder & relationship validation
│   │   ├── graph.js            # Knowledge graph builder
│   │   ├── query.js            # Cross-table filter propagation & aggregations
│   │   ├── calc.js             # Formula parser, default config, metric evaluation
│   │   ├── canvas.js           # Grid packing, minSize, clampWidget, widgetRefs
│   │   ├── autochart.js        # Auto-chart recommendations
│   │   ├── exporters.js        # XLSX & CSV export helpers
│   │   ├── report.js           # Data quality & summary reporting
│   │   ├── storage.js          # Client-side persistence helpers
│   │   ├── api.js              # Frontend API client for /api/*
│   │   └── util.js             # Formatting & utility helpers
│   ├── views/
│   │   ├── DashboardView.jsx   # Filter bar + Canvas
│   │   ├── ExplorerView.jsx    # Raw table explorer
│   │   ├── ModelView.jsx       # Tables, Relationships, Columns, Knowledge Graph
│   │   ├── QualityView.jsx     # Data quality & excluded rows diagnostics
│   │   ├── ViewsView.jsx       # Publish & manage shareable views
│   │   └── SettingsView.jsx    # Theme, number format, formulas, rules, data
│   └── components/
│       ├── Header.jsx          # Top bar, global search, Views, Export, Upload, Refresh
│       ├── Sidebar.jsx         # Navigation sidebar
│       ├── UploadModal.jsx     # Workbook upload & validation modal
│       ├── canvas/             # Canvas.jsx, WidgetSettings.jsx
│       ├── panels/             # KpiWidget, Matrix, TargetComparison, DimChart, TrendPanel, DailyPanel, PeriodChart, ChartWidget, TableWidget, TextWidget
│       ├── explorer/           # DataTable, FilterBar
│       ├── model/              # KnowledgeGraph
│       └── common/             # Chart, MultiSelect, Panel
└── tests/
    ├── app.spec.jsx            # 10 end-to-end UI & engine integration tests
    └── features.spec.jsx       # 7 tests for minSize, knowledge graph, and public viewer
```

---

## 5. Backend & Database Architecture

### 5.1 Neon Postgres Schema (`server/db.mjs`)
Initialized automatically on first connection via `pg.Pool`:
- **`workbooks`**:
  - `id TEXT PRIMARY KEY` (24-char SHA-256 prefix of file bytes)
  - `name TEXT NOT NULL`
  - `size INTEGER NOT NULL`
  - `created_at BIGINT NOT NULL`
  - `data BYTEA NOT NULL` (raw workbook binary)
- **`views`**:
  - `id TEXT PRIMARY KEY` (UUID)
  - `slug TEXT NOT NULL UNIQUE`
  - `name TEXT NOT NULL`
  - `description TEXT DEFAULT ''`
  - `published INTEGER NOT NULL DEFAULT 0`
  - `listed INTEGER NOT NULL DEFAULT 1`
  - `workbook_id TEXT REFERENCES workbooks(id)`
  - `spec TEXT NOT NULL` (JSON string of layout, theme, formulas, filters)
  - `created_at BIGINT NOT NULL`
  - `updated_at BIGINT NOT NULL`

### 5.2 REST API Endpoints (`server/api.mjs`)
- **Public / Session**:
  - `GET /api/session` — Returns `{ admin, authRequired, neonAuthUrl }`.
  - `POST /api/login` — Validates `ADMIN_PASSWORD` and returns HMAC-signed bearer token.
  - `GET /api/public/views` — Lists published & listed views (without full spec).
  - `GET /api/public/views/:slug` — Fetches a single published view with its spec.
  - `GET /api/workbooks/:id` — Streams workbook binary (requires admin or a published view referencing it).
- **Admin-Protected** (verified via Neon Auth JWKS JWT or `ADMIN_PASSWORD` bearer token):
  - `GET /api/views` — Lists all views ordered by `updated_at DESC`.
  - `POST /api/views` — Creates a new view with unique slug generation.
  - `GET /api/views/:id` — Fetches a view by ID.
  - `PUT /api/views/:id` — Updates view metadata, published state, or spec.
  - `DELETE /api/views/:id` — Deletes a view.
  - `POST /api/workbooks` — Uploads and deduplicates a workbook binary (up to 150 MB).

---

## 6. Scripts, Environment & Deployment

### 6.1 NPM Scripts
- `npm run dev` — Starts Vite dev server (`http://localhost:5173`) with `/api/*` middleware mounted.
- `npm run build` — Builds production bundle into `dist/`.
- `npm start` — Runs `node server/index.mjs` on `PORT` (default `8787`), serving `dist/` and `/api/*`.
- `npm run build:start` — Builds `dist/` and starts the production server.
- `npm test` — Runs Vitest (`tests/app.spec.jsx` and `tests/features.spec.jsx`).

### 6.2 Environment Variables (`.env.local`)
- `DATABASE_URL` / `DATABASE_URL_UNPOOLED` — Neon Postgres connection strings.
- `NEON_BRANCH` / `NEON_BRANCH_ID` — Active Neon branch (`production`).
- `NEON_AUTH_BASE_URL` / `NEON_AUTH_JWKS_URL` — Neon Auth endpoints for JWT verification.
- `ADMIN_PASSWORD` *(optional)* — Fallback admin password for `/api/login`.
- `PORT` *(optional)* — HTTP server port (default `8787`).
