# NEXUS

NEXUS is a full-stack project management and team collaboration app (SaaS-style) built with React + Vite + Tailwind on the frontend and Express + Prisma + SQLite on the backend.

## Features
- JWT auth: register, login, forgot/reset password (dev reset link returned by API), logout, protected routes, profile
- Workspaces: multi-workspace support, active workspace switching, workspace settings, RBAC (OWNER/ADMIN/MANAGER/MEMBER)
- Dashboard: real stats, charts, recent activity, upcoming deadlines
- Projects: CRUD, archive/unarchive, members, statuses (PLANNING/ACTIVE/ON_HOLD/COMPLETED), search/filter/sort/grid+list
- Tasks: CRUD, comments, labels, priorities/statuses (BACKLOG/TODO/IN_PROGRESS/IN_REVIEW/DONE), Kanban DnD + table + calendar, quick actions
- Team: invite members (existing user added; unknown email gets invite/reset flow), role management, removal
- Messaging: workspace-scoped conversations, realtime Socket.IO delivery + typing, unread counts
- Notifications: global notification center (read/read-all/clear/delete), realtime updates
- Calendar: month/week/day views, workspace events CRUD, task/project deadlines
- Files: upload/download/delete with validation, project attachment, previews for images/PDFs
- Analytics: range filters, charts, CSV export (summary/tasks/projects/team)
- Settings: profile, password, appearance/theme, notification prefs, workspace/admin actions, delete account
- Global search + command palette (Ctrl/Cmd+K), responsive layout, light/dark theme

## Tech stack
- Frontend: React 18, Vite, Tailwind CSS, React Router v6, lucide-react, Recharts, React Hook Form + Zod
- Backend: Node.js, Express, Prisma, SQLite, JWT, bcryptjs, Socket.IO, multer, helmet, express-rate-limit
- Tests: Vitest, React Testing Library, supertest (API), Playwright config (E2E smoke)

## Setup
```bash
npm install
npx prisma generate
npx prisma db push
node prisma/seed.js
```

Or use the combined setup:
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
npm run dev:server
npm run dev:client
```

## Demo credentials
All seeded users use password: `Demo1234!`

- `demo@nexus.app` (Alex Morgan, OWNER of "Nexus Labs", ADMIN of "Studio North") — recommended
- `sarah@nexus.app`
- `marcus@nexus.app`
- `priya@nexus.app`
- `jordan@nexus.app`

## Environment
Copy `.env.example` to `.env` (defaults work for local dev):
- `DATABASE_URL="file:./dev.db"`
- `JWT_SECRET=...`
- `PORT=4000`
- `CLIENT_ORIGIN=http://localhost:5173`

## Scripts
- `npm run dev` — run API + web
- `npm run build` — production frontend build
- `npm run test` — Vitest (jsdom + node server tests via config)
- `npx vitest run --config vitest.server.config.js` — API/supertest tests only (node env)
- `npm run test:e2e` — Playwright (requires browsers installed)
- `npm run db:seed` / `npm run db:reset` — seed/reset demo data

## Notes
- Forgot-password returns a dev reset URL in non-production responses (no email service configured).
- File uploads are stored under `uploads/<workspaceId>/` and served/downloaded via authenticated API routes.
- Real-time features use Socket.IO (notifications/messages/activity).
