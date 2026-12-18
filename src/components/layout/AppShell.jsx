import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../lib/api'
import { Button, Card, Field, Input, Modal } from '../ui'
import { LogoMark } from '../Logo'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import CommandPalette from './CommandPalette'
import OnboardingModal from './OnboardingModal'
import ShortcutsDialog from './ShortcutsDialog'

const ALT_ROUTES = ['/dashboard', '/projects', '/tasks', '/team', '/messages', '/calendar', '/files', '/analytics']

function isTypingTarget(target) {
  if (!target) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export default function AppShell() {
  const { user, booting, activeWorkspace, refreshWorkspaces, switchWorkspace } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const autoShown = useRef(false)

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  // Open the product tour automatically for brand new accounts.
  useEffect(() => {
    if (!booting && user && user.onboardingComplete === false && !autoShown.current) {
      autoShown.current = true
      setOnboardingOpen(true)
    }
  }, [booting, user])

  // Lock scroll while the mobile drawer is open.
  useEffect(() => {
    if (!mobileOpen) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [mobileOpen])

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
        return
      }
      if (isTypingTarget(e.target) || mod) return
      if (e.key === '?' && !e.altKey) {
        e.preventDefault()
        setShortcutsOpen(true)
        return
      }
      if (e.altKey && /^Digit[1-8]$/.test(e.code)) {
        const idx = Number(e.code.slice(5)) - 1
        if (ALT_ROUTES[idx] && user) {
          e.preventDefault()
          navigate(ALT_ROUTES[idx])
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate, user])

  const openOnboarding = useCallback(() => setOnboardingOpen(true), [])
  const openShortcuts = useCallback(() => setShortcutsOpen(true), [])

  return (
    <div className="min-h-screen bg-surface-sunken">
      <a
        href="#main-content"
        className="sr-only z-[200] rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <Sidebar onOpenOnboarding={openOnboarding} onOpenShortcuts={openShortcuts} />
      {mobileOpen ? (
        <Sidebar mobile onNavigate={() => setMobileOpen(false)} onOpenOnboarding={() => { setMobileOpen(false); openOnboarding() }} onOpenShortcuts={() => { setMobileOpen(false); openShortcuts() }} />
      ) : null}

      <div className="flex min-h-screen flex-col lg:pl-[252px]">
        <Topbar
          onOpenMobile={() => setMobileOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenShortcuts={openShortcuts}
          onOpenOnboarding={openOnboarding}
        />

        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 outline-none sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          {activeWorkspace ? <Outlet context={{ openOnboarding, openShortcuts }} /> : <NoWorkspace />}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <OnboardingModal open={onboardingOpen} onClose={() => setOnboardingOpen(false)} />
    </div>
  )
}

function NoWorkspace() {
  const { refreshWorkspaces, switchWorkspace } = useAuth()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const create = async (e) => {
    e?.preventDefault()
    if (name.trim().length < 2) {
      setError('Workspace name must be at least 2 characters')
      return
    }
    setSaving(true)
    try {
      const data = await api.post('/workspaces', { name: name.trim() })
      await refreshWorkspaces()
      switchWorkspace(data.workspace.id)
      setOpen(false)
      setName('')
      toast.success(`Workspace "${data.workspace.name}" created`)
    } catch (err) {
      toast.error(err.message || 'Could not create the workspace')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="w-full max-w-md p-7 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-500/15">
          <LogoMark className="h-8 w-8" />
        </div>
        <h1 className="text-lg font-semibold text-ink">You don&apos;t belong to a workspace yet</h1>
        <p className="mt-1.5 text-sm text-ink-muted">Create a workspace to start planning projects and inviting teammates.</p>
        <Button className="mt-5" icon={Plus} onClick={() => setOpen(true)}>
          Create workspace
        </Button>
      </Card>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a workspace"
        size="md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" type="submit" form="no-ws-form" loading={saving}>
              Create workspace
            </Button>
          </>
        }
      >
        <form id="no-ws-form" onSubmit={create} className="space-y-4" noValidate>
          <Field label="Workspace name" htmlFor="no-ws-name" error={error} required>
            <Input id="no-ws-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Product Team" invalid={!!error} maxLength={60} autoFocus />
          </Field>
        </form>
      </Modal>
    </div>
  )
}
