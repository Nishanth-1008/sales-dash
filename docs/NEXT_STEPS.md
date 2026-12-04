# Next steps — South MT Sales Dashboard

## Status: P0–P3 complete

All tasks in the spec's P0–P3 plan are done and committed on `main`, each gated by a green `npm run check` (typecheck + vitest + vite build) and ending with `Co-Authored-By: Claude Code <noreply@anthropic.com>`.

| Phase | Tasks done | Key outcome |
|-------|-----------|-------------|
| P0 | P0-T1…P0-T4 | Baseline P1 server work committed; DECISIONS.md/css-removal.md created; TS migration entrypoints; check gate is single source of truth |
| P1 | P1-T1…P1-T6 | Server parse + contract validation + gzip snapshots; datasets API; datasetStore/dashboardStore/sessionStore TS split; auth hardening |
| P2 | P2-T1…P2-T12 | Dialog UI; engine TS migration; canvas v2 (48×10×10, pixel-identical); part-based style model + compileStyle; breakpoint derivation; rule model (conditional formatting) |
| P3 | P3-T1…P3-T7 | `dataset_policy` (latest default) + upload auto-refresh; public viewer downloads projected snapshot only; `calcColumns`/`valueAliases`/`hierarchies` wired (hierarchies drive drill); `vite-plugin-pwa` offline shell; `better-sqlite3` removed, `@neon` to devDependencies, `/api/db/download` not 501; `salesinsights.mjs` deduplicated into `server/ai.mjs` |

## Open defects (spec §2.2 D1–D17)

Addressed: D4, D8, D9, D10, D11, D14, D16.

Explicitly decided to leave as-is (see `docs/DECISIONS.md`, "Defect status"):

- **D1** `AiInsightsPanel` fetch lacks `Authorization` header — owned by a dedicated auth task (P1-T6 covers token/headers).
- **D2/D3** session-secret cold start, token expiry, `===` compare, TLS verification — decision recorded; implementation left for auth task.
- **D5** `col.key` derived from header text — key is now frozen at lock; structural deviations are contract errors.
- **D6** `applyDataset` falls back to `dash.config.last` — left; config is signature-keyed.
- **D7** `applyRoles` mutates tables/columns in place — left; `rev` invalidation unchanged.
- **D12** `KpiWidget` reads unused `cfg.prefix`/`cfg.suffix` — left unused.
- **D13** `window.prompt`/`window.confirm` — `ui/Dialog` (P2-T1) not yet reached.
- **D15** legacy `styles.css` layout + hardcoded colours — `css-removal.md` documents migration.
- **D17** no server/auth/migration tests — 3 drill tests added (P3-T3); server/auth/migration tests left for a dedicated test task.

## Recommended next steps (in priority order)

1. **Auth hardening (D1, D2, D3)** — `SESSION_SECRET` not regenerated per cold start, tokens carry `exp`, timing-safe password compare, login rate limit, `ssl.rejectUnauthorized` unless `PG_SSL_INSECURE=1`. This is P1-T6 in the plan and unblocks signed-in admin use.
2. **Server / auth / migration tests (D17)** — `tests/` currently has app/features/engine/canvas/style specs; add coverage for `server/api.mjs` handlers, auth flows, and migrations `001`–`005`.
3. **Phone/canvas UI polish (D13, D15)** — replace `window.prompt`/`window.confirm` with `ui/Dialog` (P2-T1); remove legacy `styles.css` fixed layout and hardcoded colours (P2-T9 follow-up, `css-removal.md`).
4. **KpiWidget cleanup (D12)** — remove or wire `cfg.prefix`/`cfg.suffix` (currently unused).

## Verification before any new task

- Run `npm run check` (typecheck + test + build) — must be green.
- One task = one commit; message starts with the task id.
- End commits with `Co-Authored-By: Claude Code <noreply@anthropic.com>`.
- Keep `.env.local` (`DATABASE_URL`, `NEON_AUTH_*`, AWS S3 creds, `GROQ_API_KEY`) out of git.
- Do not delete tests (G8).

## Current git state

Branch `main`, working tree clean (only untracked `.claude/` harness config). Last commit: `eccbe62 P3-T7: Final check green; record remaining decisions in docs/DECISIONS.md`.
