import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse, like } from '../lib/http.js'
import { requireAuth, requireWorkspace, canManage, isAdmin } from '../lib/auth.js'
import { logActivity, notify, shiftDate } from '../lib/services.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

const STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
const LABEL_COLORS = ['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose', 'cyan', 'slate']

const labelSchema = z.object({
  name: z.string().trim().min(1).max(24),
  color: z.enum(LABEL_COLORS).optional(),
})

const taskCreateSchema = z.object({
  title: z.string().trim().min(2, 'Task title must be at least 2 characters').max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  projectId: z.string().min(1, 'Choose a project'),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  startDate: z.string().datetime().nullable().optional(),
  estimate: z.number().int().min(0).max(1000).nullable().optional(),
  recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']).optional(),
  recurrenceEndsAt: z.string().datetime().nullable().optional(),
  labels: z.array(labelSchema).max(8).optional(),
  dependsOnId: z.string().nullable().optional(),
})

const includeTask = {
  project: { select: { id: true, name: true, color: true, status: true } },
  assignee: { select: { id: true, name: true, avatarUrl: true, email: true } },
  createdBy: { select: { id: true, name: true, avatarUrl: true } },
  labels: true,
  _count: { select: { comments: true } },
  dependencies: { include: { dependsOn: { select: { id: true, title: true, status: true } } } },
  dependents: { include: { task: { select: { id: true, title: true, status: true } } } },
}

async function findTask(workspaceId, taskId) {
  const task = await prisma.task.findFirst({ where: { id: taskId, workspaceId } })
  if (!task) throw new ApiError(404, 'Task not found')
  return task
}

async function nextPosition(projectId, status) {
  const last = await prisma.task.findFirst({
    where: { projectId, status },
    orderBy: { position: 'desc' },
    select: { position: true },
  })
  return (last?.position ?? 0) + 100
}

async function assertAssignee(workspaceId, assigneeId) {
  if (!assigneeId) return
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: assigneeId } },
  })
  if (!member) throw new ApiError(422, 'Assignee must be a workspace member')
}

async function afterCompletion(task, actorId, actorName) {
  const recipients = [task.createdById, task.assigneeId].filter((id) => id && id !== actorId)
  for (const userId of new Set(recipients)) {
    await notify({
      userId,
      workspaceId: task.workspaceId,
      type: 'TASK_COMPLETED',
      title: 'Task completed',
      body: `${actorName} completed "${task.title}"`,
      link: `/tasks?task=${task.id}`,
    })
  }
  if (task.recurrence && task.recurrence !== 'NONE' && task.dueDate) {
    const nextDue = shiftDate(task.dueDate, task.recurrence)
    const withinWindow = !task.recurrenceEndsAt || nextDue <= new Date(task.recurrenceEndsAt)
    if (withinWindow) {
      await prisma.task.create({
        data: {
          workspaceId: task.workspaceId,
          projectId: task.projectId,
          title: task.title,
          description: task.description,
          status: 'TODO',
          priority: task.priority,
          assigneeId: task.assigneeId,
          createdById: task.createdById,
          dueDate: nextDue,
          recurrence: task.recurrence,
          recurrenceEndsAt: task.recurrenceEndsAt,
          position: await nextPosition(task.projectId, 'TODO'),
        },
      })
      await logActivity({
        workspaceId: task.workspaceId,
        actorId,
        action: 'task.recurred',
        entityType: 'task',
        entityId: task.id,
        metadata: { title: task.title, recurrence: task.recurrence },
      })
    }
  }
}

// ------------------------------------------------------------------- list
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      projectId,
      status,
      priority,
      assigneeId,
      search = '',
      label,
      dueFrom,
      dueTo,
      overdue,
      sort = 'position',
      order = 'asc',
    } = req.query
    const page = Math.max(1, Number(req.query.page) || 1)
    const pageSize = Math.min(500, Math.max(1, Number(req.query.pageSize) || 200))
    const q = like(search)

    const where = {
      workspaceId: req.workspaceId,
      ...(projectId ? { projectId } : {}),
      ...(status && STATUSES.includes(status) ? { status } : {}),
      ...(priority && PRIORITIES.includes(priority) ? { priority } : {}),
      ...(assigneeId ? { assigneeId: assigneeId === 'unassigned' ? null : assigneeId } : {}),
      ...(label ? { labels: { some: { name: label } } } : {}),
      ...(dueFrom || dueTo
        ? {
            dueDate: {
              ...(dueFrom ? { gte: new Date(dueFrom) } : {}),
              ...(dueTo ? { lte: new Date(dueTo) } : {}),
            },
          }
        : {}),
      ...(overdue === 'true' ? { dueDate: { lt: new Date() }, status: { not: 'DONE' } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { project: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const sortMap = {
      position: { position: order === 'desc' ? 'desc' : 'asc' },
      dueDate: { dueDate: order === 'desc' ? 'desc' : 'asc' },
      createdAt: { createdAt: order === 'desc' ? 'desc' : 'asc' },
      updatedAt: { updatedAt: order === 'desc' ? 'desc' : 'asc' },
      priority: { priority: order === 'desc' ? 'desc' : 'asc' },
      title: { title: order === 'desc' ? 'desc' : 'asc' },
    }

    const [items, total, groups] = await Promise.all([
      prisma.task.findMany({
        where,
        include: includeTask,
        orderBy: [sortMap[sort] || sortMap.position, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.task.count({ where }),
      prisma.task.groupBy({
        by: ['status'],
        where: { workspaceId: req.workspaceId, ...(projectId ? { projectId } : {}) },
        _count: { _all: true },
      }),
    ])

    res.json({
      items,
      counts: Object.fromEntries(STATUSES.map((s) => [s, groups.find((g) => g.status === s)?._count._all || 0])),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      canManage: canManage(req.role),
    })
  }),
)

// ----------------------------------------------------------------- create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(taskCreateSchema, req.body)
    const project = await prisma.project.findFirst({
      where: { id: data.projectId, workspaceId: req.workspaceId },
    })
    if (!project) throw new ApiError(404, 'Project not found')
    await assertAssignee(req.workspaceId, data.assigneeId)
    if (data.dependsOnId) {
      const dep = await prisma.task.findFirst({ where: { id: data.dependsOnId, workspaceId: req.workspaceId } })
      if (!dep) throw new ApiError(422, 'Dependency task not found')
    }

    const status = data.status || 'TODO'
    const task = await prisma.task.create({
      data: {
        workspaceId: req.workspaceId,
        projectId: data.projectId,
        title: data.title,
        description: data.description ?? null,
        status,
        priority: data.priority || 'MEDIUM',
        assigneeId: data.assigneeId || null,
        createdById: req.user.id,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        startDate: data.startDate ? new Date(data.startDate) : null,
        estimate: data.estimate ?? null,
        recurrence: data.recurrence || 'NONE',
        recurrenceEndsAt: data.recurrenceEndsAt ? new Date(data.recurrenceEndsAt) : null,
        completedAt: status === 'DONE' ? new Date() : null,
        position: await nextPosition(data.projectId, status),
        labels: data.labels?.length
          ? { create: data.labels.map((l) => ({ workspaceId: req.workspaceId, name: l.name, color: l.color || 'indigo' })) }
          : undefined,
        ...(data.dependsOnId ? { dependencies: { create: { dependsOnId: data.dependsOnId } } } : {}),
      },
      include: includeTask,
    })

    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'task.created',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, project: project.name },
    })
    if (task.assigneeId && task.assigneeId !== req.user.id) {
      await notify({
        userId: task.assigneeId,
        workspaceId: req.workspaceId,
        type: 'TASK_ASSIGNED',
        title: 'New task assigned to you',
        body: `${req.user.name} assigned you "${task.title}"`,
        link: `/tasks?task=${task.id}`,
      })
    }
    res.status(201).json({ task })
  }),
)

// -------------------------------------------------------------------- get
router.get(
  '/:taskId',
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.taskId, workspaceId: req.workspaceId },
      include: {
        ...includeTask,
        comments: {
          include: { author: { select: { id: true, name: true, avatarUrl: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!task) throw new ApiError(404, 'Task not found')
    res.json({ task, canManage: canManage(req.role) })
  }),
)

// ----------------------------------------------------------------- update
router.patch(
  '/:taskId',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can edit tasks')
    const existing = await findTask(req.workspaceId, req.params.taskId)
    const data = parse(taskCreateSchema.partial().omit({ dependsOnId: true }), req.body)
    await assertAssignee(req.workspaceId, data.assigneeId)
    if (data.projectId) {
      const project = await prisma.project.findFirst({ where: { id: data.projectId, workspaceId: req.workspaceId } })
      if (!project) throw new ApiError(404, 'Project not found')
    }

    const status = data.status ?? existing.status
    const becameDone = status === 'DONE' && existing.status !== 'DONE'
    const reopened = status !== 'DONE' && existing.status === 'DONE'

    const { labels, ...fields } = data
    const task = await prisma.task.update({
      where: { id: existing.id },
      data: {
        ...fields,
        ...(fields.dueDate !== undefined ? { dueDate: fields.dueDate ? new Date(fields.dueDate) : null } : {}),
        ...(fields.startDate !== undefined ? { startDate: fields.startDate ? new Date(fields.startDate) : null } : {}),
        ...(fields.recurrenceEndsAt !== undefined
          ? { recurrenceEndsAt: fields.recurrenceEndsAt ? new Date(fields.recurrenceEndsAt) : null }
          : {}),
        ...(becameDone ? { completedAt: new Date() } : {}),
        ...(reopened ? { completedAt: null } : {}),
        ...(labels
          ? {
              labels: {
                deleteMany: {},
                create: labels.map((l) => ({
                  workspaceId: req.workspaceId,
                  name: l.name,
                  color: l.color || 'indigo',
                })),
              },
            }
          : {}),
      },
      include: includeTask,
    })

    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'task.updated',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, status: task.status },
    })
    if (data.assigneeId && data.assigneeId !== existing.assigneeId && data.assigneeId !== req.user.id) {
      await notify({
        userId: data.assigneeId,
        workspaceId: req.workspaceId,
        type: 'TASK_ASSIGNED',
        title: 'New task assigned to you',
        body: `${req.user.name} assigned you "${task.title}"`,
        link: `/tasks?task=${task.id}`,
      })
    }
    if (becameDone) await afterCompletion(task, req.user.id, req.user.name)
    res.json({ task })
  }),
)

// ------------------------------------------------------- status / reorder
router.patch(
  '/:taskId/status',
  asyncHandler(async (req, res) => {
    const existing = await findTask(req.workspaceId, req.params.taskId)
    const { status, position } = parse(
      z.object({ status: z.enum(STATUSES), position: z.number().finite().optional() }),
      req.body,
    )
    const isOwnTask = existing.assigneeId === req.user.id || existing.createdById === req.user.id
    if (!canManage(req.role) && !isOwnTask) {
      throw new ApiError(403, 'You can only update tasks assigned to you')
    }
    const becameDone = status === 'DONE' && existing.status !== 'DONE'
    const task = await prisma.task.update({
      where: { id: existing.id },
      data: {
        status,
        position: position ?? (await nextPosition(existing.projectId, status)),
        ...(becameDone ? { completedAt: new Date() } : {}),
        ...(status !== 'DONE' ? { completedAt: null } : {}),
      },
      include: includeTask,
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'task.status_changed',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title, status },
    })
    if (becameDone) await afterCompletion(task, req.user.id, req.user.name)
    res.json({ task })
  }),
)

// ----------------------------------------------------------------- delete
router.delete(
  '/:taskId',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can delete tasks')
    const task = await findTask(req.workspaceId, req.params.taskId)
    await prisma.task.delete({ where: { id: task.id } })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'task.deleted',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title },
    })
    res.json({ ok: true })
  }),
)

// --------------------------------------------------------------- comments
router.post(
  '/:taskId/comments',
  asyncHandler(async (req, res) => {
    const task = await findTask(req.workspaceId, req.params.taskId)
    const { body } = parse(z.object({ body: z.string().trim().min(1, 'Comment cannot be empty').max(2000) }), req.body)
    const comment = await prisma.taskComment.create({
      data: { taskId: task.id, authorId: req.user.id, body },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'comment.created',
      entityType: 'task',
      entityId: task.id,
      metadata: { title: task.title },
    })
    if (task.assigneeId && task.assigneeId !== req.user.id) {
      await notify({
        userId: task.assigneeId,
        workspaceId: req.workspaceId,
        type: 'MENTION',
        title: 'New comment on your task',
        body: `${req.user.name} commented on "${task.title}"`,
        link: `/tasks?task=${task.id}`,
      })
    }
    res.status(201).json({ comment })
  }),
)

router.delete(
  '/:taskId/comments/:commentId',
  asyncHandler(async (req, res) => {
    const comment = await prisma.taskComment.findFirst({
      where: { id: req.params.commentId, task: { workspaceId: req.workspaceId } },
    })
    if (!comment) throw new ApiError(404, 'Comment not found')
    if (comment.authorId !== req.user.id && !isAdmin(req.role)) {
      throw new ApiError(403, 'You can only delete your own comments')
    }
    await prisma.taskComment.delete({ where: { id: comment.id } })
    res.json({ ok: true })
  }),
)

// ----------------------------------------------------------------- labels
router.post(
  '/:taskId/labels',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can edit labels')
    const task = await findTask(req.workspaceId, req.params.taskId)
    const { name, color } = parse(labelSchema, req.body)
    const label = await prisma.taskLabel.create({
      data: { taskId: task.id, workspaceId: req.workspaceId, name, color: color || 'indigo' },
    })
    res.status(201).json({ label })
  }),
)

router.delete(
  '/:taskId/labels/:labelId',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can edit labels')
    await prisma.taskLabel.deleteMany({ where: { id: req.params.labelId, taskId: req.params.taskId } })
    res.json({ ok: true })
  }),
)

// ----------------------------------------------------------- dependencies
router.post(
  '/:taskId/dependencies',
  asyncHandler(async (req, res) => {
    const task = await findTask(req.workspaceId, req.params.taskId)
    const { dependsOnId } = parse(z.object({ dependsOnId: z.string().min(1) }), req.body)
    if (dependsOnId === task.id) throw new ApiError(422, 'A task cannot depend on itself')
    const dep = await prisma.task.findFirst({ where: { id: dependsOnId, workspaceId: req.workspaceId } })
    if (!dep) throw new ApiError(404, 'Dependency task not found')
    const cycle = await prisma.taskDependency.findFirst({
      where: { taskId: dependsOnId, dependsOnId: task.id },
    })
    if (cycle) throw new ApiError(422, 'That would create a circular dependency')
    const existing = await prisma.taskDependency.findUnique({
      where: { taskId_dependsOnId: { taskId: task.id, dependsOnId } },
    })
    if (existing) throw new ApiError(409, 'Dependency already exists')
    const created = await prisma.taskDependency.create({ data: { taskId: task.id, dependsOnId } })
    res.status(201).json({ dependency: created })
  }),
)

router.delete(
  '/:taskId/dependencies/:dependencyId',
  asyncHandler(async (req, res) => {
    await prisma.taskDependency.deleteMany({
      where: { id: req.params.dependencyId, taskId: req.params.taskId },
    })
    res.json({ ok: true })
  }),
)

// ------------------------------------------------------------------ bulk
router.patch(
  '/bulk/update',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can bulk edit tasks')
    const { ids, action, value } = parse(
      z.object({
        ids: z.array(z.string()).min(1).max(200),
        action: z.enum(['status', 'priority', 'assignee', 'delete']),
        value: z.string().nullable().optional(),
      }),
      req.body,
    )
    const tasks = await prisma.task.findMany({
      where: { id: { in: ids }, workspaceId: req.workspaceId },
      select: { id: true, title: true, status: true, projectId: true },
    })
    if (!tasks.length) throw new ApiError(404, 'No matching tasks')
    const taskIds = tasks.map((t) => t.id)

    if (action === 'delete') {
      await prisma.task.deleteMany({ where: { id: { in: taskIds } } })
      await logActivity({
        workspaceId: req.workspaceId,
        actorId: req.user.id,
        action: 'task.bulk_deleted',
        entityType: 'task',
        metadata: { count: taskIds.length },
      })
      return res.json({ ok: true, updated: taskIds.length })
    }

    if (action === 'assignee') {
      await assertAssignee(req.workspaceId, value)
      await prisma.task.updateMany({
        where: { id: { in: taskIds } },
        data: { assigneeId: value || null },
      })
      if (value && value !== req.user.id) {
        await notify({
          userId: value,
          workspaceId: req.workspaceId,
          type: 'TASK_ASSIGNED',
          title: `${taskIds.length} task${taskIds.length > 1 ? 's' : ''} assigned to you`,
          body: `${req.user.name} assigned you tasks in bulk.`,
          link: '/tasks',
        })
      }
    } else if (action === 'status') {
      if (!STATUSES.includes(value)) throw new ApiError(422, 'Invalid status')
      await prisma.task.updateMany({
        where: { id: { in: taskIds } },
        data: { status: value, completedAt: value === 'DONE' ? new Date() : null },
      })
    } else {
      if (!PRIORITIES.includes(value)) throw new ApiError(422, 'Invalid priority')
      await prisma.task.updateMany({ where: { id: { in: taskIds } }, data: { priority: value } })
    }

    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'task.bulk_updated',
      entityType: 'task',
      metadata: { count: taskIds.length, action },
    })
    res.json({ ok: true, updated: taskIds.length })
  }),
)

export default router
