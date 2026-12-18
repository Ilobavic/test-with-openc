import jwt from 'jsonwebtoken'
import { prisma } from './prisma.js'
import { ApiError } from './http.js'

export const ROLE_RANK = { MEMBER: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 }
export const WORKSPACE_ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER']

function secret() {
  const s = process.env.JWT_SECRET
  if (!s || s.length < 16) throw new Error('JWT_SECRET must be set and at least 16 characters')
  return s
}

export function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, secret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    issuer: 'nexus',
  })
}

export function verifyToken(token) {
  return jwt.verify(token, secret(), { issuer: 'nexus' })
}

export function publicUser(u) {
  if (!u) return null
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatarUrl: u.avatarUrl ?? null,
    title: u.title ?? null,
    bio: u.bio ?? null,
    theme: u.theme ?? 'system',
    emailNotifications: u.emailNotifications ?? true,
    pushNotifications: u.pushNotifications ?? true,
    weeklyDigest: u.weeklyDigest ?? true,
    onboardingComplete: u.onboardingComplete ?? false,
    createdAt: u.createdAt,
  }
}

/** Resolve the bearer token (or `?token=` for file downloads) to a user. */
export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || ''
    let token = header.startsWith('Bearer ') ? header.slice(7) : null
    if (!token && req.query?.token && typeof req.query.token === 'string') token = req.query.token
    if (!token) throw new ApiError(401, 'Authentication required')
    let payload
    try {
      payload = verifyToken(token)
    } catch {
      throw new ApiError(401, 'Session expired or invalid. Please sign in again.')
    }
    const user = await prisma.user.findUnique({ where: { id: payload.sub } })
    if (!user) throw new ApiError(401, 'Account no longer exists')
    req.user = user
    next()
  } catch (e) {
    next(e)
  }
}

/**
 * Workspace-scoped access control. Reads `:workspaceId` from params.
 * Attaches req.workspaceId, req.role, req.membership.
 */
export function requireWorkspace(minRole = 'MEMBER') {
  return async (req, _res, next) => {
    try {
      const workspaceId = req.params.workspaceId
      if (!workspaceId) throw new ApiError(400, 'Workspace is required')
      const membership = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: req.user.id } },
        include: { workspace: true },
      })
      if (!membership) throw new ApiError(403, 'You do not have access to this workspace')
      if ((ROLE_RANK[membership.role] ?? 0) < ROLE_RANK[minRole]) {
        throw new ApiError(403, 'Your role does not permit this action')
      }
      req.workspaceId = workspaceId
      req.membership = membership
      req.role = membership.role
      req.workspace = membership.workspace
      next()
    } catch (e) {
      next(e)
    }
  }
}

export function isAdmin(role) {
  return (ROLE_RANK[role] ?? 0) >= ROLE_RANK.ADMIN
}
export function canManage(role) {
  return (ROLE_RANK[role] ?? 0) >= ROLE_RANK.MANAGER
}
