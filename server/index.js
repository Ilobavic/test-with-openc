import 'dotenv/config'
import http from 'node:http'
import { Server } from 'socket.io'
import { createApp, corsOptions } from './app.js'
import { prisma } from './lib/prisma.js'
import { verifyToken } from './lib/auth.js'
import { setIO, emitToUser } from './lib/realtime.js'
import { notify } from './lib/services.js'

const PORT = Number(process.env.PORT) || 4000

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('FATAL: JWT_SECRET must be set to a strong value (16+ chars) in .env')
  process.exit(1)
}

const app = createApp()
const server = http.createServer(app)
const io = new Server(server, {
  cors: { origin: corsOptions().origin, credentials: true },
  serveClient: false,
})
setIO(io)

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token
    if (!token) return next(new Error('unauthorized'))
    const payload = verifyToken(token)
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, name: true } })
    if (!user) return next(new Error('unauthorized'))
    socket.user = user
    next()
  } catch {
    next(new Error('unauthorized'))
  }
})

io.on('connection', async (socket) => {
  const user = socket.user
  socket.join(`user:${user.id}`)
  try {
    const memberships = await prisma.workspaceMember.findMany({
      where: { userId: user.id, status: 'ACTIVE' },
      select: { workspaceId: true },
    })
    for (const m of memberships) socket.join(`ws:${m.workspaceId}`)

    socket.on('workspace:join', async (workspaceId) => {
      if (typeof workspaceId !== 'string') return
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: user.id } },
        select: { status: true },
      })
      if (member?.status === 'ACTIVE') socket.join(`ws:${workspaceId}`)
    })
    socket.on('workspace:leave', (workspaceId) => {
      if (typeof workspaceId === 'string') socket.leave(`ws:${workspaceId}`)
    })
    socket.on('typing', ({ conversationId, workspaceId } = {}) => {
      if (typeof conversationId !== 'string' || typeof workspaceId !== 'string') return
      if (!socket.rooms.has(`ws:${workspaceId}`)) return
      socket.to(`ws:${workspaceId}`).emit('typing', { conversationId, user: { id: user.id, name: user.name } })
    })
  } catch (err) {
    console.error('[socket] setup failed', err.message)
  }
})

// ------------------------------------------- approaching-deadline reminders
export async function runDeadlineScan() {
  const now = new Date()
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  try {
    const tasks = await prisma.task.findMany({
      where: { status: { not: 'DONE' }, dueDate: { gte: now, lte: soon } },
      include: { project: { select: { name: true } } },
      take: 200,
    })
    let sent = 0
    for (const task of tasks) {
      const recipients = new Set([task.assigneeId, task.createdById].filter(Boolean))
      for (const userId of recipients) {
        const recent = await prisma.notification.findFirst({
          where: { userId, type: 'DEADLINE', link: `/tasks?task=${task.id}`, createdAt: { gte: new Date(now.getTime() - 20 * 60 * 60 * 1000) } },
        })
        if (recent) continue
        const hours = Math.max(1, Math.round((new Date(task.dueDate) - now) / 3600000))
        await notify({
          userId,
          workspaceId: task.workspaceId,
          type: 'DEADLINE',
          title: 'Deadline approaching',
          body: `"${task.title}" (${task.project.name}) is due in about ${hours} hour${hours === 1 ? '' : 's'}.`,
          link: `/tasks?task=${task.id}`,
        })
        sent++
      }
    }
    if (sent) console.log(`[reminders] created ${sent} deadline notification(s)`)
  } catch (err) {
    console.error('[reminders] scan failed', err.message)
  }
}

server.listen(PORT, () => {
  console.log(`\n  NEXUS API  →  http://localhost:${PORT}/api`)
  console.log(`  Realtime   →  ws://localhost:${PORT}\n`)
})

if (process.env.NODE_ENV !== 'test') {
  const first = setTimeout(runDeadlineScan, 8000)
  const timer = setInterval(runDeadlineScan, 30 * 60 * 1000)
  first.unref?.()
  timer.unref?.()
}

function shutdown() {
  io.close()
  server.close(() => prisma.$disconnect().finally(() => process.exit(0)))
  setTimeout(() => process.exit(0), 3000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

export { server, io }
