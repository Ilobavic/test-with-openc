import { Router } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse } from '../lib/http.js'
import { requireAuth, signToken, publicUser } from '../lib/auth.js'
import { logActivity, notify } from '../lib/services.js'

const router = Router()

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be 72 characters or fewer')
  .regex(/[A-Za-z]/, 'Password must include a letter')
  .regex(/[0-9]/, 'Password must include a number')

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: passwordSchema,
  workspaceName: z.string().trim().max(60).optional(),
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})

export function slugify(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
  return base || 'workspace'
}

async function uniqueSlug(name) {
  const base = slugify(name)
  let slug = base
  let i = 1
  while (await prisma.workspace.findUnique({ where: { slug } })) {
    slug = `${base}-${++i}`
  }
  return slug
}

async function workspacesFor(userId) {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    include: {
      workspace: {
        include: {
          _count: { select: { projects: true, members: true } },
        },
      },
    },
    orderBy: { joinedAt: 'asc' },
  })
  return memberships
    .filter((m) => m.status === 'ACTIVE')
    .map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      slug: m.workspace.slug,
      description: m.workspace.description,
      accent: m.workspace.accent,
      role: m.role,
      memberCount: m.workspace._count.members,
      projectCount: m.workspace._count.projects,
      joinedAt: m.joinedAt,
    }))
}

async function sessionPayload(user) {
  const workspaces = await workspacesFor(user.id)
  return { token: signToken(user), user: publicUser(user), workspaces }
}

// ---------------------------------------------------------------- register
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email, password, workspaceName } = parse(registerSchema, req.body)
    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) throw new ApiError(409, 'An account with this email already exists')

    const passwordHash = await bcrypt.hash(password, 12)
    const wsName = workspaceName?.trim() || `${name.split(' ')[0]}'s Workspace`
    const slug = await uniqueSlug(wsName)

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { name, email, passwordHash } })
      const workspace = await tx.workspace.create({
        data: {
          name: wsName,
          slug,
          ownerId: created.id,
          members: { create: { userId: created.id, role: 'OWNER' } },
        },
      })
      return { created, workspace }
    })

    await logActivity({
      workspaceId: user.workspace.id,
      actorId: user.created.id,
      action: 'workspace.created',
      entityType: 'workspace',
      entityId: user.workspace.id,
      metadata: { name: user.workspace.name },
    })

    res.status(201).json(await sessionPayload(user.created))
  }),
)

// ------------------------------------------------------------------- login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = parse(loginSchema, req.body)
    const user = await prisma.user.findUnique({ where: { email } })
    const ok = user && !user.passwordHash.startsWith('INVITED::') && (await bcrypt.compare(password, user.passwordHash))
    if (!ok) throw new ApiError(401, 'Incorrect email or password')
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } })
    res.json(await sessionPayload(user))
  }),
)

// ---------------------------------------------------------------------- me
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: publicUser(req.user), workspaces: await workspacesFor(req.user.id) })
  }),
)

router.post('/logout', requireAuth, asyncHandler(async (_req, res) => res.json({ ok: true })))

// -------------------------------------------------------- forgot / reset
router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body)
    const user = await prisma.user.findUnique({ where: { email } })
    const generic = { ok: true, message: 'If an account exists for that email, a reset link has been created.' }
    if (!user) return res.json(generic)

    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 1000 * 60 * 30) },
    })
    const resetUrl = `/reset-password?token=${token}`
    // No mail provider is configured in this environment. In development we surface
    // the link so the flow is testable; in production it must be emailed.
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[auth] password reset for ${email}: ${resetUrl}`)
      return res.json({ ...generic, devResetUrl: resetUrl })
    }
    res.json(generic)
  }),
)

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { token, password } = parse(
      z.object({ token: z.string().min(20), password: passwordSchema }),
      req.body,
    )
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } })
    if (!record || record.used || record.expiresAt < new Date()) {
      throw new ApiError(400, 'This reset link is invalid or has expired')
    }
    const passwordHash = await bcrypt.hash(password, 12)
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { used: true } }),
      prisma.workspaceMember.updateMany({
        where: { userId: record.userId, status: 'INVITED' },
        data: { status: 'ACTIVE' },
      }),
    ])
    res.json({ ok: true, message: 'Password updated. You can sign in now.' })
  }),
)

// --------------------------------------------------------------- onboarding
router.patch(
  '/onboarding',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = parse(
      z.object({
        name: z.string().trim().min(2).max(60).optional(),
        title: z.string().trim().max(80).nullable().optional(),
        avatarUrl: z.string().trim().max(500).nullable().optional(),
        workspaceName: z.string().trim().min(2).max(60).optional(),
        workspaceId: z.string().optional(),
        complete: z.boolean().optional(),
      }),
      req.body,
    )
    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        name: data.name,
        title: data.title,
        avatarUrl: data.avatarUrl,
        onboardingComplete: data.complete ?? true,
      },
    })
    if (data.workspaceName && data.workspaceId) {
      const membership = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: data.workspaceId, userId: req.user.id } },
      })
      if (membership && (membership.role === 'OWNER' || membership.role === 'ADMIN')) {
        await prisma.workspace.update({ where: { id: data.workspaceId }, data: { name: data.workspaceName } })
      }
    }
    res.json(await sessionPayload(user))
  }),
)

// ----------------------------------------------------------------- profile
router.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = parse(
      z.object({
        name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60).optional(),
        title: z.string().trim().max(80).nullable().optional(),
        bio: z.string().trim().max(400).nullable().optional(),
        avatarUrl: z.string().trim().max(500).nullable().optional(),
      }),
      req.body,
    )
    const user = await prisma.user.update({ where: { id: req.user.id }, data })
    res.json({ user: publicUser(user) })
  }),
)

router.patch(
  '/password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = parse(
      z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }),
      req.body,
    )
    const valid = await bcrypt.compare(currentPassword, req.user.passwordHash)
    if (!valid) throw new ApiError(400, 'Your current password is incorrect')
    const passwordHash = await bcrypt.hash(newPassword, 12)
    await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash } })
    res.json({ ok: true, message: 'Password changed successfully' })
  }),
)

router.patch(
  '/preferences',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = parse(
      z.object({
        theme: z.enum(['light', 'dark', 'system']).optional(),
        emailNotifications: z.boolean().optional(),
        pushNotifications: z.boolean().optional(),
        weeklyDigest: z.boolean().optional(),
      }),
      req.body,
    )
    const user = await prisma.user.update({ where: { id: req.user.id }, data })
    res.json({ user: publicUser(user) })
  }),
)

router.delete(
  '/account',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { password } = parse(z.object({ password: z.string().min(1) }), req.body)
    const valid = await bcrypt.compare(password, req.user.passwordHash)
    if (!valid) throw new ApiError(400, 'Password is incorrect')

    const owned = await prisma.workspaceMember.findMany({
      where: { userId: req.user.id, role: 'OWNER' },
      include: { workspace: { include: { members: { where: { role: { not: 'OWNER' } } } } } },
    })
    const soleOwner = owned.filter((m) => m.workspace.members.length === 0)
    if (soleOwner.length > 0) {
      throw new ApiError(
        400,
        `You are the only owner of "${soleOwner[0].workspace.name}". Transfer ownership or delete the workspace before deleting your account.`,
      )
    }
    await prisma.user.delete({ where: { id: req.user.id } })
    res.json({ ok: true })
  }),
)

// ------------------------------------------------------------- notification
router.get(
  '/activity',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await prisma.activityLog.findMany({
      where: { actorId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: { workspace: { select: { id: true, name: true } } },
    })
    res.json({ items })
  }),
)

export default router
