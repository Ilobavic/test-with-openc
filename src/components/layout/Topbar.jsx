import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, BellOff, CalendarPlus, Check, ChevronDown, ChevronRight, FolderPlus, HelpCircle, Keyboard, LogOut, Menu, Moon,
  Plus, Search, Settings, SquarePlus, Sun, Upload, UserPlus, UserRound, Palette,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useToast } from '../../context/ToastContext'
import { useSocketEvent } from '../../context/SocketContext'
import { api } from '../../lib/api'
import { cn, timeAgo } from '../../lib/utils'
import { NOTIFICATION_TYPES, ROLE_RANK } from '../../lib/constants'
import { Avatar, Button, Dropdown, DropdownItem, DropdownLabel, DropdownSeparator } from '../ui'

const CRUMB_LABELS = {
  dashboard: 'Dashboard', projects: 'Projects', tasks: 'Tasks', team: 'Team', messages: 'Messages',
  notifications: 'Notifications', calendar: 'Calendar', files: 'Files', analytics: 'Analytics', settings: 'Settings',
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')
const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl'

function notificationIcon(type) {
  const tone = NOTIFICATION_TYPES[type]?.tone || 'neutral'
  const color =
    { brand: 'text-brand-500', emerald: 'text-emerald-500', amber: 'text-amber-500', blue: 'text-blue-500', violet: 'text-violet-500', cyan: 'text-cyan-500', rose: 'text-rose-500', neutral: 'text-ink-faint' }[tone] ||
    'text-ink-faint'
  return <Bell className={cn('h-4 w-4', color)} aria-hidden="true" />
}

export default function Topbar({ onOpenMobile, onOpenPalette, onOpenShortcuts, onOpenOnboarding }) {
  const { user, role, activeWorkspace, logout } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const { toast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const [notifs, setNotifs] = useState({ items: [], unreadCount: 0 })
  const mounted = useRef(true)

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api.get('/notifications')
      if (mounted.current) setNotifs({ items: data.items || [], unreadCount: data.unreadCount || 0 })
    } catch {
      /* non-critical */
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    loadNotifications()
    return () => {
      mounted.current = false
    }
  }, [loadNotifications, activeWorkspace?.id])

  useEffect(() => {
    const onRefresh = () => loadNotifications()
    window.addEventListener('nexus:notifications:refresh', onRefresh)
    return () => window.removeEventListener('nexus:notifications:refresh', onRefresh)
  }, [loadNotifications])

  // Poll as a fallback when realtime is unavailable (e.g. serverless deploys).
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') loadNotifications()
    }, 30000)
    return () => clearInterval(id)
  }, [loadNotifications])

  useEffect(() => {
    const base = 'NEXUS — Project management, unified'
    document.title = notifs.unreadCount > 0 ? `(${notifs.unreadCount}) ${base}` : base
  }, [notifs.unreadCount])

  useSocketEvent('notification:new', (n) => {
    if (!n?.id) return
    setNotifs((prev) => {
      if (prev.items.some((i) => i.id === n.id)) return prev
      return { items: [n, ...prev.items].slice(0, 60), unreadCount: prev.unreadCount + 1 }
    })
    toast.info(n.body || n.title, { title: 'New notification' })
  })

  const unread = notifs.unreadCount
  const recent = notifs.items.slice(0, 7)

  const markRead = async (n) => {
    if (!n.read) {
      setNotifs((prev) => ({ items: prev.items.map((i) => (i.id === n.id ? { ...i, read: true } : i)), unreadCount: Math.max(0, prev.unreadCount - 1) }))
      try {
        await api.patch(`/notifications/${n.id}/read`, {})
        window.dispatchEvent(new Event('nexus:notifications:refresh'))
      } catch {
        loadNotifications()
      }
    }
  }

  const openNotification = async (n) => {
    await markRead(n)
    if (n.link) navigate(n.link)
    else navigate('/notifications')
  }

  const markAllRead = async () => {
    try {
      await api.post('/notifications/read-all', {})
      setNotifs((prev) => ({ items: prev.items.map((i) => ({ ...i, read: true })), unreadCount: 0 }))
      toast.success('All notifications marked as read')
      window.dispatchEvent(new Event('nexus:notifications:refresh'))
    } catch (err) {
      toast.error(err.message || 'Could not update notifications')
    }
  }

  const rank = ROLE_RANK[role] || 0

  const newItems = useMemo(() => {
    const items = [
      { key: 'task', label: 'New task', icon: SquarePlus, to: '/tasks', state: { create: 'task' }, show: true },
      { key: 'project', label: 'New project', icon: FolderPlus, to: '/projects', state: { create: 'project' }, show: rank >= 2 },
      { key: 'event', label: 'New calendar event', icon: CalendarPlus, to: '/calendar', state: { create: 'event' }, show: true },
      { key: 'file', label: 'Upload file', icon: Upload, to: '/files', state: { upload: true }, show: true },
      { key: 'member', label: 'Invite member', icon: UserPlus, to: '/team', state: { invite: true }, show: rank >= 3 },
    ]
    return items.filter((i) => i.show)
  }, [rank])

  const crumbs = useMemo(() => {
    const segments = location.pathname.split('/').filter(Boolean)
    return segments.map((seg, i) => {
      const prev = segments[i - 1]
      let label = CRUMB_LABELS[seg]
      if (!label) {
        if (prev === 'projects') label = location.state?.projectName || 'Project details'
        else label = seg.charAt(0).toUpperCase() + seg.slice(1).replace(/-/g, ' ')
      }
      return { label, to: '/' + segments.slice(0, i + 1).join('/'), last: i === segments.length - 1 }
    })
  }, [location.pathname, location.state])

  const currentTitle = crumbs[crumbs.length - 1]?.label || 'Dashboard'

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur-md sm:px-5 lg:px-7">
      <button
        type="button"
        onClick={onOpenMobile}
        className="focus-ring -ml-1 rounded-lg p-2 text-ink-muted hover:bg-surface-sunken hover:text-ink lg:hidden"
        aria-label="Open navigation menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="hidden items-center gap-1 text-[13px] sm:flex">
          {crumbs.map((c, i) => (
            <li key={c.to} className="flex min-w-0 items-center gap-1">
              {i > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" /> : null}
              {c.last ? (
                <span className="truncate font-medium text-ink" aria-current="page">
                  {c.label}
                </span>
              ) : (
                <Link to={c.to} className="focus-ring truncate rounded px-0.5 text-ink-muted transition-colors hover:text-ink">
                  {c.label}
                </Link>
              )}
            </li>
          ))}
          {crumbs.length === 0 ? <li className="font-medium text-ink">Dashboard</li> : null}
        </ol>
        <p className="truncate text-[15px] font-semibold text-ink sm:hidden">{currentTitle}</p>
      </nav>

      <div className="flex items-center gap-1 sm:gap-1.5">
        {/* Search / command palette trigger */}
        <button
          type="button"
          onClick={onOpenPalette}
          className="focus-ring hidden h-9 w-48 items-center gap-2 rounded-lg border border-line bg-surface-sunken px-2.5 text-[13px] text-ink-faint transition-colors hover:border-ink-faint/40 hover:text-ink-muted md:flex lg:w-64"
          aria-label="Search workspace and open command palette"
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left">Search or jump to…</span>
          <kbd className="rounded border border-line bg-surface px-1.5 py-px font-mono text-[10.5px] font-medium text-ink-faint">{MOD_KEY}K</kbd>
        </button>
        <button
          type="button"
          onClick={onOpenPalette}
          className="focus-ring rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink md:hidden"
          aria-label="Search"
        >
          <Search className="h-[18px] w-[18px]" />
        </button>

        {/* Quick create */}
        <Dropdown
          width="w-56"
          trigger={
            <Button size="sm" icon={Plus} aria-label="Create new">
              <span className="hidden sm:inline">New</span>
            </Button>
          }
        >
          <DropdownLabel>Create</DropdownLabel>
          {newItems.map((item) => (
            <DropdownItem key={item.key} icon={item.icon} onClick={() => navigate(item.to, { state: item.state })}>
              {item.label}
            </DropdownItem>
          ))}
        </Dropdown>

        {/* Notifications */}
        <Dropdown
          width="w-[min(92vw,360px)]"
          panelClassName="p-0 overflow-hidden"
          label="Notifications"
          trigger={
            <button
              type="button"
              className="focus-ring relative rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <Bell className="h-[18px] w-[18px]" />
              {unread > 0 ? (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-surface">
                  {unread > 99 ? '99+' : unread}
                </span>
              ) : null}
            </button>
          }
        >
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <p className="text-[13.5px] font-semibold text-ink">
              Notifications {unread > 0 ? <span className="ml-1 rounded-full bg-brand-50 px-1.5 py-px text-[11px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">{unread} new</span> : null}
            </p>
            {unread > 0 ? (
              <button type="button" onClick={markAllRead} className="focus-ring rounded px-1 text-[12px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300">
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="scrollbar-thin max-h-[min(60vh,380px)] overflow-y-auto">
            {recent.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-9 text-center">
                <BellOff className="mb-2 h-5 w-5 text-ink-faint" aria-hidden="true" />
                <p className="text-[13px] font-medium text-ink">You&apos;re all caught up</p>
                <p className="mt-0.5 text-xs text-ink-faint">New activity will show up here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {recent.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openNotification(n)}
                      className={cn(
                        'flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-sunken focus-visible:bg-surface-sunken focus-visible:outline-none',
                        !n.read && 'bg-brand-50/40 dark:bg-brand-500/[0.07]',
                      )}
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface">
                        {notificationIcon(n.type)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className={cn('text-[13px] leading-snug', n.read ? 'text-ink-muted' : 'font-semibold text-ink')}>{n.title}</span>
                          {!n.read ? <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-label="Unread" /> : null}
                        </span>
                        {n.body ? <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-ink-muted">{n.body}</span> : null}
                        <span className="mt-1 block text-[11px] text-ink-faint">{timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="border-t border-line p-1">
            <DropdownItem
              icon={Bell}
              onClick={() => {
                navigate('/notifications')
                loadNotifications()
              }}
            >
              View all notifications
            </DropdownItem>
          </div>
        </Dropdown>

        {/* Theme */}
        <button
          type="button"
          onClick={toggleTheme}
          className="focus-ring hidden rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink sm:inline-flex"
          aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {resolvedTheme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>

        {/* User menu */}
        <Dropdown
          width="w-64"
          trigger={
            <button type="button" className="focus-ring ml-0.5 flex items-center gap-1 rounded-full p-0.5 transition-colors hover:bg-surface-sunken" aria-label="Account menu">
              <Avatar name={user?.name} src={user?.avatarUrl} size="md" />
              <ChevronDown className="hidden h-3.5 w-3.5 text-ink-faint sm:block" aria-hidden="true" />
            </button>
          }
        >
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <Avatar name={user?.name} src={user?.avatarUrl} size="md" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-ink">{user?.name}</p>
              <p className="truncate text-[11.5px] text-ink-faint">{user?.email}</p>
            </div>
          </div>
          <DropdownSeparator />
          <DropdownItem icon={UserRound} onClick={() => navigate('/settings?tab=profile')}>
            Profile & account
          </DropdownItem>
          <DropdownItem icon={Palette} onClick={() => navigate('/settings?tab=appearance')}>
            Appearance
          </DropdownItem>
          <DropdownItem icon={Settings} onClick={() => navigate('/settings?tab=workspace')}>
            Workspace settings
          </DropdownItem>
          <DropdownItem icon={Keyboard} onClick={onOpenShortcuts}>
            Keyboard shortcuts
          </DropdownItem>
          <DropdownItem icon={HelpCircle} onClick={onOpenOnboarding}>
            Product tour
          </DropdownItem>
          <DropdownSeparator />
          <DropdownItem icon={LogOut} danger onClick={handleLogout}>
            Sign out
          </DropdownItem>
        </Dropdown>
      </div>
    </header>
  )
}
