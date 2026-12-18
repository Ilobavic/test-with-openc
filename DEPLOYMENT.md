# Deployment

NEXUS can be deployed **fully on Vercel** (serverless) or self-hosted with Docker.

| Concern | Vercel | Docker / VPS |
|---|---|---|
| Database | PostgreSQL (Neon/Supabase/Vercel Postgres) | PostgreSQL container |
| Uploads | Vercel Blob | Local disk volume |
| Realtime | Polling fallback (no Socket.IO) | Socket.IO |
| Frontend | Vercel static + function | Served by Express from `dist/` |

---

## Option A: Vercel (full-stack)

### 1. Prerequisites
- A Vercel account and the Vercel CLI (`npm i -g vercel`)
- A PostgreSQL database. Easiest: in the Vercel dashboard add the **Neon** integration (Storage → Marketplace), which sets `DATABASE_URL` automatically. Any Postgres works (Supabase, Railway, RDS…).
- A **Vercel Blob** store: Dashboard → Storage → Blob → Create. This sets `BLOB_READ_WRITE_TOKEN`.

### 2. Environment variables
Set these in Vercel → Project → Settings → Environment Variables (or `vercel env add`):

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string. Prefer the **direct/unpooled** URL (the build runs `prisma db push`). |
| `JWT_SECRET` | yes | 16+ random chars. Generate: `openssl rand -hex 32` |
| `BLOB_READ_WRITE_TOKEN` | yes | Set automatically when you create the Blob store |
| `CLIENT_ORIGIN` | recommended | Your public URL, e.g. `https://nexus.vercel.app`. Vercel deployment URLs are trusted automatically, but set this for custom domains. |
| `MAX_UPLOAD_MB` | no | Keep ≤ 4 on Vercel: serverless request bodies are capped at 4.5 MB. Default is 10 (works for Docker). |
| `JWT_EXPIRES_IN` | no | Default `7d` |

### 3. Deploy
```bash
vercel          # preview deployment
vercel --prod   # production
```
`vercel.json` configures everything:
- build: `prisma generate && prisma db push --skip-generate && vite build`
- output: `dist/`
- function: `api/index.js` (the Express API, max 30 s)
- rewrites: `/api/*` → the function; everything else → the SPA

The first deploy creates the database schema. Then open the deployment and **register the first account** (`/register` creates a workspace automatically).

Optional demo data (⚠️ known passwords `Demo1234!` — don't do this on a public instance):
```bash
DATABASE_URL="<production url>" node prisma/seed.js
```

### 4. Vercel limitations (by design of serverless)
- **No Socket.IO**: the app falls back to polling (notifications every 30 s, messages every 15 s). Typing indicators and instant push are unavailable.
- **Uploads are capped at 4.5 MB** per request by the platform.
- **No background deadline scan**: the interval in `server/index.js` does not run on Vercel. A Vercel Cron could call an endpoint if needed.
- **Password reset**: no email provider is configured, so reset links are not delivered in production.
- Cold starts add latency to the first request after idle.

### 5. Troubleshooting
- `PrismaClientInitializationError` / engine not found → make sure the build ran `prisma generate`; `vercel.json` already bundles `node_modules/.prisma/client`.
- Database connection errors at build → use the direct (unpooled) Postgres URL; pooled (pgbouncer) URLs can reject DDL.
- CORS/403 on POST from a custom domain → add the domain to `CLIENT_ORIGIN` (comma-separated list allowed).
- Uploads 413 → lower `MAX_UPLOAD_MB` to ≤ 4 or use Docker for large files.

---

## Option B: Docker / VPS

```bash
# From the repo root
docker compose up -d --build
```
- Postgres and uploads are kept in the named volumes `nexus-db` / `nexus-uploads`.
- On boot the API applies the schema (`prisma db push`) and starts on port 4000.
- Set `JWT_SECRET` and `CLIENT_ORIGIN` first (see `docker-compose.yml`).
- Seed demo data: `docker compose exec nexus node prisma/seed.js`

PowerShell example:
```powershell
$env:JWT_SECRET = -join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Max 16) })
$env:CLIENT_ORIGIN = "http://localhost:4000"
docker compose up -d --build
```

---

## Local development
```bash
npm install
npm run dev:db     # local PostgreSQL on :5432 (no Docker needed)
npx prisma db push
node prisma/seed.js
npm run dev        # API :4000 + Vite :5173
```

## Reverse proxy notes (self-hosted)
- Proxy WebSocket upgrades for `/socket.io` (Socket.IO).
- `trust proxy` is enabled, so rate limiting sees the real client IP.
- Example nginx location:
  ```nginx
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

## Backups
Back up the PostgreSQL database and the uploads (Blob store is durable; Docker volume `nexus-uploads`). For Docker Postgres: `docker compose exec db pg_dump -U nexus nexus > backup.sql`.

## Scaling
Stateless JWT sessions scale, but Postgres and (for Docker) local uploads/Socket.IO need shared storage and sticky sessions or a Redis adapter for multiple instances.
