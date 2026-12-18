import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse } from '../lib/http.js'
import { requireAuth, requireWorkspace, canManage } from '../lib/auth.js'
import { logActivity, notifyMany } from '../lib/services.js'
import { emitToWorkspace } from '../lib/realtime.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

const eventSchema = z.object({
  title: z.string().trim().min(2, 'Event title must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  start: z.string().datetime(),
  end: z.string().datetime().nullable().optional(),
  allDay: z.boolean().optional(),
  type: z.enum(['EVENT', 'MEETING', 'DEADLINE']).optional(),
  color: z.enum(['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose']).optional(),
  projectId: z.string().nullable().optional(),
})

// ------------------------------------------------------ list (events + deadlines)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 1000 * 60 * 60 * 24 * 30)
    const to = req.query.to ? new Date(String(req.query.to)) : new Date(Date.now() + 1000 * 60 * 60 * 24 * 60)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new ApiError(422, 'Invalid date range')

    const [events, projects, tasks] = await Promise.all([
      prisma.calendarEvent.findMany({
        where: { workspaceId: req.workspaceId, start: { lte: to }, OR: [{ end: { gte: from } }, { end: null, start: { gte: from } }] },
        include: {
          createdBy: { select: { id: true, name: true, avatarUrl: true } },
          project: { select: { id: true, name: true, color: true } },
        },
        orderBy: { start: 'asc' },
      }),
      prisma.project.findMany({
        where: { workspaceId: req.workspaceId, archived: false, endDate: { gte: from, lte: to } },
        select: { id: true, name: true, color: true, endDate: true, status: true, ownerId: true },
      }),
      prisma.task.findMany({
        where: {
          workspaceId: req.workspaceId,
          status: { not: 'DONE' },
          dueDate: { gte: from, lte: to },
        },
        select: {
          id: true,
          title: true,
          dueDate: true,
          status: true,
          priority: true,
          project: { select: { id: true, name: true, color: true } },
          assigneeId: true,
        },
        orderBy: { dueDate: 'asc' },
      }),
    ])

    const deadlines = [
      ...projects.map((p) => ({
        id: `project-${p.id}`,
        title: `${p.name} deadline`,
        start: p.endDate,
        end: p.endDate,
        allDay: true,
        type: 'PROJECT_DEADLINE',
        color: p.color || 'indigo',
        readOnly: true,
        project: { id: p.id, name: p.name, color: p.color },
      })),
      ...tasks.map((t) => ({
        id: `task-${t.id}`,
        title: t.title,
        start: t.dueDate,
        end: t.dueDate,
        allDay: true,
        type: 'TASK_DEADLINE',
        color: t.priority === 'URGENT' ? 'rose' : t.priority === 'HIGH' ? 'amber' : 'blue',
        readOnly: true,
        status: t.status,
        priority: t.priority,
        taskId: t.id,
        project: t.project,
      })),
    ]

    res.json({ events, deadlines })
  }),
)

// ----------------------------------------------------------------- create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(eventSchema, req.body)
    if (data.end && new Date(data.end) < new Date(data.start)) throw new ApiError(422, 'Event end must be after its start')
    if (data.projectId) {
      const p = await prisma.project.findFirst({ where: { id: data.projectId, workspaceId: req.workspaceId } })
      if (!p) throw new ApiError(422, 'Project not found in this workspace')
    }
    const event = await prisma.calendarEvent.create({
      data: {
        workspaceId: req.workspaceId,
        createdById: req.user.id,
        title: data.title,
        description: data.description ?? null,
        start: new Date(data.start),
        end: data.end ? new Date(data.end) : null,
        allDay: data.allDay ?? false,
        type: data.type || 'EVENT',
        color: data.color || 'indigo',
        projectId: data.projectId || null,
      },
      include: { createdBy: { select: { id: true, name: true, avatarUrl: true } }, project: { select: { id: true, name: true, color: true } } },
    })
    emitToWorkspace(req.workspaceId, 'event:new', { event, action: 'created' })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'event.created',
      entityType: 'event',
      entityId: event.id,
      metadata: { title: event.title },
    })
    const others = await prisma.workspaceMember.findMany({ where: { workspaceId: req.workspaceId, userId: { not: req.user.id } }, select: { userId: true } })
    await notifyMany(others.map((m) => m.userId), {
      workspaceId: req.workspaceId,
      type: 'DEADLINE',
      title: 'New calendar event',
      body: `${req.user.name} scheduled "${event.title}"`,
      link: '/calendar',
    })
    res.status(201).json({ event })
  }),
)

async function findEvent(req) {
  const event = await prisma.calendarEvent.findFirst({
    where: { id: req.params.eventId, workspaceId: req.workspaceId },
  })
  if (!event) throw new ApiError(404, 'Event not found')
  return event
}

// ----------------------------------------------------------------- update
router.patch(
  '/:eventId',
  asyncHandler(async (req, res) => {
    const existing = await findEvent(req)
    if (existing.createdById !== req.user.id && !canManage(req.role)) {
      throw new ApiError(403, 'You can only edit events you created')
    }
    const data = parse(eventSchema.partial(), req.body)
    if (data.start && data.end && new Date(data.end) < new Date(data.start)) {
      throw new ApiError(422, 'Event end must be after its start')
    }
    const event = await prisma.calendarEvent.update({
      where: { id: existing.id },
      data: {
        ...data,
        ...(data.start ? { start: new Date(data.start) } : {}),
        ...(data.end !== undefined ? { end: data.end ? new Date(data.end) : null } : {}),
      },
      include: { createdBy: { select: { id: true, name: true, avatarUrl: true } }, project: { select: { id: true, name: true, color: true } } },
    })
    emitToWorkspace(req.workspaceId, 'event:new', { event, action: 'updated' })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'event.updated',
      entityType: 'event',
      entityId: event.id,
      metadata: { title: event.title },
    })
    res.json({ event })
  }),
)

// ----------------------------------------------------------------- delete
router.delete(
  '/:eventId',
  asyncHandler(async (req, res) => {
    const existing = await findEvent(req)
    if (existing.createdById !== req.user.id && !canManage(req.role)) {
      throw new ApiError(403, 'You can only delete events you created')
    }
    await prisma.calendarEvent.delete({ where: { id: existing.id } })
    emitToWorkspace(req.workspaceId, 'event:new', { event: { id: existing.id }, action: 'deleted' })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'event.deleted',
      entityType: 'event',
      entityId: existing.id,
      metadata: { title: existing.title },
    })
    res.json({ ok: true })
  }),
)

export default router
