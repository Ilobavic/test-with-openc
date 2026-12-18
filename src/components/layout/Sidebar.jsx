import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3, Bell, CalendarDays, Check, ChevronsUpDown, CircleHelp, FolderKanban, FolderOpen,
  Keyboard, LayoutDashboard, LogOut, MessageSquare, Plus, Settings, SquareCheck, Users, X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../lib/api'
import { cn } from '../../lib/utils'
import { Avatar, Button, Dropdown, DropdownItem, DropdownLabel, DropdownSeparator, Field, Input, Modal, Textarea } from '../ui'
import { LogoMark, WorkspaceTile } from '../Logo'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/tasks', label: 'Tasks', icon: SquareCheck },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/messages', label: 'Messages', icon: MessageSquare },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/files', label: 'Files', icon: FolderOpen },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
]

const SECONDARY = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar({ mobile = false, onNavigate, onOpenOnboarding, onOpenShortcuts }) {
  const { workspaces, activeWorkspace, switchWorkspace, logout, user, refreshWorkspaces, refreshMe } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ name: '', description: '' })
  const [errors, setErrors] = useState({})
  const [creating, setCreating] = useState(false)

  const isActive = (to) => {
    if (to === '/dashboard') return location.pathname === '/dashboard' || location.pathname === '/'
    return location.pathname === to || location.pathname.startsWith(to + '/')
  }

  const handleSwitch = (id) => {
    if (id === activeWorkspace?.id) return
    switchWorkspace(id)
    const ws = workspaces.find((w) => w.id === id)
    toast.info(`Switched to ${ws?.name || 'workspace'}`)
    navigate('/dashboard')
    onNavigate?.()
  }

  const openCreate = () => {
    setForm({ name: '', description: '' })
    setErrors({})
    setCreateOpen(true)
  }

  const createWorkspace = async (e) => {
    e.preventDefault()
    const errs = {}
    if (form.name.trim().length < 2) errs.name = 'Workspace name must be at least 2 characters'
    if (Object.keys(errs).length) {
      setErrors(errs)
      return
    }
    setCreating(true)
    try {
      const data = await api.post('/workspaces', { name: form.name.trim(), description: form.description.trim() || undefined })
      const items = await refreshWorkspaces()
      const created = data.workspace
      if (items && items.some((w) => w.id === created.id)) switchWorkspace(created.id)
      else switchWorkspace(created.id)
      await refreshMe().catch(() => {})
      setCreateOpen(false)
      toast.success(`Workspace "${created.name}" created`)
      navigate('/dashboard')
      onNavigate?.()
    } catch (err) {
      toast.error(err.message || 'Could not create the workspace')
    } finally {
      setCreating(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const content = (
    <div className="flex h-full flex-col">
      {/* Brand + workspace switcher */}
      <div className="flex items-center justify-between px-3 pb-1 pt-3.5">
        <button
          type="button"
          onClick={() => {
            navigate('/dashboard')
            onNavigate?.()
          }}
          className="focus-ring flex items-center gap-2 rounded-lg px-1 py-1"
          aria-label="NEXUS — go to dashboard"
        >
          <LogoMark className="h-7 w-7" />
          <span className="text-[16px] font-bold tracking-[-0.04em] text-ink">NEXUS</span>
        </button>
        {mobile ? (
          <button
            type="button"
            onClick={onNavigate}
            className="focus-ring rounded-lg p-1.5 text-ink-muted hover:bg-surface-sunken hover:text-ink"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <div className="px-2.5 pt-2">
        <Dropdown
          className="w-full"
          width="w-72"
          align="start"
          label="Switch workspace"
          trigger={
            <button
              type="button"
              className="focus-ring flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 py-2 text-left shadow-xs transition-colors hover:bg-surface-sunken"
              aria-label={`Current workspace: ${activeWorkspace?.name || 'none'}. Switch workspace`}
            >
              <WorkspaceTile name={activeWorkspace?.name} accent={activeWorkspace?.accent} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-ink">{activeWorkspace?.name || 'No workspace'}</span>
                <span className="block truncate text-[11.5px] capitalize text-ink-faint">
                  {activeWorkspace?.role ? `${activeWorkspace.role.toLowerCase()} · ` : ''}
                  {activeWorkspace?.memberCount ?? 0} members
                </span>
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
            </button>
          }
        >
          <DropdownLabel>Your workspaces</DropdownLabel>
          <div className="scrollbar-thin max-h-64 overflow-y-auto">
            {workspaces.map((ws) => (
              <DropdownItem key={ws.id} onClick={() => handleSwitch(ws.id)} icon={ws.id === activeWorkspace?.id ? Check : undefined}>
                <span className="flex items-center gap-2">
                  <WorkspaceTile name={ws.name} accent={ws.accent} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate">{ws.name}</span>
                    <span className="block text-[11px] font-normal capitalize text-ink-faint">{ws.role.toLowerCase()}</span>
                  </span>
                </span>
              </DropdownItem>
            ))}
          </div>
          <DropdownSeparator />
          <DropdownItem icon={Plus} onClick={openCreate}>
            Create workspace
          </DropdownItem>
          <DropdownItem
            icon={Settings}
            onClick={() => {
              navigate('/settings?tab=workspace')
              onNavigate?.()
            }}
          >
            Workspace settings
          </DropdownItem>
        </Dropdown>
      </div>

      {/* Primary navigation */}
      <nav className="scrollbar-thin mt-4 flex-1 overflow-y-auto px-2.5 pb-2" aria-label="Primary">
        <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Workspace</p>
        <ul className="space-y-0.5">
          {NAV.map((item) => {
            const active = isActive(item.to)
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn('sidebar-link', active && 'sidebar-link-active')}
                >
                  <item.icon className={cn('h-[17px] w-[17px] shrink-0', active ? 'text-brand-600 dark:text-brand-400' : 'text-ink-faint')} aria-hidden="true" />
                  {item.label}
                </NavLink>
              </li>
            )
          })}
        </ul>

        <p className="px-2 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Account</p>
        <ul className="space-y-0.5">
          {SECONDARY.map((item) => {
            const active = isActive(item.to)
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn('sidebar-link', active && 'sidebar-link-active')}
                >
                  <item.icon className={cn('h-[17px] w-[17px] shrink-0', active ? 'text-brand-600 dark:text-brand-400' : 'text-ink-faint')} aria-hidden="true" />
                  {item.label}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="border-t border-line px-2.5 py-2.5">
        <div className="space-y-0.5">
          <button type="button" onClick={onOpenOnboarding} className="sidebar-link w-full">
            <CircleHelp className="h-[17px] w-[17px] shrink-0 text-ink-faint" aria-hidden="true" />
            Help & product tour
          </button>
          <button type="button" onClick={onOpenShortcuts} className="sidebar-link w-full">
            <Keyboard className="h-[17px] w-[17px] shrink-0 text-ink-faint" aria-hidden="true" />
            Keyboard shortcuts
            <kbd className="ml-auto rounded border border-line bg-surface px-1.5 py-px font-mono text-[10px] text-ink-faint">?</kbd>
          </button>
        </div>
        <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 py-2 shadow-xs">
          <Avatar name={user?.name} src={user?.avatarUrl} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-ink">{user?.name}</p>
            <p className="truncate text-[11.5px] text-ink-faint">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="focus-ring rounded-lg p-1.5 text-ink-faint transition-colors hover:bg-surface-sunken hover:text-rose-600 dark:hover:text-rose-400"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  if (!mobile) {
    return (
      <>
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] flex-col border-r border-line bg-surface lg:flex">
          {content}
        </aside>
        <WorkspaceCreateModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          form={form}
          setForm={setForm}
          errors={errors}
          onSubmit={createWorkspace}
          loading={creating}
        />
      </>
    )
  }

  return (
    <>
      <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
        <div className="absolute inset-0 animate-fade-in bg-slate-950/45 backdrop-blur-[2px] dark:bg-black/65" onClick={onNavigate} aria-hidden="true" />
        <div className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] animate-slide-in-left flex-col border-r border-line bg-surface shadow-modal">
          {content}
        </div>
      </div>
      <WorkspaceCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        form={form}
        setForm={setForm}
        errors={errors}
        onSubmit={createWorkspace}
        loading={creating}
      />
    </>
  )
}

export function WorkspaceCreateModal({ open, onClose, form, setForm, errors, onSubmit, loading }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a workspace"
      description="Workspaces keep projects, tasks and people separate from your other teams."
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" loading={loading} type="submit" form="create-workspace-form">
            Create workspace
          </Button>
        </>
      }
    >
      <form id="create-workspace-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Workspace name" htmlFor="ws-name" error={errors.name} required>
          <Input
            id="ws-name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Acme Product Team"
            maxLength={60}
            invalid={!!errors.name}
            autoComplete="off"
          />
        </Field>
        <Field label="Description" htmlFor="ws-desc" optional hint="A short summary of what this workspace is for.">
          <Textarea
            id="ws-desc"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="What does this team work on?"
            maxLength={300}
          />
        </Field>
      </form>
    </Modal>
  )
}
