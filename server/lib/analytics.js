const DAY = 86400000

export function startOfDay(d) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function endOfDay(d) {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

export function startOfWeek(d) {
  const x = startOfDay(d)
  const offset = (x.getDay() + 6) % 7 // Monday start
  x.setDate(x.getDate() - offset)
  return x
}

export function startOfMonth(d) {
  const x = startOfDay(d)
  x.setDate(1)
  return x
}

export function addDays(d, n) {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export function addMonths(d, n) {
  const x = new Date(d)
  x.setMonth(x.getMonth() + n)
  return x
}

/** Parse a `range` query param (7d | 30d | 90d | all) or explicit from/to. */
export function parseRange(query = {}) {
  const now = new Date()
  const to = query.to ? endOfDay(new Date(String(query.to))) : endOfDay(now)
  if (query.from) {
    const from = startOfDay(new Date(String(query.from)))
    if (!Number.isNaN(from.getTime())) return { from, to, key: 'custom', days: Math.max(1, Math.round((to - from) / DAY)) }
  }
  const key = ['7d', '30d', '90d', 'all'].includes(query.range) ? query.range : '30d'
  if (key === 'all') {
    return { from: null, to, key, days: null }
  }
  const days = key === '7d' ? 7 : key === '90d' ? 90 : 30
  return { from: startOfDay(new Date(now.getTime() - (days - 1) * DAY)), to, key, days }
}

function inRange(date, from, to) {
  if (!date) return false
  const t = new Date(date).getTime()
  if (from && t < from.getTime()) return false
  return t <= to.getTime()
}

function weekLabel(d) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function monthLabel(d) {
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
}

export const TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
export const PROJECT_STATUSES = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED']

export function buildWeeklyBuckets(from, to, maxBuckets = 16) {
  let start = startOfWeek(from || addDays(to, -83))
  const end = startOfWeek(to)
  // If the range is very long, only keep the most recent buckets.
  const totalWeeks = Math.round((end - start) / (7 * DAY)) + 1
  if (totalWeeks > maxBuckets) start = addDays(start, (totalWeeks - maxBuckets) * 7)
  const buckets = []
  for (let d = new Date(start); d <= end; d = addDays(d, 7)) {
    buckets.push({ start: new Date(d), end: addDays(d, 7), label: weekLabel(d) })
  }
  return buckets
}

export function buildMonthlyBuckets(from, to, maxBuckets = 6) {
  let start = startOfMonth(from || addMonths(to, -5))
  const end = startOfMonth(to)
  const total = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1
  if (total > maxBuckets) start = addMonths(start, total - maxBuckets)
  const buckets = []
  for (let d = new Date(start); d <= end; d = addMonths(d, 1)) {
    buckets.push({ start: new Date(d), end: addMonths(d, 1), label: monthLabel(d) })
  }
  return buckets
}

/** Full workspace analytics for the given range. All numbers derive from the DB. */
export async function computeAnalytics(prisma, workspaceId, { from, to }) {
  const now = new Date()
  const [tasks, projects, roles, activityLogs] = await Promise.all([
    prisma.task.findMany({
      where: { workspaceId },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
        projectId: true,
        assigneeId: true,
        estimate: true,
      },
    }),
    prisma.project.findMany({
      where: { workspaceId, archived: false },
      select: { id: true, name: true, color: true, status: true, priority: true, endDate: true, startDate: true, ownerId: true },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId, status: 'ACTIVE' },
      include: { user: { select: { id: true, name: true, avatarUrl: true, title: true } } },
    }),
    prisma.activityLog.findMany({
      where: { workspaceId, ...(from ? { createdAt: { gte: from, lte: to } } : { createdAt: { lte: to } }) },
      select: { actorId: true, createdAt: true, action: true },
      take: 5000,
    }),
  ])

  const projectById = new Map(projects.map((p) => [p.id, p]))
  const isDone = (t) => t.status === 'DONE'
  const isOverdue = (t) => !isDone(t) && t.dueDate && new Date(t.dueDate) < now

  // -------------------------------------------------------------- summary
  const totalTasks = tasks.length
  const completedTasks = tasks.filter(isDone).length
  const overdueTasks = tasks.filter(isOverdue).length
  const openTasks = totalTasks - completedTasks
  const completedInRange = tasks.filter((t) => isDone(t) && inRange(t.completedAt, from, to) && (to ? new Date(t.completedAt) <= to : true))
  const createdInRange = tasks.filter((t) => inRange(t.createdAt, from, to))
  const dueInRange = tasks.filter((t) => inRange(t.dueDate, from, to))
  const doneOnTime = completedInRange.filter((t) => t.dueDate && t.completedAt && new Date(t.completedAt) <= new Date(t.dueDate)).length
  const doneWithDue = completedInRange.filter((t) => t.dueDate).length

  const completedProjects = projects.filter((p) => p.status === 'COMPLETED').length
  const activeProjects = projects.filter((p) => p.status === 'ACTIVE').length

  const summary = {
    totalTasks,
    completedTasks,
    openTasks,
    overdueTasks,
    overdueRate: openTasks ? Math.round((overdueTasks / openTasks) * 100) : 0,
    taskCompletionRate: totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0,
    completedInRange: completedInRange.length,
    createdInRange: createdInRange.length,
    dueInRange: dueInRange.length,
    onTimeRate: doneWithDue ? Math.round((doneOnTime / doneWithDue) * 100) : null,
    totalProjects: projects.length,
    completedProjects,
    activeProjects,
    projectCompletionRate: projects.length ? Math.round((completedProjects / projects.length) * 100) : 0,
    teamMembers: roles.length,
    totalEstimateHours: Math.round(tasks.filter((t) => !isDone(t)).reduce((s, t) => s + (t.estimate || 0), 0) / 60),
  }

  // ----------------------------------------------------------- distributions
  const tasksByStatus = TASK_STATUSES.map((status) => ({
    status,
    count: tasks.filter((t) => t.status === status).length,
  }))
  const tasksByPriority = PRIORITIES.map((priority) => {
    const list = tasks.filter((t) => t.priority === priority)
    return { priority, total: list.length, done: list.filter(isDone).length, open: list.filter((t) => !isDone(t)).length }
  })

  // --------------------------------------------------------------- weekly
  const weeklyBuckets = buildWeeklyBuckets(from, to)
  const weekly = weeklyBuckets.map((b) => {
    const created = tasks.filter((t) => new Date(t.createdAt) >= b.start && new Date(t.createdAt) < b.end).length
    const completed = tasks.filter((t) => t.completedAt && new Date(t.completedAt) >= b.start && new Date(t.completedAt) < b.end).length
    const activity = activityLogs.filter((a) => new Date(a.createdAt) >= b.start && new Date(a.createdAt) < b.end).length
    return { label: b.label, weekStart: b.start, created, completed, activity }
  })

  // -------------------------------------------------------------- monthly
  const monthlyBuckets = buildMonthlyBuckets(from, to)
  const monthly = monthlyBuckets.map((b) => ({
    label: b.label,
    monthStart: b.start,
    created: tasks.filter((t) => new Date(t.createdAt) >= b.start && new Date(t.createdAt) < b.end).length,
    completed: tasks.filter((t) => t.completedAt && new Date(t.completedAt) >= b.start && new Date(t.completedAt) < b.end).length,
  }))

  // ------------------------------------------------------ team performance
  const activityByActor = new Map()
  for (const log of activityLogs) activityByActor.set(log.actorId, (activityByActor.get(log.actorId) || 0) + 1)

  const teamPerformance = roles
    .map((m) => {
      const mine = tasks.filter((t) => t.assigneeId === m.userId)
      const done = mine.filter(isDone)
      const completedRange = done.filter((t) => inRange(t.completedAt, from, to)).length
      const overdue = mine.filter(isOverdue).length
      const open = mine.length - done.length
      return {
        id: m.userId,
        name: m.user.name,
        avatarUrl: m.user.avatarUrl,
        title: m.user.title,
        role: m.role,
        assigned: mine.length,
        completed: done.length,
        completedInRange: completedRange,
        open,
        overdue,
        completionRate: mine.length ? Math.round((done.length / mine.length) * 100) : 0,
        overdueRate: mine.length ? Math.round((overdue / mine.length) * 100) : 0,
        activity: activityByActor.get(m.userId) || 0,
      }
    })
    .sort((a, b) => b.completedInRange - a.completedInRange || b.completionRate - a.completionRate || b.activity - a.activity)

  // --------------------------------------------------- project performance
  const projectPerformance = projects
    .map((p) => {
      const pts = tasks.filter((t) => t.projectId === p.id)
      const done = pts.filter(isDone).length
      const overdue = pts.filter(isOverdue).length
      const inProgress = pts.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'IN_REVIEW').length
      const daysLeft = p.endDate ? Math.ceil((new Date(p.endDate) - now) / DAY) : null
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        status: p.status,
        priority: p.priority,
        endDate: p.endDate,
        ownerId: p.ownerId,
        taskCount: pts.length,
        completed: done,
        inProgress,
        overdue,
        progress: pts.length ? Math.round((done / pts.length) * 100) : 0,
        daysLeft,
        atRisk: overdue > 0 || (daysLeft !== null && daysLeft < 0 && p.status !== 'COMPLETED'),
      }
    })
    .sort((a, b) => b.taskCount - a.taskCount)

  // ---------------------------------------------------------- overdue list
  const overdueList = tasks
    .filter(isOverdue)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 12)
    .map((t) => {
      const p = projectById.get(t.projectId)
      const member = roles.find((m) => m.userId === t.assigneeId)
      return {
        id: t.id,
        title: t.title,
        dueDate: t.dueDate,
        priority: t.priority,
        status: t.status,
        project: p ? { id: p.id, name: p.name, color: p.color } : null,
        assignee: member ? { id: member.userId, name: member.user.name, avatarUrl: member.user.avatarUrl } : null,
        daysOverdue: Math.max(1, Math.floor((now - new Date(t.dueDate)) / DAY)),
      }
    })

  // -------------------------------------------------- upcoming deadlines
  const upcoming = tasks
    .filter((t) => !isDone(t) && t.dueDate && new Date(t.dueDate) >= now)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 8)
    .map((t) => {
      const p = projectById.get(t.projectId)
      const member = roles.find((m) => m.userId === t.assigneeId)
      return {
        id: t.id,
        title: t.title,
        dueDate: t.dueDate,
        priority: t.priority,
        status: t.status,
        project: p ? { id: p.id, name: p.name, color: p.color } : null,
        assignee: member ? { id: member.userId, name: member.user.name, avatarUrl: member.user.avatarUrl } : null,
        daysLeft: Math.ceil((new Date(t.dueDate) - now) / DAY),
      }
    })

  // In-range activity split (tasks created vs completed vs overdue due in range)
  const activityInRange = {
    created: createdInRange.length,
    completed: completedInRange.length,
    due: dueInRange.length,
    overdueDue: dueInRange.filter((t) => isOverdue(t)).length,
    totalEvents: activityLogs.length,
  }

  // ------------------------------------------------------------- work load
  const unassigned = tasks.filter((t) => !t.assigneeId && !isDone(t)).length

  return {
    summary: { ...summary, unassigned },
    tasksByStatus,
    tasksByPriority,
    weekly,
    monthly,
    teamPerformance,
    projectPerformance,
    overdueList,
    upcoming,
    activityInRange,
  }
}

/** Human-friendly label for an action code */
export function describeActivity(log) {
  let meta = log.metadata || {}
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta)
    } catch {
      meta = {}
    }
  }
  const map = {
    'workspace.created': `created the workspace`,
    'workspace.updated': `updated workspace settings`,
    'project.created': `created project ${meta.name ? `"${meta.name}"` : ''}`,
    'project.updated': `updated project ${meta.name ? `"${meta.name}"` : ''}`,
    'project.archived': `archived project ${meta.name ? `"${meta.name}"` : ''}`,
    'project.restored': `restored project ${meta.name ? `"${meta.name}"` : ''}`,
    'project.deleted': `deleted project ${meta.name ? `"${meta.name}"` : ''}`,
    'project.member_added': `added ${meta.name || 'a member'} to ${meta.project ? `"${meta.project}"` : 'a project'}`,
    'task.created': `created task ${meta.title ? `"${meta.title}"` : ''}`,
    'task.updated': `updated task ${meta.title ? `"${meta.title}"` : ''}`,
    'task.status_changed': `moved task ${meta.title ? `"${meta.title}"` : ''} to ${String(meta.status || '').replace('_', ' ').toLowerCase()}`,
    'task.deleted': `deleted task ${meta.title ? `"${meta.title}"` : ''}`,
    'task.recurred': `recurring task ${meta.title ? `"${meta.title}"` : ''} created its next occurrence`,
    'task.bulk_deleted': `deleted ${meta.count || 0} tasks`,
    'task.bulk_updated': `updated ${meta.count || 0} tasks in bulk`,
    'comment.created': `commented on ${meta.title ? `"${meta.title}"` : 'a task'}`,
    'member.invited': `invited ${meta.name || 'a member'} as ${String(meta.role || '').toLowerCase()}`,
    'member.role_changed': `changed ${meta.name || 'a member'}'s role to ${String(meta.role || '').toLowerCase()}`,
    'member.removed': `removed ${meta.name || 'a member'} from the workspace`,
    'member.left': `left the workspace`,
    'event.created': `created event ${meta.title ? `"${meta.title}"` : ''}`,
    'event.updated': `updated event ${meta.title ? `"${meta.title}"` : ''}`,
    'event.deleted': `deleted event ${meta.title ? `"${meta.title}"` : ''}`,
    'file.uploaded': `uploaded ${meta.name ? `"${meta.name}"` : 'a file'}`,
    'file.deleted': `deleted file ${meta.name ? `"${meta.name}"` : ''}`,
  }
  return map[log.action] || log.action.replace(/[._]/g, ' ')
}
