# South MT sales dashboard

React + Vite dashboard that rebuilds itself from a workbook (.xlsx, .xls, .xlsb, .csv). The bundled workbook is `public/STH_Working.xlsb`.

## Run it

- `npm install`
- `npm run dev` starts the app and the views API together (http://localhost:5173).
- `npm run build:start` builds and serves everything on http://localhost:8787, which is the setup to share with viewers.
- `ADMIN_PASSWORD=yourpassword npm start` locks the admin side behind a sign-in. Without it, anyone who can reach the server can edit.
- `npm test` runs the engine and UI tests.

## Admin and viewers

The admin app (dashboard, Customize, Settings, Data Model, Views) lives at `/`. Viewers never see it. They open a published view at `/#/v/<link-name>` and get the chosen pages, filters and charts, nothing else. Visitors who are not signed in see a start page that lists published views.

**Views** (sidebar) saves a snapshot of the dashboard: layout, theme, formulas, the workbook, which pages and filters viewers get, and an optional starting filter selection. Filters you leave out stay hidden; a starting value on a hidden filter stays applied and viewers cannot change it. Views are rows in SQLite, in `data/dashboard.db` (override with `DB_PATH`). The workbook each view uses is stored in the same file, so a view keeps showing the data it was published with until you press "Update from dashboard". "Download .db" gives you the file.

Keep `data/` out of git: it holds your workbooks.

## Customize

- Widgets cannot shrink below the size that fits their content. The minimum depends on the widget type and on its options (font size and line count for text, toolbar and pager for tables).
- Every widget: background, text colour, border, shadow, corner radius, padding, title size and alignment, hide title.
- Text: type straight into the block, font, size, weight, italic, underline, colour, spacing, line height.
- KPI: value size, alignment, note, hide the detail line.
- Table: search, count, pager, column picker, export and filter row are individually switchable (a new table starts lean), plus font size, row padding, striping, header colours, wrapping, per-table column names.

## Data model

Knowledge graph of tables, relationships and, optionally, key columns, measures and metrics, and the widgets that read each table. Tables can be renamed and given a role; relationships can be re-pointed (the join is re-validated), labelled, switched off, hidden or added, with a sample of unmatched values; columns get a display name, role, number format, description and a hidden flag.

## Dark mode

The sun/moon button cycles light, dark and follow-the-device. Viewers choose for themselves; the view's default theme applies until they do.

## Layout of the code

`src/engine/` parsing, model, calculation, graph; `src/store/` Zustand store; `src/components/canvas` canvas and widget settings; `src/views/` admin pages; `src/PublicApp.jsx` viewer; `server/` SQLite API.
