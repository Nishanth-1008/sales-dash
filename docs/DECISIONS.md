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
