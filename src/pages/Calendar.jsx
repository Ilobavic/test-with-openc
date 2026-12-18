import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import { addDays, addMonths, cn, fmtDate, fmtDateTime, fmtMonthYear, isSameDay, isToday, startOfMonth, startOfWeek, toDate, toDateInput } from '../lib/utils'
import { EVENT_TYPES } from '../lib/constants'
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageHeader, SegmentedControl, Select, Skeleton, Textarea } from '../components/ui'

const schema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  description: z.string().trim().max(1000).optional(),
  date: z.string().min(1, 'Pick a date'),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  type: z.enum(['EVENT', 'MEETING', 'DEADLINE']),
  color: z.enum(['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose']),
  projectId: z.string().optional(),
}).superRefine((d, ctx) => {
  if (d.startTime && d.endTime && d.endTime < d.startTime) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'End time must be after start time' })
})

const COLOR_DOT = { indigo: 'bg-indigo-500', blue: 'bg-blue-500', violet: 'bg-violet-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500' }
const COLOR_PILL = {
  indigo: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200',
  blue: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200',
  violet: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200',
  amber: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
  rose: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200',
}

function toIso(date, time, endOfDay = false) {
  if (!date) return null
  const t = time || (endOfDay ? '23:59' : '09:00')
  const d = new Date(`${date}T${t}:00`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
function timeOf(iso) { const d = toDate(iso); return d ? `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` : '' }

export default function Calendar() {
  const { activeWorkspaceId, activeWorkspace } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()

  const [view, setView] = useState(() => { try { return localStorage.getItem('nexus.calendar.view') || 'month' } catch { return 'month' } })
  useEffect(() => { try { localStorage.setItem('nexus.calendar.view', view) } catch {} }, [view])

  const initialDate = params.get('date') ? toDate(params.get('date')) : new Date()
  const [cursor, setCursor] = useState(() => startOfMonth(initialDate || new Date()))
  const [selectedDay, setSelectedDay] = useState(() => { const d = initialDate || new Date(); d.setHours(0,0,0,0); return d })
  const [events, setEvents] = useState([])
  const [deadlines, setDeadlines] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [detail, setDetail] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [busy, setBusy] = useState(false)

  const range = useMemo(() => {
    if (view === 'day') { const from = new Date(selectedDay); from.setHours(0,0,0,0); const to = new Date(from); to.setHours(23,59,59,999); return { from, to } }
    if (view === 'week') { const from = startOfWeek(selectedDay); const to = addDays(from, 6); to.setHours(23,59,59,999); return { from, to } }
    const from = startOfWeek(startOfMonth(cursor)); const to = addDays(from, 41); to.setHours(23,59,59,999); return { from, to }
  }, [view, cursor, selectedDay])

  const load = useCallback(async () => {
    if (!activeWorkspaceId) return
    setLoading(true); setError('')
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/events?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}`)
      setEvents(res.events || [])
      setDeadlines(res.deadlines || [])
    } catch (err) { setError(err.message || 'Could not load calendar') }
    finally { setLoading(false) }
  }, [activeWorkspaceId, range])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (!activeWorkspaceId) return; api.get(`/workspaces/${activeWorkspaceId}/projects?pageSize=50&archived=all&sort=name&order=asc`).then(r => setProjects(r.items || [])).catch(() => {}) }, [activeWorkspaceId])

  // deep link / topbar action
  useEffect(() => {
    if (location.state?.create !== 'event') return
    setEditing(null); setFormOpen(true)
    navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state, location.pathname, location.search, navigate])

  useEffect(() => { const d = params.get('date'); if (d) { const dt = toDate(d); if (dt) { dt.setHours(0,0,0,0); setSelectedDay(dt); setCursor(startOfMonth(dt)) } } }, [params])

  const allItems = useMemo(() => {
    const evs = events.map((e) => ({ ...e, kind: 'event' }))
    const dls = deadlines.map((d) => ({ ...d, kind: 'deadline', readOnly: true }))
    return [...evs, ...dls].sort((a, b) => new Date(a.start) - new Date(b.start))
  }, [events, deadlines])

  const itemsForDay = useCallback((day) => allItems.filter((it) => it.start && isSameDay(it.start, day)), [allItems])
  const selectedItems = useMemo(() => itemsForDay(selectedDay), [itemsForDay, selectedDay])

  const monthCells = useMemo(() => { const first = startOfMonth(cursor); const start = startOfWeek(first); return Array.from({ length: 42 }, (_, i) => addDays(start, i)) }, [cursor])
  const weekDays = useMemo(() => { const start = startOfWeek(selectedDay); return Array.from({ length: 7 }, (_, i) => addDays(start, i)) }, [selectedDay])

  const goToday = () => { const d = new Date(); d.setHours(0,0,0,0); setSelectedDay(d); setCursor(startOfMonth(d)) }
  const goPrev = () => { if (view === 'month') setCursor((m) => addMonths(m, -1)); else { const d = addDays(selectedDay, view === 'week' ? -7 : -1); setSelectedDay(d); setCursor(startOfMonth(d)) } }
  const goNext = () => { if (view === 'month') setCursor((m) => addMonths(m, 1)); else { const d = addDays(selectedDay, view === 'week' ? 7 : 1); setSelectedDay(d); setCursor(startOfMonth(d)) } }

  const openNew = (day) => { setEditing(null); setSelectedDay(day || selectedDay); setFormOpen(true) }
  const openEdit = (ev) => { if (ev.readOnly) return; setDetail(null); setEditing(ev); setFormOpen(true) }
  const openDetail = (it) => {
    if (it.readOnly) {
      if (it.taskId) navigate(`/tasks?task=${it.taskId}`)
      else if (it.project?.id) navigate(`/projects/${it.project.id}`)
      return
    }
    setDetail(it)
  }

  const onSaved = (saved, isEdit) => {
    setFormOpen(false); setEditing(null)
    toast.success(isEdit ? 'Event updated' : `Scheduled “${saved.title}”`)
    load()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/events/${deleteTarget.id}`)
      toast.success('Event deleted')
      setDeleteTarget(null); setDetail(null)
      load()
    } catch (err) { toast.error(err.message || 'Could not delete the event') }
    finally { setBusy(false) }
  }

  const periodLabel = view === 'month' ? fmtMonthYear(cursor) : view === 'week' ? `${fmtDate(weekDays[0], { month: 'short', day: 'numeric' })} – ${fmtDate(weekDays[6], { month: 'short', day: 'numeric', year: 'numeric' })}` : fmtDate(selectedDay, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  return (
    <div className="space-y-5">
      <PageHeader title="Calendar" description={`Events, meetings and deadlines across ${activeWorkspace?.name || 'your workspace'}.`} actions={<Button icon={Plus} onClick={() => openNew(selectedDay)}>New event</Button>} />

      <Card className="p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <button type="button" onClick={goPrev} className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-sunken hover:text-ink" aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={goNext} className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-sunken hover:text-ink" aria-label="Next"><ChevronRight className="h-4 w-4" /></button>
            <button type="button" onClick={goToday} className="focus-ring ml-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[13px] font-medium text-ink shadow-xs hover:bg-surface-sunken">Today</button>
            <h2 className="ml-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">{periodLabel}</h2>
          </div>
          <SegmentedControl ariaLabel="Calendar view" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }]} />
        </div>
      </Card>

      {error ? <ErrorState title="Couldn't load the calendar" description={error} onRetry={load} /> : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className={cn('overflow-hidden', loading && 'opacity-70 transition-opacity')}>
            {view === 'month' ? (
              <div className="overflow-x-auto">
                <div className="min-w-[720px]">
                  <div className="grid grid-cols-7 border-b border-line bg-surface-sunken/50 text-center">
                    {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d) => <div key={d} className="px-2 py-2 text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">{d}</div>)}
                  </div>
                  <div className="grid grid-cols-7">
                    {monthCells.map((day) => {
                      const dayItems = itemsForDay(day)
                      const inMonth = day.getMonth() === cursor.getMonth()
                      const selected = isSameDay(day, selectedDay)
                      const today = isToday(day)
                      return (
                        <button
                          key={day.toISOString()}
                          type="button"
                          onClick={() => { setSelectedDay(day); }}
                          onDoubleClick={() => openNew(day)}
                          className={cn('min-h-[112px] border-b border-r border-line p-1.5 text-left align-top transition-colors hover:bg-surface-sunken/40 [&:nth-child(7n)]:border-r-0', !inMonth && 'bg-surface-sunken/30', selected && 'bg-brand-50/40 dark:bg-brand-500/[0.06]')}
                        >
                          <div className="mb-1 flex items-center justify-between px-0.5">
                            <span className={cn('inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-medium tabular-nums', today ? 'bg-brand-600 text-white' : inMonth ? 'text-ink' : 'text-ink-faint')}>{day.getDate()}</span>
                            {dayItems.length > 2 ? <span className="text-[10.5px] text-ink-faint">+{dayItems.length - 2}</span> : null}
                          </div>
                          <div className="space-y-1">
                            {dayItems.slice(0, 2).map((it) => (
                              <div key={it.id} className={cn('block w-full truncate rounded-md border-l-2 px-1.5 py-1 text-[11.5px] font-medium', COLOR_PILL[it.color] || COLOR_PILL.indigo, it.readOnly && 'opacity-90')} title={it.title}>
                                {it.title}
                              </div>
                            ))}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            ) : view === 'week' ? (
              <div className="overflow-x-auto">
                <div className="grid min-w-[720px] grid-cols-7 divide-x divide-line">
                  {weekDays.map((day) => {
                    const dayItems = itemsForDay(day)
                    const selected = isSameDay(day, selectedDay)
                    const today = isToday(day)
                    return (
                      <div key={day.toISOString()} className={cn('min-h-[360px]', selected && 'bg-brand-50/30 dark:bg-brand-500/[0.04]')}>
                        <button type="button" onClick={() => setSelectedDay(day)} className={cn('flex w-full flex-col items-center border-b border-line px-2 py-2.5 hover:bg-surface-sunken/50', selected && 'bg-brand-50/50 dark:bg-brand-500/10')}>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">{fmtDate(day, { weekday: 'short' })}</span>
                          <span className={cn('mt-1 inline-flex h-7 min-w-7 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums', today ? 'bg-brand-600 text-white' : 'text-ink')}>{day.getDate()}</span>
                        </button>
                        <div className="space-y-1.5 p-1.5">
                          {dayItems.length === 0 ? <p className="px-1 py-4 text-center text-[11.5px] text-ink-faint">No events</p> : dayItems.map((it) => (
                            <button key={it.id} type="button" onClick={() => openDetail(it)} className={cn('focus-ring block w-full rounded-lg border px-2 py-1.5 text-left', COLOR_PILL[it.color] || COLOR_PILL.indigo)}>
                              <p className="truncate text-[12px] font-semibold">{it.title}</p>
                              <p className="mt-0.5 truncate text-[10.5px] opacity-80">{it.allDay ? 'All day' : fmtDate(it.start, { hour: 'numeric', minute: '2-digit' })}{it.readOnly ? ' · deadline' : ''}</p>
                            </button>
                          ))}
                          <button type="button" onClick={() => openNew(day)} className="focus-ring flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-line px-2 py-1.5 text-[11.5px] font-medium text-ink-faint hover:border-ink-faint/40 hover:text-ink-muted">
                            <Plus className="h-3 w-3" aria-hidden="true" /> Add
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[13px] font-medium text-ink-muted">{fmtDate(selectedDay, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
                  <Button variant="secondary" size="sm" icon={Plus} onClick={() => openNew(selectedDay)}>Add event</Button>
                </div>
                {itemsForDay(selectedDay).length === 0 ? (
                  <EmptyState compact icon={CalendarDays} title="Nothing scheduled" description="No events or deadlines on this day." action={<Button size="sm" icon={Plus} onClick={() => openNew(selectedDay)}>New event</Button>} />
                ) : (
                  <ul className="space-y-2">
                    {itemsForDay(selectedDay).map((it) => (
                      <li key={it.id}>
                        <button type="button" onClick={() => openDetail(it)} className={cn('focus-ring flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors hover:-translate-y-px hover:shadow-xs', COLOR_PILL[it.color] || COLOR_PILL.indigo)}>
                          <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', COLOR_DOT[it.color] || 'bg-indigo-500')} aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-semibold">{it.title}</p>
                            <p className="mt-0.5 text-[12px] opacity-80">
                              {it.allDay ? 'All day' : `${fmtDate(it.start, { hour: 'numeric', minute: '2-digit' })}${it.end ? ` – ${fmtDate(it.end, { hour: 'numeric', minute: '2-digit' })}` : ''}`}
                              {it.project?.name ? ` · ${it.project.name}` : ''}
                              {it.readOnly ? (it.type === 'TASK_DEADLINE' ? ' · Task deadline' : ' · Project deadline') : ''}
                            </p>
                            {it.description ? <p className="mt-1 line-clamp-2 text-[12.5px] opacity-85">{it.description}</p> : null}
                          </div>
                          <Badge tone={EVENT_TYPES[it.type]?.tone || 'neutral'}>{EVENT_TYPES[it.type]?.label || it.type?.replace(/_/g, ' ')}</Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-2.5 text-[12px] text-ink-faint">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> Event</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-500" /> Meeting</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" /> Deadline</span>
              <span className="ml-auto hidden sm:inline">Double-click a day to create an event.</span>
            </div>
          </Card>

          {/* day agenda */}
          <Card>
            <div className="border-b border-line px-4 py-3.5">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Agenda</p>
              <h3 className="mt-1 text-[15px] font-semibold text-ink">{fmtDate(selectedDay, { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
              <p className="mt-0.5 text-[12.5px] text-ink-muted">{selectedItems.length ? `${selectedItems.length} item${selectedItems.length === 1 ? '' : 's'}` : 'Nothing scheduled'}</p>
            </div>
            <div className="p-3">
              {loading && !allItems.length ? (
                <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
              ) : selectedItems.length === 0 ? (
                <EmptyState compact icon={CalendarDays} title="Clear day" description="Create an event or meeting for this day." action={<Button size="sm" icon={Plus} onClick={() => openNew(selectedDay)}>Add event</Button>} />
              ) : (
                <ul className="space-y-2">
                  {selectedItems.map((it) => (
                    <li key={it.id}>
                      <button type="button" onClick={() => openDetail(it)} className="focus-ring flex w-full items-start gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:bg-surface-sunken/60">
                        <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', COLOR_DOT[it.color] || 'bg-indigo-500')} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-ink">{it.title}</p>
                          <p className="mt-0.5 text-[11.5px] text-ink-muted">{it.allDay ? 'All day' : fmtDate(it.start, { hour: 'numeric', minute: '2-digit' })}{it.project?.name ? ` · ${it.project.name}` : ''}</p>
                          <p className="mt-0.5 text-[11px] text-ink-faint">{it.readOnly ? (it.type === 'TASK_DEADLINE' ? 'Task deadline (opens task)' : 'Project deadline (opens project)') : (EVENT_TYPES[it.type]?.label || 'Event')}</p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* detail modal */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.title || 'Event'} description={detail ? `${EVENT_TYPES[detail.type]?.label || 'Event'}${detail.project?.name ? ` · ${detail.project.name}` : ''}` : undefined} size="md"
        footer={detail ? <><Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => { setDeleteTarget(detail) }}>Delete</Button><span className="flex-1" /><Button variant="secondary" size="sm" onClick={() => setDetail(null)}>Close</Button><Button size="sm" icon={Pencil} onClick={() => openEdit(detail)}>Edit</Button></> : null}>
        {detail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={EVENT_TYPES[detail.type]?.tone || 'brand'}>{EVENT_TYPES[detail.type]?.label || detail.type}</Badge>
              {detail.allDay ? <Badge tone="neutral">All day</Badge> : null}
            </div>
            <dl className="space-y-3 text-[13px]">
              <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">When</dt><dd className="mt-1 text-ink">{fmtDateTime(detail.start)}{detail.end ? ` → ${fmtDateTime(detail.end)}` : ''}</dd></div>
              {detail.project?.name ? <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Project</dt><dd className="mt-1"><button type="button" className="focus-ring rounded text-brand-600 hover:underline dark:text-brand-400" onClick={() => { setDetail(null); navigate(`/projects/${detail.project.id}`) }}>{detail.project.name}</button></dd></div> : null}
              {detail.createdBy?.name ? <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Created by</dt><dd className="mt-1 text-ink">{detail.createdBy.name}</dd></div> : null}
              <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Description</dt><dd className="mt-1 whitespace-pre-wrap text-ink-muted">{detail.description || 'No description.'}</dd></div>
            </dl>
          </div>
        ) : null}
      </Modal>

      <EventFormModal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null) }} event={editing} selectedDay={selectedDay} projects={projects} workspaceId={activeWorkspaceId} onSaved={onSaved} />

      <ConfirmDialog open={!!deleteTarget} onClose={() => !busy && setDeleteTarget(null)} onConfirm={confirmDelete} loading={busy} title={`Delete “${deleteTarget?.title || 'this event'}”?`} description="This removes the event from the calendar for everyone in the workspace." confirmLabel="Delete event" />
    </div>
  )
}

function EventFormModal({ open, onClose, event, selectedDay, projects, workspaceId, onSaved }) {
  const { toast } = useToast()
  const isEdit = !!event
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (!open) return
    if (event) {
      const start = toDate(event.start)
      const end = toDate(event.end)
      reset({ title: event.title || '', description: event.description || '', date: toDateInput(start || new Date()), startTime: event.allDay ? '' : timeOf(event.start), endTime: event.allDay ? '' : timeOf(event.end), type: event.type || 'EVENT', color: event.color || 'indigo', projectId: event.projectId || event.project?.id || '' })
    } else {
      const d = selectedDay || new Date()
      reset({ title: '', description: '', date: toDateInput(d), startTime: '09:00', endTime: '10:00', type: 'EVENT', color: 'indigo', projectId: '' })
    }
  }, [open, event, selectedDay, reset])

  const onSubmit = async (values) => {
    const allDay = !values.startTime
    const start = toIso(values.date, values.startTime || '00:00')
    const end = values.endTime ? toIso(values.date, values.endTime) : (allDay ? toIso(values.date, '23:59') : null)
    if (!start) { toast.error('Invalid date or time'); return }
    if (end && new Date(end) < new Date(start)) { toast.error('End time must be after start time'); return }
    const payload = { title: values.title.trim(), description: values.description?.trim() || null, start, end, allDay, type: values.type, color: values.color, projectId: values.projectId || null }
    try {
      let res
      if (isEdit) res = await api.patch(`/workspaces/${workspaceId}/events/${event.id}`, payload)
      else res = await api.post(`/workspaces/${workspaceId}/events`, payload)
      onSaved(res.event, isEdit)
    } catch (err) { toast.error(err.message || 'Could not save the event') }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit event' : 'New event'} description={isEdit ? 'Update the event details.' : 'Schedule a meeting, event or deadline on the workspace calendar.'} size="md"
      footer={<><Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>Cancel</Button><Button size="sm" type="submit" form="event-form" loading={isSubmitting}>{isEdit ? 'Save changes' : 'Create event'}</Button></>}>
      <form id="event-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Title" htmlFor="ev-title" error={errors.title?.message} required>
          <Input id="ev-title" placeholder="e.g. Sprint planning" invalid={!!errors.title} autoFocus {...register('title')} />
        </Field>
        <Field label="Description" htmlFor="ev-desc" error={errors.description?.message} optional>
          <Textarea id="ev-desc" rows={3} placeholder="Agenda, links, or notes…" invalid={!!errors.description} {...register('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" htmlFor="ev-date" error={errors.date?.message} required>
            <Input id="ev-date" type="date" invalid={!!errors.date} {...register('date')} />
          </Field>
          <Field label="Start time" htmlFor="ev-start" error={errors.startTime?.message} optional hint="Leave blank for all-day.">
            <Input id="ev-start" type="time" {...register('startTime')} />
          </Field>
          <Field label="End time" htmlFor="ev-end" error={errors.endTime?.message} optional>
            <Input id="ev-end" type="time" invalid={!!errors.endTime} {...register('endTime')} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" htmlFor="ev-type">
            <Select id="ev-type" {...register('type')}>
              <option value="EVENT">Event</option>
              <option value="MEETING">Meeting</option>
              <option value="DEADLINE">Deadline</option>
            </Select>
          </Field>
          <Field label="Color" htmlFor="ev-color">
            <Select id="ev-color" {...register('color')}>
              <option value="indigo">Indigo</option>
              <option value="blue">Blue</option>
              <option value="violet">Violet</option>
              <option value="emerald">Emerald</option>
              <option value="amber">Amber</option>
              <option value="rose">Rose</option>
            </Select>
          </Field>
        </div>
        <Field label="Project" htmlFor="ev-project" optional>
          <Select id="ev-project" {...register('projectId')}>
            <option value="">No project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      </form>
    </Modal>
  )
}
