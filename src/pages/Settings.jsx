import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Building2, Check, KeyRound, LogOut, Moon, Palette, Shield, Sun, Trash2, UserCircle2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import { cn } from '../lib/utils'
import { ROLE, ROLE_RANK } from '../lib/constants'
import { Avatar, Badge, Button, Card, CardContent, CardHeader, CardTitle, CardDescription, ConfirmDialog, Field, Input, Modal, PageHeader, Select, Tabs, Textarea, Toggle } from '../components/ui'

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  title: z.string().trim().max(80).optional().or(z.literal('')),
  bio: z.string().trim().max(400).optional().or(z.literal('')),
  avatarUrl: z.string().trim().url('Enter a valid URL (https://...)').optional().or(z.literal('')),
})

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(72).regex(/[A-Za-z]/, 'Include a letter').regex(/[0-9]/, 'Include a number'),
  confirm: z.string().min(1, 'Confirm your new password'),
}).refine((d) => d.newPassword === d.confirm, { path: ['confirm'], message: 'Passwords do not match' })

const workspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(60),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  accent: z.enum(['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose']),
})

function TabPanel({ active, children }) { return active ? <div>{children}</div> : null }

export default function Settings() {
  const { user, activeWorkspace, activeWorkspaceId, role, refreshMe, refreshWorkspaces, switchWorkspace, workspaces, logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const tab = params.get('tab') || 'profile'
  const setTab = (t) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', t); return n }, { replace: true })
  const rank = ROLE_RANK[role] || 0
  const isAdmin = rank >= 3
  const isOwner = role === 'OWNER'

  // ---- profile
  const profileForm = useForm({ resolver: zodResolver(profileSchema), defaultValues: { name: user?.name || '', title: user?.title || '', bio: user?.bio || '', avatarUrl: user?.avatarUrl || '' } })
  useEffect(() => { profileForm.reset({ name: user?.name || '', title: user?.title || '', bio: user?.bio || '', avatarUrl: user?.avatarUrl || '' }) }, [user, profileForm])

  const saveProfile = profileForm.handleSubmit(async (values) => {
    try {
      const res = await api.patch('/auth/profile', { name: values.name.trim(), title: values.title?.trim() || null, bio: values.bio?.trim() || null, avatarUrl: values.avatarUrl?.trim() || null })
      await refreshMe()
      toast.success('Profile updated')
      profileForm.reset({ name: res.user?.name || values.name, title: res.user?.title || '', bio: res.user?.bio || '', avatarUrl: res.user?.avatarUrl || '' })
    } catch (err) { toast.error(err.message || 'Could not save profile') }
  })

  // ---- password
  const pwForm = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } })
  const savePassword = pwForm.handleSubmit(async (values) => {
    try {
      await api.patch('/auth/password', { currentPassword: values.currentPassword, newPassword: values.newPassword })
      pwForm.reset({ currentPassword: '', newPassword: '', confirm: '' })
      toast.success('Password changed')
    } catch (err) { toast.error(err.message || 'Could not change password') }
  })

  // ---- preferences / notifications / theme
  const [prefs, setPrefs] = useState({ theme: user?.theme || 'system', emailNotifications: user?.emailNotifications ?? true, pushNotifications: user?.pushNotifications ?? true, weeklyDigest: user?.weeklyDigest ?? false })
  useEffect(() => { if (user) setPrefs({ theme: user.theme || 'system', emailNotifications: user.emailNotifications ?? true, pushNotifications: user.pushNotifications ?? true, weeklyDigest: user.weeklyDigest ?? false }) }, [user])
  const [prefBusy, setPrefBusy] = useState(false)
  const savePrefs = async (patch) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    setPrefBusy(true)
    try {
      await api.patch('/auth/preferences', patch)
      await refreshMe()
      if (patch.theme) setTheme(patch.theme)
      toast.success('Preferences saved')
    } catch (err) {
      setPrefs(prefs)
      toast.error(err.message || 'Could not save preferences')
    } finally { setPrefBusy(false) }
  }

  // ---- workspace
  const wsForm = useForm({ resolver: zodResolver(workspaceSchema), defaultValues: { name: activeWorkspace?.name || '', description: activeWorkspace?.description || '', accent: activeWorkspace?.accent || 'indigo' } })
  useEffect(() => { wsForm.reset({ name: activeWorkspace?.name || '', description: activeWorkspace?.description || '', accent: activeWorkspace?.accent || 'indigo' }) }, [activeWorkspace, wsForm])
  const saveWorkspace = wsForm.handleSubmit(async (values) => {
    try {
      await api.patch(`/workspaces/${activeWorkspaceId}`, { name: values.name.trim(), description: values.description?.trim() || null, accent: values.accent })
      await refreshWorkspaces()
      toast.success('Workspace updated')
    } catch (err) { toast.error(err.message || 'Could not update workspace') }
  })

  // ---- danger actions
  const [deleteWsOpen, setDeleteWsOpen] = useState(false)
  const [deleteWsBusy, setDeleteWsBusy] = useState(false)
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false)
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false)
  const [deleteAccountPw, setDeleteAccountPw] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  const confirmDeleteWorkspace = async () => {
    setDeleteWsBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}`)
      toast.success('Workspace deleted')
      setDeleteWsOpen(false)
      await refreshWorkspaces()
      // refreshWorkspaces updates list; pick another workspace if available
      const next = (workspaces || []).find((w) => w.id !== activeWorkspaceId)
      if (next) switchWorkspace(next.id)
      navigate('/dashboard', { replace: true })
    } catch (err) { toast.error(err.message || 'Could not delete workspace') }
    finally { setDeleteWsBusy(false) }
  }

  const confirmDeleteAccount = async () => {
    if (!deleteAccountPw) { toast.error('Enter your password to confirm'); return }
    setDeleteAccountBusy(true)
    try {
      await api.delete('/auth/account', { password: deleteAccountPw })
      toast.success('Your account has been deleted')
      await logout()
      navigate('/login', { replace: true })
    } catch (err) { toast.error(err.message || 'Could not delete account') }
    finally { setDeleteAccountBusy(false) }
  }

  const doSignOut = async () => { setSigningOut(true); try { await logout(); navigate('/login', { replace: true }) } finally { setSigningOut(false) } }

  const tabs = [
    { id: 'profile', label: 'Profile' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'workspace', label: 'Workspace' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" description="Manage your profile, preferences, and workspace." />

      <Tabs tabs={tabs} value={tabs.some((t) => t.id === tab) ? tab : 'profile'} onChange={setTab} ariaLabel="Settings sections" />

      <TabPanel active={tab === 'profile'}>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Profile</CardTitle>
              <CardDescription>Your name and details as others see them.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveProfile} className="space-y-4" noValidate>
                <div className="flex items-center gap-3">
                  <Avatar name={profileForm.watch('name') || user?.name} src={profileForm.watch('avatarUrl') || user?.avatarUrl} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-ink">{user?.name}</p>
                    <p className="truncate text-[12.5px] text-ink-muted">{user?.email}</p>
                  </div>
                </div>
                <Field label="Full name" htmlFor="set-name" error={profileForm.formState.errors.name?.message} required>
                  <Input id="set-name" invalid={!!profileForm.formState.errors.name} {...profileForm.register('name')} />
                </Field>
                <Field label="Title" htmlFor="set-title" error={profileForm.formState.errors.title?.message} optional>
                  <Input id="set-title" placeholder="e.g. Product designer" {...profileForm.register('title')} />
                </Field>
                <Field label="Bio" htmlFor="set-bio" error={profileForm.formState.errors.bio?.message} optional>
                  <Textarea id="set-bio" rows={3} placeholder="A short note about what you do…" {...profileForm.register('bio')} />
                </Field>
                <Field label="Avatar URL" htmlFor="set-avatar" error={profileForm.formState.errors.avatarUrl?.message} optional hint="Use an https image URL. Leave blank for initials.">
                  <Input id="set-avatar" placeholder="https://…" invalid={!!profileForm.formState.errors.avatarUrl} {...profileForm.register('avatarUrl')} />
                </Field>
                <div className="flex justify-end">
                  <Button type="submit" loading={profileForm.formState.isSubmitting}>Save profile</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle>Password</CardTitle>
                <CardDescription>Use a strong password you don’t use elsewhere.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={savePassword} className="space-y-4" noValidate>
                  <Field label="Current password" htmlFor="pw-current" error={pwForm.formState.errors.currentPassword?.message} required>
                    <Input id="pw-current" type="password" autoComplete="current-password" invalid={!!pwForm.formState.errors.currentPassword} {...pwForm.register('currentPassword')} />
                  </Field>
                  <Field label="New password" htmlFor="pw-new" error={pwForm.formState.errors.newPassword?.message} required hint="At least 8 characters, with a letter and a number.">
                    <Input id="pw-new" type="password" autoComplete="new-password" invalid={!!pwForm.formState.errors.newPassword} {...pwForm.register('newPassword')} />
                  </Field>
                  <Field label="Confirm new password" htmlFor="pw-confirm" error={pwForm.formState.errors.confirm?.message} required>
                    <Input id="pw-confirm" type="password" autoComplete="new-password" invalid={!!pwForm.formState.errors.confirm} {...pwForm.register('confirm')} />
                  </Field>
                  <div className="flex justify-end">
                    <Button type="submit" variant="secondary" loading={pwForm.formState.isSubmitting}>Change password</Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Account</CardTitle>
                <CardDescription>Session and account actions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-sunken/50 px-3.5 py-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-ink">Sign out</p>
                    <p className="text-[12.5px] text-ink-muted">Sign out of NEXUS on this device.</p>
                  </div>
                  <Button variant="secondary" size="sm" icon={LogOut} loading={signingOut} onClick={doSignOut}>Sign out</Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-3 dark:border-rose-500/30 dark:bg-rose-500/[0.07]">
                  <div>
                    <p className="text-[13.5px] font-medium text-ink">Delete account</p>
                    <p className="text-[12.5px] text-ink-muted">Permanently delete your account and personal access.</p>
                  </div>
                  <Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => { setDeleteAccountPw(''); setDeleteAccountOpen(true) }}>Delete account</Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </TabPanel>

      <TabPanel active={tab === 'appearance'}>
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose how NEXUS looks for you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-[13px] font-medium text-ink">Theme</p>
              <p className="mt-0.5 text-[12.5px] text-ink-muted">Pick light, dark, or follow your system setting.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {[
                  { value: 'light', label: 'Light', icon: Sun, desc: 'Bright, clean surfaces.' },
                  { value: 'dark', label: 'Dark', icon: Moon, desc: 'Easy on the eyes at night.' },
                  { value: 'system', label: 'System', icon: Palette, desc: 'Match your device.' },
                ].map((opt) => {
                  const Icon = opt.icon
                  const active = (prefs.theme || theme) === opt.value
                  return (
                    <button key={opt.value} type="button" onClick={() => savePrefs({ theme: opt.value })} className={cn('focus-ring flex flex-col items-start rounded-xl border p-4 text-left transition-colors', active ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500/30 dark:bg-brand-500/10' : 'border-line bg-surface hover:bg-surface-sunken/60')}>
                      <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', active ? 'bg-brand-600 text-white' : 'bg-ink/[0.06] text-ink-muted dark:bg-white/[0.08]')}><Icon className="h-4 w-4" /></span>
                      <span className="mt-3 flex items-center gap-2 text-[13.5px] font-semibold text-ink">{opt.label}{active ? <Check className="h-4 w-4 text-brand-600 dark:text-brand-400" /> : null}</span>
                      <span className="mt-1 text-[12px] text-ink-muted">{opt.desc}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      </TabPanel>

      <TabPanel active={tab === 'notifications'}>
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Notification preferences</CardTitle>
            <CardDescription>Control how NEXUS keeps you informed.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-line">
            {[
              { key: 'emailNotifications', label: 'Email notifications', desc: 'Receive important updates by email (when email delivery is configured).' },
              { key: 'pushNotifications', label: 'In-app notifications', desc: 'Show real-time notifications inside NEXUS.' },
              { key: 'weeklyDigest', label: 'Weekly digest', desc: 'A weekly summary of your workspace activity.' },
            ].map((row) => (
              <div key={row.key} className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div>
                  <p className="text-[13.5px] font-medium text-ink">{row.label}</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-muted">{row.desc}</p>
                </div>
                <Toggle checked={!!prefs[row.key]} disabled={prefBusy} onChange={(v) => savePrefs({ [row.key]: v })} label={row.label} />
              </div>
            ))}
          </CardContent>
        </Card>
      </TabPanel>

      <TabPanel active={tab === 'workspace'}>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Workspace</CardTitle>
              <CardDescription>Details shared across everyone in {activeWorkspace?.name || 'this workspace'}.</CardDescription>
            </CardHeader>
            <CardContent>
              {!isAdmin ? (
                <div className="rounded-xl border border-line bg-surface-sunken/50 p-4 text-[13px] text-ink-muted">
                  <p className="font-medium text-ink">You can view workspace details</p>
                  <p className="mt-1">Only admins and the owner can change workspace settings.</p>
                  <dl className="mt-4 space-y-2">
                    <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Name</dt><dd className="mt-0.5 text-ink">{activeWorkspace?.name}</dd></div>
                    <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Description</dt><dd className="mt-0.5 text-ink">{activeWorkspace?.description || 'No description'}</dd></div>
                    <div><dt className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-faint">Your role</dt><dd className="mt-1"><Badge tone={ROLE[role]?.tone || 'neutral'}>{ROLE[role]?.label || role}</Badge></dd></div>
                  </dl>
                </div>
              ) : (
                <form onSubmit={saveWorkspace} className="space-y-4" noValidate>
                  <Field label="Workspace name" htmlFor="ws-name" error={wsForm.formState.errors.name?.message} required>
                    <Input id="ws-name" invalid={!!wsForm.formState.errors.name} {...wsForm.register('name')} />
                  </Field>
                  <Field label="Description" htmlFor="ws-desc" error={wsForm.formState.errors.description?.message} optional>
                    <Textarea id="ws-desc" rows={3} placeholder="What is this workspace for?" {...wsForm.register('description')} />
                  </Field>
                  <Field label="Accent color" htmlFor="ws-accent">
                    <Select id="ws-accent" {...wsForm.register('accent')}>
                      <option value="indigo">Indigo</option>
                      <option value="blue">Blue</option>
                      <option value="violet">Violet</option>
                      <option value="emerald">Emerald</option>
                      <option value="amber">Amber</option>
                      <option value="rose">Rose</option>
                    </Select>
                  </Field>
                  <div className="flex justify-end">
                    <Button type="submit" loading={wsForm.formState.isSubmitting}>Save workspace</Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Workspace access</CardTitle>
              <CardDescription>Your role and sensitive workspace actions.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-line bg-surface-sunken/50 px-3.5 py-3">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Your role</p>
                <div className="mt-2 flex items-center gap-2">
                  <Badge tone={ROLE[role]?.tone || 'neutral'}>{ROLE[role]?.label || role || 'Member'}</Badge>
                  <span className="text-[12.5px] text-ink-muted">{ROLE[role]?.description || ''}</span>
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface-sunken/50 px-3.5 py-3">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Workspace</p>
                <p className="mt-1 text-[13.5px] font-medium text-ink">{activeWorkspace?.name}</p>
                <p className="mt-0.5 text-[12.5px] text-ink-muted">{activeWorkspace?.description || 'No description set.'}</p>
              </div>
              {isOwner ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-3 dark:border-rose-500/30 dark:bg-rose-500/[0.07]">
                  <p className="text-[13.5px] font-medium text-ink">Delete this workspace</p>
                  <p className="mt-1 text-[12.5px] text-ink-muted">Permanently delete <span className="font-medium">{activeWorkspace?.name}</span>, including its projects, tasks, messages, files and events. You must keep at least one workspace.</p>
                  <div className="mt-3">
                    <Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setDeleteWsOpen(true)}>Delete workspace</Button>
                  </div>
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-[12.5px] text-ink-faint"><Shield className="h-3.5 w-3.5" /> Only the workspace owner can delete the workspace.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </TabPanel>

      <ConfirmDialog open={deleteWsOpen} onClose={() => !deleteWsBusy && setDeleteWsOpen(false)} onConfirm={confirmDeleteWorkspace} loading={deleteWsBusy} title={`Delete “${activeWorkspace?.name || 'this workspace'}”?`} description="This permanently deletes the workspace and all of its data for everyone. This cannot be undone." confirmLabel="Delete workspace" />

      <Modal open={deleteAccountOpen} onClose={() => !deleteAccountBusy && setDeleteAccountOpen(false)} title="Delete your account" description="This permanently removes your account and access. Workspaces you solely own must be transferred or deleted first." size="sm"
        footer={<><Button variant="secondary" size="sm" onClick={() => setDeleteAccountOpen(false)} disabled={deleteAccountBusy}>Cancel</Button><Button variant="danger" size="sm" loading={deleteAccountBusy} disabled={!deleteAccountPw} onClick={confirmDeleteAccount}>Delete account</Button></>}>
        <Field label="Confirm with your password" htmlFor="del-acct-pw" required>
          <Input id="del-acct-pw" type="password" autoComplete="current-password" value={deleteAccountPw} onChange={(e) => setDeleteAccountPw(e.target.value)} placeholder="Your password" />
        </Field>
      </Modal>
    </div>
  )
}
