import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse, like } from '../lib/http.js'
import { requireAuth, requireWorkspace, canManage, isAdmin } from '../lib/auth.js'
import { logActivity, notify } from '../lib/services.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

const STATUSES = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED']
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
const COLORS = ['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose', 'cyan', 'slate']

const projectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(80),
  description: z.string().trim().max(1000).nullable().optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  color: z.enum(COLORS).optional(),
  startDate: z.string().datetime().nullable().optional(),
  endDate: z.string().datetime().nullable().optional(),
  ownerId: z.string().optional(),
  memberIds: z.array(z.string()).max(100).optional(),
})

async function getProject(workspaceId, projectId) {
  const project = await prisma.project.findFirst({ where: { id: projectId, workspaceId } })
  if (!project) throw new ApiError(404, 'Project not found')
  return project
}

function withStats(project, taskGroups, extra = {}) {
  const counts = { BACKLOG: 0, TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 }
  for (const g of taskGroups.filter((t) => t.projectId === project.id)) counts[g.status] = g._count._all
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  return {
    ...project,
    ...extra,
    taskCounts: counts,
    taskCount: total,
    progress: total === 0 ? 0 : Math.round((counts.DONE / total) * 100),
  }
}

const PRIORITY_ORDER = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 }

// ------------------------------------------------------------------- list
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search = '', status, priority, archived = 'false', sort = 'updatedAt', order = 'desc' } = req.query
    const page = Math.max(1, Number(req.query.page) || 1)
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 12))
    const q = like(search)

    const where = {
      workspaceId: req.workspaceId,
      archived: archived === 'true' ? true : archived === 'all' ? undefined : false,
      ...(status && STATUSES.includes(status) ? { status } : {}),
      ...(priority && PRIORITIES.includes(priority) ? { priority } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] } : {}),
    }

    const [projects, groups] = await Promise.all([
      prisma.project.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true, avatarUrl: true } },
          _count: { select: { members: true } },
          members: { include: { user: { select: { id: true, name: true, avatarUrl: true } } } },
        },
      }),
      prisma.task.groupBy({
        by: ['projectId', 'status'],
        where: { workspaceId: req.workspaceId },
        _count: { _all: true },
      }),
    ])

    let items = projects.map((p) => withStats(p, groups, { memberCount: p._count.members }))

    const sorters = {
      name: (a, b) => a.name.localeCompare(b.name),
      createdAt: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
      updatedAt: (a, b) => new Date(a.updatedAt) - new Date(b.updatedAt),
      endDate: (a, b) => (a.endDate ? new Date(a.endDate) : Infinity) - (b.endDate ? new Date(b.endDate) : Infinity),
      priority: (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
      progress: (a, b) => a.progress - b.progress,
    }
    const sorter = sorters[sort] || sorters.updatedAt
    items.sort((a, b) => (order === 'asc' ? sorter(a, b) : -sorter(a, b)))

    const total = items.length
    const start = (page - 1) * pageSize
    items = items.slice(start, start + pageSize)

    res.json({
      items,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      canManage: canManage(req.role),
      canDelete: isAdmin(req.role),
    })
  }),
)

// ----------------------------------------------------------------- create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can create projects')
    const data = parse(projectSchema, req.body)
    if (data.startDate && data.endDate && new Date(data.endDate) < new Date(data.startDate)) {
      throw new ApiError(422, 'End date must be after the start date')
    }
    const ownerId = data.ownerId || req.user.id
    const ownerMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId, userId: ownerId } },
    })
    if (!ownerMember) throw new ApiError(422, 'Project owner must be a workspace member')

    const memberIds = [...new Set([...(data.memberIds || []), ownerId])]
    const validMembers = await prisma.workspaceMember.findMany({
      where: { workspaceId: req.workspaceId, userId: { in: memberIds }, status: 'ACTIVE' },
      select: { userId: true },
    })
    const validIds = validMembers.map((m) => m.userId)

    const project = await prisma.project.create({
      data: {
        workspaceId: req.workspaceId,
        name: data.name,
        description: data.description ?? null,
        status: data.status || 'PLANNING',
        priority: data.priority || 'MEDIUM',
        color: data.color || 'indigo',
        startDate: data.startDate ? new Date(data.startDate) : null,
        endDate: data.endDate ? new Date(data.endDate) : null,
        ownerId,
        createdById: req.user.id,
        members: {
          create: validIds.map((userId) => ({ userId, role: userId === ownerId ? 'LEAD' : 'MEMBER' })),
        },
      },
      include: { owner: { select: { id: true, name: true, avatarUrl: true } }, members: true },
    })

    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'project.created',
      entityType: 'project',
      entityId: project.id,
      metadata: { name: project.name },
    })
    for (const uid of validIds.filter((id) => id !== req.user.id)) {
      await notify({
        userId: uid,
        workspaceId: req.workspaceId,
        type: 'PROJECT_UPDATED',
        title: `Added to ${project.name}`,
        body: `${req.user.name} added you to a project.`,
        link: `/projects/${project.id}`,
      })
    }
    res.status(201).json({ project: { ...project, taskCounts: {}, taskCount: 0, progress: 0 } })
  }),
)

// -------------------------------------------------------------------- get
router.get(
  '/:projectId',
  asyncHandler(async (req, res) => {
    const project = await prisma.project.findFirst({
      where: { id: req.params.projectId, workspaceId: req.workspaceId },
      include: {
        owner: { select: { id: true, name: true, email: true, avatarUrl: true, title: true } },
        members: {
          include: { user: { select: { id: true, name: true, email: true, avatarUrl: true, title: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!project) throw new ApiError(404, 'Project not found')

    const groups = await prisma.task.groupBy({
      by: ['projectId', 'status'],
      where: { projectId: project.id },
      _count: { _all: true },
    })
    const [upcoming, activity, fileCount] = await Promise.all([
      prisma.task.findMany({
        where: { projectId: project.id, status: { not: 'DONE' }, dueDate: { not: null } },
        orderBy: { dueDate: 'asc' },
        take: 5,
        include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
      }),
      prisma.activityLog.findMany({
        where: { workspaceId: req.workspaceId, entityId: project.id },
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
      }),
      prisma.uploadedFile.count({ where: { projectId: project.id } }),
    ])

    res.json({
      project: withStats(project, groups, {
        memberCount: project.members.length,
        upcomingTasks: upcoming,
        activity,
        fileCount,
      }),
      canManage: canManage(req.role),
      canDelete: isAdmin(req.role),
    })
  }),
)

// ----------------------------------------------------------------- update
router.patch(
  '/:projectId',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can edit projects')
    await getProject(req.workspaceId, req.params.projectId)
    const data = parse(projectSchema.partial(), req.body)
    if (data.startDate && data.endDate && new Date(data.endDate) < new Date(data.startDate)) {
      throw new ApiError(422, 'End date must be after the start date')
    }
    if (data.ownerId) {
      const ownerMember = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: req.workspaceId, userId: data.ownerId } },
      })
      if (!ownerMember) throw new ApiError(422, 'Project owner must be a workspace member')
    }

    const { memberIds, ...fields } = data
    if (memberIds) {
      const valid = await prisma.workspaceMember.findMany({
        where: { workspaceId: req.workspaceId, userId: { in: memberIds }, status: 'ACTIVE' },
        select: { userId: true },
      })
      const validIds = valid.map((m) => m.userId)
      const existing = await prisma.projectMember.findMany({
        where: { projectId: req.params.projectId },
        select: { userId: true },
      })
      const existingIds = new Set(existing.map((m) => m.userId))
      await prisma.$transaction([
        prisma.projectMember.deleteMany({
          where: { projectId: req.params.projectId, userId: { notIn: validIds } },
        }),
        ...validIds
          .filter((id) => !existingIds.has(id))
          .map((userId) =>
            prisma.projectMember.create({ data: { projectId: req.params.projectId, userId } }),
          ),
      ])
    }
    const project = await prisma.project.update({
      where: { id: req.params.projectId },
      data: {
        ...fields,
        ...(fields.startDate !== undefined ? { startDate: fields.startDate ? new Date(fields.startDate) : null } : {}),
        ...(fields.endDate !== undefined ? { endDate: fields.endDate ? new Date(fields.endDate) : null } : {}),
      },
      include: { owner: { select: { id: true, name: true, avatarUrl: true } } },
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'project.updated',
      entityType: 'project',
      entityId: project.id,
      metadata: { name: project.name, status: project.status },
    })
    res.json({ project })
  }),
)

// ----------------------------------------------------------------- toggle archive
router.post(
  '/:projectId/archive',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can archive projects')
    const project = await getProject(req.workspaceId, req.params.projectId)
    const updated = await prisma.project.update({
      where: { id: project.id },
      data: { archived: !project.archived },
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: updated.archived ? 'project.archived' : 'project.restored',
      entityType: 'project',
      entityId: project.id,
      metadata: { name: project.name },
    })
    res.json({ project: updated })
  }),
)

// ----------------------------------------------------------------- delete
router.delete(
  '/:projectId',
  asyncHandler(async (req, res) => {
    if (!isAdmin(req.role)) throw new ApiError(403, 'Only admins and owners can delete projects')
    const project = await getProject(req.workspaceId, req.params.projectId)
    await prisma.project.delete({ where: { id: project.id } })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'project.deleted',
      entityType: 'project',
      entityId: project.id,
      metadata: { name: project.name },
    })
    res.json({ ok: true })
  }),
)

// ------------------------------------------------------- project members add
router.post(
  '/:projectId/members',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can manage project members')
    const project = await getProject(req.workspaceId, req.params.projectId)
    const { userId, role = 'MEMBER' } = parse(
      z.object({ userId: z.string().min(1), role: z.enum(['LEAD', 'MEMBER']).optional() }),
      req.body,
    )
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId, userId } },
      include: { user: { select: { id: true, name: true, avatarUrl: true, email: true, title: true } } },
    })
    if (!member) throw new ApiError(404, 'That person is not a workspace member')
    const existing = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId } },
    })
    if (existing) throw new ApiError(409, 'Already a project member')

    const created = await prisma.projectMember.create({
      data: { projectId: project.id, userId, role },
      include: { user: { select: { id: true, name: true, avatarUrl: true, email: true, title: true } } },
    })
    await notify({
      userId,
      workspaceId: req.workspaceId,
      type: 'PROJECT_UPDATED',
      title: `Added to ${project.name}`,
      body: `${req.user.name} added you to the project.`,
      link: `/projects/${project.id}`,
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'project.member_added',
      entityType: 'project',
      entityId: project.id,
      metadata: { name: member.user.name, project: project.name },
    })
    res.status(201).json({ member: created })
  }),
)

router.delete(
  '/:projectId/members/:userId',
  asyncHandler(async (req, res) => {
    if (!canManage(req.role)) throw new ApiError(403, 'Only managers, admins and owners can manage project members')
    const project = await getProject(req.workspaceId, req.params.projectId)
    if (project.ownerId === req.params.userId) throw new ApiError(400, 'The project owner cannot be removed')
    await prisma.projectMember.deleteMany({ where: { projectId: project.id, userId: req.params.userId } })
    res.json({ ok: true })
  }),
)

export default router
