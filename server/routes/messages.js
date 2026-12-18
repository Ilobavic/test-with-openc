import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse, like } from '../lib/http.js'
import { requireAuth, requireWorkspace, isAdmin } from '../lib/auth.js'
import { notify } from '../lib/services.js'
import { emitToUser, emitToWorkspace } from '../lib/realtime.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

const memberSelect = { id: true, name: true, email: true, avatarUrl: true, title: true }

async function conversationFor(workspaceId, conversationId, userId) {
  const conv = await prisma.conversation.findFirst({
    where: { id: conversationId, workspaceId },
    include: { members: true },
  })
  if (!conv) throw new ApiError(404, 'Conversation not found')
  if (!conv.members.some((m) => m.userId === userId)) {
    throw new ApiError(403, 'You are not part of this conversation')
  }
  return conv
}

function shapeConversation(conv, userId) {
  const mine = conv.members.find((m) => m.userId === userId)
  const lastMessage = conv.messages?.[0] || null
  const unreadCount = conv.messages
    ? conv.messages.filter((m) => mine && m.createdAt > mine.lastReadAt && m.senderId !== userId).length
    : 0
  return {
    id: conv.id,
    name: conv.name,
    isGroup: conv.isGroup,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    members: conv.members.map((m) => ({
      id: m.user.id,
      name: m.user.name,
      email: m.user.email,
      avatarUrl: m.user.avatarUrl,
      title: m.user.title,
      lastReadAt: m.lastReadAt,
    })),
    lastMessage,
    unreadCount,
    lastReadAt: mine?.lastReadAt ?? null,
  }
}

// ------------------------------------------------------------------- list
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const conversations = await prisma.conversation.findMany({
      where: { workspaceId: req.workspaceId, members: { some: { userId: req.user.id } } },
      include: {
        members: { include: { user: { select: memberSelect } } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 40,
          include: { sender: { select: { id: true, name: true, avatarUrl: true } } },
        },
      },
      orderBy: { updatedAt: 'desc' },
    })
    const items = conversations
      .map((c) => {
        const shaped = shapeConversation(c, req.user.id)
        return { ...shaped, lastMessage: shaped.lastMessage }
      })
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    res.json({ items })
  }),
)

// ----------------------------------------------------------------- create
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { memberIds, name, isGroup } = parse(
      z.object({
        memberIds: z.array(z.string()).min(1, 'Choose at least one person').max(50),
        name: z.string().trim().max(80).optional(),
        isGroup: z.boolean().optional(),
      }),
      req.body,
    )
    const ids = [...new Set([...memberIds, req.user.id])]
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId: req.workspaceId, userId: { in: ids }, status: 'ACTIVE' },
      select: { userId: true },
    })
    if (members.length !== ids.length) throw new ApiError(422, 'All participants must be workspace members')

    if (!isGroup && ids.length === 2) {
      const existing = await prisma.conversation.findFirst({
        where: {
          workspaceId: req.workspaceId,
          isGroup: false,
          AND: ids.map((userId) => ({ members: { some: { userId } } })),
        },
        include: {
          members: { include: { user: { select: memberSelect } } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { sender: true } },
        },
      })
      if (existing && existing.members.length === 2) {
        return res.json({ conversation: shapeConversation(existing, req.user.id), existing: true })
      }
    }

    const conversation = await prisma.conversation.create({
      data: {
        workspaceId: req.workspaceId,
        name: name || null,
        isGroup: isGroup ?? ids.length > 2,
        createdById: req.user.id,
        members: { create: ids.map((userId) => ({ userId })) },
      },
      include: {
        members: { include: { user: { select: memberSelect } } },
        messages: true,
      },
    })
    const shaped = shapeConversation(conversation, req.user.id)
    emitToWorkspace(req.workspaceId, 'conversation:new', shaped)
    res.status(201).json({ conversation: shaped })
  }),
)

// -------------------------------------------------------------------- get
router.get(
  '/:conversationId',
  asyncHandler(async (req, res) => {
    const conv = await conversationFor(req.workspaceId, req.params.conversationId, req.user.id)
    const before = req.query.before ? new Date(String(req.query.before)) : null
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 60))
    const messages = await prisma.message.findMany({
      where: { conversationId: conv.id, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { sender: { select: { id: true, name: true, avatarUrl: true } } },
    })
    await prisma.conversationMember.updateMany({
      where: { conversationId: conv.id, userId: req.user.id },
      data: { lastReadAt: new Date() },
    })
    const full = await prisma.conversation.findUnique({
      where: { id: conv.id },
      include: { members: { include: { user: { select: memberSelect } } } },
    })
    res.json({
      conversation: shapeConversation({ ...full, messages: [] }, req.user.id),
      messages: messages.reverse(),
      hasMore: messages.length === limit,
    })
  }),
)

// ----------------------------------------------------------------- update
router.patch(
  '/:conversationId',
  asyncHandler(async (req, res) => {
    const conv = await conversationFor(req.workspaceId, req.params.conversationId, req.user.id)
    const { name } = parse(z.object({ name: z.string().trim().min(1).max(80) }), req.body)
    if (!conv.isGroup) throw new ApiError(400, 'Only group conversations can be renamed')
    const updated = await prisma.conversation.update({ where: { id: conv.id }, data: { name } })
    emitToWorkspace(req.workspaceId, 'conversation:updated', { id: updated.id, name: updated.name })
    res.json({ conversation: { id: updated.id, name: updated.name } })
  }),
)

// --------------------------------------------------------------- messages
router.post(
  '/:conversationId/messages',
  asyncHandler(async (req, res) => {
    const conv = await conversationFor(req.workspaceId, req.params.conversationId, req.user.id)
    const { body } = parse(z.object({ body: z.string().trim().min(1, 'Message cannot be empty').max(4000) }), req.body)
    const message = await prisma.message.create({
      data: { conversationId: conv.id, senderId: req.user.id, body },
      include: { sender: { select: { id: true, name: true, avatarUrl: true } } },
    })
    await prisma.conversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } })
    await prisma.conversationMember.updateMany({
      where: { conversationId: conv.id, userId: req.user.id },
      data: { lastReadAt: new Date() },
    })

    const payload = { conversationId: conv.id, message }
    emitToWorkspace(req.workspaceId, 'message:new', payload)

    const otherMembers = conv.members.filter((m) => m.userId !== req.user.id)
    for (const m of otherMembers) {
      emitToUser(m.userId, 'message:new', payload)
      const recent = await prisma.notification.findFirst({
        where: {
          userId: m.userId,
          type: 'MESSAGE',
          link: `/messages?c=${conv.id}`,
          read: false,
          createdAt: { gte: new Date(Date.now() - 1000 * 60 * 30) },
        },
      })
      if (!recent) {
        await notify({
          userId: m.userId,
          workspaceId: req.workspaceId,
          type: 'MESSAGE',
          title: conv.name || `${req.user.name} sent you a message`,
          body: body.slice(0, 120),
          link: `/messages?c=${conv.id}`,
        })
      }
    }
    res.status(201).json({ message })
  }),
)

// ------------------------------------------------------------- read state
router.patch(
  '/:conversationId/read',
  asyncHandler(async (req, res) => {
    const conv = await conversationFor(req.workspaceId, req.params.conversationId, req.user.id)
    await prisma.conversationMember.updateMany({
      where: { conversationId: conv.id, userId: req.user.id },
      data: { lastReadAt: new Date() },
    })
    res.json({ ok: true })
  }),
)

// ------------------------------------------------------------------ delete
router.delete(
  '/:conversationId',
  asyncHandler(async (req, res) => {
    const conv = await conversationFor(req.workspaceId, req.params.conversationId, req.user.id)
    if (conv.createdById !== req.user.id && !isAdmin(req.role)) {
      throw new ApiError(403, 'Only the creator or an admin can delete this conversation')
    }
    await prisma.conversation.delete({ where: { id: conv.id } })
    emitToWorkspace(req.workspaceId, 'conversation:deleted', { id: conv.id })
    res.json({ ok: true })
  }),
)

// ------------------------------------------------------------------ search
router.get(
  '/search/messages',
  asyncHandler(async (req, res) => {
    const q = like(req.query.q || '')
    if (q.length < 2) return res.json({ items: [] })
    const items = await prisma.message.findMany({
      where: {
        body: { contains: q, mode: 'insensitive' },
        conversation: { workspaceId: req.workspaceId, members: { some: { userId: req.user.id } } },
      },
      include: {
        sender: { select: { id: true, name: true, avatarUrl: true } },
        conversation: { select: { id: true, name: true, isGroup: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    })
    res.json({ items })
  }),
)

export default router
