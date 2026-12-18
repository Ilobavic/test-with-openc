import { Router } from 'express'
import { prisma } from '../lib/prisma.js'
import { ApiError, asyncHandler, parse } from '../lib/http.js'
import { requireAuth } from '../lib/auth.js'
import { z } from 'zod'

const router = Router()
router.use(requireAuth)

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = req.query.filter === 'unread' ? true : undefined
    const type = typeof req.query.type === 'string' && /^[A-Z_]+$/.test(req.query.type) ? req.query.type : undefined
    const where = { userId: req.user.id, ...(filter ? { read: false } : {}), ...(type ? { type } : {}) }
    const [items, unread, grouped] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { workspace: { select: { id: true, name: true } } },
      }),
      prisma.notification.count({ where: { userId: req.user.id, read: false } }),
      prisma.notification.groupBy({
        by: ['type'],
        where: { userId: req.user.id },
        _count: { _all: true },
      }),
    ])
    res.json({
      items,
      unreadCount: unread,
      types: Object.fromEntries(grouped.map((g) => [g.type, g._count._all])),
    })
  }),
)

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const count = await prisma.notification.count({ where: { userId: req.user.id, read: false } })
    res.json({ unreadCount: count })
  }),
)

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const result = await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user.id },
      data: { read: true },
    })
    if (!result.count) throw new ApiError(404, 'Notification not found')
    res.json({ ok: true })
  }),
)

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const result = await prisma.notification.updateMany({
      where: { userId: req.user.id, read: false },
      data: { read: true },
    })
    res.json({ ok: true, updated: result.count })
  }),
)

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await prisma.notification.deleteMany({
      where: { id: req.params.id, userId: req.user.id },
    })
    if (!result.count) throw new ApiError(404, 'Notification not found')
    res.json({ ok: true })
  }),
)

router.delete(
  '/',
  asyncHandler(async (req, res) => {
    const { clearAll } = parse(z.object({ clearAll: z.boolean().optional() }), req.body || {})
    const result = await prisma.notification.deleteMany({
      where: { userId: req.user.id, ...(clearAll ? {} : { read: true }) },
    })
    res.json({ ok: true, deleted: result.count })
  }),
)

export default router
