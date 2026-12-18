import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, BarChart3, CalendarClock, CheckCircle2, CircleAlert, Clock, FolderKanban, ListTodo,
  Plus, Rocket, TrendingUp, Users,
} from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from 'recharts'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { useSocketEvent } from '../context/SocketContext'
import { api } from '../lib/api'
import { cn, dueMeta, fmtDate, firstName, fmtShort } from '../lib/utils'
import { ROLE_RANK, PROJECT_STATUS, TASK_STATUS, ROLE } from '../lib/constants'
import {
  Avatar, AvatarStack, Badge, Button, Card, CardContent, CardHeader, CardTitle, ColorDot, EmptyState, ErrorState, PageHeader, ProgressBar, Skeleton, SkeletonCard,
} from '../components/ui'
import { ActivityFeed, StatCard } from '../components/shared'
import { ChartTooltip, LegendDot, StatusDonut, STATUS_COLORS } from '../components/charts'

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function Dashboard() {
  const { user, activeWorkspace, activeWorkspaceId } = useAuth()
  const { resolvedTheme } = useTheme()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { openOnboarding } = useOutletContext() || {}
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [completing, setCompleting] = useState(null)

  const rank = ROLE_RANK[activeWorkspace?.role] || 0

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!activeWorkspaceId) return
      if (!silent) setLoading(true)
      setError('')
      try {
        const res = await api.get(`/workspaces/${activeWorkspaceId}/dashboard`)
        setData(res)
      } catch (err) {
        setError(err.message || 'Could not load your dashboard')
      } finally {
        setLoading(false)
      }
    },
    [activeWorkspaceId],
  )

  useEffect(() => {
    load()
  }, [load])

  // Refresh quietly when work happens elsewhere in the workspace.
  useSocketEvent('activity:new', () => load({ silent: true }))
  useSocketEvent('task:changed', () => load({ silent: true }))

  const completeTask = async (task) => {
    setCompleting(task.id)
    try {
      await api.patch(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/status`, { status: 'DONE' })
      toast.success(`Completed “${task.title}”`)
      await load({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not complete the task')
    } finally {
      setCompleting(null)
    }
  }

  const weekly = useMemo(
    () => (data?.weeklyProductivity || []).map((w) => ({ label: w.label, Created: w.created, Completed: w.completed })),
    [data],
  )

  const donut = useMemo(
    () =>
      (data?.taskStatus || []).map((s) => ({
        name: s.status,
        label: TASK_STATUS[s.status]?.label || s.status,
        value: s.count,
        color: STATUS_COLORS[s.status],
      })),
    [data],
  )

  if (error && !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="Your workspace at a glance." />
        <ErrorState title="We couldn't load your dashboard" description={error} onRetry={() => load()} />
      </div>
    )
  }

  const stats = data?.stats
  const s = data?.stats || {}

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {loading && !data ? (
            <>
              <Skeleton className="h-8 w-64" />
              <Skeleton className="mt-2 h-4 w-80" />
            </>
          ) : (
            <>
              <p className="text-[13px] font-medium text-ink-faint">
                {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              </p>
              <h1 className="mt-0.5 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[28px]">
                {greeting()}, {firstName(user?.name)}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                Here&apos;s what&apos;s happening across <span className="font-medium text-ink">{activeWorkspace?.name}</span> today.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" icon={BarChart3} onClick={() => navigate('/analytics')}>
            <span className="hidden xs:inline">View</span> analytics
          </Button>
          {rank >= 2 ? (
            <Button variant="secondary" size="sm" icon={FolderKanban} onClick={() => navigate('/projects', { state: { create: 'project' } })}>
              New project
            </Button>
          ) : null}
          <Button size="sm" icon={Plus} onClick={() => navigate('/tasks', { state: { create: 'task' } })}>
            New task
          </Button>
        </div>
      </div>

      {/* Overdue attention banner */}
      {stats && stats.overdueTasks > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-rose-500/20 dark:bg-rose-500/[0.08]">
          <div className="flex items-start gap-2.5">
            <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <p className="text-[13.5px] text-rose-900 dark:text-rose-200">
              <span className="font-semibold">{stats.overdueTasks} {stats.overdueTasks === 1 ? 'task is' : 'tasks are'} overdue.</span>{' '}
              <span className="text-rose-800/80 dark:text-rose-200/75">Review what&apos;s blocked and get things moving again.</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/tasks?overdue=1')}
            className="focus-ring inline-flex shrink-0 items-center gap-1 self-start rounded-lg px-2 py-1 text-[13px] font-semibold text-rose-700 hover:bg-rose-100/70 sm:self-auto dark:text-rose-300 dark:hover:bg-rose-500/10"
          >
            Review overdue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        {loading && !data
          ? Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} className="!p-4" />)
          : (
            <>
              <StatCard label="Total projects" value={s.totalProjects} icon={FolderKanban} tone="brand" hint={`${s.completedProjects} completed`} to="/projects" />
              <StatCard label="Active projects" value={s.activeProjects} icon={Rocket} tone="blue" hint={`${s.projectCompletionRate}% of all projects done`} to="/projects" />
              <StatCard label="Completed projects" value={s.completedProjects} icon={CheckCircle2} tone="emerald" hint={`${s.totalProjects - s.activeProjects - s.completedProjects} planned or on hold`} to="/projects" />
              <StatCard label="Pending tasks" value={s.pendingTasks} icon={ListTodo} tone="violet" hint={`${s.totalTasks} tasks in total`} to="/tasks" />
              <StatCard label="Overdue tasks" value={s.overdueTasks} icon={Clock} tone={s.overdueTasks > 0 ? 'rose' : 'emerald'} hint={s.overdueTasks > 0 ? 'Need attention' : 'Nothing overdue'} to="/tasks?overdue=1" />
              <StatCard label="Done this month" value={s.completedThisMonth} icon={TrendingUp} tone="emerald" hint={`${s.taskCompletionRate}% task completion rate`} to="/analytics" />
            </>
          )}
      </div>

      {/* Charts */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            action={
              <div className="hidden items-center gap-4 sm:flex">
                <LegendDot color="#6366f1">Completed</LegendDot>
                <LegendDot color={resolvedTheme === 'dark' ? '#475569' : '#cbd5e1'}>Created</LegendDot>
              </div>
            }
          >
            <CardTitle as="h2">Weekly productivity</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">Tasks created vs completed over the last {weekly.length} weeks</p>
          </CardHeader>
          <CardContent>
            {loading && !data ? (
              <Skeleton className="h-[240px] w-full rounded-lg" />
            ) : weekly.every((w) => w.Created === 0 && w.Completed === 0) ? (
              <EmptyState compact icon={BarChart3} title="No productivity data yet" description="Create and complete tasks to see weekly trends here." />
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barGap={4}>
                    <CartesianGrid vertical={false} strokeDasharray="0" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} dy={8} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} />
                    <Bar dataKey="Created" fill={resolvedTheme === 'dark' ? '#475569' : '#cbd5e1'} radius={[4, 4, 0, 0]} maxBarSize={18} />
                    <Bar dataKey="Completed" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">Task completion</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">Distribution of tasks by status</p>
          </CardHeader>
          <CardContent>
            {loading && !data ? (
              <Skeleton className="h-[190px] w-full rounded-lg" />
            ) : (
              <StatusDonut data={donut} total={s.totalTasks || 0} centerLabel="tasks" />
            )}
            {data ? (
              <div className="mt-4 flex items-center justify-between rounded-lg bg-surface-sunken px-3 py-2 text-[12.5px]">
                <span className="text-ink-muted">Completion rate</span>
                <span className="font-semibold text-ink">{s.taskCompletionRate}%</span>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Projects + deadlines */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            action={
              <Link to="/projects" className="focus-ring inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400">
                All projects <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          >
            <CardTitle as="h2">Project progress</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">Completion across active and planned projects</p>
          </CardHeader>
          <CardContent className="px-2 pb-3 sm:px-3">
            {loading && !data ? (
              <div className="space-y-4 px-3 py-1">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-2 flex-1" />
                    <Skeleton className="h-4 w-10" />
                  </div>
                ))}
              </div>
            ) : (data?.projectProgress || []).length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title="No projects yet"
                description="Create your first project to start organising work and tracking progress."
                action={rank >= 2 ? <Button size="sm" icon={Plus} onClick={() => navigate('/projects', { state: { create: 'project' } })}>New project</Button> : null}
              />
            ) : (
              <ul className="divide-y divide-line/70">
                {(data.projectProgress || []).slice(0, 6).map((p) => {
                  const st = PROJECT_STATUS[p.status] || PROJECT_STATUS.PLANNING
                  return (
                    <li key={p.id}>
                      <Link
                        to={`/projects/${p.id}`}
                        state={{ projectName: p.name }}
                        className="focus-ring group flex flex-col gap-2 rounded-lg px-3 py-3 transition-colors hover:bg-surface-sunken sm:flex-row sm:items-center sm:gap-4"
                      >
                        <div className="flex min-w-0 items-center gap-2.5 sm:w-[38%]">
                          <ColorDot color={p.color} className="h-2.5 w-2.5" />
                          <span className="truncate text-[13.5px] font-medium text-ink group-hover:text-brand-600 dark:group-hover:text-brand-400">{p.name}</span>
                          <Badge tone={st.tone} className="hidden md:inline-flex">{st.label}</Badge>
                        </div>
                        <div className="flex flex-1 items-center gap-3">
                          <ProgressBar value={p.progress} tone={p.overdue > 0 ? 'amber' : 'brand'} label={`${p.name} progress`} />
                          <span className="w-9 shrink-0 text-right text-[13px] font-semibold tabular-nums text-ink">{p.progress}%</span>
                        </div>
                        <div className="flex shrink-0 items-center justify-between gap-3 text-[12px] text-ink-faint sm:w-[112px] sm:justify-end">
                          <span className="tabular-nums">{p.completed}/{p.taskCount} tasks</span>
                          {p.overdue > 0 ? <Badge tone="rose">{p.overdue} late</Badge> : null}
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            action={
              <Link to="/calendar" className="focus-ring inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400">
                Calendar <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          >
            <CardTitle as="h2">Upcoming deadlines</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">Tasks due next across all projects</p>
          </CardHeader>
          <CardContent className="px-2 pb-2">
            {loading && !data ? (
              <div className="space-y-3 px-3 py-1">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-7 w-7 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-4/5" />
                      <Skeleton className="h-2.5 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (data?.upcomingDeadlines || []).length === 0 ? (
              <EmptyState compact icon={CalendarClock} title="No upcoming deadlines" description="Tasks with due dates will appear here." />
            ) : (
              <ul className="space-y-0.5">
                {(data.upcomingDeadlines || []).slice(0, 6).map((t) => {
                  const meta = dueMeta(t.dueDate, t.status)
                  return (
                    <li key={t.id}>
                      <Link
                        to={`/tasks?task=${t.id}`}
                        className="focus-ring flex items-start gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-surface-sunken"
                      >
                        <div className="mt-0.5 shrink-0">
                          {t.assignee ? <Avatar name={t.assignee.name} src={t.assignee.avatarUrl} size="sm" /> : <span className="block h-7 w-7 rounded-full border border-dashed border-line" aria-hidden="true" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium text-ink">{t.title}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-ink-faint">
                            <ColorDot color={t.project?.color} /> {t.project?.name}
                          </p>
                        </div>
                        <Badge tone={meta.tone} className="mt-0.5 shrink-0">{meta.label}</Badge>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* My tasks, team, activity */}
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader
            action={
              <Link to="/tasks" className="focus-ring inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400">
                All tasks <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          >
            <CardTitle as="h2">My tasks</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">Assigned to you and still open</p>
          </CardHeader>
          <CardContent className="px-2 pb-2">
            {loading && !data ? (
              <div className="space-y-3 px-3 py-1">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-5 w-5 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-4/5" />
                      <Skeleton className="h-2.5 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (data?.myTasks || []).length === 0 ? (
              <EmptyState compact icon={CheckCircle2} title="You're all caught up" description="Nothing is assigned to you right now." />
            ) : (
              <ul className="space-y-0.5">
                {(data.myTasks || []).map((t) => {
                  const meta = dueMeta(t.dueDate, t.status)
                  return (
                    <li key={t.id} className="flex items-start gap-2.5 rounded-lg px-3 py-2 transition-colors hover:bg-surface-sunken">
                      <button
                        type="button"
                        onClick={() => completeTask(t)}
                        disabled={completing === t.id}
                        className="focus-ring mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-ink-faint/60 text-transparent transition-colors hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-50 dark:hover:bg-emerald-500/15"
                        aria-label={`Mark “${t.title}” as complete`}
                        title="Mark as complete"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </button>
                      <Link to={`/tasks?task=${t.id}`} className="focus-ring min-w-0 flex-1 rounded">
                        <p className="truncate text-[13px] font-medium text-ink">{t.title}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-ink-faint">
                          <ColorDot color={t.project?.color} /> {t.project?.name}
                        </p>
                      </Link>
                      <Badge tone={meta.tone} className="mt-0.5 shrink-0">{meta.label}</Badge>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            action={
              <Link to="/team" className="focus-ring inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400">
                Team <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          >
            <CardTitle as="h2">Team performance</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">Completion by member across all assigned tasks</p>
          </CardHeader>
          <CardContent className="px-2 pb-2">
            {loading && !data ? (
              <div className="space-y-3 px-3 py-1">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-8 w-8 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-1/2" />
                      <Skeleton className="h-1.5 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (data?.teamPerformance || []).length === 0 ? (
              <EmptyState compact icon={Users} title="No teammates yet" description="Invite people to your workspace to see team performance." />
            ) : (
              <ul className="space-y-1">
                {(data.teamPerformance || []).slice(0, 5).map((m) => (
                  <li key={m.id} className="flex items-center gap-3 rounded-lg px-3 py-2">
                    <Avatar name={m.name} src={m.avatarUrl} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[13px] font-medium text-ink">{m.name}</p>
                        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-ink">{m.completionRate}%</span>
                      </div>
                      <ProgressBar value={m.completionRate} tone={m.overdue > 0 ? 'amber' : 'brand'} size="sm" className="mt-1.5" label={`${m.name} completion`} />
                      <p className="mt-1 text-[11.5px] text-ink-faint">
                        {m.completed} completed · {m.open} open{m.overdue > 0 ? ` · ${m.overdue} overdue` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 xl:col-span-1">
          <CardHeader
            action={
              <button
                type="button"
                onClick={openOnboarding}
                className="focus-ring rounded-md text-[13px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
              >
                Take the tour
              </button>
            }
          >
            <CardTitle as="h2">Recent activity</CardTitle>
            <p className="mt-0.5 text-[13px] text-ink-muted">The latest updates from your team</p>
          </CardHeader>
          <CardContent className="px-2.5 pb-3">
            <ActivityFeed
              items={data?.recentActivity || []}
              loading={loading && !data}
              workspaceId={activeWorkspaceId}
              compact
              emptyTitle="No activity yet"
              emptyDescription="Actions like creating projects and completing tasks will show up here."
            />
          </CardContent>
        </Card>
      </div>

      {/* Footer summary strip */}
      {data ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" /> {s.teamMembers} team {s.teamMembers === 1 ? 'member' : 'members'}</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" /> {s.completedTasks} of {s.totalTasks} tasks completed</span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
              {s.onTimeRate !== null && s.onTimeRate !== undefined ? `${s.onTimeRate}% of completed tasks met their deadline` : 'No deadline data yet'}
            </span>
          </div>
          {data.overdueList?.length ? (
            <AvatarStack users={data.overdueList.map((t) => t.assignee).filter(Boolean)} max={4} />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
