import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BarChart3, Check, FolderKanban, Keyboard, MessageSquare, Sparkles, SquareCheck, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { cn, firstName, initials } from '../../lib/utils'
import { Button, Field, Input, Modal } from '../ui'

const STEPS = [
  { key: 'welcome', title: 'Welcome' },
  { key: 'workspace', title: 'Workspace' },
  { key: 'tour', title: 'Tour' },
  { key: 'done', title: 'Ready' },
]

const TOUR = [
  {
    icon: FolderKanban,
    title: 'Projects & tasks',
    body: 'Organise work into projects, then move tasks across Kanban, table, and calendar views. Every view stays in sync.',
    tone: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
  {
    icon: MessageSquare,
    title: 'Team & collaboration',
    body: 'Chat in real time, share files by project, and keep everyone aligned with comments, notifications and activity.',
    tone: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
  },
  {
    icon: BarChart3,
    title: 'Analytics & reports',
    body: 'See completion rates, workload, overdue work and weekly momentum — then export any report as CSV.',
    tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
]

export default function OnboardingModal({ open, onClose }) {
  const { user, activeWorkspace, role, completeOnboarding } = useAuth()
  const { toast } = useToast()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({ name: '', title: '', workspaceName: '' })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setStep(0)
      setErrors({})
      setForm({
        name: user?.name || '',
        title: user?.title || '',
        workspaceName: activeWorkspace?.name || '',
      })
    }
  }, [open, user?.name, user?.title, activeWorkspace?.name])

  const canRenameWorkspace = ['OWNER', 'ADMIN'].includes(role?.toUpperCase() || activeWorkspace?.role?.toUpperCase())

  const validateStep = () => {
    const errs = {}
    if (step === 0) {
      if (form.name.trim().length < 2) errs.name = 'Name must be at least 2 characters'
      if (form.title.trim().length > 80) errs.title = 'Keep your role under 80 characters'
    }
    if (step === 1 && canRenameWorkspace) {
      if (form.workspaceName.trim().length < 2) errs.workspaceName = 'Workspace name must be at least 2 characters'
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const finish = async () => {
    setSaving(true)
    try {
      await completeOnboarding({
        name: form.name.trim(),
        title: form.title.trim() || null,
        workspaceName: canRenameWorkspace ? form.workspaceName.trim() : undefined,
        workspaceId: canRenameWorkspace ? activeWorkspace?.id : undefined,
      })
      toast.success('You are all set. Welcome to NEXUS!')
      onClose?.()
    } catch (err) {
      toast.error(err.message || 'Could not save your profile')
    } finally {
      setSaving(false)
    }
  }

  const skip = async () => {
    // Don't nag on every visit: mark onboarding as handled.
    try {
      if (!saving) {
        setSaving(true)
        await completeOnboarding({
          name: form.name.trim() || undefined,
          title: form.title.trim() || null,
          workspaceName: canRenameWorkspace && form.workspaceName.trim().length >= 2 ? form.workspaceName.trim() : undefined,
          workspaceId: canRenameWorkspace ? activeWorkspace?.id : undefined,
        })
      }
    } catch {
      /* ignore */
    } finally {
      setSaving(false)
      onClose?.()
    }
  }

  const next = () => {
    if (!validateStep()) return
    if (step === STEPS.length - 2) finish()
    else setStep((s) => Math.min(STEPS.length - 1, s + 1))
  }

  const current = STEPS[step]

  return (
    <Modal
      open={open}
      onClose={skip}
      size="lg"
      title={step === 0 ? undefined : current.title}
      hideClose={step === STEPS.length - 1}
      className="sm:max-w-xl"
      footer={
        step === STEPS.length - 1 ? (
          <Button size="sm" onClick={skip}>
            Go to workspace
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : (
          <div className="flex w-full items-center justify-between gap-3">
            <button type="button" onClick={skip} className="focus-ring rounded-lg px-1 py-1 text-[13px] font-medium text-ink-faint hover:text-ink">
              Skip tour
            </button>
            <div className="flex items-center gap-2">
              {step > 0 ? (
                <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={saving}>
                  Back
                </Button>
              ) : null}
              <Button size="sm" onClick={next} loading={saving}>
                {step === STEPS.length - 2 ? 'Finish setup' : 'Continue'}
                {!saving ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
              </Button>
            </div>
          </div>
        )
      }
    >
      {/* Progress */}
      <div className="mb-5 flex items-center gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((s, i) => (
          <span key={s.key} className={cn('h-1 flex-1 rounded-full transition-colors', i <= step ? 'bg-brand-500' : 'bg-ink/[0.08] dark:bg-white/10')} />
        ))}
      </div>

      {step === 0 ? (
        <div className="animate-fade-up">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-[17px] font-semibold text-white shadow-sm">
              {initials(form.name || user?.name || 'You')}
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Step 1 of {STEPS.length}</p>
              <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Welcome, {firstName(form.name || user?.name) || 'there'} 👋</h2>
            </div>
          </div>
          <p className="mb-5 text-sm leading-relaxed text-ink-muted">
            Let&apos;s personalise your workspace in under a minute. You can change any of this later in Settings.
          </p>
          <div className="space-y-4">
            <Field label="Your full name" htmlFor="ob-name" error={errors.name} required>
              <Input id="ob-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Alex Morgan" invalid={!!errors.name} autoComplete="name" />
            </Field>
            <Field label="What is your role?" htmlFor="ob-title" error={errors.title} optional hint="Shown to teammates on your profile and in conversations.">
              <Input id="ob-title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Product Manager, Designer, Engineer" invalid={!!errors.title} />
            </Field>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="animate-fade-up">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Step 2 of {STEPS.length}</p>
          <h2 className="mb-2 text-[20px] font-semibold tracking-[-0.02em] text-ink">Your workspace</h2>
          <p className="mb-5 text-sm leading-relaxed text-ink-muted">
            A workspace is where your projects, tasks, files and conversations live. Everything is isolated from other workspaces.
          </p>
          {canRenameWorkspace ? (
            <Field label="Workspace name" htmlFor="ob-ws" error={errors.workspaceName} required hint="You can rename it or create more workspaces at any time from the sidebar.">
              <Input id="ob-ws" value={form.workspaceName} onChange={(e) => setForm((f) => ({ ...f, workspaceName: e.target.value }))} placeholder="e.g. Acme Product Team" invalid={!!errors.workspaceName} maxLength={60} />
            </Field>
          ) : (
            <div className="rounded-xl border border-line bg-surface-sunken p-4 text-sm text-ink-muted">
              You&apos;ve joined <span className="font-semibold text-ink">{activeWorkspace?.name}</span> as {role?.toLowerCase() || activeWorkspace?.role?.toLowerCase()}. A workspace owner or admin can rename it.
            </div>
          )}
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {[
              { label: 'Projects', value: activeWorkspace?.projectCount ?? '—', icon: FolderKanban },
              { label: 'Members', value: activeWorkspace?.memberCount ?? '—', icon: Users },
              { label: 'Your role', value: (role || activeWorkspace?.role || '').toLowerCase() || '—', icon: Sparkles },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-line bg-surface p-3">
                <s.icon className="mb-1.5 h-4 w-4 text-ink-faint" aria-hidden="true" />
                <p className="truncate text-[15px] font-semibold capitalize text-ink">{s.value}</p>
                <p className="text-[11.5px] text-ink-faint">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="animate-fade-up">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Step 3 of {STEPS.length}</p>
          <h2 className="mb-2 text-[20px] font-semibold tracking-[-0.02em] text-ink">Everything your team needs, in one place</h2>
          <p className="mb-4 text-sm text-ink-muted">Three things worth knowing before you dive in:</p>
          <div className="space-y-2.5">
            {TOUR.map((t) => (
              <div key={t.title} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5">
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', t.tone)}>
                  <t.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13.5px] font-semibold text-ink">{t.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{t.body}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-surface-sunken px-3.5 py-2.5 text-[12.5px] text-ink-muted">
            <Keyboard className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
            Press <kbd className="rounded border border-line bg-surface px-1.5 py-px font-mono text-[11px]">Ctrl/⌘ K</kbd> anywhere to search or run commands.
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="animate-fade-up text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Check className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">You&apos;re ready to go</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">{form.workspaceName || activeWorkspace?.name}</span> is set up. Here are a few good first steps:
          </p>
          <div className="mx-auto mt-5 grid max-w-md gap-2 text-left">
            {[
              { icon: FolderKanban, text: 'Create your first project and invite the team' },
              { icon: SquareCheck, text: 'Add tasks and drag them across the Kanban board' },
              { icon: MessageSquare, text: 'Start a conversation from the Messages page' },
              { icon: BarChart3, text: 'Check Analytics as work starts to flow in' },
            ].map((tip) => (
              <div key={tip.text} className="flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 text-[13px] text-ink-muted">
                <tip.icon className="h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                {tip.text}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
