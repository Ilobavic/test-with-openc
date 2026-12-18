import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ApiError } from './lib/http.js'

import authRoutes from './routes/auth.js'
import workspaceRoutes from './routes/workspaces.js'
import teamRoutes from './routes/team.js'
import projectRoutes from './routes/projects.js'
import taskRoutes from './routes/tasks.js'
import messageRoutes from './routes/messages.js'
import notificationRoutes from './routes/notifications.js'
import calendarRoutes from './routes/calendar.js'
import fileRoutes from './routes/files.js'
import analyticsRoutes from './routes/analytics.js'
import dashboardRoutes from './routes/dashboard.js'
import searchRoutes from './routes/search.js'

const isTest = () => process.env.NODE_ENV === 'test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_DIR = path.resolve(__dirname, '..', 'dist')

function allowedOrigins() {
  const raw = process.env.CLIENT_ORIGIN || 'http://localhost:5173'
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  // On Vercel, also trust the deployment's own URLs so same-origin requests
  // work even if CLIENT_ORIGIN was not configured.
  for (const key of ['VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_BRANCH_URL']) {
    if (process.env[key]) list.push(`https://${process.env[key]}`)
  }
  return list
}

export function corsOptions() {
  const allowed = new Set(allowedOrigins())
  if (process.env.NODE_ENV !== 'production') {
    allowed.add('http://localhost:5173')
    allowed.add('http://127.0.0.1:5173')
    allowed.add('http://localhost:4173')
  }
  return {
    origin(origin, cb) {
      if (!origin || allowed.has(origin)) return cb(null, true)
      return cb(new ApiError(403, 'Origin not allowed'))
    },
    credentials: true,
  }
}

export function createApp() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
    throw new Error('JWT_SECRET must be set to a strong value (16+ chars)')
  }
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  )
  app.use(cors(corsOptions()))
  app.use(express.json({ limit: '1mb' }))

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 1000 : 5000,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isTest,
    message: { error: 'Too many requests. Please slow down and try again shortly.' },
  })
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isTest,
    skipSuccessfulRequests: false,
    message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
  })
  app.use('/api', apiLimiter)
  app.use('/api/auth/login', authLimiter)
  app.use('/api/auth/register', authLimiter)
  app.use('/api/auth/forgot-password', authLimiter)
  app.use('/api/auth/reset-password', authLimiter)

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'nexus-api', time: new Date().toISOString() }))

  app.use('/api/auth', authRoutes)
  app.use('/api/notifications', notificationRoutes)

  // Workspace-scoped routers (more specific paths first)
  app.use('/api/workspaces/:workspaceId/team', teamRoutes)
  app.use('/api/workspaces/:workspaceId/projects', projectRoutes)
  app.use('/api/workspaces/:workspaceId/tasks', taskRoutes)
  app.use('/api/workspaces/:workspaceId/messages', messageRoutes)
  app.use('/api/workspaces/:workspaceId/events', calendarRoutes)
  app.use('/api/workspaces/:workspaceId/files', fileRoutes)
  app.use('/api/workspaces/:workspaceId/analytics', analyticsRoutes)
  app.use('/api/workspaces/:workspaceId/dashboard', dashboardRoutes)
  app.use('/api/workspaces/:workspaceId/search', searchRoutes)
  app.use('/api/workspaces', workspaceRoutes)

  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'Endpoint not found')))

  // ------------------------------------------- production frontend (dist/)
  // Single-service deploy: serve the built Vite app and SPA-fallback all
  // non-API GET routes to index.html. Skipped in dev/test or if not built.
  if (process.env.NODE_ENV === 'production' && fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    app.use('/assets', express.static(path.join(DIST_DIR, 'assets'), { maxAge: '1y', immutable: true }))
    app.use(express.static(DIST_DIR, { index: false, maxAge: '1h' }))
    app.get('*', (req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next()
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(path.join(DIST_DIR, 'index.html'))
    })
  }

  // ------------------------------------------------------- error handling
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) })
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON body' })
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large' })
    }
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'A record with these details already exists' })
    }
    if (err?.code === 'P2025') {
      return res.status(404).json({ error: 'Record not found' })
    }
    if (err?.code === 'P2003') {
      return res.status(400).json({ error: 'Related record is missing or still in use' })
    }
    console.error('[api error]', req.method, req.originalUrl, err)
    if (res.headersSent) return res.end()
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' })
  })

  return app
}
