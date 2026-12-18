import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, BarChart3, Bell, CalendarDays, CheckCircle2, CornerDownLeft, FileText, FolderKanban, FolderOpen,
  LayoutDashboard, Loader2, MessageSquare, Moon, Search, Settings, SquareCheck, SquarePlus, Sun, Upload, UserPlus, Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { api } from '../../lib/api'
import { cn, fmtBytes, fmtShort } from '../../lib/utils'
import { ROLE_RANK } from '../../lib/constants'
import { Avatar } from '../ui'

const NAV_COMMANDS = [
  { label: 'Go to Dashboard', keywords: 'home overview', icon: LayoutDashboard, to: '/dashboard', group: 'Navigate' },
  { label: 'Go to Projects', keywords: 'project list', icon: FolderKanban, to: '/projects', group: 'Navigate' },
  { label: 'Go to Tasks', keywords: 'task kanban board', icon: SquareCheck, to: '/tasks', group: 'Navigate' },
  { label: 'Go to Team', keywords: 'members people', icon: Users, to: '/team', group: 'Navigate' },
  { label: 'Go to Messages', keywords: 'chat inbox dm', icon: MessageSquare, to: '/messages', group: 'Navigate' },
  { label: 'Go to Calendar', keywords: 'events schedule', icon: CalendarDays, to: '/calendar', group: 'Navigate' },
  { label: 'Go to Files', keywords: 'uploads documents', icon: FolderOpen, to: '/files', group: 'Navigate' },
  { label: 'Go to Analytics', keywords: 'reports charts stats', icon: BarChart3, to: '/analytics', group: 'Navigate' },
  { label: 'Open Notifications', keywords: 'alerts', icon: Bell, to: '/notifications', group: 'Navigate' },
  { label: 'Open Settings', keywords: 'preferences profile account', icon: Settings, to: '/settings', group: 'Navigate' },
]

export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate()
  const { activeWorkspace, role } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const workspaceId = activeWorkspace?.id
  const rank = ROLE_RANK[role] || 0

  useEffect(() => {
    if (open) {
      setQuery('')
      setResults(null)
      setActiveIndex(0)
      const t = setTimeout(() => inputRef.current?.focus(), 20)
      return () => clearTimeout(t)
    }
    return undefined
  }, [open])

  // Debounced workspace search
  useEffect(() => {
    if (!open || !workspaceId) return undefined
    const q = query.trim()
    if (q.length < 2) {
      setResults(null)
      setLoading(false)
      return undefined
    }
    const controller = new AbortController()
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const data = await api.get(`/workspaces/${workspaceId}/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        setResults(data)
      } catch (err) {
        if (err?.name !== 'AbortError') setResults(null)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 220)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [query, open, workspaceId])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = []

    const actions = [
      { label: 'Create a new task', keywords: 'new add task', icon: SquarePlus, group: 'Actions', run: () => navigate('/tasks', { state: { create: 'task' } }) },
      rank >= 2 && { label: 'Create a new project', keywords: 'new add project', icon: FolderKanban, group: 'Actions', run: () => navigate('/projects', { state: { create: 'project' } }) },
      { label: 'Schedule a calendar event', keywords: 'new add meeting event', icon: CalendarDays, group: 'Actions', run: () => navigate('/calendar', { state: { create: 'event' } }) },
      { label: 'Upload a file', keywords: 'new add file upload', icon: Upload, group: 'Actions', run: () => navigate('/files', { state: { upload: true } }) },
      rank >= 3 && { label: 'Invite a team member', keywords: 'new add invite people', icon: UserPlus, group: 'Actions', run: () => navigate('/team', { state: { invite: true } }) },
      { label: resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', keywords: 'theme dark light appearance', icon: resolvedTheme === 'dark' ? Sun : Moon, group: 'Actions', run: () => toggleTheme() },
    ].filter(Boolean)

    const match = (item) => !q || item.label.toLowerCase().includes(q) || (item.keywords || '').includes(q)

    for (const c of NAV_COMMANDS.filter(match)) {
      list.push({ key: `nav-${c.to}`, group: c.group, label: c.label, icon: c.icon, run: () => navigate(c.to) })
    }
    for (const a of actions.filter(match)) {
      list.push({ key: `act-${a.label}`, group: a.group, label: a.label, icon: a.icon, run: a.run })
    }

    if (results && q.length >= 2) {
      for (const p of results.projects || []) {
        list.push({
          key: `p-${p.id}`, group: 'Projects', label: p.name, sub: `${p.status.toLowerCase()}${p.archived ? ' · archived' : ''}`, icon: FolderKanban,
          run: () => navigate(`/projects/${p.id}`, { state: { projectName: p.name } }),
        })
      }
      for (const t of results.tasks || []) {
        list.push({
          key: `t-${t.id}`, group: 'Tasks', label: t.title, sub: `${t.project?.name || 'No project'} · ${t.status.replace('_', ' ').toLowerCase()}${t.dueDate ? ` · due ${fmtShort(t.dueDate)}` : ''}`,
          icon: SquareCheck, run: () => navigate(`/tasks?task=${t.id}`),
        })
      }
      for (const m of results.members || []) {
        list.push({
          key: `m-${m.id}`, group: 'People', label: m.name, sub: `${m.role.toLowerCase()} · ${m.email}`, icon: Users,
          avatar: m, run: () => navigate(`/team?member=${m.id}`),
        })
      }
      for (const f of results.files || []) {
        list.push({
          key: `f-${f.id}`, group: 'Files', label: f.name, sub: fmtBytes(f.size), icon: FileText, run: () => navigate(`/files?file=${f.id}`),
        })
      }
      for (const e of results.events || []) {
        list.push({
          key: `e-${e.id}`, group: 'Calendar', label: e.title, sub: `${e.type.toLowerCase()} · ${fmtShort(e.start)}`, icon: CalendarDays,
          run: () => navigate(`/calendar?date=${new Date(e.start).toISOString().slice(0, 10)}`),
        })
      }
    }
    return list
  }, [query, results, navigate, rank, resolvedTheme, toggleTheme])

  useEffect(() => {
    setActiveIndex(0)
  }, [items.length, query])

  useEffect(() => {
    if (!open) return undefined
    const el = listRef.current?.querySelector(`[data-idx="${activeIndex}"]`)
    el?.scrollIntoView({ block: 'nearest' })
    return undefined
  }, [activeIndex, open])

  const select = useCallback(
    (item) => {
      if (!item) return
      onClose()
      item.run()
    },
    [onClose],
  )

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      select(items[activeIndex])
    } else if (e.key === 'Tab') {
      e.preventDefault()
    }
  }

  if (!open || typeof document === 'undefined') return null

  const q = query.trim()
  let lastGroup = null

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-start justify-center px-3 pt-[10vh] sm:pt-[13vh]" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="fixed inset-0 animate-fade-in bg-slate-950/45 backdrop-blur-[3px] dark:bg-black/65" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[620px] animate-scale-in overflow-hidden rounded-2xl border border-line bg-surface shadow-modal">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-[18px] w-[18px] shrink-0 text-ink-faint" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search projects, tasks, people, files… or type a command"
            className="h-[52px] min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={items[activeIndex] ? `cmd-${items[activeIndex].key}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck="false"
          />
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-ink-faint" aria-hidden="true" /> : null}
          <kbd className="hidden rounded border border-line bg-surface-sunken px-1.5 py-0.5 font-mono text-[10.5px] text-ink-faint sm:block">Esc</kbd>
        </div>

        <div ref={listRef} id="command-palette-list" role="listbox" aria-label="Results" className="scrollbar-thin max-h-[min(56vh,400px)] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center">
              {loading ? (
                <p className="text-sm text-ink-muted">Searching workspace…</p>
              ) : (
                <>
                  <p className="text-sm font-medium text-ink">{q.length >= 2 ? `No results for “${q}”` : 'Nothing here yet'}</p>
                  <p className="mt-1 text-[13px] text-ink-muted">
                    {q.length >= 2 ? 'Try a project name, task title, teammate, or file name.' : 'Start typing to search across the workspace.'}
                  </p>
                </>
              )}
            </div>
          ) : (
            items.map((item, idx) => {
              const showGroup = item.group !== lastGroup
              lastGroup = item.group
              const active = idx === activeIndex
              const Icon = item.icon
              return (
                <div key={item.key}>
                  {showGroup ? <p className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint first:pt-1">{item.group}</p> : null}
                  <button
                    type="button"
                    id={`cmd-${item.key}`}
                    data-idx={idx}
                    role="option"
                    aria-selected={active}
                    onMouseMove={() => setActiveIndex(idx)}
                    onClick={() => select(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-colors',
                      active ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-surface-sunken',
                    )}
                  >
                    {item.avatar ? (
                      <Avatar name={item.avatar.name} src={item.avatar.avatarUrl} size="sm" />
                    ) : (
                      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', active ? 'bg-surface text-brand-600 shadow-xs dark:text-brand-300' : 'bg-surface-sunken text-ink-muted')}>
                        {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-[13.5px] font-medium', active ? 'text-ink' : 'text-ink')}>{item.label}</span>
                      {item.sub ? <span className="block truncate text-[12px] text-ink-faint">{item.sub}</span> : null}
                    </span>
                    {active ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-brand-500" aria-hidden="true" /> : <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-faint opacity-0" aria-hidden="true" />}
                  </button>
                </div>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-sunken/60 px-4 py-2 text-[11.5px] text-ink-faint">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1"><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px]">↑</kbd><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px]">↓</kbd> navigate</span>
            <span className="inline-flex items-center gap-1"><kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px]">↵</kbd> open</span>
          </div>
          {results && q.length >= 2 ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Workspace search
            </span>
          ) : (
            <span className="hidden sm:inline">NEXUS command palette</span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
