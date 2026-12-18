import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  ArrowDown, ArrowUp, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, CornerDownRight, Flag,
  GripVertical, LayoutGrid, Link2, List, MessageSquare, Pencil, Plus, Repeat, Tag, Trash2, User, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import {
  addDays, addMonths, cn, dateInputToIso, dueMeta, fmtDate, fmtMonthYear, fmtShort, isSameDay, isToday, startOfMonth,
  startOfWeek, timeAgo, toDate, toDateInput,
} from '../lib/utils'
import { LABEL_COLORS, PRIORITIES, PRIORITY, PROJECT_STATUS, ROLE_RANK, TASK_STATUS, TASK_STATUSES } from '../lib/constants'
import {
  Avatar, Badge, Button, Card, ColorDot, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageHeader,
  Pagination, SearchInput, SegmentedControl, Select, Skeleton, Textarea,
} from '../components/ui'

const RECURRENCES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']
const RECURRENCE_LABEL = { NONE: 'Does not repeat', DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly' }

const taskSchema = z
  .object({
    title: z.string().trim().min(2, 'Task title must be at least 2 characters').max(160, 'Keep the title under 160 characters'),
    description: z.string().trim().max(5000, 'Description must be under 5000 characters').optional(),
    projectId: z.string().min(1, 'Choose a project'),
    status: z.enum(TASK_STATUSES),
    priority: z.enum(PRIORITIES),
    assigneeId: z.string().optional(),
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
    estimate: z
      .string()
      .optional()
      .refine((v) => !v || (/^\d+$/.test(String(v)) && Number(v) >= 0 && Number(v) <= 1000), 'Estimate must be a whole number of minutes (0–1000)'),
    recurrence: z.enum(RECURRENCES),
    recurrenceEndsAt: z.string().optional(),
    dependsOnId: z.string().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.startDate && d.dueDate && d.dueDate < d.startDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueDate'], message: 'Due date must be on or after the start date' })
    }
    if (d.recurrence !== 'NONE' && !d.dueDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueDate'], message: 'Recurring tasks need a due date so the next occurrence can be scheduled' })
    }
  })

const SORT_OPTIONS = [
  { value: 'position', label: 'Manual order' },
  { value: 'dueDate', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'title', label: 'Title' },
  { value: 'createdAt', label: 'Recently created' },
  { value: 'updatedAt', label: 'Recently updated' },
]

const EMPTY_FILTERS = { search: '', status: '', priority: '', assigneeId: '', sort: 'position', order: 'asc', page: 1 }

export default function Tasks() {
  const { activeWorkspaceId, activeWorkspace, user } = useAuth()
  const { toast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const rank = ROLE_RANK[activeWorkspace?.role] || 0

  const taskParam = params.get('task')
  const projectFilter = params.get('project') || ''
  const overdueFilter = params.get('overdue') === '1'
  const createParam = params.get('create')

  const [view, setView] = useState(() => {
    try {
      const v = localStorage.getItem('nexus.tasks.view')
      return ['board', 'table', 'calendar'].includes(v) ? v : 'board'
    } catch {
      return 'board'
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('nexus.tasks.view', view)
    } catch {
      /* ignore */
    }
  }, [view])

  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [searchInput, setSearchInput] = useState('')
  const [data, setData] = useState({ items: [], counts: {}, pagination: { page: 1, pageSize: 12, total: 0, totalPages: 1 }, canManage: false })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [projects, setProjects] = useState([])
  const [members, setMembers] = useState([])
  const reqRef = useRef(0)

  // UI state
  const [dragId, setDragId] = useState(null)
  const [dragOver, setDragOver] = useState(null)
  const [picked, setPicked] = useState(null) // { taskId, targetStatus }
  const [announcement, setAnnouncement] = useState('')
  const [calMonth, setCalMonth] = useState(() => startOfMonth(new Date()))
  const [selected, setSelected] = useState(() => new Set())

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [formDefaults, setFormDefaults] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [commentBody, setCommentBody] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [labelName, setLabelName] = useState('')
  const [labelColor, setLabelColor] = useState('indigo')
  const [depTarget, setDepTarget] = useState('')
  const [busy, setBusy] = useState(false)

  const canManage = !!data.canManage || rank >= 2

  const updateParams = useCallback(
    (patch) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === undefined || v === '' || v === false) next.delete(k)
            else next.set(k, String(v))
          }
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const setFilter = (patch) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }))

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.search === searchInput ? f : { ...f, search: searchInput, page: 1 }))
    }, 280)
    return () => clearTimeout(t)
  }, [searchInput])

  // ------------------------------------------------------------- reference data
  useEffect(() => {
    if (!activeWorkspaceId) return
    let alive = true
    api
      .get(`/workspaces/${activeWorkspaceId}/team`)
      .then((res) => alive && setMembers(res.items || []))
      .catch(() => {})
    api
      .get(`/workspaces/${activeWorkspaceId}/projects?pageSize=50&archived=all&sort=name&order=asc`)
      .then((res) => alive && setProjects(res.items || []))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [activeWorkspaceId])

  // Reset pagination when scope changes
  useEffect(() => {
    setFilters((f) => (f.page === 1 ? f : { ...f, page: 1 }))
    setSelected(new Set())
  }, [projectFilter, overdueFilter, view])

  // ------------------------------------------------------------------- load list
  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!activeWorkspaceId) return
      const reqId = ++reqRef.current
      if (!quiet) setLoading(true)
      setError('')
      try {
        const q = new URLSearchParams()
        if (projectFilter) q.set('projectId', projectFilter)
        if (overdueFilter) q.set('overdue', 'true')
        if (filters.search) q.set('search', filters.search)
        if (filters.status) q.set('status', filters.status)
        if (filters.priority) q.set('priority', filters.priority)
        if (filters.assigneeId) q.set('assigneeId', filters.assigneeId)
        q.set('sort', filters.sort)
        q.set('order', filters.order)
        q.set('page', String(view === 'table' ? filters.page : 1))
        q.set('pageSize', String(view === 'table' ? 12 : 300))
        const res = await api.get(`/workspaces/${activeWorkspaceId}/tasks?${q.toString()}`)
        if (reqRef.current !== reqId) return
        setData(res)
        setSelected((prev) => {
          if (!prev.size) return prev
          const ids = new Set((res.items || []).map((t) => t.id))
          const next = new Set([...prev].filter((id) => ids.has(id)))
          return next.size === prev.size ? prev : next
        })
      } catch (err) {
        if (reqRef.current !== reqId) return
        setError(err.message || 'Could not load tasks')
      } finally {
        if (reqRef.current === reqId) setLoading(false)
      }
    },
    [activeWorkspaceId, projectFilter, overdueFilter, filters, view],
  )

  useEffect(() => {
    load()
  }, [load])

  // --------------------------------------------------------------- load detail
  const loadDetail = useCallback(
    async (id, { silent = false } = {}) => {
      if (!activeWorkspaceId || !id) return
      if (!silent) setDetailLoading(true)
      setDetailError('')
      try {
        const res = await api.get(`/workspaces/${activeWorkspaceId}/tasks/${id}`)
        setDetail(res)
      } catch (err) {
        setDetailError(err.message || 'Could not load the task')
        setDetail(null)
      } finally {
        setDetailLoading(false)
      }
    },
    [activeWorkspaceId],
  )

  useEffect(() => {
    setCommentBody('')
    setLabelName('')
    setDepTarget('')
    if (!taskParam) {
      setDetail(null)
      setDetailError('')
      return
    }
    loadDetail(taskParam)
  }, [taskParam, loadDetail])

  // ------------------------------------------------------------- create triggers
  const openCreate = useCallback(
    (defaults = null) => {
      setEditing(null)
      setFormDefaults(defaults)
      setFormOpen(true)
    },
    [],
  )

  useEffect(() => {
    const wants = location.state?.create === 'task' || createParam === '1'
    if (!wants) return
    openCreate(projectFilter ? { projectId: projectFilter } : null)
    const next = new URLSearchParams(params)
    next.delete('create')
    const qs = next.toString()
    navigate({ pathname: location.pathname, search: qs ? `?${qs}` : '' }, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.create, createParam])

  const openDetail = (id) => updateParams({ task: id })
  const closeDetail = () => updateParams({ task: null })

  // ------------------------------------------------------------- move / status
  const applyTaskUpdate = (updated) => {
    setData((prev) => ({
      ...prev,
      items: prev.items.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)),
    }))
    setDetail((prev) => (prev && prev.task?.id === updated.id ? { ...prev, task: { ...prev.task, ...updated } } : prev))
  }

  const moveTask = useCallback(
    async (taskId, nextStatus) => {
      if (!activeWorkspaceId) return
      const current = data.items.find((t) => t.id === taskId)
      if (!current || current.status === nextStatus) return
      const targetTasks = data.items.filter((t) => t.status === nextStatus)
      const position = targetTasks.reduce((max, t) => Math.max(max, Number(t.position) || 0), 0) + 100
      const previous = current.status
      // Optimistic update
      setData((prev) => ({
        ...prev,
        items: prev.items.map((t) => (t.id === taskId ? { ...t, status: nextStatus, position } : t)),
      }))
      try {
        const res = await api.patch(`/workspaces/${activeWorkspaceId}/tasks/${taskId}/status`, { status: nextStatus, position })
        applyTaskUpdate(res.task)
        setAnnouncement(`Moved “${res.task.title}” to ${TASK_STATUS[nextStatus].label}.`)
        load({ quiet: true })
      } catch (err) {
        setData((prev) => ({
          ...prev,
          items: prev.items.map((t) => (t.id === taskId ? { ...t, status: previous } : t)),
        }))
        toast.error(err.message || 'Could not move the task')
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeWorkspaceId, data.items, load, toast],
  )

  const canMoveTask = (t) => canManage || t.assigneeId === user?.id || t.createdById === user?.id

  // ----------------------------------------------------------- kanban DnD handlers
  const onDragStart = (e, t) => {
    if (!canMoveTask(t)) {
      e.preventDefault()
      return
    }
    e.dataTransfer.setData('text/plain', t.id)
    e.dataTransfer.effectAllowed = 'move'
    setDragId(t.id)
  }

  const onDropColumn = (e, status) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain') || dragId
    setDragId(null)
    setDragOver(null)
    if (id) moveTask(id, status)
  }

  const onCardKeyDown = (e, t) => {
    const idx = TASK_STATUSES.indexOf(picked?.taskId === t.id ? picked.targetStatus : t.status)
    if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault()
      if (!picked) {
        if (!canMoveTask(t)) {
          setAnnouncement(`“${t.title}” can only be moved by its assignee, creator or a manager.`)
          return
        }
        setPicked({ taskId: t.id, fromStatus: t.status, targetStatus: t.status })
        setAnnouncement(`Picked up “${t.title}” in ${TASK_STATUS[t.status].label}. Use left and right arrow keys to choose a column, Space to drop, Escape to cancel.`)
      } else if (picked.taskId === t.id) {
        const target = picked.targetStatus
        const title = t.title
        setPicked(null)
        if (target !== picked.fromStatus) {
          setAnnouncement(`Dropped “${title}” in ${TASK_STATUS[target].label}.`)
          moveTask(t.id, target)
        } else {
          setAnnouncement(`Dropped “${title}” in ${TASK_STATUS[target].label}.`)
        }
      }
      return
    }
    if (e.key === 'Escape' && picked?.taskId === t.id) {
      e.preventDefault()
      setPicked(null)
      setAnnouncement(`Cancelled moving “${t.title}”.`)
      return
    }
    if (picked?.taskId === t.id && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const delta = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1
      const next = Math.max(0, Math.min(TASK_STATUSES.length - 1, idx + delta))
      const nextStatus = TASK_STATUSES[next]
      // Focus the matching column header for visual context
      const col = document.getElementById(`task-col-${nextStatus}`)
      col?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
      setPicked((p) => ({ ...p, targetStatus: nextStatus }))
      setAnnouncement(`${TASK_STATUS[nextStatus].label} column, position ${next + 1} of ${TASK_STATUSES.length}. Press Space to drop or Escape to cancel.`)
    }
    if (e.key === 'Enter' && !picked) {
      e.preventDefault()
      openDetail(t.id)
    }
  }

  // ----------------------------------------------------------------- selection
  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const allVisibleSelected = data.items.length > 0 && data.items.every((t) => selected.has(t.id))
  const toggleSelectAll = () => {
    setSelected((prev) => {
      if (allVisibleSelected) return new Set()
      return new Set([...prev, ...data.items.map((t) => t.id)])
    })
  }

  const runBulk = async (action, value) => {
    const ids = [...selected]
    if (!ids.length) return
    setBusy(true)
    try {
      await api.patch(`/workspaces/${activeWorkspaceId}/tasks/bulk/update`, {
        ids,
        action,
        value: action === 'assignee' && value === '__none__' ? null : value ?? null,
      })
      toast.success(action === 'delete' ? `Deleted ${ids.length} task${ids.length > 1 ? 's' : ''}` : `Updated ${ids.length} task${ids.length > 1 ? 's' : ''}`)
      setSelected(new Set())
      setDeleteTarget(null)
      load({ quiet: true })
    } catch (err) {
      toast.error(err.message || 'Bulk update failed')
    } finally {
      setBusy(false)
    }
  }

  // ----------------------------------------------------------- detail mutations
  const patchDetailTask = (patch) => setDetail((prev) => (prev ? { ...prev, task: { ...prev.task, ...patch } } : prev))

  const changeStatus = async (task, status) => {
    if (!task || task.status === status) return
    try {
      const res = await api.patch(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/status`, { status })
      applyTaskUpdate(res.task)
      setDetail((prev) => (prev ? { ...prev, task: { ...prev.task, ...res.task } } : prev))
      toast.success(`Moved to ${TASK_STATUS[status].label}`)
      load({ quiet: true })
    } catch (err) {
      toast.error(err.message || 'Could not update the status')
    }
  }

  const submitComment = async (e) => {
    e.preventDefault()
    const task = detail?.task
    if (!task || !commentBody.trim()) return
    setCommentBusy(true)
    try {
      const res = await api.post(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/comments`, { body: commentBody.trim() })
      patchDetailTask({ comments: [...(task.comments || []), res.comment], _count: { ...(task._count || {}), comments: (task._count?.comments || 0) + 1 } })
      setData((prev) => ({ ...prev, items: prev.items.map((t) => (t.id === task.id ? { ...t, _count: { ...(t._count || {}), comments: (t._count?.comments || 0) + 1 } } : t)) }))
      setCommentBody('')
    } catch (err) {
      toast.error(err.message || 'Could not add the comment')
    } finally {
      setCommentBusy(false)
    }
  }

  const deleteComment = async (comment) => {
    const task = detail?.task
    if (!task) return
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/comments/${comment.id}`)
      patchDetailTask({
        comments: (task.comments || []).filter((c) => c.id !== comment.id),
        _count: { ...(task._count || {}), comments: Math.max(0, (task._count?.comments || 1) - 1) },
      })
      setData((prev) => ({ ...prev, items: prev.items.map((t) => (t.id === task.id ? { ...t, _count: { ...(t._count || {}), comments: Math.max(0, (t._count?.comments || 1) - 1) } } : t)) }))
    } catch (err) {
      toast.error(err.message || 'Could not delete the comment')
    }
  }

  const addLabel = async (e) => {
    e.preventDefault()
    const task = detail?.task
    const name = labelName.trim()
    if (!task || !name) return
    if ((task.labels || []).length >= 8) {
      toast.error('A task can have up to 8 labels')
      return
    }
    if ((task.labels || []).some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      toast.error('That label is already on this task')
      return
    }
    try {
      const res = await api.post(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/labels`, { name, color: labelColor })
      const labels = [...(task.labels || []), res.label]
      patchDetailTask({ labels })
      setData((prev) => ({ ...prev, items: prev.items.map((t) => (t.id === task.id ? { ...t, labels } : t)) }))
      setLabelName('')
    } catch (err) {
      toast.error(err.message || 'Could not add the label')
    }
  }

  const removeLabel = async (label) => {
    const task = detail?.task
    if (!task) return
    const previous = task.labels || []
    const labels = previous.filter((l) => l.id !== label.id)
    patchDetailTask({ labels })
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/labels/${label.id}`)
      setData((prev) => ({ ...prev, items: prev.items.map((t) => (t.id === task.id ? { ...t, labels } : t)) }))
    } catch (err) {
      patchDetailTask({ labels: previous })
      toast.error(err.message || 'Could not remove the label')
    }
  }

  const addDependency = async () => {
    const task = detail?.task
    if (!task || !depTarget) return
    try {
      await api.post(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/dependencies`, { dependsOnId: depTarget })
      setDepTarget('')
      toast.success('Dependency added')
      loadDetail(task.id, { silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not add the dependency')
    }
  }

  const removeDependency = async (dep) => {
    const task = detail?.task
    if (!task) return
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/tasks/${task.id}/dependencies/${dep.id}`)
      patchDetailTask({ dependencies: (task.dependencies || []).filter((d) => d.id !== dep.id) })
      loadDetail(task.id, { silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not remove the dependency')
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    if (deleteTarget.type === 'bulk') {
      await runBulk('delete')
      return
    }
    setDeleting(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/tasks/${deleteTarget.task.id}`)
      toast.success('Task deleted')
      setDeleteTarget(null)
      if (taskParam === deleteTarget.task.id) closeDetail()
      load({ quiet: true })
    } catch (err) {
      toast.error(err.message || 'Could not delete the task')
    } finally {
      setDeleting(false)
    }
  }

  const onSaved = (saved, isEdit) => {
    setFormOpen(false)
    setEditing(null)
    toast.success(isEdit ? 'Task updated' : `Created “${saved.title}”`)
    load({ quiet: true })
    if (taskParam) loadDetail(taskParam, { silent: true })
  }

  const hasActiveFilters =
    !!projectFilter || overdueFilter || !!filters.search || !!filters.status || !!filters.priority || !!filters.assigneeId || filters.sort !== 'position' || filters.order !== 'asc'

  const clearFilters = () => {
    setSearchInput('')
    setFilters(EMPTY_FILTERS)
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('project')
      next.delete('overdue')
      return next
    }, { replace: true })
  }

  const items = data.items
  const pagination = data.pagination

  // ------------------------------------------------------------------- calendar
  const calendarCells = useMemo(() => {
    const first = startOfMonth(calMonth)
    const gridStart = startOfWeek(first)
    return Array.from({ length: 42 }).map((_, i) => addDays(gridStart, i))
  }, [calMonth])

  const tasksByDay = useMemo(() => {
    const map = new Map()
    for (const t of items) {
      if (!t.dueDate) continue
      const key = toDateInput(t.dueDate)
      if (!key) continue
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(t)
    }
    return map
  }, [items])

  const monthTaskCount = useMemo(
    () => items.filter((t) => t.dueDate && toDate(t.dueDate)?.getMonth() === calMonth.getMonth() && toDate(t.dueDate)?.getFullYear() === calMonth.getFullYear()).length,
    [items, calMonth],
  )

  const detailTask = detail?.task
  const detailCanManage = !!detail?.canManage || canManage
  const labelColorClass = { indigo: 'bg-indigo-500', blue: 'bg-blue-500', violet: 'bg-violet-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', cyan: 'bg-cyan-500', slate: 'bg-slate-400' }
  const depCandidates = items.filter((t) => t.id !== detailTask?.id && !(detailTask?.dependencies || []).some((d) => d.dependsOnId === t.id))

  return (
    <div className="space-y-5">
      <PageHeader title="Tasks" description="Plan, prioritise and move work forward across every project.">
        <div className="mt-3 flex items-center gap-2 text-[13px] text-ink-muted">
          <CheckCircle2 className="h-4 w-4 text-ink-faint" aria-hidden="true" />
          {loading && !items.length ? <Skeleton className="h-3 w-24" /> : <span>{pagination.total} {pagination.total === 1 ? 'task' : 'tasks'} matching</span>}
        </div>
      </PageHeader>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedControl
          ariaLabel="Task view"
          value={view}
          onChange={setView}
          options={[
            { value: 'board', label: 'Board', icon: LayoutGrid },
            { value: 'table', label: 'Table', icon: List },
            { value: 'calendar', label: 'Calendar', icon: CalendarDays },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={Plus} onClick={() => openCreate(projectFilter ? { projectId: projectFilter } : null)}>
            New task
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <SearchInput
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search tasks by title, description or project…"
              className="w-full lg:max-w-sm"
              aria-label="Search tasks"
            />
            <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
              <Select aria-label="Filter by project" value={projectFilter} onChange={(e) => updateParams({ project: e.target.value })}>
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}{p.archived ? ' (archived)' : ''}</option>
                ))}
              </Select>
              <Select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilter({ status: e.target.value })}>
                <option value="">All statuses</option>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>{TASK_STATUS[s].label}</option>
                ))}
              </Select>
              <Select aria-label="Filter by priority" value={filters.priority} onChange={(e) => setFilter({ priority: e.target.value })}>
                <option value="">All priorities</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY[p].label}</option>
                ))}
              </Select>
              <Select aria-label="Filter by assignee" value={filters.assigneeId} onChange={(e) => setFilter({ assigneeId: e.target.value })}>
                <option value="">Anyone</option>
                <option value="unassigned">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}{m.id === user?.id ? ' (you)' : ''}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={overdueFilter}
              onClick={() => updateParams({ overdue: overdueFilter ? null : '1' })}
              className={cn(
                'focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors',
                overdueFilter
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                  : 'border-line bg-surface text-ink-muted hover:bg-surface-sunken hover:text-ink',
              )}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Overdue only
            </button>
            {view === 'table' ? (
              <div className="flex items-center gap-1.5">
                <Select aria-label="Sort tasks" value={filters.sort} onChange={(e) => setFilter({ sort: e.target.value })} className="w-[160px]">
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
                <button
                  type="button"
                  onClick={() => setFilter({ order: filters.order === 'asc' ? 'desc' : 'asc' })}
                  className="focus-ring inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted shadow-xs transition-colors hover:bg-surface-sunken hover:text-ink"
                  aria-label={filters.order === 'asc' ? 'Sort ascending, switch to descending' : 'Sort descending, switch to ascending'}
                >
                  {filters.order === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                </button>
              </div>
            ) : null}
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
              </button>
            ) : null}
          </div>
        </div>
      </Card>

      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      {/* Content */}
      {error ? (
        <ErrorState title="We couldn't load tasks" description={error} onRetry={load} />
      ) : loading && !items.length ? (
        view === 'board' ? (
          <div className="grid grid-flow-col auto-cols-[82vw] gap-3 sm:auto-cols-[280px] xl:grid-flow-row xl:grid-cols-5">
            {TASK_STATUSES.map((s) => (
              <div key={s} className="rounded-xl border border-line bg-surface-sunken/50 p-2.5">
                <Skeleton className="mb-3 h-4 w-28" />
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="mb-2 h-24 w-full rounded-xl" />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <Card className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
          </Card>
        )
      ) : view === 'board' ? (
        <>
          {items.length === 0 && hasActiveFilters ? (
            <Card>
              <EmptyState
                icon={CheckCircle2}
                title="No tasks match your filters"
                description="Try widening your search, or clear the filters to see every task in this workspace."
                action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>}
              />
            </Card>
          ) : (
            <div className={cn('grid grid-flow-col auto-cols-[82vw] gap-3 overflow-x-auto pb-2 sm:auto-cols-[290px] xl:grid-flow-row xl:grid-cols-5 xl:overflow-visible', loading && 'opacity-70 transition-opacity')}>
              {TASK_STATUSES.map((status) => {
                const colTasks = items.filter((t) => t.status === status)
                const meta = TASK_STATUS[status]
                const isOver = dragOver === status && dragId
                const isPickTarget = picked && picked.targetStatus === status
                return (
                  <section
                    key={status}
                    id={`task-col-${status}`}
                    aria-label={`${meta.label} column, ${colTasks.length} tasks`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      if (dragOver !== status) setDragOver(status)
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) setDragOver((prev) => (prev === status ? null : prev))
                    }}
                    onDrop={(e) => onDropColumn(e, status)}
                    className={cn(
                      'flex min-h-[220px] flex-col rounded-xl border bg-surface-sunken/50 p-2.5 transition-colors',
                      isOver ? 'border-brand-400 bg-brand-50/60 ring-2 ring-brand-500/20 dark:bg-brand-500/10' : 'border-line',
                      isPickTarget ? 'border-brand-500 ring-2 ring-brand-500/40' : '',
                    )}
                  >
                    <header className="mb-2.5 flex items-center gap-2 px-0.5">
                      <span className={cn('h-2 w-2 rounded-full', meta.dot)} aria-hidden="true" />
                      <h2 className="text-[12.5px] font-semibold uppercase tracking-wider text-ink-muted">{meta.label}</h2>
                      <span className="rounded-full bg-ink/[0.06] px-1.5 py-px text-[11px] font-semibold tabular-nums text-ink-muted dark:bg-white/[0.08]">{colTasks.length}</span>
                      <button
                        type="button"
                        onClick={() => openCreate({ status, projectId: projectFilter || undefined })}
                        className="focus-ring ml-auto rounded-md p-1 text-ink-faint transition-colors hover:bg-surface hover:text-ink"
                        aria-label={`Add a task to ${meta.label}`}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </header>
                    <div className="flex flex-1 flex-col gap-2">
                      {colTasks.map((t) => {
                        const movable = canMoveTask(t)
                        const isPicked = picked?.taskId === t.id
                        const due = dueMeta(t.dueDate, t.status)
                        return (
                          <article
                            key={t.id}
                            tabIndex={0}
                            role="button"
                            aria-roledescription="draggable task card"
                            aria-label={`${t.title}. ${PRIORITY[t.priority]?.label} priority. ${t.dueDate ? due.label : 'No due date'}. Press Enter to open, Space to pick up with the keyboard.`}
                            aria-pressed={isPicked || undefined}
                            draggable={movable}
                            onDragStart={(e) => onDragStart(e, t)}
                            onDragEnd={() => {
                              setDragId(null)
                              setDragOver(null)
                            }}
                            onClick={() => !isPicked && openDetail(t.id)}
                            onKeyDown={(e) => onCardKeyDown(e, t)}
                            className={cn(
                              'group cursor-pointer rounded-xl border border-line bg-surface p-3 text-left shadow-xs outline-none transition-all duration-150 hover:-translate-y-px hover:border-ink-faint/40 hover:shadow-card focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-sunken',
                              dragId === t.id && 'opacity-40',
                              isPicked && 'border-brand-500 ring-2 ring-brand-500/40',
                              !movable && 'cursor-default',
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="min-w-0 flex-1 text-[13.5px] font-medium leading-snug text-ink">{t.title}</p>
                              {movable ? (
                                <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                              ) : null}
                            </div>

                            {t.labels?.length ? (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {t.labels.slice(0, 3).map((l) => (
                                  <span key={l.id} className="inline-flex items-center gap-1 rounded-md bg-ink/[0.05] px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted dark:bg-white/[0.07]">
                                    <span className={cn('h-1.5 w-1.5 rounded-full', labelColorClass[l.color] || 'bg-indigo-500')} aria-hidden="true" />
                                    {l.name}
                                  </span>
                                ))}
                                {t.labels.length > 3 ? <span className="text-[10.5px] text-ink-faint">+{t.labels.length - 3}</span> : null}
                              </div>
                            ) : null}

                            <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-ink-faint">
                              <ColorDot color={t.project?.color} />
                              <span className="truncate">{t.project?.name}</span>
                            </div>

                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              <Badge tone={PRIORITY[t.priority]?.tone}>{PRIORITY[t.priority]?.label}</Badge>
                              {t.dueDate ? (
                                <Badge tone={due.overdue ? 'rose' : due.soon ? 'amber' : 'neutral'}>
                                  {due.label}
                                </Badge>
                              ) : null}
                              {t.recurrence && t.recurrence !== 'NONE' ? (
                                <span title={`Repeats ${t.recurrence.toLowerCase()}`} className="text-ink-faint">
                                  <Repeat className="h-3 w-3" aria-hidden="true" />
                                </span>
                              ) : null}
                              <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-ink-faint">
                                {t._count?.comments ? (
                                  <>
                                    <MessageSquare className="h-3 w-3" aria-hidden="true" /> {t._count.comments}
                                  </>
                                ) : null}
                              </span>
                              {t.assignee ? (
                                <Avatar name={t.assignee.name} src={t.assignee.avatarUrl} size="xs" title={`Assigned to ${t.assignee.name}`} />
                              ) : (
                                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-dashed border-line text-ink-faint" title="Unassigned">
                                  <User className="h-2.5 w-2.5" aria-hidden="true" />
                                </span>
                              )}
                            </div>
                          </article>
                        )
                      })}
                      {colTasks.length === 0 ? (
                        <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-line/80 px-3 py-6 text-center text-xs text-ink-faint">
                          {isOver || isPickTarget ? 'Drop here' : 'No tasks'}
                        </div>
                      ) : isOver ? (
                        <div className="rounded-lg border border-dashed border-brand-400 bg-brand-50/50 py-2 text-center text-[12px] font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                          Drop here
                        </div>
                      ) : null}
                    </div>
                  </section>
                )
              })}
            </div>
          )}

          {items.length === 0 && !hasActiveFilters ? (
            <Card>
              <EmptyState
                icon={CheckCircle2}
                title="No tasks yet"
                description="Create your first task to start tracking work. Drag cards between columns with a mouse, or press Space on a focused card and use the arrow keys."
                action={<Button icon={Plus} onClick={() => openCreate(projectFilter ? { projectId: projectFilter } : null)}>New task</Button>}
              />
            </Card>
          ) : (
            <p className="hidden text-[12px] text-ink-faint xl:block">
              Tip: drag cards between columns, or focus a card with Tab and press <kbd className="rounded border border-line bg-surface px-1 py-px font-sans text-[11px]">Space</kbd> to pick it up, arrow keys to move, Space to drop and Esc to cancel.
            </p>
          )}
        </>
      ) : view === 'table' ? (
        <>
          {canManage && selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-3 py-2 dark:border-brand-500/30 dark:bg-brand-500/10">
              <span className="mr-1 text-[13px] font-semibold text-ink">{selected.size} selected</span>
              <Select aria-label="Set status for selected tasks" value="" onChange={(e) => e.target.value && runBulk('status', e.target.value)} className="w-[140px]" disabled={busy}>
                <option value="">Set status…</option>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>{TASK_STATUS[s].label}</option>
                ))}
              </Select>
              <Select aria-label="Set priority for selected tasks" value="" onChange={(e) => e.target.value && runBulk('priority', e.target.value)} className="w-[140px]" disabled={busy}>
                <option value="">Set priority…</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY[p].label}</option>
                ))}
              </Select>
              <Select aria-label="Set assignee for selected tasks" value="" onChange={(e) => e.target.value && runBulk('assignee', e.target.value)} className="w-[160px]" disabled={busy}>
                <option value="">Assign to…</option>
                <option value="__none__">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </Select>
              <Button variant="danger-soft" size="sm" icon={Trash2} disabled={busy} onClick={() => setDeleteTarget({ type: 'bulk' })}>
                Delete
              </Button>
              <button type="button" onClick={() => setSelected(new Set())} className="focus-ring ml-auto rounded-lg px-2 py-1 text-[12.5px] font-medium text-ink-muted hover:text-ink">
                Clear selection
              </button>
            </div>
          ) : null}

          {items.length === 0 ? (
            <Card>
              {hasActiveFilters ? (
                <EmptyState icon={CheckCircle2} title="No tasks match your filters" description="Try widening your search, or clear the filters to see every task." action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>} />
              ) : (
                <EmptyState icon={CheckCircle2} title="No tasks yet" description="Create a task to start tracking work in this workspace." action={<Button icon={Plus} onClick={() => openCreate(projectFilter ? { projectId: projectFilter } : null)}>New task</Button>} />
              )}
            </Card>
          ) : (
            <Card className={cn('overflow-hidden', loading && 'opacity-70 transition-opacity')}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse text-left">
                  <thead className="border-b border-line bg-surface-sunken/60">
                    <tr>
                      {canManage ? (
                        <th className="table-th w-10">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAll}
                            aria-label="Select all tasks on this page"
                            className="h-4 w-4 rounded border-line"
                          />
                        </th>
                      ) : null}
                      <th className="table-th">Task</th>
                      <th className="table-th">Project</th>
                      <th className="table-th">Status</th>
                      <th className="table-th">Priority</th>
                      <th className="table-th">Assignee</th>
                      <th className="table-th">Due</th>
                      <th className="table-th">Comments</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {items.map((t) => {
                      const meta = dueMeta(t.dueDate, t.status)
                      const checked = selected.has(t.id)
                      return (
                        <tr key={t.id} className={cn('transition-colors hover:bg-surface-sunken/50', checked && 'bg-brand-50/40 dark:bg-brand-500/[0.07]')}>
                          {canManage ? (
                            <td className="table-td">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSelect(t.id)}
                                aria-label={`Select ${t.title}`}
                                className="h-4 w-4 rounded border-line"
                              />
                            </td>
                          ) : null}
                          <td className="table-td max-w-[320px]">
                            <button
                              type="button"
                              onClick={() => openDetail(t.id)}
                              className="focus-ring block max-w-full truncate rounded text-left font-medium text-ink hover:text-brand-600 dark:hover:text-brand-400"
                            >
                              {t.title}
                            </button>
                            {t.labels?.length ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {t.labels.slice(0, 3).map((l) => (
                                  <span key={l.id} className="rounded bg-ink/[0.05] px-1.5 py-px text-[10.5px] font-medium text-ink-muted dark:bg-white/[0.06]">{l.name}</span>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td className="table-td">
                            <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted">
                              <ColorDot color={t.project?.color} /> <span className="max-w-[150px] truncate">{t.project?.name}</span>
                            </span>
                          </td>
                          <td className="table-td"><Badge tone={TASK_STATUS[t.status]?.tone} dot>{TASK_STATUS[t.status]?.label}</Badge></td>
                          <td className="table-td"><Badge tone={PRIORITY[t.priority]?.tone}>{PRIORITY[t.priority]?.label}</Badge></td>
                          <td className="table-td">
                            {t.assignee ? (
                              <span className="flex items-center gap-2 text-[13px] text-ink">
                                <Avatar name={t.assignee.name} src={t.assignee.avatarUrl} size="xs" />
                                <span className="truncate">{t.assignee.name}</span>
                              </span>
                            ) : (
                              <span className="text-xs text-ink-faint">Unassigned</span>
                            )}
                          </td>
                          <td className={cn('table-td whitespace-nowrap text-[13px]', meta.overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-ink-muted')}>
                            {t.dueDate ? (meta.overdue ? meta.label : fmtShort(t.dueDate)) : <span className="text-ink-faint">—</span>}
                          </td>
                          <td className="table-td text-[13px] text-ink-muted">{t._count?.comments ?? 0}</td>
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
                Showing <span className="font-medium text-ink-muted">{(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)}</span> of <span className="font-medium text-ink-muted">{pagination.total}</span> tasks
              </p>
              <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={(page) => setFilters((f) => ({ ...f, page }))} />
            </div>
          ) : null}
        </>
      ) : (
        /* ------------------------------------------------------------ calendar view */
        <Card className={cn('overflow-hidden', loading && 'opacity-70 transition-opacity')}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalMonth((m) => addMonths(m, -1))}
                className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-sunken hover:text-ink"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalMonth((m) => addMonths(m, 1))}
                className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-sunken hover:text-ink"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <h2 className="ml-1 text-[15px] font-semibold tracking-[-0.01em] text-ink">{fmtMonthYear(calMonth)}</h2>
              <span className="rounded-full bg-ink/[0.05] px-2 py-0.5 text-[11.5px] font-medium text-ink-muted dark:bg-white/[0.07]">{monthTaskCount} due</span>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setCalMonth(startOfMonth(new Date()))}>
              Today
            </Button>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-7 border-b border-line bg-surface-sunken/50 text-center">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d} className="px-2 py-2 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {calendarCells.map((day) => {
                  const key = toDateInput(day)
                  const dayTasks = tasksByDay.get(key) || []
                  const inMonth = day.getMonth() === calMonth.getMonth()
                  const today = isToday(day)
                  return (
                    <div
                      key={key}
                      className={cn(
                        'min-h-[112px] border-b border-r border-line p-1.5 [&:nth-child(7n)]:border-r-0',
                        !inMonth && 'bg-surface-sunken/40',
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between px-0.5">
                        <span
                          className={cn(
                            'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-medium tabular-nums',
                            today ? 'bg-brand-600 text-white' : inMonth ? 'text-ink' : 'text-ink-faint',
                          )}
                        >
                          {day.getDate()}
                        </span>
                        {dayTasks.length > 2 ? <span className="text-[10.5px] text-ink-faint">+{dayTasks.length - 2}</span> : null}
                      </div>
                      <div className="space-y-1">
                        {dayTasks.slice(0, 2).map((t) => {
                          const meta = dueMeta(t.dueDate, t.status)
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => openDetail(t.id)}
                              title={`${t.title} — ${t.project?.name || ''} (${TASK_STATUS[t.status]?.label})`}
                              className={cn(
                                'focus-ring block w-full truncate rounded-md border-l-2 px-1.5 py-1 text-left text-[11.5px] font-medium transition-colors',
                                meta.overdue
                                  ? 'border-rose-500 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300'
                                  : 'border-brand-500 bg-brand-50 text-brand-800 hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-200 dark:hover:bg-brand-500/25',
                              )}
                            >
                              {t.title}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[12px] text-ink-faint">
            <span>Tasks are placed on their due date. Tasks without a due date are not shown on the calendar.</span>
            <span className="hidden items-center gap-3 sm:flex">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand-500" aria-hidden="true" /> Upcoming / due</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" /> Overdue</span>
            </span>
          </div>
        </Card>
      )}

      {/* ---------------------------------------------------------- create/edit modal */}
      <TaskFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        task={editing}
        defaults={formDefaults}
        projectId={projectFilter}
        workspaceId={activeWorkspaceId}
        projects={projects}
        members={members}
        allTasks={items}
        onSaved={onSaved}
      />

      {/* ------------------------------------------------------------- detail modal */}
      <Modal
        open={!!taskParam}
        onClose={closeDetail}
        title={detailTask ? detailTask.title : detailLoading ? 'Loading task…' : 'Task'}
        description={detailTask ? `${detailTask.project?.name || 'Project'} · created ${timeAgo(detailTask.createdAt)}` : undefined}
        size="xl"
        footer={
          detailTask ? (
            <>
              {detailCanManage ? (
                <Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setDeleteTarget({ type: 'task', task: detailTask })}>
                  Delete
                </Button>
              ) : null}
              <span className="flex-1" />
              <Button variant="secondary" size="sm" onClick={closeDetail}>Close</Button>
              {detailCanManage ? (
                <Button
                  size="sm"
                  icon={Pencil}
                  onClick={() => {
                    setEditing(detailTask)
                    setFormDefaults(null)
                    setFormOpen(true)
                  }}
                >
                  Edit task
                </Button>
              ) : null}
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={closeDetail}>Close</Button>
          )
        }
      >
        {detailLoading && !detailTask ? (
          <div className="space-y-3">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-20 w-full rounded-lg" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>
        ) : detailError ? (
          <ErrorState title="Couldn't load this task" description={detailError} onRetry={() => loadDetail(taskParam)} />
        ) : detailTask ? (
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
            <div className="min-w-0 space-y-5">
              {/* description */}
              <section>
                <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Description</h3>
                {detailTask.description ? (
                  <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-muted">{detailTask.description}</p>
                ) : (
                  <p className="text-[13px] italic text-ink-faint">No description yet.</p>
                )}
              </section>

              {/* labels */}
              <section>
                <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" /> Labels
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(detailTask.labels || []).length === 0 ? <span className="text-[13px] text-ink-faint">No labels</span> : null}
                  {(detailTask.labels || []).map((l) => (
                    <span key={l.id} className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.05] py-1 pl-2 pr-1 text-[12px] font-medium text-ink-muted dark:bg-white/[0.07]">
                      <span className={cn('h-2 w-2 rounded-full', labelColorClass[l.color] || 'bg-indigo-500')} aria-hidden="true" />
                      {l.name}
                      {detailCanManage ? (
                        <button
                          type="button"
                          onClick={() => removeLabel(l)}
                          aria-label={`Remove label ${l.name}`}
                          className="focus-ring rounded-full p-0.5 text-ink-faint hover:bg-ink/10 hover:text-ink"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                    </span>
                  ))}
                </div>
                {detailCanManage ? (
                  <form onSubmit={addLabel} className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1" role="radiogroup" aria-label="Label colour">
                      {LABEL_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          role="radio"
                          aria-checked={labelColor === c}
                          aria-label={`${c} label colour`}
                          onClick={() => setLabelColor(c)}
                          className={cn(
                            'focus-ring flex h-6 w-6 items-center justify-center rounded-full border-2',
                            labelColor === c ? 'border-ink/50' : 'border-transparent',
                          )}
                        >
                          <span className={cn('h-3.5 w-3.5 rounded-full', labelColorClass[c])} />
                        </button>
                      ))}
                    </div>
                    <Input
                      value={labelName}
                      onChange={(e) => setLabelName(e.target.value)}
                      placeholder="Add a label…"
                      maxLength={24}
                      aria-label="New label name"
                      className="h-8 w-40 text-[13px]"
                    />
                    <Button type="submit" variant="secondary" size="sm" icon={Plus} disabled={!labelName.trim()}>Add</Button>
                  </form>
                ) : null}
              </section>

              {/* dependencies */}
              <section>
                <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Dependencies
                </h3>
                {(detailTask.dependencies || []).length === 0 ? (
                  <p className="text-[13px] text-ink-faint">This task doesn’t depend on anything.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {(detailTask.dependencies || []).map((d) => (
                      <li key={d.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface-sunken/50 px-2.5 py-1.5">
                        <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={() => updateParams({ task: d.dependsOn?.id || d.dependsOnId })}
                          className="focus-ring min-w-0 flex-1 truncate rounded text-left text-[13px] font-medium text-ink hover:text-brand-600 dark:hover:text-brand-400"
                        >
                          {d.dependsOn?.title || 'Task'}
                        </button>
                        <Badge tone={TASK_STATUS[d.dependsOn?.status]?.tone || 'neutral'} dot>
                          {TASK_STATUS[d.dependsOn?.status]?.label || 'Unknown'}
                        </Badge>
                        {detailCanManage ? (
                          <button
                            type="button"
                            onClick={() => removeDependency(d)}
                            aria-label={`Remove dependency on ${d.dependsOn?.title || 'task'}`}
                            className="focus-ring rounded-md p-1 text-ink-faint hover:bg-ink/10 hover:text-ink"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
                {(detailTask.dependents || []).length ? (
                  <div className="mt-3">
                    <p className="mb-1.5 text-[11.5px] font-medium text-ink-faint">Tasks waiting on this one</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(detailTask.dependents || []).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => updateParams({ task: d.task?.id || d.taskId })}
                          className="focus-ring inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-medium text-ink-muted hover:text-ink"
                        >
                          <span className="max-w-[180px] truncate">{d.task?.title || 'Task'}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {detailCanManage ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <Select
                      aria-label="Choose a task this depends on"
                      value={depTarget}
                      onChange={(e) => setDepTarget(e.target.value)}
                      className="h-8 min-w-[200px] flex-1 text-[13px]"
                    >
                      <option value="">{depCandidates.length ? 'Add a blocking task…' : 'No other tasks available'}</option>
                      {depCandidates.map((t) => (
                        <option key={t.id} value={t.id}>{t.title}</option>
                      ))}
                    </Select>
                    <Button type="button" variant="secondary" size="sm" icon={Plus} disabled={!depTarget} onClick={addDependency}>Add</Button>
                  </div>
                ) : null}
              </section>

              {/* comments */}
              <section>
                <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /> Comments ({detailTask.comments?.length ?? detailTask._count?.comments ?? 0})
                </h3>
                {(detailTask.comments || []).length === 0 ? (
                  <p className="text-[13px] text-ink-faint">No comments yet. Start the conversation.</p>
                ) : (
                  <ul className="space-y-3">
                    {(detailTask.comments || []).map((c) => (
                      <li key={c.id} className="flex items-start gap-2.5">
                        <Avatar name={c.author?.name || 'User'} src={c.author?.avatarUrl} size="sm" className="mt-0.5" />
                        <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm border border-line bg-surface-sunken/50 px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[12.5px] font-semibold text-ink">{c.author?.name || 'User'}{c.author?.id === user?.id ? ' (you)' : ''}</span>
                            <span className="shrink-0 text-[11px] text-ink-faint">{timeAgo(c.createdAt)}</span>
                            {c.author?.id === user?.id || rank >= 3 ? (
                              <button
                                type="button"
                                onClick={() => deleteComment(c)}
                                aria-label="Delete comment"
                                className="focus-ring ml-auto rounded-md p-0.5 text-ink-faint hover:bg-ink/10 hover:text-rose-600 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-muted">{c.body}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <form onSubmit={submitComment} className="mt-3 flex items-start gap-2.5">
                  <Avatar name={user?.name || 'You'} src={user?.avatarUrl} size="sm" className="mt-0.5" />
                  <Textarea
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a comment…"
                    aria-label="Write a comment"
                    className="min-h-[60px] flex-1 text-[13px]"
                    maxLength={2000}
                  />
                  <Button type="submit" size="sm" loading={commentBusy} disabled={!commentBody.trim()} className="mt-0.5">
                    Post
                  </Button>
                </form>
              </section>
            </div>

            {/* properties */}
            <aside className="space-y-4 md:border-l md:border-line md:pl-5">
              <div>
                <label htmlFor="detail-status" className="label-base">Status</label>
                {canMoveTask(detailTask) ? (
                  <Select id="detail-status" value={detailTask.status} onChange={(e) => changeStatus(detailTask, e.target.value)}>
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>{TASK_STATUS[s].label}</option>
                    ))}
                  </Select>
                ) : (
                  <Badge tone={TASK_STATUS[detailTask.status]?.tone} dot>{TASK_STATUS[detailTask.status]?.label}</Badge>
                )}
                {!canMoveTask(detailTask) ? (
                  <p className="mt-1.5 text-[11.5px] text-ink-faint">Only the assignee, creator or a manager can change this status.</p>
                ) : null}
              </div>

              <dl className="space-y-3 text-[13px]">
                <div>
                  <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Priority</dt>
                  <dd className="mt-1"><Badge tone={PRIORITY[detailTask.priority]?.tone} dot>{PRIORITY[detailTask.priority]?.label}</Badge></dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint"><User className="h-3 w-3" aria-hidden="true" /> Assignee</dt>
                  <dd className="mt-1">
                    {detailTask.assignee ? (
                      <span className="flex items-center gap-2 text-ink"><Avatar name={detailTask.assignee.name} src={detailTask.assignee.avatarUrl} size="xs" /> {detailTask.assignee.name}</span>
                    ) : (
                      <span className="text-ink-faint">Unassigned</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint"><CalendarDays className="h-3 w-3" aria-hidden="true" /> Due date</dt>
                  <dd className="mt-1 text-ink">
                    {detailTask.dueDate ? (
                      <span className={cn(dueMeta(detailTask.dueDate, detailTask.status).overdue && 'font-medium text-rose-600 dark:text-rose-400')}>
                        {fmtDate(detailTask.dueDate)}
                        {detailTask.status !== 'DONE' ? <span className="ml-1.5 text-[11.5px] text-ink-faint">({dueMeta(detailTask.dueDate, detailTask.status).label})</span> : null}
                      </span>
                    ) : (
                      <span className="text-ink-faint">No due date</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Start date</dt>
                  <dd className="mt-1 text-ink">{detailTask.startDate ? fmtDate(detailTask.startDate) : <span className="text-ink-faint">Not set</span>}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint"><Clock className="h-3 w-3" aria-hidden="true" /> Estimate</dt>
                  <dd className="mt-1 text-ink">{detailTask.estimate != null ? `${detailTask.estimate} min` : <span className="text-ink-faint">Not set</span>}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint"><Repeat className="h-3 w-3" aria-hidden="true" /> Recurrence</dt>
                  <dd className="mt-1 text-ink">
                    {RECURRENCE_LABEL[detailTask.recurrence] || 'Does not repeat'}
                    {detailTask.recurrenceEndsAt ? <span className="block text-[11.5px] text-ink-faint">Until {fmtDate(detailTask.recurrenceEndsAt)}</span> : null}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint"><Flag className="h-3 w-3" aria-hidden="true" /> Created by</dt>
                  <dd className="mt-1 flex items-center gap-2 text-ink">
                    {detailTask.createdBy ? <Avatar name={detailTask.createdBy.name} src={detailTask.createdBy.avatarUrl} size="xs" /> : null}
                    {detailTask.createdBy?.name || 'Unknown'}
                  </dd>
                </div>
                {detailTask.completedAt ? (
                  <div>
                    <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Completed</dt>
                    <dd className="mt-1 text-ink">{fmtDate(detailTask.completedAt)}</dd>
                  </div>
                ) : null}
              </dl>
            </aside>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && !busy && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting || busy}
        title={deleteTarget?.type === 'bulk' ? `Delete ${selected.size} task${selected.size > 1 ? 's' : ''}?` : `Delete “${deleteTarget?.task?.title || 'task'}”?`}
        description={
          deleteTarget?.type === 'bulk'
            ? 'The selected tasks and their comments, labels and dependencies will be permanently deleted. This cannot be undone.'
            : 'This task and all of its comments, labels and dependencies will be permanently deleted. This cannot be undone.'
        }
        confirmLabel={deleteTarget?.type === 'bulk' ? 'Delete tasks' : 'Delete task'}
      />
    </div>
  )
}

// ================================================================ task form modal
function TaskFormModal({ open, onClose, task, defaults, projectId, workspaceId, projects, members, allTasks, onSaved }) {
  const { toast } = useToast()
  const isEdit = !!task
  const [labels, setLabels] = useState([])
  const [labelInput, setLabelInput] = useState('')
  const [labelColor, setLabelColor] = useState('indigo')
  const [labelError, setLabelError] = useState('')

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(taskSchema), defaultValues: {} })

  const resetKey = `${open ? 'o' : 'c'}|${task?.id || ''}|${defaults?.status || ''}|${defaults?.projectId || ''}|${projects.length}`
  useEffect(() => {
    if (!open) return
    const fallbackProject = defaults?.projectId || projectId || projects.find((p) => !p.archived)?.id || projects[0]?.id || ''
    if (task) {
      reset({
        title: task.title || '',
        description: task.description || '',
        projectId: task.projectId || task.project?.id || fallbackProject,
        status: task.status || 'TODO',
        priority: task.priority || 'MEDIUM',
        assigneeId: task.assigneeId || task.assignee?.id || '',
        startDate: toDateInput(task.startDate),
        dueDate: toDateInput(task.dueDate),
        estimate: task.estimate != null ? String(task.estimate) : '',
        recurrence: task.recurrence || 'NONE',
        recurrenceEndsAt: toDateInput(task.recurrenceEndsAt),
        dependsOnId: '',
      })
      setLabels(task.labels || [])
    } else {
      reset({
        title: '',
        description: '',
        projectId: fallbackProject,
        status: defaults?.status || 'TODO',
        priority: 'MEDIUM',
        assigneeId: '',
        startDate: '',
        dueDate: '',
        estimate: '',
        recurrence: 'NONE',
        recurrenceEndsAt: '',
        dependsOnId: '',
      })
      setLabels([])
    }
    setLabelInput('')
    setLabelColor('indigo')
    setLabelError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  const recurrence = watch('recurrence')
  const recurrenceNotNone = recurrence && recurrence !== 'NONE'
  const labelsFull = labels.length >= 8

  const addLabel = () => {
    const name = labelInput.trim()
    if (!name) return
    if (labels.length >= 8) {
      setLabelError('A task can have up to 8 labels')
      return
    }
    if (name.length > 24) {
      setLabelError('Labels must be 24 characters or fewer')
      return
    }
    if (labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      setLabelError('That label has already been added')
      return
    }
    setLabels((prev) => [...prev, { name, color: labelColor }])
    setLabelInput('')
    setLabelError('')
  }

  const onSubmit = async (values) => {
    const payload = {
      title: values.title.trim(),
      description: values.description?.trim() || null,
      projectId: values.projectId,
      status: values.status,
      priority: values.priority,
      assigneeId: values.assigneeId || null,
      startDate: values.startDate ? dateInputToIso(values.startDate) : null,
      dueDate: values.dueDate ? dateInputToIso(values.dueDate) : null,
      estimate: values.estimate === '' || values.estimate === undefined ? null : Number(values.estimate),
      recurrence: values.recurrence,
      recurrenceEndsAt: values.recurrenceEndsAt ? dateInputToIso(values.recurrenceEndsAt, { endOfDay: true }) : null,
      labels: labels.map((l) => ({ name: l.name, color: l.color || 'indigo' })),
    }
    if (!isEdit) payload.dependsOnId = values.dependsOnId || null
    try {
      let res
      if (isEdit) res = await api.patch(`/workspaces/${workspaceId}/tasks/${task.id}`, payload)
      else res = await api.post(`/workspaces/${workspaceId}/tasks`, payload)
      onSaved(res.task, isEdit)
    } catch (err) {
      toast.error(err.message || 'Could not save the task')
    }
  }

  const colorClass = { indigo: 'bg-indigo-500', blue: 'bg-blue-500', violet: 'bg-violet-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', cyan: 'bg-cyan-500', slate: 'bg-slate-400' }
  const noProjects = projects.length === 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit task' : 'Create a task'}
      description={isEdit ? 'Update the details, assignment and schedule for this task.' : 'Capture what needs to be done. You can add labels, dependencies and comments after creating it.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button size="sm" type="submit" form="task-form" loading={isSubmitting} disabled={noProjects}>
            {isEdit ? 'Save changes' : 'Create task'}
          </Button>
        </>
      }
    >
      {noProjects ? (
        <EmptyState
          icon={Plus}
          title="Create a project first"
          description="Tasks always belong to a project. Head to the Projects page and create one, then come back here."
          action={<Button variant="secondary" size="sm" onClick={() => { onClose(); window.location.assign('/projects?create=project') }}>Go to Projects</Button>}
        />
      ) : (
        <form id="task-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Title" htmlFor="tf-title" error={errors.title?.message} required>
            <Input id="tf-title" placeholder="e.g. Draft the launch announcement" maxLength={160} invalid={!!errors.title} autoFocus {...register('title')} />
          </Field>

          <Field label="Description" htmlFor="tf-desc" error={errors.description?.message} optional>
            <Textarea id="tf-desc" rows={3} placeholder="Add context, acceptance criteria or links…" invalid={!!errors.description} {...register('description')} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Project" htmlFor="tf-project" error={errors.projectId?.message} required>
              <Select id="tf-project" invalid={!!errors.projectId} {...register('projectId')}>
                <option value="">Choose a project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}{p.archived ? ' (archived)' : ''}</option>
                ))}
              </Select>
            </Field>
            <Field label="Assignee" htmlFor="tf-assignee" error={errors.assigneeId?.message} optional>
              <Select id="tf-assignee" {...register('assigneeId')}>
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}{m.id === task?.assigneeId ? ' (current)' : ''}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status" htmlFor="tf-status" error={errors.status?.message}>
              <Select id="tf-status" {...register('status')}>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>{TASK_STATUS[s].label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" htmlFor="tf-priority" error={errors.priority?.message}>
              <Select id="tf-priority" {...register('priority')}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY[p].label}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Start date" htmlFor="tf-start" error={errors.startDate?.message} optional>
              <Input id="tf-start" type="date" invalid={!!errors.startDate} {...register('startDate')} />
            </Field>
            <Field label="Due date" htmlFor="tf-due" error={errors.dueDate?.message} optional>
              <Input id="tf-due" type="date" invalid={!!errors.dueDate} {...register('dueDate')} />
            </Field>
            <Field label="Estimate (min)" htmlFor="tf-estimate" error={errors.estimate?.message} optional>
              <Input id="tf-estimate" type="number" min="0" max="1000" step="5" placeholder="e.g. 60" invalid={!!errors.estimate} {...register('estimate')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Recurrence" htmlFor="tf-recurrence" error={errors.recurrence?.message} hint={recurrenceNotNone ? 'Completing this task schedules the next occurrence automatically.' : undefined}>
              <Select id="tf-recurrence" {...register('recurrence')}>
                {RECURRENCES.map((r) => (
                  <option key={r} value={r}>{RECURRENCE_LABEL[r]}</option>
                ))}
              </Select>
            </Field>
            <Field label="Repeat until" htmlFor="tf-recurrence-end" error={errors.recurrenceEndsAt?.message} optional>
              <Input id="tf-recurrence-end" type="date" disabled={!recurrenceNotNone} {...register('recurrenceEndsAt')} />
            </Field>
          </div>

          {!isEdit ? (
            <Field label="Depends on" htmlFor="tf-depends" error={errors.dependsOnId?.message} optional hint="Pick a task that must be finished before this one can start.">
              <Select id="tf-depends" {...register('dependsOnId')}>
                <option value="">No dependency</option>
                {allTasks.map((t) => (
                  <option key={t.id} value={t.id}>{t.title} · {t.project?.name || 'Project'}</option>
                ))}
              </Select>
            </Field>
          ) : null}

          {/* Labels */}
          <div>
            <p className="label-base">Labels <span className="font-normal text-ink-faint">(optional, up to 8)</span></p>
            <div className="rounded-lg border border-line bg-surface p-2.5">
              {labels.length ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {labels.map((l) => (
                    <span key={l.name} className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.05] py-1 pl-2 pr-1 text-[12px] font-medium text-ink-muted dark:bg-white/[0.07]">
                      <span className={cn('h-2 w-2 rounded-full', colorClass[l.color] || 'bg-indigo-500')} aria-hidden="true" />
                      {l.name}
                      <button
                        type="button"
                        onClick={() => setLabels((prev) => prev.filter((x) => x.name !== l.name))}
                        aria-label={`Remove label ${l.name}`}
                        className="focus-ring rounded-full p-0.5 text-ink-faint hover:bg-ink/10 hover:text-ink"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1" role="radiogroup" aria-label="Label colour">
                  {LABEL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={labelColor === c}
                      aria-label={`${c} label colour`}
                      onClick={() => setLabelColor(c)}
                      className={cn('focus-ring flex h-6 w-6 items-center justify-center rounded-full border-2', labelColor === c ? 'border-ink/50' : 'border-transparent')}
                    >
                      <span className={cn('h-3.5 w-3.5 rounded-full', colorClass[c])} />
                    </button>
                  ))}
                </div>
                <Input
                  value={labelInput}
                  onChange={(e) => {
                    setLabelInput(e.target.value)
                    if (labelError) setLabelError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addLabel()
                    }
                  }}
                  placeholder={labelsFull ? 'Label limit reached' : 'Label name, press Enter to add'}
                  maxLength={24}
                  disabled={labelsFull}
                  aria-label="Label name"
                  className="h-8 min-w-[160px] flex-1 text-[13px]"
                />
                <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={addLabel} disabled={!labelInput.trim() || labelsFull}>Add</Button>
              </div>
              {labelError ? <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">{labelError}</p> : null}
            </div>
          </div>
        </form>
      )}
    </Modal>
  )
}
