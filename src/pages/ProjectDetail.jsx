import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Archive, ArchiveRestore, ArrowLeft, CalendarDays, CheckCircle2, Circle, Clock, Download, FileText, FolderKanban,
  ListChecks, MoreHorizontal, Pencil, Plus, Trash2, UserPlus, Users, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api, downloadWorkspaceFile } from '../lib/api'
import { cn, dueMeta, fmtBytes, fmtDate, fmtDateTime, timeAgo } from '../lib/utils'
import { PRIORITY, PROJECT_STATUS, ROLE_RANK, TASK_STATUS } from '../lib/constants'
import {
  Avatar, AvatarStack, Badge, Button, Card, CardContent, CardHeader, CardDescription, CardTitle, ColorDot, ConfirmDialog,
  Dropdown, DropdownItem, DropdownSeparator, EmptyState, ErrorState, PageLoader, ProgressBar, SegmentedControl, Select, Skeleton, Tabs,
} from '../components/ui'
import { ActivityFeed } from '../components/shared'
import { ProjectFormModal } from './Projects'

export default function ProjectDetail() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const { activeWorkspaceId, activeWorkspace, user } = useAuth()
  const { toast } = useToast()
  const rank = ROLE_RANK[activeWorkspace?.role] || 0

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('overview')
  const [tasks, setTasks] = useState(null)
  const [team, setTeam] = useState([])
  const [files, setFiles] = useState(null)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [addMemberId, setAddMemberId] = useState('')
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    if (!activeWorkspaceId || !projectId) return
    setLoading(true)
    setError('')
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/projects/${projectId}`)
      setData(res)
    } catch (err) {
      setError(err.message || 'Could not load this project')
    } finally {
      setLoading(false)
    }
  }, [activeWorkspaceId, projectId])

  useEffect(() => {
    load()
  }, [load])

  const loadTasks = useCallback(async () => {
    if (!activeWorkspaceId || !projectId) return
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/tasks?projectId=${projectId}&pageSize=100&sort=dueDate&order=asc`)
      setTasks(res.items || [])
    } catch (err) {
      toast.error(err.message || 'Could not load project tasks')
      setTasks([])
    }
  }, [activeWorkspaceId, projectId, toast])

  const loadTeam = useCallback(async () => {
    if (!activeWorkspaceId) return
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/team`)
      setTeam(res.items || [])
    } catch {
      /* non-critical */
    }
  }, [activeWorkspaceId])

  const loadFiles = useCallback(async () => {
    if (!activeWorkspaceId || !projectId) return
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/files?projectId=${projectId}`)
      setFiles(res.items || [])
    } catch {
      setFiles([])
    }
  }, [activeWorkspaceId, projectId])

  useEffect(() => {
    if (tab === 'tasks' && tasks === null) loadTasks()
    if (tab === 'files' && files === null) loadFiles()
  }, [tab, tasks, files, loadTasks, loadFiles])

  useEffect(() => {
    loadTeam()
  }, [loadTeam])

  const project = data?.project
  const canManage = !!data?.canManage
  const canDelete = !!data?.canDelete
  const isOwner = project && rank >= 2

  const availableToAdd = useMemo(() => {
    if (!project) return []
    const ids = new Set((project.members || []).map((m) => m.userId))
    return team.filter((m) => !ids.has(m.id))
  }, [project, team])

  const toggleArchive = async () => {
    try {
      await api.post(`/workspaces/${activeWorkspaceId}/projects/${project.id}/archive`, {})
      toast.success(project.archived ? `Restored “${project.name}”` : `Archived “${project.name}”`)
      load()
    } catch (err) {
      toast.error(err.message || 'Could not update the project')
    }
  }

  const confirmDelete = async () => {
    setBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/projects/${project.id}`)
      toast.success(`Deleted “${project.name}”`)
      navigate('/projects')
    } catch (err) {
      toast.error(err.message || 'Could not delete the project')
      setBusy(false)
    }
  }

  const addMember = async () => {
    if (!addMemberId) return
    setAdding(true)
    try {
      const res = await api.post(`/workspaces/${activeWorkspaceId}/projects/${project.id}/members`, { userId: addMemberId, role: 'MEMBER' })
      toast.success(`${res.member?.user?.name || 'Member'} added to the project`)
      setAddMemberId('')
      load()
    } catch (err) {
      toast.error(err.message || 'Could not add the member')
    } finally {
      setAdding(false)
    }
  }

  const removeMember = async (member) => {
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/projects/${project.id}/members/${member.userId}`)
      toast.success(`${member.user?.name || 'Member'} removed from the project`)
      load()
    } catch (err) {
      toast.error(err.message || 'Could not remove the member')
    }
  }

  const downloadFile = async (f) => {
    try {
      await downloadWorkspaceFile(activeWorkspaceId, f)
    } catch (err) {
      toast.error(err.message || 'Could not download the file')
    }
  }

  if (loading && !project) return <PageLoader label="Loading project…" />
  if (error || !project) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="focus-ring inline-flex items-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to projects
        </Link>
        <ErrorState title="We couldn't load this project" description={error || 'The project may have been deleted.'} onRetry={load} />
      </div>
    )
  }

  const st = PROJECT_STATUS[project.status] || PROJECT_STATUS.PLANNING
  const pr = PRIORITY[project.priority] || PRIORITY.MEDIUM
  const due = dueMeta(project.endDate, project.status === 'COMPLETED' ? 'DONE' : 'TODO')
  const members = project.members || []
  const done = project.taskCounts?.DONE ?? 0

  const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'tasks', label: 'Tasks', count: project.taskCount },
    { id: 'members', label: 'Members', count: members.length },
    { id: 'files', label: 'Files', count: project.fileCount ?? 0 },
    { id: 'activity', label: 'Activity' },
  ]

  return (
    <div className="space-y-5">
      <Link to="/projects" className="focus-ring inline-flex items-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-muted transition-colors hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All projects
      </Link>

      <div className="card relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-brand-500/[0.07] to-transparent" aria-hidden="true" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-surface shadow-xs">
              <ColorDot color={project.color} className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[26px]">{project.name}</h1>
                {project.archived ? <Badge tone="neutral">Archived</Badge> : null}
              </div>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{project.description || 'No description added for this project yet.'}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone={st.tone} dot>{st.label}</Badge>
                <Badge tone={pr.tone}>{pr.label} priority</Badge>
                {project.owner ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                    <Avatar name={project.owner.name} src={project.owner.avatarUrl} size="xs" /> {project.owner.name} · owner
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isOwner ? (
              <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>
            ) : null}
            {isOwner ? (
              <Dropdown
                label="Project actions"
                width="w-48"
                trigger={
                  <Button variant="secondary" size="icon-sm" aria-label="More project actions">
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </Button>
                }
              >
                <DropdownItem icon={project.archived ? ArchiveRestore : Archive} onClick={toggleArchive}>
                  {project.archived ? 'Restore project' : 'Archive project'}
                </DropdownItem>
                {canDelete ? (
                  <>
                    <DropdownSeparator />
                    <DropdownItem icon={Trash2} danger onClick={() => setDeleteOpen(true)}>Delete project</DropdownItem>
                  </>
                ) : null}
              </Dropdown>
            ) : null}
          </div>
        </div>

        <div className="relative mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-surface-sunken/50 p-3.5">
            <p className="text-[12px] font-medium text-ink-muted">Overall progress</p>
            <div className="mt-2 flex items-end justify-between gap-2">
              <span className="text-2xl font-semibold leading-none tracking-[-0.03em] text-ink tabular-nums">{project.progress}%</span>
              <span className="text-[12px] text-ink-faint">{done}/{project.taskCount} done</span>
            </div>
            <ProgressBar value={project.progress} tone={project.progress === 100 ? 'emerald' : 'brand'} size="sm" className="mt-3" label="Project progress" />
          </div>
          <div className="rounded-xl border border-line bg-surface-sunken/50 p-3.5">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink-muted"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Timeline</p>
            <p className="mt-2 text-[13.5px] font-semibold text-ink">{project.startDate ? fmtDate(project.startDate) : 'No start'} → {project.endDate ? fmtDate(project.endDate) : 'No deadline'}</p>
            <p className={cn('mt-1.5 text-xs', due.overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-ink-faint')}>
              {project.endDate ? (project.status === 'COMPLETED' ? 'Completed on schedule' : due.label) : 'Set an end date to track the deadline'}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-sunken/50 p-3.5">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink-muted"><Users className="h-3.5 w-3.5" aria-hidden="true" /> Team</p>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <AvatarStack users={members.map((m) => m.user).filter(Boolean)} max={4} />
              <span className="text-[13px] font-semibold text-ink tabular-nums">{members.length} {members.length === 1 ? 'member' : 'members'}</span>
            </div>
            <p className="mt-1.5 text-xs text-ink-faint">Files shared: {project.fileCount ?? 0}</p>
          </div>
          <div className="rounded-xl border border-line bg-surface-sunken/50 p-3.5">
            <p className="text-[12px] font-medium text-ink-muted">Task breakdown</p>
            <div className="mt-2.5 space-y-1.5">
              {['DONE', 'IN_PROGRESS', 'TODO', 'BACKLOG'].map((s) => (
                <div key={s} className="flex items-center gap-2 text-[12px]">
                  <span className={cn('h-1.5 w-1.5 rounded-full', TASK_STATUS[s].dot)} aria-hidden="true" />
                  <span className="flex-1 text-ink-muted">{TASK_STATUS[s].label}</span>
                  <span className="font-semibold tabular-nums text-ink">{project.taskCounts?.[s] ?? 0}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Tabs tabs={TABS} value={tab} onChange={setTab} ariaLabel="Project sections" />

      {tab === 'overview' ? (
        <div className="grid gap-5 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader action={<Button variant="ghost" size="xs" iconRight={Plus} onClick={() => navigate(`/tasks?project=${project.id}&create=1`)}>New task</Button>}>
              <CardTitle>Upcoming tasks</CardTitle>
              <CardDescription>Open tasks with due dates, earliest first.</CardDescription>
            </CardHeader>
            <CardContent>
              {project.upcomingTasks?.length ? (
                <ul className="divide-y divide-line">
                  {project.upcomingTasks.map((t) => {
                    const meta = dueMeta(t.dueDate, t.status)
                    return (
                      <li key={t.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', TASK_STATUS[t.status]?.dot)} aria-hidden="true" />
                        <Link to={`/tasks?task=${t.id}`} className="focus-ring min-w-0 flex-1 truncate rounded text-[13.5px] font-medium text-ink hover:text-brand-600 dark:hover:text-brand-400">
                          {t.title}
                        </Link>
                        <Badge tone={PRIORITY[t.priority]?.tone}>{PRIORITY[t.priority]?.label}</Badge>
                        <span className={cn('hidden w-28 text-right text-xs sm:block', meta.overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-ink-muted')}>{meta.label}</span>
                        <Avatar name={t.assignee?.name || 'Unassigned'} src={t.assignee?.avatarUrl} size="xs" />
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <EmptyState compact icon={ListChecks} title="No upcoming tasks" description="Tasks with due dates will appear here." />
              )}
              <div className="mt-4 border-t border-line pt-4">
                <Button variant="secondary" size="sm" onClick={() => navigate(`/tasks?project=${project.id}`)}>Open task board</Button>
              </div>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader action={<Link to={`/files?project=${project.id}`} className="focus-ring rounded text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">View files</Link>}>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>What changed in this project.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActivityFeed items={project.activity || []} workspaceId={activeWorkspaceId} emptyTitle="No activity yet" emptyDescription="Changes to this project will show up here." compact />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === 'tasks' ? (
        <Card className="overflow-hidden">
          <CardHeader action={<Button size="sm" icon={Plus} onClick={() => navigate(`/tasks?project=${project.id}&create=1`)}>Add task</Button>}>
            <CardTitle>Project tasks</CardTitle>
            <CardDescription>All tasks across every status. Open the board to drag between columns.</CardDescription>
          </CardHeader>
          {tasks === null ? (
            <div className="space-y-2 px-5 pb-5">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
            </div>
          ) : tasks.length === 0 ? (
            <EmptyState icon={ListChecks} title="No tasks in this project yet" description="Break the work down into tasks so progress is visible to everyone." action={<Button size="sm" icon={Plus} onClick={() => navigate(`/tasks?project=${project.id}&create=1`)}>Create a task</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead className="border-y border-line bg-surface-sunken/60">
                  <tr>
                    <th className="table-th">Task</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Priority</th>
                    <th className="table-th">Assignee</th>
                    <th className="table-th">Due</th>
                    <th className="table-th">Comments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {tasks.map((t) => {
                    const meta = dueMeta(t.dueDate, t.status)
                    return (
                      <tr key={t.id} className="transition-colors hover:bg-surface-sunken/50">
                        <td className="table-td max-w-[340px]">
                          <Link to={`/tasks?task=${t.id}`} className="focus-ring block truncate rounded font-medium text-ink hover:text-brand-600 dark:hover:text-brand-400">{t.title}</Link>
                          {t.labels?.length ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {t.labels.slice(0, 3).map((l) => (
                                <span key={l.id} className="rounded bg-ink/[0.05] px-1.5 py-px text-[10.5px] font-medium text-ink-muted dark:bg-white/[0.06]">{l.name}</span>
                              ))}
                            </div>
                          ) : null}
                        </td>
                        <td className="table-td"><Badge tone={TASK_STATUS[t.status]?.tone} dot>{TASK_STATUS[t.status]?.label}</Badge></td>
                        <td className="table-td"><Badge tone={PRIORITY[t.priority]?.tone}>{PRIORITY[t.priority]?.label}</Badge></td>
                        <td className="table-td">
                          {t.assignee ? (
                            <span className="flex items-center gap-2 text-[13px] text-ink"><Avatar name={t.assignee.name} src={t.assignee.avatarUrl} size="xs" /><span className="truncate">{t.assignee.name}</span></span>
                          ) : <span className="text-xs text-ink-faint">Unassigned</span>}
                        </td>
                        <td className={cn('table-td whitespace-nowrap text-[13px]', meta.overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-ink-muted')}>
                          {t.dueDate ? meta.label : '—'}
                        </td>
                        <td className="table-td text-[13px] text-ink-muted">{t._count?.comments ?? 0}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'members' ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Project members</CardTitle>
              <CardDescription>People with access to this project and its tasks.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              {members.map((m) => (
                <div key={m.id || m.userId} className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-sunken/60">
                  <Avatar name={m.user?.name} src={m.user?.avatarUrl} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold text-ink">{m.user?.name}{m.userId === user?.id ? ' (you)' : ''}</p>
                    <p className="truncate text-xs text-ink-muted">{m.user?.title || m.user?.email || 'Team member'}</p>
                  </div>
                  <Badge tone={m.userId === project.ownerId ? 'brand' : 'neutral'}>{m.userId === project.ownerId ? 'Owner' : m.role === 'LEAD' ? 'Lead' : 'Member'}</Badge>
                  {canManage && m.userId !== project.ownerId ? (
                    <button
                      type="button"
                      onClick={() => removeMember(m)}
                      aria-label={`Remove ${m.user?.name || 'member'} from project`}
                      className="focus-ring rounded-lg p-1.5 text-ink-faint transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Add a teammate</CardTitle>
              <CardDescription>Workspace members not yet on this project.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {canManage ? (
                <>
                  <Select aria-label="Choose workspace member to add" value={addMemberId} onChange={(e) => setAddMemberId(e.target.value)}>
                    <option value="">{availableToAdd.length ? 'Select a person…' : 'Everyone is already a member'}</option>
                    {availableToAdd.map((m) => (
                      <option key={m.id} value={m.id}>{m.name} — {m.role?.toLowerCase()}</option>
                    ))}
                  </Select>
                  <Button size="sm" icon={UserPlus} loading={adding} disabled={!addMemberId} onClick={addMember} className="w-full">Add to project</Button>
                  <p className="text-xs leading-relaxed text-ink-faint">New members are added as project members and notified.</p>
                </>
              ) : (
                <p className="text-[13px] text-ink-muted">Only managers, admins and owners can manage project members.</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === 'files' ? (
        <Card>
          <CardHeader action={<Link to={`/files?project=${project.id}`} className="focus-ring rounded text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Open file library</Link>}>
            <CardTitle>Project files</CardTitle>
            <CardDescription>Documents, images and exports attached to this project.</CardDescription>
          </CardHeader>
          <CardContent>
            {files === null ? (
              <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}</div>
            ) : files.length === 0 ? (
              <EmptyState compact icon={FileText} title="No files yet" description="Upload files from the Files page and attach them to this project." />
            ) : (
              <ul className="divide-y divide-line">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink/[0.04] text-ink-muted dark:bg-white/[0.06]">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium text-ink">{f.name}</p>
                      <p className="text-xs text-ink-faint">{fmtBytes(f.size)} · {f.uploadedBy?.name || 'Unknown'} · {timeAgo(f.createdAt)}</p>
                    </div>
                    <Button variant="ghost" size="icon-sm" icon={Download} onClick={() => downloadFile(f)} aria-label={`Download ${f.name}`} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === 'activity' ? (
        <Card>
          <CardHeader>
            <CardTitle>Project activity</CardTitle>
            <CardDescription>The latest changes to this project and its tasks.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityFeed items={project.activity || []} workspaceId={activeWorkspaceId} emptyTitle="No activity yet" emptyDescription="Changes to this project will show up here." />
          </CardContent>
        </Card>
      ) : null}

      <ProjectFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        project={project}
        members={team}
        workspaceId={activeWorkspaceId}
        currentUserId={user?.id}
        onSaved={() => {
          setEditOpen(false)
          toast.success('Project updated')
          load()
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => !busy && setDeleteOpen(false)}
        onConfirm={confirmDelete}
        loading={busy}
        title={`Delete “${project.name}”?`}
        description="This permanently deletes the project along with all of its tasks, comments, files and events. This action cannot be undone."
        confirmLabel="Delete project"
      />
    </div>
  )
}
