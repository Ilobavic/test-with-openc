# NEXUS

NEXUS is a full-stack project management and team collaboration app (SaaS-style) built with React + Vite + Tailwind on the frontend and Express + Prisma + PostgreSQL on the backend.

## Features
- JWT auth: register, login, forgot/reset password (dev reset link returned by API), logout, protected routes, profile
- Workspaces: multi-workspace support, active workspace switching, workspace settings, RBAC (OWNER/ADMIN/MANAGER/MEMBER)
- Dashboard: real stats, charts, recent activity, upcoming deadlines
- Projects: CRUD, archive/unarchive, members, statuses (PLANNING/ACTIVE/ON_HOLD/COMPLETED), search/filter/sort/grid+list
- Tasks: CRUD, comments, labels, priorities/statuses (BACKLOG/TODO/IN_PROGRESS/IN_REVIEW/DONE), Kanban DnD + table + calendar, quick actions
- Team: invite members (existing user added; unknown email gets invite/reset flow), role management, removal
- Messaging: workspace-scoped conversations, realtime Socket.IO delivery + typing (polling fallback on serverless), unread counts
- Notifications: global notification center (read/read-all/clear/delete), realtime updates (polling fallback)
- Calendar: month/week/day views, workspace events CRUD, task/project deadlines
- Files: upload/download/delete with validation, project attachment, previews for images/PDFs (local disk or Vercel Blob)
- Analytics: range filters, charts, CSV export (summary/tasks/projects/team)
- Settings: profile, password, appearance/theme, notification prefs, workspace/admin actions, delete account
- Global search + command palette (Ctrl/Cmd+K), responsive layout, light/dark theme

## Tech stack
- Frontend: React 18, Vite, Tailwind CSS, React Router v6, lucide-react, Recharts, React Hook Form + Zod
- Backend: Node.js, Express, Prisma, PostgreSQL, JWT, bcryptjs, Socket.IO, multer, helmet, express-rate-limit
- Storage: local disk in development, Vercel Blob in production (`BLOB_READ_WRITE_TOKEN`)
- Tests: Vitest, React Testing Library, supertest (API), Playwright (E2E)

## Setup
Requires a PostgreSQL database (locally you can start one with `npm run dev:db`).

```bash
npm install
npm run dev:db        # in a separate terminal: local PostgreSQL on :5432
npx prisma generate
npx prisma db push
node prisma/seed.js
```

Or, with a database already reachable through `DATABASE_URL`:
```bash
npm run setup
```

## Run
Start API + web together:
```bash
npm run dev
```
- Web: http://localhost:5173
- API: http://localhost:4000 (health: `/api/health`)

Run separately:
```bash
npm run dev:db      # local PostgreSQL (no Docker needed)
npm run dev:server
npm run dev:client
```

## Demo credentials
All seeded users use password: `Demo1234!`

- `demo@nexus.app` (Alex Morgan, OWNER of "Nexus Labs", ADMIN of "Studio North") — recommended
- `maya@nexus.app` (Maya Chen)
- `jordan@nexus.app` (Jordan Blake)
- `priya@nexus.app` (Priya Nair)
- `sam@nexus.app` (Sam Okafor)

## Environment
Copy `.env.example` to `.env`:
- `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/nexus?schema=public"`
- `JWT_SECRET=...` (16+ chars)
- `PORT=4000`
- `CLIENT_ORIGIN=http://localhost:5173`
- `BLOB_READ_WRITE_TOKEN=...` (only for Vercel Blob uploads)

## Scripts
- `npm run dev` — run API + web
- `npm run dev:db` — local PostgreSQL for development
- `npm run build` — production frontend build
- `npm run test` — Vitest (API tests are skipped without a PostgreSQL `DATABASE_URL`)
- `npm run test:api` — API/supertest tests against an embedded temporary PostgreSQL
- `npm run test:e2e` — Playwright (requires browsers installed + running app/database)
- `npm run db:seed` / `npm run db:reset` — seed/reset demo data

## Deployment
Fully deployable to **Vercel** (Postgres + Vercel Blob + serverless Express) or self-hosted with Docker. See [DEPLOYMENT.md](DEPLOYMENT.md) for env vars, Vercel/Docker steps, first-run data, backups and platform limitations.

## Notes
- Forgot-password returns a dev reset URL in non-production responses (no email service configured).
- File uploads go to `uploads/<workspaceId>/` locally, or Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set; downloads always go through authenticated API routes.
- Real-time features use Socket.IO; on serverless (Vercel) the UI falls back to polling.
