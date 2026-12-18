import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellOff, CheckCheck, Mail, MailOpen, Trash2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useSocketEvent } from '../context/SocketContext'
import { api } from '../lib/api'
import { cn, fmtDateTime, timeAgo } from '../lib/utils'
import { NOTIFICATION_TYPES } from '../lib/constants'
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, PageHeader, SegmentedControl, Select, Skeleton } from '../components/ui'

const TYPE_ICONS = {
  TASK_ASSIGNED: Mail,
  TASK_COMPLETED: CheckCheck,
  DEADLINE: Bell,
  PROJECT_UPDATED: Bell,
  MESSAGE: Mail,
  INVITATION: Bell,
  MENTION: MailOpen,
}

function iconFor(type) {
  return TYPE_ICONS[type] || Bell
}

export default function Notifications() {
  const { activeWorkspaceId } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [types, setTypes] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all') // all | unread
  const [typeFilter, setTypeFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams()
      if (filter === 'unread') qs.set('filter', 'unread')
      if (typeFilter) qs.set('type', typeFilter)
      const suffix = qs.toString() ? `?${qs.toString()}` : ''
      const res = await api.get(`/notifications${suffix}`)
      setItems(res.items || [])
      setUnreadCount(res.unreadCount ?? 0)
      setTypes(res.types || {})
    } catch (err) {
      if (!quiet) setError(err.message || 'Could not load notifications')
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [filter, typeFilter])

  useEffect(() => { load() }, [load])

  // Poll as a fallback when realtime is unavailable (e.g. serverless deploys).
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load({ quiet: true })
    }, 30000)
    return () => clearInterval(id)
  }, [load])

  // Realtime: prepend incoming notification when it belongs to this workspace (or no workspace)
  useSocketEvent('notification:new', (n) => {
    if (!n?.id) return
    if (n.workspaceId && activeWorkspaceId && n.workspaceId !== activeWorkspaceId) return
    setItems((prev) => (prev.some((x) => x.id === n.id) ? prev : [n, ...prev]))
    if (!n.read) setUnreadCount((c) => c + 1)
  })

  // Also refresh when other parts of the app mark notifications read.
  useEffect(() => {
    const onRefresh = () => { load() }
    window.addEventListener('nexus:notifications:refresh', onRefresh)
    return () => window.removeEventListener('nexus:notifications:refresh', onRefresh)
  }, [load])

  const markRead = async (n) => {
    if (n.read) return
    setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, read: true } : i)))
    setUnreadCount((c) => Math.max(0, c - 1))
    try {
      await api.patch(`/notifications/${n.id}/read`, {})
      window.dispatchEvent(new Event('nexus:notifications:refresh'))
    } catch (err) {
      toast.error(err.message || 'Could not mark notification as read')
      load()
    }
  }

  const openNotification = async (n) => {
    if (!n.read) await markRead(n)
    if (n.link) navigate(n.link)
  }

  const markAllRead = async () => {
    setBusy(true)
    try {
      await api.post('/notifications/read-all', {})
      setItems((prev) => prev.map((i) => ({ ...i, read: true })))
      setUnreadCount(0)
      window.dispatchEvent(new Event('nexus:notifications:refresh'))
      toast.success('All notifications marked as read')
    } catch (err) {
      toast.error(err.message || 'Could not mark all as read')
    } finally {
      setBusy(false)
    }
  }

  const removeOne = async (n) => {
    const wasUnread = !n.read
    setItems((prev) => prev.filter((i) => i.id !== n.id))
    if (wasUnread) setUnreadCount((c) => Math.max(0, c - 1))
    try {
      await api.delete(`/notifications/${n.id}`)
      window.dispatchEvent(new Event('nexus:notifications:refresh'))
    } catch (err) {
      toast.error(err.message || 'Could not delete notification')
      load()
    }
  }

  const clearRead = async () => {
    setBusy(true)
    try {
      const res = await api.delete('/notifications', { clearAll: false })
      const count = res.deleted || 0
      toast.success(count ? `Cleared ${count} read notification${count === 1 ? '' : 's'}` : 'No read notifications to clear')
      setConfirmClear(false)
      load()
      window.dispatchEvent(new Event('nexus:notifications:refresh'))
    } catch (err) {
      toast.error(err.message || 'Could not clear notifications')
    } finally {
      setBusy(false)
    }
  }

  const typeOptions = useMemo(() => {
    const known = Object.keys(NOTIFICATION_TYPES)
    const present = Object.keys(types)
    return Array.from(new Set([...known, ...present]))
  }, [types])

  const visible = items
  const unreadLabel = unreadCount ? `Unread (${unreadCount})` : 'Unread'

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications"
        description="Stay on top of assignments, mentions, project updates and messages."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={CheckCheck} onClick={markAllRead} disabled={busy || unreadCount === 0} loading={busy}>
              Mark all read
            </Button>
            <Button variant="secondary" size="sm" icon={Trash2} onClick={() => setConfirmClear(true)} disabled={busy || items.every((n) => !n.read)}>
              Clear read
            </Button>
          </>
        }
      >
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-muted">
          <span>{unreadCount} unread</span>
          <span className="text-ink-faint">·</span>
          <span>{items.length} shown</span>
        </div>
      </PageHeader>

      <Card className="p-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <SegmentedControl
            ariaLabel="Notification filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'unread', label: unreadLabel },
            ]}
          />
          <Select aria-label="Filter by type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-full sm:w-[220px]">
            <option value="">All types</option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>{NOTIFICATION_TYPES[t]?.label || t}{types[t] ? ` (${types[t]})` : ''}</option>
            ))}
          </Select>
          {typeFilter ? (
            <button type="button" onClick={() => setTypeFilter('')} className="focus-ring rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink">
              Clear filter
            </button>
          ) : null}
        </div>
      </Card>

      {error ? (
        <ErrorState title="Couldn't load notifications" description={error} onRetry={load} />
      ) : loading && !items.length ? (
        <Card className="divide-y divide-line overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3 px-4 py-3.5">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            </div>
          ))}
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={filter === 'unread' ? BellOff : Bell}
            title={filter === 'unread' ? "You're all caught up" : 'No notifications yet'}
            description={filter === 'unread' ? 'New assignments, mentions and updates will appear here when there is something to review.' : 'When your team assigns work, comments, or invites you, you’ll see it here.'}
            action={filter !== 'all' || typeFilter ? <Button variant="secondary" onClick={() => { setFilter('all'); setTypeFilter('') }}>Show all notifications</Button> : null}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {visible.map((n) => {
              const Icon = iconFor(n.type)
              const meta = NOTIFICATION_TYPES[n.type]
              return (
                <li key={n.id} className={cn('group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-surface-sunken/50', !n.read && 'bg-brand-50/35 dark:bg-brand-500/[0.06]')}>
                  <button
                    type="button"
                    onClick={() => openNotification(n)}
                    className="focus-ring mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-ink"
                    aria-label={n.read ? 'Open notification' : 'Mark as read and open'}
                    title={n.link ? 'Open' : 'Mark as read'}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => openNotification(n)} className="focus-ring min-w-0 flex-1 rounded text-left">
                    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                      <p className={cn('text-[13.5px] leading-snug', n.read ? 'text-ink' : 'font-semibold text-ink')}>{n.title}</p>
                      {!n.read ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-label="Unread" /> : null}
                    </div>
                    {n.body ? <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{n.body}</p> : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-ink-faint">
                      <span title={fmtDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</span>
                      {meta ? <span className="inline-flex items-center rounded-full bg-ink/[0.05] px-1.5 py-px text-[11px] font-medium text-ink-muted dark:bg-white/[0.07]">{meta.label}</span> : null}
                      {n.workspace?.name ? <span>· {n.workspace.name}</span> : null}
                      {n.link ? <span className="text-brand-600 dark:text-brand-400">Open →</span> : null}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {!n.read ? (
                      <button type="button" onClick={() => markRead(n)} className="focus-ring rounded-lg p-1.5 text-ink-faint hover:bg-surface hover:text-ink" aria-label="Mark as read" title="Mark as read">
                        <MailOpen className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}
                    <button type="button" onClick={() => removeOne(n)} className="focus-ring rounded-lg p-1.5 text-ink-faint hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300" aria-label="Delete notification" title="Delete">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={confirmClear}
        onClose={() => !busy && setConfirmClear(false)}
        onConfirm={clearRead}
        loading={busy}
        title="Clear read notifications?"
        description="This removes all notifications you've already read. Unread notifications will stay."
        confirmLabel="Clear read"
        variant="danger"
      />
    </div>
  )
}
