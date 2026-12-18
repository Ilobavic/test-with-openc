# Development Log

## Phases
1. **Foundation/scaffold** (previous commit `7b37996`): project structure, Express API + Prisma schema/seed, auth/workspace middleware, core routes (auth/workspaces/projects/tasks/team/messages/search/notifications/calendar/files/analytics/dashboard), Socket.IO realtime, React app shell/UI kit, auth pages, Dashboard/Projects/Tasks/Messages/Team, configs.
2. **Completion pass (this pass)**: implemented remaining pages (Notifications, Calendar, Files, Analytics, Settings), fixed build/test issues, added API/unit tests, added README + this log.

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

## Tests (actually run)
- `npm run build` — **PASS** (Vite production build).
- `npx vitest run` (full suite) — **PASS**: 3 test files, 19 tests (`src/lib/utils.test.js` 4, `src/components/ui/EmptyState.test.jsx` 1 RTL, `server/tests/api.test.js` 14 supertest against Prisma test DB `file:./test.db` reset via `prisma db push --force-reset`).
- `npx vitest run --config vitest.server.config.js` (API-only) — **PASS** (14 tests).
- `npx playwright test` (Chromium) — **PASS**: 2 E2E tests (`e2e/smoke.spec.js` login → dashboard; `e2e/navigation.spec.js` visits projects/tasks/team/messages/calendar/files/analytics/notifications/settings, checks each h1 renders, no error states, no uncaught page errors).

## Not run / outstanding
- No RTL component/page tests beyond the small `EmptyState` test.
- E2E covers navigation/rendering, not every CRUD interaction (create/edit/delete flows) in the browser.
- Some UX/product features may still need polish (e.g. richer task dependencies/recurring UI, onboarding flow, more granular empty/loading states across every edge case). These were not fully re-verified end-to-end in a browser.
- If E2E mutates data, re-seed with `node prisma/seed.js`.
