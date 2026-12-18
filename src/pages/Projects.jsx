import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Archive, ArchiveRestore, ArrowDown, ArrowUp, CalendarDays, Check, FolderKanban, FolderPlus, LayoutGrid, List,
  MoreHorizontal, Pencil, Plus, SearchX, SquareCheck, Trash2, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import { cn, dateInputToIso, dueMeta, fmtDate, fmtShort, pct, toDateInput } from '../lib/utils'
import { PRIORITIES, PRIORITY, PROJECT_COLORS, PROJECT_STATUS, PROJECT_STATUSES, ROLE_RANK } from '../lib/constants'
import {
  Avatar, AvatarStack, Badge, Button, Card, ColorDot, ConfirmDialog, Dropdown, DropdownItem, DropdownSeparator, EmptyState,
  ErrorState, Field, Input, Modal, PageHeader, Pagination, ProgressBar, SearchInput, SegmentedControl, Select, Skeleton, SkeletonCard, Textarea,
} from '../components/ui'

const schema = z
  .object({
    name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(80, 'Keep the name under 80 characters'),
    description: z.string().trim().max(1000, 'Description must be under 1000 characters').optional(),
    status: z.enum(PROJECT_STATUSES),
    priority: z.enum(PRIORITIES),
    color: z.enum(PROJECT_COLORS),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    ownerId: z.string().min(1, 'Choose a project owner'),
    memberIds: z.array(z.string()).optional(),
  })
  .refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  })

const SORT_OPTIONS = [
  { value: 'updatedAt', label: 'Recently updated' },
  { value: 'createdAt', label: 'Date created' },
  { value: 'name', label: 'Name' },
  { value: 'endDate', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'progress', label: 'Progress' },
]

const DEFAULT_FILTERS = { search: '', status: '', priority: '', archived: 'false', sort: 'updatedAt', order: 'desc', page: 1 }

export default function Projects() {
  const { activeWorkspaceId, activeWorkspace, user } = useAuth()
  const { toast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const rank = ROLE_RANK[activeWorkspace?.role] || 0

  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [searchInput, setSearchInput] = useState('')
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem('nexus.projects.view') || 'grid'
    } catch {
      return 'grid'
    }
  })
  const [data, setData] = useState({ items: [], pagination: { page: 1, pageSize: 12, total: 0, totalPages: 1 }, canManage: false, canDelete: false })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [members, setMembers] = useState([])
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const reqRef = useRef(0)

  useEffect(() => {
    try {
      localStorage.setItem('nexus.projects.view', view)
    } catch {
      /* ignore */
    }
  }, [view])

  // Debounce search input into filters
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.search === searchInput ? f : { ...f, search: searchInput, page: 1 }))
    }, 280)
    return () => clearTimeout(t)
  }, [searchInput])

  const load = useCallback(async () => {
    if (!activeWorkspaceId) return
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({
        search: filters.search,
        status: filters.status,
        priority: filters.priority,
        archived: filters.archived,
        sort: filters.sort,
        order: filters.order,
        page: String(filters.page),
        pageSize: '9',
      })
      const res = await api.get(`/workspaces/${activeWorkspaceId}/projects?${params.toString()}`)
      if (reqRef.current !== reqId) return
      setData(res)
    } catch (err) {
      if (reqRef.current !== reqId) return
      setError(err.message || 'Could not load projects')
    } finally {
      if (reqRef.current === reqId) setLoading(false)
    }
  }, [activeWorkspaceId, filters])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!activeWorkspaceId) return
    api
      .get(`/workspaces/${activeWorkspaceId}/team`)
      .then((res) => setMembers(res.items || []))
      .catch(() => {})
  }, [activeWorkspaceId])

  const openCreate = useCallback(() => {
    if ((ROLE_RANK[activeWorkspace?.role] || 0) < 2) {
      toast.error('Only managers, admins and owners can create projects')
      return
    }
    setEditing(null)
    setFormOpen(true)
  }, [activeWorkspace?.role, toast])

  // Deep link: navigate('/projects', { state: { create: 'project' } })
  useEffect(() => {
    if (location.state?.create === 'project') {
      openCreate()
      navigate(location.pathname, { replace: true, state: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.create])

  const openEdit = (project) => {
    setEditing(project)
    setFormOpen(true)
  }

  const updateFilter = (patch) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }))

  const clearFilters = () => {
    setSearchInput('')
    setFilters(DEFAULT_FILTERS)
  }

  const hasActiveFilters = filters.search || filters.status || filters.priority || filters.archived !== 'false' || filters.sort !== 'updatedAt' || filters.order !== 'desc'

  const toggleArchive = async (project) => {
    try {
      await api.post(`/workspaces/${activeWorkspaceId}/projects/${project.id}/archive`, {})
      toast.success(project.archived ? `Restored “${project.name}”` : `Archived “${project.name}”`)
      load()
    } catch (err) {
      toast.error(err.message || 'Could not update the project')
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/projects/${deleting.id}`)
      toast.success(`Deleted “${deleting.name}”`)
      const nextPage = data.items.length === 1 && filters.page > 1 ? filters.page - 1 : filters.page
      setDeleting(null)
      if (nextPage !== filters.page) setFilters((f) => ({ ...f, page: nextPage }))
      else load()
    } catch (err) {
      toast.error(err.message || 'Could not delete the project')
    } finally {
      setBusy(false)
    }
  }

  const onSaved = (project, isEdit) => {
    setFormOpen(false)
    toast.success(isEdit ? `Updated “${project.name}”` : `Created “${project.name}”`)
    if (isEdit && project.archived && filters.archived === 'false') {
      load()
    } else if (!isEdit && filters.page !== 1) {
      setFilters((f) => ({ ...f, page: 1 }))
    } else {
      load()
    }
  }

  const items = data.items
  const pagination = data.pagination
  const canManage = rank >= 2
  const canDelete = rank >= 3

  return (
    <div className="space-y-5">
      <PageHeader title="Projects" description="Plan, track and ship work across your team.">
        <div className="mt-3 flex items-center gap-2 text-[13px] text-ink-muted">
          <FolderKanban className="h-4 w-4 text-ink-faint" aria-hidden="true" />
          {loading && !data.items.length ? <Skeleton className="h-3 w-24" /> : <span>{pagination.total} {pagination.total === 1 ? 'project' : 'projects'}{filters.archived === 'false' ? '' : filters.archived === 'true' ? ' · archived' : ' · including archived'}</span>}
        </div>
      </PageHeader>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-[13px] text-ink-muted">Organise work into projects and track progress at a glance.</div>
        <div className="flex items-center gap-2">
          <SegmentedControl
            ariaLabel="Project view"
            value={view}
            onChange={setView}
            options={[
              { value: 'grid', icon: LayoutGrid, label: 'Grid', hideLabel: true },
              { value: 'list', icon: List, label: 'List', hideLabel: true },
            ]}
          />
          {canManage ? (
            <Button icon={Plus} onClick={openCreate}>
              New project
            </Button>
          ) : null}
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <SearchInput
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search projects by name or description…"
            className="w-full lg:max-w-xs"
            aria-label="Search projects"
          />
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
            <Select aria-label="Filter by status" value={filters.status} onChange={(e) => updateFilter({ status: e.target.value })}>
              <option value="">All statuses</option>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>
              ))}
            </Select>
            <Select aria-label="Filter by priority" value={filters.priority} onChange={(e) => updateFilter({ priority: e.target.value })}>
              <option value="">All priorities</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY[p].label}</option>
              ))}
            </Select>
            <Select aria-label="Filter archived projects" value={filters.archived} onChange={(e) => updateFilter({ archived: e.target.value })}>
              <option value="false">Active projects</option>
              <option value="true">Archived only</option>
              <option value="all">All projects</option>
            </Select>
            <div className="flex gap-1.5">
              <Select aria-label="Sort projects" value={filters.sort} onChange={(e) => updateFilter({ sort: e.target.value })} className="min-w-0 flex-1">
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => updateFilter({ order: filters.order === 'asc' ? 'desc' : 'asc' })}
                className="focus-ring inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted shadow-xs transition-colors hover:bg-surface-sunken hover:text-ink"
                aria-label={filters.order === 'asc' ? 'Sort ascending, switch to descending' : 'Sort descending, switch to ascending'}
                title={filters.order === 'asc' ? 'Ascending' : 'Descending'}
              >
                {filters.order === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
            </button>
          ) : null}
        </div>
      </Card>

      {error ? (
        <ErrorState title="We couldn't load projects" description={error} onRetry={load} />
      ) : loading && !items.length ? (
        view === 'grid' ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : (
          <Card className="divide-y divide-line p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 py-3">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <Skeleton className="h-3.5 flex-1" />
                <Skeleton className="hidden h-3 w-20 sm:block" />
                <Skeleton className="h-3 w-24" />
              </div>
            ))}
          </Card>
        )
      ) : items.length === 0 ? (
        <Card>
          {hasActiveFilters ? (
            <EmptyState
              icon={SearchX}
              title="No projects match your filters"
              description="Try a different search term, or reset the filters to see every project."
              action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              icon={FolderPlus}
              title={filters.archived === 'true' ? 'No archived projects' : 'Create your first project'}
              description={
                filters.archived === 'true'
                  ? 'Projects you archive will be kept here so you can restore them later.'
                  : 'Projects group related tasks, files and teammates. Start with a name and a rough timeline — you can refine it any time.'
              }
              action={
                canManage && filters.archived !== 'true' ? (
                  <Button icon={Plus} onClick={openCreate}>New project</Button>
                ) : !canManage && filters.archived !== 'true' ? (
                  <p className="text-xs text-ink-faint">Managers, admins and owners can create projects.</p>
                ) : null
              }
            />
          )}
        </Card>
      ) : view === 'grid' ? (
        <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-3', loading && 'opacity-60 transition-opacity')}>
          {items.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              canManage={canManage}
              canDelete={canDelete}
              onEdit={() => openEdit(p)}
              onArchive={() => toggleArchive(p)}
              onDelete={() => setDeleting(p)}
            />
          ))}
        </div>
      ) : (
        <Card className={cn('overflow-hidden', loading && 'opacity-60 transition-opacity')}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead className="border-b border-line bg-surface-sunken/60">
                <tr>
                  <th className="table-th">Project</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Priority</th>
                  <th className="table-th w-[190px]">Progress</th>
                  <th className="table-th">Tasks</th>
                  <th className="table-th">Due date</th>
                  <th className="table-th">Team</th>
                  <th className="table-th w-10"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((p) => {
                  const st = PROJECT_STATUS[p.status] || PROJECT_STATUS.PLANNING
                  const due = dueMeta(p.endDate, p.status === 'COMPLETED' ? 'DONE' : 'TODO')
                  return (
                    <tr key={p.id} className="group transition-colors hover:bg-surface-sunken/60">
                      <td className="table-td max-w-[280px]">
                        <div className="flex items-center gap-3">
                          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink/[0.04] dark:bg-white/[0.06]')}>
                            <ColorDot color={p.color} className="h-2.5 w-2.5" />
                          </span>
                          <div className="min-w-0">
                            <Link to={`/projects/${p.id}`} state={{ projectName: p.name }} className="focus-ring block truncate rounded font-semibold text-ink hover:text-brand-600 dark:hover:text-brand-400">
                              {p.name}
                            </Link>
                            <p className="truncate text-xs text-ink-faint">{p.description || 'No description'}</p>
                          </div>
                          {p.archived ? <Badge tone="neutral">Archived</Badge> : null}
                        </div>
                      </td>
                      <td className="table-td"><Badge tone={st.tone} dot>{st.label}</Badge></td>
                      <td className="table-td"><Badge tone={PRIORITY[p.priority]?.tone}>{PRIORITY[p.priority]?.label}</Badge></td>
                      <td className="table-td">
                        <ProgressBar value={p.progress} tone={p.progress === 100 ? 'emerald' : 'brand'} showLabel />
                      </td>
                      <td className="table-td whitespace-nowrap text-[13px] text-ink-muted">
                        {p.completed ?? p.taskCounts?.DONE ?? 0}/{p.taskCount}
                      </td>
                      <td className="table-td whitespace-nowrap text-[13px]">
                        {p.endDate ? <span className={due.overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-ink-muted'}>{fmtDate(p.endDate)}</span> : <span className="text-ink-faint">—</span>}
                      </td>
                      <td className="table-td">
                        <AvatarStack users={p.members?.map((m) => m.user) || []} max={3} />
                      </td>
                      <td className="table-td text-right">
                        <ProjectMenu project={p} canManage={canManage} canDelete={canDelete} onEdit={() => openEdit(p)} onArchive={() => toggleArchive(p)} onDelete={() => setDeleting(p)} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {pagination.total > 0 ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-[12.5px] text-ink-faint">
            Showing <span className="font-medium text-ink-muted">{(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)}</span> of{' '}
            <span className="font-medium text-ink-muted">{pagination.total}</span> projects
          </p>
          <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={(page) => setFilters((f) => ({ ...f, page }))} />
        </div>
      ) : null}

      <ProjectFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        project={editing}
        members={members}
        workspaceId={activeWorkspaceId}
        currentUserId={user?.id}
        onSaved={onSaved}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => !busy && setDeleting(null)}
        onConfirm={confirmDelete}
        loading={busy}
        title={`Delete “${deleting?.name}”?`}
        description="This permanently deletes the project along with all of its tasks, comments, files and events. This action cannot be undone."
        confirmLabel="Delete project"
      />
    </div>
  )
}

function ProjectMenu({ project, canManage, canDelete, onEdit, onArchive, onDelete }) {
  if (!canManage) return null
  return (
    <Dropdown
      width="w-48"
      trigger={
        <button
          type="button"
          className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-surface-sunken hover:text-ink"
          aria-label={`Actions for ${project.name}`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      }
    >
      <DropdownItem icon={Pencil} onClick={onEdit}>Edit project</DropdownItem>
      <DropdownItem icon={project.archived ? ArchiveRestore : Archive} onClick={onArchive}>
        {project.archived ? 'Restore project' : 'Archive project'}
      </DropdownItem>
      {canDelete ? (
        <>
          <DropdownSeparator />
          <DropdownItem icon={Trash2} danger onClick={onDelete}>Delete project</DropdownItem>
        </>
      ) : null}
    </Dropdown>
  )
}

function ProjectCard({ project: p, canManage, canDelete, onEdit, onArchive, onDelete }) {
  const st = PROJECT_STATUS[p.status] || PROJECT_STATUS.PLANNING
  const pr = PRIORITY[p.priority] || PRIORITY.MEDIUM
  const due = dueMeta(p.endDate, p.status === 'COMPLETED' ? 'DONE' : 'TODO')
  const doneCount = p.taskCounts?.DONE ?? 0
  return (
    <div className="card group relative flex flex-col p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-ink-faint/40 hover:shadow-pop">
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink/[0.04] dark:bg-white/[0.06]">
          <ColorDot color={p.color} className="h-3 w-3" />
        </span>
        <div className="flex items-center gap-1">
          {canManage ? (
            <ProjectMenu project={p} canManage={canManage} canDelete={canDelete} onEdit={onEdit} onArchive={onArchive} onDelete={onDelete} />
          ) : null}
        </div>
      </div>

      <Link to={`/projects/${p.id}`} state={{ projectName: p.name }} className="focus-ring mt-3 block rounded-md">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink transition-colors group-hover:text-brand-600 dark:group-hover:text-brand-400">{p.name}</h3>
          {p.archived ? <Badge tone="neutral">Archived</Badge> : null}
        </div>
        <p className="mt-1 line-clamp-2 min-h-[38px] text-[13px] leading-relaxed text-ink-muted">{p.description || 'No description added yet.'}</p>
      </Link>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge tone={st.tone} dot>{st.label}</Badge>
        <Badge tone={pr.tone}>{pr.label} priority</Badge>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-[12px]">
          <span className="text-ink-muted">{doneCount} of {p.taskCount} tasks done</span>
          <span className="font-semibold tabular-nums text-ink">{p.progress}%</span>
        </div>
        <ProgressBar value={p.progress} tone={p.progress === 100 ? 'emerald' : p.overdue > 0 ? 'amber' : 'brand'} label={`${p.name} progress`} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3.5">
        <div className="flex items-center gap-1.5 text-[12px] text-ink-muted">
          <CalendarDays className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
          {p.endDate ? (
            <span className={cn(p.status !== 'COMPLETED' && new Date(p.endDate) < new Date() && 'font-medium text-rose-600 dark:text-rose-400')}>{fmtDate(p.endDate)}</span>
          ) : (
            <span className="text-ink-faint">No deadline</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 text-[12px] text-ink-faint sm:inline-flex">
            <SquareCheck className="h-3.5 w-3.5" aria-hidden="true" /> {p.taskCount}
          </span>
          <AvatarStack users={p.members?.map((m) => m.user) || []} max={3} />
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ form modal
export function ProjectFormModal({ open, onClose, project, members, workspaceId, currentUserId, onSaved, onError }) {
  const { toast } = useToast()
  const isEdit = !!project
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: {} })

  useEffect(() => {
    if (!open) return
    if (project) {
      reset({
        name: project.name || '',
        description: project.description || '',
        status: project.status || 'PLANNING',
        priority: project.priority || 'MEDIUM',
        color: project.color || 'indigo',
        startDate: toDateInput(project.startDate),
        endDate: toDateInput(project.endDate),
        ownerId: project.ownerId || project.owner?.id || currentUserId || '',
        memberIds: (project.members || []).map((m) => m.userId || m.user?.id).filter(Boolean),
      })
    } else {
      reset({
        name: '',
        description: '',
        status: 'PLANNING',
        priority: 'MEDIUM',
        color: 'indigo',
        startDate: '',
        endDate: '',
        ownerId: currentUserId || '',
        memberIds: currentUserId ? [currentUserId] : [],
      })
    }
  }, [open, project, currentUserId, reset])

  const color = watch('color')
  const ownerId = watch('ownerId')
  const memberIds = watch('memberIds') || []

  const toggleMember = (id) => {
    const next = memberIds.includes(id) ? memberIds.filter((m) => m !== id) : [...memberIds, id]
    setValue('memberIds', next, { shouldDirty: true })
  }

  const onSubmit = async (values) => {
    const payload = {
      name: values.name.trim(),
      description: values.description?.trim() || null,
      status: values.status,
      priority: values.priority,
      color: values.color,
      startDate: values.startDate ? dateInputToIso(values.startDate) : null,
      endDate: values.endDate ? dateInputToIso(values.endDate, { endOfDay: true }) : null,
      ownerId: values.ownerId,
      memberIds: [...new Set([...(values.memberIds || []), values.ownerId])],
    }
    try {
      let res
      if (isEdit) res = await api.patch(`/workspaces/${workspaceId}/projects/${project.id}`, payload)
      else res = await api.post(`/workspaces/${workspaceId}/projects`, payload)
      onSaved(res.project, isEdit)
    } catch (err) {
      if (onError) onError(err)
      toast.error(err.message || 'Could not save the project')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit project' : 'Create a project'}
      description={isEdit ? 'Update details, timeline and team for this project.' : 'Give your project a name and timeline. You can add tasks right after.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button size="sm" type="submit" form="project-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Create project'}
          </Button>
        </>
      }
    >
      <form id="project-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Project name" htmlFor="pf-name" error={errors.name?.message} required>
          <Input id="pf-name" placeholder="e.g. Website relaunch" invalid={!!errors.name} maxLength={80} {...register('name')} />
        </Field>

        <Field label="Description" htmlFor="pf-desc" error={errors.description?.message} optional>
          <Textarea id="pf-desc" rows={3} placeholder="What is this project about? What does success look like?" invalid={!!errors.description} {...register('description')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status" htmlFor="pf-status" error={errors.status?.message}>
            <Select id="pf-status" {...register('status')}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="pf-priority" error={errors.priority?.message}>
            <Select id="pf-priority" {...register('priority')}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY[p].label}</option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" htmlFor="pf-start" error={errors.startDate?.message} optional>
            <Input id="pf-start" type="date" invalid={!!errors.startDate} {...register('startDate')} />
          </Field>
          <Field label="End date" htmlFor="pf-end" error={errors.endDate?.message} optional hint="Used as the project deadline on the calendar.">
            <Input id="pf-end" type="date" invalid={!!errors.endDate} {...register('endDate')} />
          </Field>
        </div>

        <Field label="Colour" error={errors.color?.message}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Project colour">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setValue('color', c, { shouldDirty: true })}
                className={cn(
                  'focus-ring flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform',
                  color === c ? 'scale-110 border-ink/60' : 'border-transparent hover:scale-105',
                )}
              >
                <span className={cn('h-5 w-5 rounded-full', { indigo: 'bg-indigo-500', blue: 'bg-blue-500', violet: 'bg-violet-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', cyan: 'bg-cyan-500', slate: 'bg-slate-400' }[c])}>
                  {color === c ? <Check className="mx-auto h-3.5 w-3.5 text-white" aria-hidden="true" /> : null}
                </span>
              </button>
            ))}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project owner" htmlFor="pf-owner" error={errors.ownerId?.message} required>
            <Select id="pf-owner" invalid={!!errors.ownerId} {...register('ownerId')}>
              <option value="">Select an owner…</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}{m.id === currentUserId ? ' (you)' : ''}</option>
              ))}
            </Select>
          </Field>
          <div>
            <p className="label-base">Team members</p>
            <div className="scrollbar-thin max-h-[148px] space-y-0.5 overflow-y-auto rounded-lg border border-line bg-surface p-1.5">
              {members.length === 0 ? (
                <p className="px-1.5 py-2 text-xs text-ink-faint">Loading team members…</p>
              ) : (
                members.map((m) => {
                  const checked = m.id === ownerId || memberIds.includes(m.id)
                  const isOwner = m.id === ownerId
                  return (
                    <label
                      key={m.id}
                      className={cn('flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1.5 text-[13px] transition-colors hover:bg-surface-sunken', isOwner && 'cursor-default')}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isOwner}
                        onChange={() => toggleMember(m.id)}
                        className="h-4 w-4 rounded border-line"
                      />
                      <Avatar name={m.name} src={m.avatarUrl} size="xs" />
                      <span className="min-w-0 flex-1 truncate text-ink">{m.name}</span>
                      {isOwner ? <span className="text-[11px] font-medium text-ink-faint">Owner</span> : null}
                    </label>
                  )
                })
              )}
            </div>
            <p className="mt-1.5 text-xs text-ink-faint">{members.length} workspace {members.length === 1 ? 'member' : 'members'} available</p>
          </div>
        </div>
      </form>
    </Modal>
  )
}
