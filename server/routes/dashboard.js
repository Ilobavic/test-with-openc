import { Router } from 'express'
import { prisma } from '../lib/prisma.js'
import { asyncHandler } from '../lib/http.js'
import { requireAuth, requireWorkspace } from '../lib/auth.js'
import { computeAnalytics, parseRange, describeActivity } from '../lib/analytics.js'

const router = Router({ mergeParams: true })
router.use(requireAuth, requireWorkspace())

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const range = parseRange({ range: '30d' })
    const unreadMessageThreads = await prisma.conversationMember
      .findMany({
        where: { userId: req.user.id, conversation: { workspaceId: req.workspaceId } },
        select: {
          lastReadAt: true,
          conversation: {
            select: {
              messages: {
                where: { senderId: { not: req.user.id } },
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { createdAt: true },
              },
            },
          },
        },
      })
      .then((rows) => rows.filter((r) => r.conversation.messages[0] && r.conversation.messages[0].createdAt > r.lastReadAt).length)

    const [analytics, activity, myTasks, unreadNotifications] = await Promise.all([
      computeAnalytics(prisma, req.workspaceId, range),
      prisma.activityLog.findMany({
        where: { workspaceId: req.workspaceId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
      }),
      prisma.task.findMany({
        where: { workspaceId: req.workspaceId, assigneeId: req.user.id, status: { not: 'DONE' } },
        orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }],
        take: 6,
        include: { project: { select: { id: true, name: true, color: true } } },
      }),
      prisma.notification.count({ where: { userId: req.user.id, read: false } }),
    ])
    const unreadMessages = unreadMessageThreads

    res.json({
      stats: {
        totalProjects: analytics.summary.totalProjects,
        activeProjects: analytics.summary.activeProjects,
        completedProjects: analytics.summary.completedProjects,
        projectCompletionRate: analytics.summary.projectCompletionRate,
        pendingTasks: analytics.summary.openTasks,
        overdueTasks: analytics.summary.overdueTasks,
        completedTasks: analytics.summary.completedTasks,
        totalTasks: analytics.summary.totalTasks,
        taskCompletionRate: analytics.summary.taskCompletionRate,
        teamMembers: analytics.summary.teamMembers,
        completedThisMonth: analytics.summary.completedInRange,
        onTimeRate: analytics.summary.onTimeRate,
      },
      weeklyProductivity: analytics.weekly,
      taskStatus: analytics.tasksByStatus,
      projectProgress: analytics.projectPerformance,
      teamPerformance: analytics.teamPerformance,
      upcomingDeadlines: analytics.upcoming,
      overdueList: analytics.overdueList.slice(0, 5),
      recentActivity: activity.map((a) => ({
        id: a.id,
        action: a.action,
        description: describeActivity(a),
        entityType: a.entityType,
        entityId: a.entityId,
        createdAt: a.createdAt,
        actor: a.actor,
      })),
      myTasks,
      unreadNotifications,
      unreadMessages,
    })
  }),
)

export default router
