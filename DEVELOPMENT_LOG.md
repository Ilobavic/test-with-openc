# Development Log

## Phases
1. **Foundation/scaffold** (previous commit `7b37996`): project structure, Express API + Prisma schema/seed, auth/workspace middleware, core routes (auth/workspaces/projects/tasks/team/messages/search/notifications/calendar/files/analytics/dashboard), Socket.IO realtime, React app shell/UI kit, auth pages, Dashboard/Projects/Tasks/Messages/Team, configs.
2. **Completion pass**: implemented remaining pages (Notifications, Calendar, Files, Analytics, Settings), fixed build/test issues, added API/unit tests, added README + this log.
3. **Vercel/serverless migration (this pass)**: switched the database from SQLite to PostgreSQL, added a storage abstraction (local disk ↔ Vercel Blob), added polling fallbacks for realtime on serverless, added the Vercel function entry + routing config, and made local dev/test possible without Docker via embedded PostgreSQL.

## Features implemented (current state)
- Auth: register/login/me/logout/profile/password/preferences/forgot/reset, JWT, protected routes.
- Workspaces: list/create/update/delete (owner constraints), active workspace context, RBAC.
- Projects/Tasks: CRUD + status updates, comments/labels/members/dependencies fields in schema/routes, Kanban/table/calendar task views, filters.
- Team: list/invite/role change/remove; invite supports existing user or pending invited user.
- Messaging: workspace-scoped conversations/messages, realtime events + typing.
- Notifications: global list/read/read-all/delete/clear-read, realtime.
- Calendar: workspace events CRUD + task/project deadline feed.
- Files: upload/list/download/delete, validation, authenticated blob download.
- Analytics: summary/charts data + CSV export.
- Settings: profile/password/preferences/theme/workspace admin/account deletion.
- Search/command palette endpoints + UI wiring.

## Bugs found & fixed
- `server/routes/dashboard.js`: unread-messages query fixed (per-membership latest-message comparison).
- `server/lib/analytics.js`: `describeActivity` now parses string metadata safely.
- `src/pages/Tasks.jsx`: bulk assignee clear fixed to send `__none__` sentinel (matches API contract).
- Frontend build blocker: `@hookform/resolvers` package export resolution failed under Vite/Rollup in this environment; added explicit Vite aliases in `vite.config.js` to the shipped dist modules (workaround). Build passes after fix.
- Test setup issue: `src/test/setup.js` guarded for node-environment tests (window/Element checks) to avoid server-test crashes.
- API test harness issues fixed: wrote `server/tests/api.test.js` as valid UTF-8 (no BOM), node env config, and aligned assertions with actual API behavior (duplicate register returns 409; search response shape is grouped by entity arrays).
- `src/pages/Settings.jsx`: `Modal` was used but not imported (crashed the page); added to the UI import.
- `src/pages/Analytics.jsx`: chart data mapping assumed `{name,value}` but the API returns `{status,count}` (statuses) and `{priority,total,done,open}` (priorities), and project rows use `completed/taskCount`; fixed mappings (found via the Playwright navigation smoke test, which caught a runtime crash).

### Vercel migration changes
- **PostgreSQL**: `prisma/schema.prisma` datasource switched from SQLite to `postgresql`, with `binaryTargets` for Vercel's Amazon Linux runtime. The schema itself is provider-neutral (string enums, no raw SQL), so no model changes were needed.
- **Case sensitivity**: Postgres `contains` is case-sensitive (SQLite was not). Added `mode: 'insensitive'` to every search filter (projects, tasks, team, messages, files, global search) so search behaves the same.
- **Storage abstraction** (`server/lib/storage.js`): local disk by default; Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set (private blobs, streamed back through the authenticated download route). `server/routes/files.js` now uses multer memory storage and the abstraction; the seed uses it too. Uploads on Vercel without a Blob token return a clear 503 instead of failing on a read-only FS.
- **Realtime fallback**: Socket.IO cannot run on Vercel serverless. Socket.IO is kept for Docker/VPS, and the client now polls when it's unavailable (notifications badge/page every 30 s, messages/conversations every 15 s, visible tab only). Typing indicators and instant push are unavailable on serverless.
- **Vercel entry/config**: `api/index.js` exports the Express app as the function; `vercel.json` sets the build (`prisma generate && prisma db push && vite build`), output `dist/`, function bundling of the Prisma engine, and rewrites (`/api/*` → function, everything else → SPA). `server/app.js` also trusts Vercel deployment URLs for CORS and serves `dist/` in production for single-service self-hosting.
- **Local tooling**: added `scripts/with-postgres.mjs` (temporary PostgreSQL for API tests, no Docker) and `scripts/dev-postgres.mjs` (`npm run dev:db`, persistent local PostgreSQL). `npm run test:api` runs the API tests against it. Dockerfile/compose updated to a Postgres service.

## Tests (actually run)
- `npm run build` — **PASS** (Vite production build).
- `npx vitest run` (full suite, no Postgres URL) — **PASS**: 3 files passed + 1 skipped; 7 tests passed, 14 skipped (API suite skips without a PostgreSQL `DATABASE_URL`). Includes 4 utils, 1 RTL `EmptyState` test and 2 Vercel-entry tests (`api/index.js` health + JSON 404).
- `npm run test:api` (embedded temporary PostgreSQL) — **PASS**: 14 API tests (`server/tests/api.test.js`) against PostgreSQL.
- `npx playwright test` (Chromium, app running on PostgreSQL) — **PASS**: 2 E2E tests (`e2e/smoke.spec.js` login → dashboard; `e2e/navigation.spec.js` visits projects/tasks/team/messages/calendar/files/analytics/notifications/settings, checks each h1 renders, no error states, no uncaught page errors).
- Production static serving check (`NODE_ENV=production node server/index.js` on :4100): `/` and `/login` serve the SPA, `/assets/*.js` served with immutable caching, `/api/health` 200, unknown `/api/*` JSON 404, `/index.html` no-cache.
- `prisma db push` + `node prisma/seed.js` verified on PostgreSQL (2 workspaces, 9 projects, 74 tasks, 22 messages, 10 events, 7 files, 13 notifications).

## Not run / outstanding
- No RTL component/page tests beyond the small `EmptyState` test.
- E2E covers navigation/rendering, not every CRUD interaction (create/edit/delete flows) in the browser.
- Vercel Blob upload/download was **not** exercised against real Vercel Blob (no token available here); the disk path is tested, the Blob path is implemented against the documented SDK. Likewise the actual Vercel deployment was not executed (CLI not authenticated in this environment) - `api/index.js`, the build and `vercel.json` were verified locally.
- Dockerfile/compose were not built (Docker is not installed here).
- Some UX/product features may still need polish (e.g. richer task dependencies/recurring UI, onboarding flow, more granular empty/loading states across every edge case). These were not fully re-verified end-to-end in a browser.
- On Vercel there is no realtime push (polling fallback), uploads are capped at 4.5 MB by the platform, and the background deadline scan does not run.
- If E2E mutates data, re-seed with `node prisma/seed.js`.
