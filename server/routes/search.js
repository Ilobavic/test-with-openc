import { Router } from 'express'
import { prisma } from '../lib/prisma.js'
import { asyncHandler, like } from '../lib/http.js'
import { requireAuth, requireWorkspace } from '../lib/auth.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

/** Global search scoped to the active workspace. */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const raw = String(req.query.q || '').trim()
    const q = like(raw)
    if (raw.length < 2) return res.json({ query: raw, projects: [], tasks: [], members: [], files: [], events: [] })

    const [projects, tasks, members, files, events] = await Promise.all([
      prisma.project.findMany({
        where: {
          workspaceId: req.workspaceId,
          OR: [{ name: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }],
        },
        select: { id: true, name: true, status: true, color: true, archived: true },
        take: 6,
      }),
      prisma.task.findMany({
        where: {
          workspaceId: req.workspaceId,
          OR: [{ title: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }],
        },
        select: {
          id: true, title: true, status: true, priority: true, dueDate: true,
          project: { select: { id: true, name: true, color: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 8,
      }),
      prisma.workspaceMember.findMany({
        where: {
          workspaceId: req.workspaceId,
          user: { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }] },
        },
        select: { userId: true, role: true, user: { select: { id: true, name: true, email: true, avatarUrl: true, title: true } } },
        take: 5,
      }),
      prisma.uploadedFile.findMany({
        where: { workspaceId: req.workspaceId, name: { contains: q, mode: 'insensitive' } },
        select: { id: true, name: true, mimeType: true, size: true, projectId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.calendarEvent.findMany({
        where: { workspaceId: req.workspaceId, OR: [{ title: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] },
        select: { id: true, title: true, start: true, type: true, color: true },
        orderBy: { start: 'desc' },
        take: 4,
      }),
    ])

    res.json({
      query: raw,
      projects,
      tasks,
      members: members.map((m) => ({ ...m.user, role: m.role })),
      files,
      events,
    })
  }),
)

export default router
