import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse } from '../lib/http.js'
import { requireAuth, requireWorkspace } from '../lib/auth.js'
import { logActivity } from '../lib/services.js'
import { slugify } from './auth.js'

const router = Router()
router.use(requireAuth)

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const memberships = await prisma.workspaceMember.findMany({
      where: { userId: req.user.id, status: 'ACTIVE' },
      include: {
        workspace: { include: { _count: { select: { projects: true, members: true, tasks: true } } } },
      },
      orderBy: { joinedAt: 'asc' },
    })
    res.json({
      items: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        description: m.workspace.description,
        accent: m.workspace.accent,
        role: m.role,
        projectCount: m.workspace._count.projects,
        memberCount: m.workspace._count.members,
        taskCount: m.workspace._count.tasks,
        joinedAt: m.joinedAt,
      })),
    })
  }),
)

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, description } = parse(
      z.object({ name: z.string().trim().min(2).max(60), description: z.string().trim().max(300).optional() }),
      req.body,
    )
    const base = slugify(name)
    let slug = base
    let i = 1
    while (await prisma.workspace.findUnique({ where: { slug } })) slug = `${base}-${++i}`

    const workspace = await prisma.workspace.create({
      data: {
        name,
        slug,
        description,
        ownerId: req.user.id,
        members: { create: { userId: req.user.id, role: 'OWNER' } },
      },
    })
    await logActivity({
      workspaceId: workspace.id,
      actorId: req.user.id,
      action: 'workspace.created',
      entityType: 'workspace',
      entityId: workspace.id,
      metadata: { name },
    })
    res.status(201).json({ workspace: { ...workspace, role: 'OWNER' } })
  }),
)

router.get(
  '/:workspaceId',
  requireWorkspace(),
  asyncHandler(async (req, res) => {
    const [workspace, memberCount, projectCount, taskCount] = await Promise.all([
      prisma.workspace.findUnique({
        where: { id: req.workspaceId },
        include: {
          owner: { select: { id: true, name: true, avatarUrl: true, email: true } },
          members: {
            where: { status: 'ACTIVE' },
            include: { user: { select: { id: true, name: true, email: true, avatarUrl: true, title: true } } },
            orderBy: { joinedAt: 'asc' },
          },
        },
      }),
      prisma.workspaceMember.count({ where: { workspaceId: req.workspaceId, status: 'ACTIVE' } }),
      prisma.project.count({ where: { workspaceId: req.workspaceId, archived: false } }),
      prisma.task.count({ where: { workspaceId: req.workspaceId } }),
    ])
    res.json({
      workspace: {
        ...workspace,
        role: req.role,
        stats: { memberCount, projectCount, taskCount },
      },
    })
  }),
)

router.patch(
  '/:workspaceId',
  requireWorkspace('ADMIN'),
  asyncHandler(async (req, res) => {
    const data = parse(
      z.object({
        name: z.string().trim().min(2).max(60).optional(),
        description: z.string().trim().max(300).nullable().optional(),
        accent: z.enum(['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose']).optional(),
      }),
      req.body,
    )
    const workspace = await prisma.workspace.update({ where: { id: req.workspaceId }, data })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'workspace.updated',
      entityType: 'workspace',
      entityId: req.workspaceId,
      metadata: { name: workspace.name },
    })
    res.json({ workspace })
  }),
)

router.delete(
  '/:workspaceId',
  requireWorkspace('OWNER'),
  asyncHandler(async (req, res) => {
    const count = await prisma.workspaceMember.count({ where: { userId: req.user.id, role: 'OWNER' } })
    if (count <= 1) {
      throw new ApiError(400, 'You must keep at least one workspace. Create another workspace first.')
    }
    await prisma.workspace.delete({ where: { id: req.workspaceId } })
    res.json({ ok: true })
  }),
)

export default router
