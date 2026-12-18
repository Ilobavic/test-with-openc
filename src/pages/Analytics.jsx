import { useCallback, useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download, TrendingUp } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, downloadCsv } from '../lib/api'
import { cn, fmtDate, fmtShort } from '../lib/utils'
import { TASK_STATUS } from '../lib/constants'
import { Avatar, Badge, Button, Card, CardContent, CardHeader, CardTitle, CardDescription, EmptyState, ErrorState, PageHeader, ProgressBar, SegmentedControl, Select, Skeleton } from '../components/ui'
import { ChartTooltip, StatusDonut, STATUS_COLORS, PRIORITY_COLORS, LegendDot } from '../components/charts'
import { ActivityFeed, StatCard } from '../components/shared'

const RANGES = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: 'all', label: 'All time' },
]

function useChartColors() {
  // CSS variable aware colors with safe fallbacks for Recharts (needs raw values)
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  return useMemo(() => ({
    grid: dark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)',
    tick: dark ? '#94a3b8' : '#64748b',
    brand: '#6366f1',
    brandSoft: dark ? 'rgba(99,102,241,0.18)' : 'rgba(99,102,241,0.10)',
    emerald: '#10b981',
    emeraldSoft: dark ? 'rgba(16,185,129,0.18)' : 'rgba(16,185,129,0.10)',
    amber: '#f59e0b',
    rose: '#f43f5e',
    slate: '#94a3b8',
  }), [dark])
}

export default function Analytics() {
  const { activeWorkspaceId, activeWorkspace } = useAuth()
  const { toast } = useToast()
  const [range, setRange] = useState('30d')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState('')
  const colors = useChartColors()

  const load = useCallback(async () => {
    if (!activeWorkspaceId) return
    setLoading(true); setError('')
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/analytics?range=${encodeURIComponent(range)}`)
      setData(res)
    } catch (err) { setError(err.message || 'Could not load analytics') }
    finally { setLoading(false) }
  }, [activeWorkspaceId, range])

  useEffect(() => { load() }, [load])

  const onExport = async (type) => {
    setExporting(type)
    try {
      const name = await downloadCsv(activeWorkspaceId, type, range)
      toast.success(`Exported ${name}`)
    } catch (err) { toast.error(err.message || 'Export failed') }
    finally { setExporting('') }
  }

  const s = data?.summary
  const statusData = useMemo(() => (data?.tasksByStatus || []).map((d) => ({ name: d.status, value: d.count, label: TASK_STATUS[d.status]?.label || d.status, color: STATUS_COLORS[d.status] || '#94a3b8' })), [data])
  const priorityData = useMemo(() => (data?.tasksByPriority || []).map((d) => ({ name: d.priority.charAt(0) + d.priority.slice(1).toLowerCase(), value: d.total, color: PRIORITY_COLORS[d.priority] || '#6366f1' })), [data])
  const weekly = data?.weekly || []
  const maxTeam = Math.max(1, ...(data?.teamPerformance || []).map((m) => m.assigned || 0))

  return (
    <div className="space-y-5">
      <PageHeader title="Analytics" description={`Performance and workload insights for ${activeWorkspace?.name || 'your workspace'}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value)} className="w-[140px]">
              {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </Select>
            <Select aria-label="Export report" value="" onChange={(e) => { if (e.target.value) onExport(e.target.value); e.target.value = '' }} disabled={!!exporting}>
              <option value="">{exporting ? 'Exporting…' : 'Export CSV'}</option>
              <option value="summary">Summary report</option>
              <option value="tasks">Tasks</option>
              <option value="projects">Projects</option>
              <option value="team">Team report</option>
            </Select>
          </div>
        }
      />

      {error ? <ErrorState title="Couldn't load analytics" description={error} onRetry={load} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard label="Completion rate" value={s ? `${s.taskCompletionRate}%` : '—'} icon={TrendingUp} tone="brand" loading={loading && !data} hint={s ? `${s.completedTasks} of ${s.totalTasks} tasks done` : ' '} />
            <StatCard label="Completed in range" value={s?.completedInRange ?? '—'} icon={TrendingUp} tone="emerald" loading={loading && !data} hint={s ? `${s.createdInRange} created in range` : ' '} />
            <StatCard label="Overdue tasks" value={s?.overdueTasks ?? '—'} icon={TrendingUp} tone={s?.overdueTasks ? 'rose' : 'slate'} loading={loading && !data} hint="Open tasks past due date" />
            <StatCard label="On-time rate" value={s?.onTimeRate != null ? `${s.onTimeRate}%` : '—'} icon={TrendingUp} tone="amber" loading={loading && !data} hint="Completed on/before due date" />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className={cn(loading && !data && 'overflow-hidden')}>
              <CardHeader>
                <CardTitle>Task throughput</CardTitle>
                <CardDescription>Tasks created vs completed (last 8 weeks).</CardDescription>
              </CardHeader>
              <CardContent className="h-[280px]">
                {loading && !data ? <Skeleton className="h-full w-full rounded-xl" /> : weekly.length === 0 ? <EmptyState compact icon={TrendingUp} title="No activity data" description="Task activity will appear here once work starts moving." /> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={weekly} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gCreated" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={colors.brand} stopOpacity={0.25} /><stop offset="95%" stopColor={colors.brand} stopOpacity={0} /></linearGradient>
                        <linearGradient id="gDone" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={colors.emerald} stopOpacity={0.25} /><stop offset="95%" stopColor={colors.emerald} stopOpacity={0} /></linearGradient>
                      </defs>
                      <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: colors.tick }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 12, fill: colors.tick }} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="created" name="Created" stroke={colors.brand} fill="url(#gCreated)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                      <Area type="monotone" dataKey="completed" name="Completed" stroke={colors.emerald} fill="url(#gDone)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
              <div className="flex items-center gap-4 border-t border-line px-5 py-3">
                <LegendDot color={colors.brand}>Created</LegendDot>
                <LegendDot color={colors.emerald}>Completed</LegendDot>
              </div>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Tasks by status</CardTitle>
                <CardDescription>Current distribution across the workflow.</CardDescription>
              </CardHeader>
              <CardContent>
                {loading && !data ? <Skeleton className="h-[220px] w-full rounded-xl" /> : <StatusDonut data={statusData} total={s?.totalTasks || 0} centerLabel="tasks" />}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Tasks by priority</CardTitle>
                <CardDescription>Where effort is concentrated.</CardDescription>
              </CardHeader>
              <CardContent className="h-[260px]">
                {loading && !data ? <Skeleton className="h-full w-full rounded-xl" /> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={priorityData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="20%">
                      <CartesianGrid stroke={colors.grid} strokeDasharray="4 4" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: colors.tick }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 12, fill: colors.tick }} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: colors.brandSoft }} />
                      <Bar dataKey="value" name="Tasks" radius={[6, 6, 0, 0]}>
                        {priorityData.map((entry) => <Cell key={entry.name} fill={entry.color || colors.brand} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Team performance</CardTitle>
                <CardDescription>Assigned work, completion and overdue load.</CardDescription>
              </CardHeader>
              <CardContent>
                {loading && !data ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><Skeleton key={i} className="h-12 w-full rounded-lg" />)}</div> : (data?.teamPerformance || []).length === 0 ? <EmptyState compact icon={TrendingUp} title="No team data yet" description="Assign tasks to team members to see performance here." /> : (
                  <ul className="space-y-3">
                    {(data.teamPerformance || []).slice(0, 8).map((m) => (
                      <li key={m.id} className="flex items-center gap-3">
                        <Avatar name={m.name} src={m.avatarUrl} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-[13px] font-medium text-ink">{m.name}</p>
                            <p className="shrink-0 text-[12px] text-ink-muted tabular-nums">{m.completed}/{m.assigned} done</p>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.07] dark:bg-white/[0.09]">
                              <div className="h-full rounded-full bg-brand-500" style={{ width: `${m.assigned ? Math.round((m.completed / m.assigned) * 100) : 0}%` }} />
                            </div>
                            <span className="w-16 text-right text-[11.5px] text-ink-faint">{m.overdue ? <span className="text-rose-600 dark:text-rose-400">{m.overdue} overdue</span> : `${m.completionRate}%`}</span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <Card>
              <CardHeader>
                <CardTitle>Project progress</CardTitle>
                <CardDescription>Completion across active and recent projects.</CardDescription>
              </CardHeader>
              <CardContent>
                {loading && !data ? <div className="space-y-3">{Array.from({length:5}).map((_,i)=><Skeleton key={i} className="h-10 w-full rounded-lg" />)}</div> : (data?.projectPerformance || []).length === 0 ? <EmptyState compact icon={TrendingUp} title="No projects to report" description="Project progress will appear once projects and tasks exist." /> : (
                  <ul className="space-y-3">
                    {(data.projectPerformance || []).slice(0, 8).map((p) => (
                      <li key={p.id}>
                        <div className="flex items-center justify-between gap-3 text-[13px]">
                          <span className="flex min-w-0 items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: {indigo:'#6366f1',blue:'#3b82f6',violet:'#8b5cf6',emerald:'#10b981',amber:'#f59e0b',rose:'#f43f5e',cyan:'#06b6d4',slate:'#94a3b8'}[p.color] || '#6366f1' }} /><span className="truncate font-medium text-ink">{p.name}</span></span>
                          <span className="shrink-0 text-ink-muted tabular-nums">{p.completed}/{p.taskCount} · {p.progress}%</span>
                        </div>
                        <div className="mt-1.5"><ProgressBar value={p.progress} tone={p.progress === 100 ? 'emerald' : 'brand'} size="sm" label={`${p.name} progress`} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>Latest workspace actions in this range.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActivityFeed items={data?.recentActivity || []} loading={loading && !data} workspaceId={activeWorkspaceId} emptyTitle="No recent activity" emptyDescription="Activity in this period will show up here." />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
