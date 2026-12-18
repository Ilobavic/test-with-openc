import { Router } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse, like } from '../lib/http.js'
import { requireAuth, requireWorkspace, isAdmin, ROLE_RANK } from '../lib/auth.js'
import { logActivity, notify } from '../lib/services.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

const memberSelect = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  title: true,
  lastSeenAt: true,
  createdAt: true,
}

// --------------------------------------------------------------- list team
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = like(req.query.search || '')
    const role = typeof req.query.role === 'string' && ROLE_RANK[req.query.role] ? req.query.role : undefined
    const members = await prisma.workspaceMember.findMany({
      where: {
        workspaceId: req.workspaceId,
        ...(role ? { role } : {}),
        ...(q ? { user: { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }] } } : {}),
      },
      include: { user: { select: memberSelect } },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    })

    const taskCounts = await prisma.task.groupBy({
      by: ['assigneeId', 'status'],
      where: { workspaceId: req.workspaceId, assigneeId: { not: null } },
      _count: { _all: true },
    })
    const stats = {}
    for (const row of taskCounts) {
      stats[row.assigneeId] ??= { total: 0, done: 0, open: 0 }
      stats[row.assigneeId].total += row._count._all
      if (row.status === 'DONE') stats[row.assigneeId].done += row._count._all
      else stats[row.assigneeId].open += row._count._all
    }

    res.json({
      items: members.map((m) => ({
        ...m.user,
        membershipId: m.id,
        role: m.role,
        status: m.status,
        joinedAt: m.joinedAt,
        taskStats: stats[m.userId] || { total: 0, done: 0, open: 0 },
      })),
      canManage: isAdmin(req.role),
    })
  }),
)

// -------------------------------------------------------------- invite user
router.post(
  '/invite',
  asyncHandler(async (req, res) => {
    if (!isAdmin(req.role)) throw new ApiError(403, 'Only admins and owners can invite members')
    const { email, role, name } = parse(
      z.object({
        email: z.string().trim().toLowerCase().email('Enter a valid email address'),
        role: z.enum(['ADMIN', 'MANAGER', 'MEMBER']).default('MEMBER'),
        name: z.string().trim().max(60).optional(),
      }),
      req.body,
    )
    if (role === 'ADMIN' && req.role !== 'OWNER') throw new ApiError(403, 'Only the owner can invite admins')

    let user = await prisma.user.findUnique({ where: { email } })
    let inviteToken = null

    if (!user) {
      // Pending invite: account exists but has an unusable password until the
      // invitee sets one via the reset link.
      user = await prisma.user.create({
        data: {
          email,
          name: name || email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          passwordHash: `INVITED::${crypto.randomBytes(24).toString('hex')}`,
        },
      })
      inviteToken = crypto.randomBytes(32).toString('hex')
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: crypto.createHash('sha256').update(inviteToken).digest('hex'),
          expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
        },
      })
    }

    const existing = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId, userId: user.id } },
    })
    if (existing) throw new ApiError(409, 'This person is already in the workspace')

    const member = await prisma.workspaceMember.create({
      data: { workspaceId: req.workspaceId, userId: user.id, role, status: 'ACTIVE' },
      include: { user: { select: memberSelect } },
    })

    await notify({
      userId: user.id,
      workspaceId: req.workspaceId,
      type: 'INVITATION',
      title: `You were added to ${req.workspace.name}`,
      body: `${req.user.name} invited you as ${role.toLowerCase()}.`,
      link: '/dashboard',
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'member.invited',
      entityType: 'member',
      entityId: user.id,
      metadata: { name: user.name, role },
    })

    res.status(201).json({
      member: { ...member.user, role: member.role, status: member.status, joinedAt: member.joinedAt },
      pendingAccount: !inviteToken ? false : true,
      // Dev-only: no mail provider configured.
      ...(inviteToken && process.env.NODE_ENV !== 'production'
        ? { devInviteUrl: `/reset-password?token=${inviteToken}` }
        : {}),
    })
  }),
)

// ------------------------------------------------------------- update role
router.patch(
  '/:userId',
  asyncHandler(async (req, res) => {
    if (!isAdmin(req.role)) throw new ApiError(403, 'Only admins and owners can change roles')
    const { role } = parse(z.object({ role: z.enum(['OWNER', 'ADMIN', 'MANAGER', 'MEMBER']) }), req.body)
    const target = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId, userId: req.params.userId } },
      include: { user: true },
    })
    if (!target) throw new ApiError(404, 'Member not found')
    if (target.role === 'OWNER') throw new ApiError(403, 'Workspace ownership cannot be changed here')
    if (role === 'OWNER') throw new ApiError(403, 'Transfer of ownership is not supported in this workspace')
    if (role === 'ADMIN' && req.role !== 'OWNER') throw new ApiError(403, 'Only the owner can grant admin access')
    if (target.userId === req.user.id) throw new ApiError(400, 'You cannot change your own role')

    const updated = await prisma.workspaceMember.update({
      where: { id: target.id },
      data: { role },
      include: { user: { select: memberSelect } },
    })
    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: 'member.role_changed',
      entityType: 'member',
      entityId: target.userId,
      metadata: { name: target.user.name, role },
    })
    await notify({
      userId: target.userId,
      workspaceId: req.workspaceId,
      type: 'INVITATION',
      title: 'Your role was updated',
      body: `You are now ${role.toLowerCase()} in ${req.workspace.name}.`,
      link: '/team',
    })
    res.json({ member: { ...updated.user, role: updated.role, status: updated.status, joinedAt: updated.joinedAt } })
  }),
)

// ------------------------------------------------------------- remove member
router.delete(
  '/:userId',
  asyncHandler(async (req, res) => {
    const isSelf = req.params.userId === req.user.id
    if (!isSelf && !isAdmin(req.role)) throw new ApiError(403, 'Only admins and owners can remove members')
    const target = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId, userId: req.params.userId } },
      include: { user: true },
    })
    if (!target) throw new ApiError(404, 'Member not found')
    if (target.role === 'OWNER') throw new ApiError(403, 'The workspace owner cannot be removed')
    if (isSelf && req.role === 'OWNER') throw new ApiError(400, 'Owners cannot leave their own workspace')

    await prisma.$transaction(async (tx) => {
      await tx.workspaceMember.delete({ where: { id: target.id } })
      const projects = await tx.project.findMany({ where: { workspaceId: req.workspaceId }, select: { id: true } })
      await tx.projectMember.deleteMany({
        where: { userId: target.userId, projectId: { in: projects.map((p) => p.id) } },
      })
      await tx.task.updateMany({
        where: { workspaceId: req.workspaceId, assigneeId: target.userId },
        data: { assigneeId: null },
      })
    })

    await logActivity({
      workspaceId: req.workspaceId,
      actorId: req.user.id,
      action: isSelf ? 'member.left' : 'member.removed',
      entityType: 'member',
      entityId: target.userId,
      metadata: { name: target.user.name },
    })
    res.json({ ok: true })
  }),
)

// ----------------------------------------------------------- member activity
router.get(
  '/:userId/activity',
  asyncHandler(async (req, res) => {
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: req.workspaceId, userId: req.params.userId } },
      include: { user: { select: memberSelect } },
    })
    if (!member) throw new ApiError(404, 'Member not found')

    const [activity, tasks, projects] = await Promise.all([
      prisma.activityLog.findMany({
        where: { workspaceId: req.workspaceId, actorId: req.params.userId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.task.findMany({
        where: { workspaceId: req.workspaceId, assigneeId: req.params.userId },
        include: { project: { select: { id: true, name: true, color: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 20,
      }),
      prisma.projectMember.findMany({
        where: { userId: req.params.userId, project: { workspaceId: req.workspaceId } },
        include: { project: { select: { id: true, name: true, status: true, color: true } } },
      }),
    ])
    res.json({
      member: { ...member.user, role: member.role, status: member.status, joinedAt: member.joinedAt },
      activity,
      tasks,
      projects: projects.map((p) => p.project),
    })
  }),
)

export default router
