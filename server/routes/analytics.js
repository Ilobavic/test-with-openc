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
    const range = parseRange(req.query)
    const [analytics, activity] = await Promise.all([
      computeAnalytics(prisma, req.workspaceId, range),
      prisma.activityLog.findMany({
        where: {
          workspaceId: req.workspaceId,
          ...(range.from ? { createdAt: { gte: range.from, lte: range.to } } : { createdAt: { lte: range.to } }),
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
      }),
    ])
    res.json({
      range: { key: range.key, from: range.from, to: range.to, days: range.days },
      ...analytics,
      recentActivity: activity.map((a) => ({
        id: a.id,
        action: a.action,
        description: describeActivity(a),
        entityType: a.entityType,
        entityId: a.entityId,
        createdAt: a.createdAt,
        actor: a.actor,
      })),
    })
  }),
)

// ------------------------------------------------------------- CSV export
function csvCell(v) {
  if (v === null || v === undefined) return ''
  let s = String(v)
  // Guard against spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
function toCsv(headers, rows) {
  return [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n')
}

router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const type = ['tasks', 'projects', 'team', 'summary'].includes(req.query.type) ? req.query.type : 'tasks'
    const range = parseRange(req.query)
    const analytics = await computeAnalytics(prisma, req.workspaceId, range)
    let csv = ''
    let filename = `nexus-${type}.csv`

    if (type === 'tasks') {
      const tasks = await prisma.task.findMany({
        where: { workspaceId: req.workspaceId },
        include: {
          project: { select: { name: true } },
          assignee: { select: { name: true, email: true } },
          labels: { select: { name: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      })
      csv = toCsv(
        ['ID', 'Title', 'Project', 'Status', 'Priority', 'Assignee', 'Assignee Email', 'Due Date', 'Start Date', 'Estimate (min)', 'Recurrence', 'Labels', 'Completed At', 'Created At'],
        tasks.map((t) => [
          t.id, t.title, t.project?.name, t.status, t.priority, t.assignee?.name, t.assignee?.email,
          t.dueDate?.toISOString(), t.startDate?.toISOString(), t.estimate, t.recurrence,
          t.labels.map((l) => l.name).join('; '), t.completedAt?.toISOString(), t.createdAt.toISOString(),
        ]),
      )
      filename = 'nexus-tasks.csv'
    } else if (type === 'projects') {
      const projects = await prisma.project.findMany({
        where: { workspaceId: req.workspaceId },
        include: { owner: { select: { name: true, email: true } }, members: { select: { userId: true } }, _count: { select: { tasks: true, files: true } } },
        orderBy: { createdAt: 'desc' },
      })
      csv = toCsv(
        ['ID', 'Name', 'Status', 'Priority', 'Owner', 'Owner Email', 'Members', 'Tasks', 'Files', 'Start Date', 'End Date', 'Archived', 'Created At'],
        projects.map((p) => [
          p.id, p.name, p.status, p.priority, p.owner?.name, p.owner?.email, p.members.length, p._count.tasks, p._count.files,
          p.startDate?.toISOString(), p.endDate?.toISOString(), p.archived ? 'yes' : 'no', p.createdAt.toISOString(),
        ]),
      )
      filename = 'nexus-projects.csv'
    } else if (type === 'team') {
      csv = toCsv(
        ['Member', 'Role', 'Assigned Tasks', 'Completed (range)', 'Completed (all time)', 'Open', 'Overdue', 'Completion Rate %', 'Activity Events'],
        analytics.teamPerformance.map((m) => [
          m.name, m.role, m.assigned, m.completedInRange, m.completed, m.open, m.overdue, m.completionRate, m.activity,
        ]),
      )
      filename = 'nexus-team-report.csv'
    } else {
      const s = analytics.summary
      const rows = [
        ['Report generated', new Date().toISOString()],
        ['Range', range.key === 'all' ? 'all time' : range.key === 'custom' ? `${range.from?.toISOString()} to ${range.to.toISOString()}` : `last ${range.days} days`],
        ['Total projects', s.totalProjects],
        ['Active projects', s.activeProjects],
        ['Completed projects', s.completedProjects],
        ['Project completion rate %', s.projectCompletionRate],
        ['Total tasks', s.totalTasks],
        ['Completed tasks', s.completedTasks],
        ['Open tasks', s.openTasks],
        ['Overdue tasks', s.overdueTasks],
        ['Task completion rate %', s.taskCompletionRate],
        ['Tasks completed in range', s.completedInRange],
        ['Tasks created in range', s.createdInRange],
        ['On-time completion rate %', s.onTimeRate ?? 'n/a'],
        ['Team members', s.teamMembers],
        ['Activity events in range', analytics.activityInRange.totalEvents],
      ]
      csv = toCsv(['Metric', 'Value'], rows)
      filename = 'nexus-summary-report.csv'
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(csv)
  }),
)

export default router
