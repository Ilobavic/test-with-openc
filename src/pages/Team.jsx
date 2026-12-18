import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Activity, CheckCircle2, Clock, Copy, Link2, LogOut, Mail, MoreHorizontal, Plus, SearchX, Shield, Trash2, UserCheck,
  UserMinus, UserPlus, Users,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import { cn, fmtDate, pluralize, timeAgo } from '../lib/utils'
import { ROLE, ROLES, ROLE_RANK } from '../lib/constants'
import { describeActivity } from '../lib/activity'
import {
  Avatar, Badge, Button, Card, ConfirmDialog, Dropdown, DropdownItem, DropdownSeparator, EmptyState, ErrorState, Field,
  Input, Modal, PageHeader, ProgressBar, SearchInput, Select, Skeleton,
} from '../components/ui'
import { StatCard } from '../components/shared'

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  name: z.string().trim().max(60, 'Name must be under 60 characters').optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'MEMBER']),
})

export default function Team() {
  const { activeWorkspaceId, activeWorkspace, user, role: myRole, refreshMe } = useAuth()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()

  const memberParam = params.get('member')
  const [items, setItems] = useState([])
  const [canManage, setCanManage] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')

  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteResult, setInviteResult] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)

  const [activity, setActivity] = useState(null)
  const [activityLoading, setActivityLoading] = useState(false)
  const [activityError, setActivityError] = useState('')

  const rank = ROLE_RANK[myRole] || 0
  const isOwner = myRole === 'OWNER'

  const load = useCallback(async () => {
    if (!activeWorkspaceId) return
    setLoading(true)
    setError('')
    try {
      const res = await api.get(`/workspaces/${activeWorkspaceId}/team`)
      setItems(res.items || [])
      setCanManage(!!res.canManage)
    } catch (err) {
      setError(err.message || 'Could not load the team')
    } finally {
      setLoading(false)
    }
  }, [activeWorkspaceId])

  useEffect(() => {
    load()
  }, [load])

  // Deep link: /team?member=<userId>
  const loadActivity = useCallback(
    async (userId) => {
      if (!activeWorkspaceId || !userId) return
      setActivityLoading(true)
      setActivityError('')
      try {
        const res = await api.get(`/workspaces/${activeWorkspaceId}/team/${userId}/activity`)
        setActivity(res)
      } catch (err) {
        setActivityError(err.message || 'Could not load member activity')
        setActivity(null)
      } finally {
        setActivityLoading(false)
      }
    },
    [activeWorkspaceId],
  )

  useEffect(() => {
    if (memberParam) loadActivity(memberParam)
    else {
      setActivity(null)
      setActivityError('')
    }
  }, [memberParam, loadActivity])

  const closeActivity = () => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('member')
        return next
      },
      { replace: true },
    )
  }

  // Topbar "Invite" action: navigate('/team', { state: { invite: true } })
  useEffect(() => {
    if (location.state?.invite) {
      openInvite()
      navigate(location.pathname + location.search, { replace: true, state: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.invite])

  const openInvite = () => {
    setInviteResult(null)
    setInviteOpen(true)
  }

  const closeInvite = () => {
    setInviteOpen(false)
    setInviteResult(null)
  }

  const sorted = useMemo(() => {
    const order = { OWNER: 0, ADMIN: 1, MANAGER: 2, MEMBER: 3 }
    return [...items].sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.name.localeCompare(b.name))
  }, [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return sorted.filter((m) => {
      if (roleFilter && m.role !== roleFilter) return false
      if (!q) return true
      return `${m.name} ${m.email} ${m.title || ''}`.toLowerCase().includes(q)
    })
  }, [sorted, search, roleFilter])

  const stats = useMemo(() => {
    const open = items.reduce((sum, m) => sum + (m.taskStats?.open || 0), 0)
    const done = items.reduce((sum, m) => sum + (m.taskStats?.done || 0), 0)
    return {
      total: items.length,
      leads: items.filter((m) => m.role === 'OWNER' || m.role === 'ADMIN').length,
      open,
      done,
    }
  }, [items])

  const changeRole = async (member, nextRole) => {
    if (nextRole === member.role) return
    setUpdatingId(member.id)
    try {
      const res = await api.patch(`/workspaces/${activeWorkspaceId}/team/${member.id}`, { role: nextRole })
      setItems((prev) => prev.map((m) => (m.id === member.id ? { ...m, ...res.member } : m)))
      toast.success(`${member.name} is now ${ROLE[nextRole]?.label.toLowerCase() || nextRole}`)
    } catch (err) {
      toast.error(err.message || 'Could not change the role')
      load()
    } finally {
      setUpdatingId(null)
    }
  }

  const confirmRemove = async () => {
    if (!removing) return
    const isSelf = removing.id === user?.id
    setRemoveBusy(true)
    try {
      await api.delete(`/workspaces/${activeWorkspaceId}/team/${removing.id}`)
      setRemoving(null)
      if (isSelf) {
        toast.success('You left the workspace')
        await refreshMe()
        navigate('/dashboard', { replace: true })
      } else {
        toast.success(`${removing.name} was removed from the workspace`)
        load()
      }
    } catch (err) {
      toast.error(err.message || 'Could not remove the member')
    } finally {
      setRemoveBusy(false)
    }
  }

  const hasFilters = !!search.trim() || !!roleFilter

  const activityMember = activity?.member

  return (
    <div className="space-y-5">
      <PageHeader
        title="Team"
        description={`People collaborating in ${activeWorkspace?.name || 'this workspace'}.`}
        actions={
          canManage ? (
            <Button icon={UserPlus} onClick={openInvite}>Invite member</Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Team members" value={stats.total} icon={Users} tone="brand" loading={loading && !items.length} hint="Active workspace members" />
        <StatCard label="Admins & owners" value={stats.leads} icon={Shield} tone="violet" loading={loading && !items.length} hint="Can manage members and settings" />
        <StatCard label="Open tasks" value={stats.open} icon={Clock} tone="amber" loading={loading && !items.length} hint="Assigned and not yet done" />
        <StatCard label="Completed tasks" value={stats.done} icon={CheckCircle2} tone="emerald" loading={loading && !items.length} hint="All-time completed by the team" />
      </div>

      <Card className="p-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email or title…"
            className="w-full sm:max-w-xs"
            aria-label="Search team members"
          />
          <Select aria-label="Filter by role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="w-full sm:w-[170px]">
            <option value="">All roles</option>
            {['OWNER', 'ADMIN', 'MANAGER', 'MEMBER'].map((r) => (
              <option key={r} value={r}>{ROLE[r].label}</option>
            ))}
          </Select>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setRoleFilter('')
              }}
              className="focus-ring rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink"
            >
              Clear filters
            </button>
          ) : null}
          <span className="text-[12.5px] text-ink-faint sm:ml-auto">
            {filtered.length} of {items.length} {items.length === 1 ? 'member' : 'members'}
          </span>
        </div>
      </Card>

      {error ? (
        <ErrorState title="We couldn't load the team" description={error} onRetry={load} />
      ) : loading && !items.length ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} className="flex items-center gap-4 p-4">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-56" />
              </div>
              <Skeleton className="h-8 w-24 rounded-lg" />
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          {hasFilters ? (
            <EmptyState
              icon={SearchX}
              title="No members match your filters"
              description="Try a different name or role, or clear the filters to see everyone."
              action={<Button variant="secondary" onClick={() => { setSearch(''); setRoleFilter('') }}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              icon={Users}
              title="It's quiet in here"
              description="Invite teammates to collaborate on projects, tasks and messages."
              action={canManage ? <Button icon={UserPlus} onClick={openInvite}>Invite member</Button> : null}
            />
          )}
        </Card>
      ) : (
        <div className={cn('space-y-2.5', loading && 'opacity-70 transition-opacity')}>
          {filtered.map((m) => {
            const roleMeta = ROLE[m.role] || ROLE.MEMBER
            const isSelf = m.id === user?.id
            const canEditRole = canManage && m.role !== 'OWNER' && !isSelf
            const canRemove = (canManage && m.role !== 'OWNER' && !isSelf) || (isSelf && m.role !== 'OWNER')
            const stats = m.taskStats || { total: 0, done: 0, open: 0 }
            const progress = stats.total ? Math.round((stats.done / stats.total) * 100) : 0
            const roleOptions = ['MEMBER', 'MANAGER', ...(isOwner || m.role === 'ADMIN' ? ['ADMIN'] : [])]
            return (
              <Card key={m.id} className={cn('p-4 transition-colors', isSelf && 'border-brand-200 dark:border-brand-500/30')}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div className="relative">
                      <Avatar name={m.name} src={m.avatarUrl} size="lg" />
                      {m.lastSeenAt ? (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface bg-emerald-500"
                          title={`Last seen ${timeAgo(m.lastSeenAt)}`}
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="truncate text-[14.5px] font-semibold text-ink">{m.name}</h3>
                        {isSelf ? <Badge tone="brand">You</Badge> : null}
                        <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[13px] text-ink-muted">{m.title || 'Team member'}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-ink-faint">
                        <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" aria-hidden="true" /> <span className="truncate">{m.email}</span></span>
                        <span>Joined {fmtDate(m.joinedAt || m.createdAt)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="grid w-full shrink-0 grid-cols-2 gap-4 border-t border-line pt-3.5 sm:w-auto sm:grid-cols-[110px_110px] lg:border-0 lg:pt-0">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Assigned</p>
                      <p className="mt-1 text-[13px] font-medium text-ink tabular-nums">
                        {stats.total} total <span className="font-normal text-ink-faint">· {stats.open} open</span>
                      </p>
                      <div className="mt-1.5 max-w-[130px]">
                        <ProgressBar value={progress} tone={progress === 100 ? 'emerald' : 'brand'} size="sm" label={`${m.name} task completion`} />
                      </div>
                      <p className="mt-1 text-[11.5px] text-ink-faint">{stats.done} done</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Role</p>
                      {canEditRole ? (
                        <Select
                          aria-label={`Change role for ${m.name}`}
                          value={m.role}
                          disabled={updatingId === m.id}
                          onChange={(e) => changeRole(m, e.target.value)}
                          className="mt-1 w-[124px] [&_select]:h-8 [&_select]:text-[12.5px]"
                        >
                          {roleOptions.map((r) => (
                            <option key={r} value={r}>{ROLE[r].label}</option>
                          ))}
                        </Select>
                      ) : (
                        <p className="mt-1 text-[13px] text-ink-muted">{roleMeta.label}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 lg:ml-1">
                    <Button variant="secondary" size="sm" icon={Activity} onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); n.set('member', m.id); return n }, { replace: true })}>
                      Activity
                    </Button>
                    <Dropdown
                      label={`Actions for ${m.name}`}
                      width="w-48"
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${m.name}`}>
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      }
                    >
                      <DropdownItem icon={Activity} onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); n.set('member', m.id); return n }, { replace: true })}>
                        View activity
                      </DropdownItem>
                      <DropdownItem
                        icon={Copy}
                        onClick={() => {
                          navigator.clipboard?.writeText(m.email).then(() => toast.success('Email copied')).catch(() => toast.error('Could not copy email'))
                        }}
                      >
                        Copy email
                      </DropdownItem>
                      {canRemove ? (
                        <>
                          <DropdownSeparator />
                          {isSelf ? (
                            <DropdownItem icon={LogOut} danger onClick={() => setRemoving(m)}>Leave workspace</DropdownItem>
                          ) : (
                            <DropdownItem icon={UserMinus} danger onClick={() => setRemoving(m)}>Remove from workspace</DropdownItem>
                          )}
                        </>
                      ) : null}
                    </Dropdown>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {!canManage && !loading ? (
        <p className="flex items-center gap-1.5 text-[12.5px] text-ink-faint">
          <Shield className="h-3.5 w-3.5" aria-hidden="true" /> Only admins and the workspace owner can invite or remove members and change roles.
        </p>
      ) : null}

      {/* Invite modal */}
      <InviteModal
        open={inviteOpen}
        onClose={closeInvite}
        workspaceId={activeWorkspaceId}
        workspaceName={activeWorkspace?.name}
        isOwner={isOwner}
        result={inviteResult}
        setResult={setInviteResult}
        onInvited={load}
      />

      {/* Activity modal */}
      <Modal
        open={!!memberParam}
        onClose={closeActivity}
        title={activityMember ? `${activityMember.name} · Activity` : activityLoading ? 'Loading activity…' : 'Member activity'}
        description={activityMember ? `${ROLE[activityMember.role]?.label || activityMember.role} · joined ${fmtDate(activityMember.joinedAt || activityMember.createdAt)}` : undefined}
        size="lg"
        footer={<Button variant="secondary" size="sm" onClick={closeActivity}>Close</Button>}
      >
        {activityLoading && !activity ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        ) : activityError ? (
          <ErrorState title="Couldn't load member activity" description={activityError} onRetry={() => loadActivity(memberParam)} />
        ) : activity ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-sunken/50 p-3.5">
              <Avatar name={activityMember?.name} src={activityMember?.avatarUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-ink">{activityMember?.name}</p>
                <p className="truncate text-[12.5px] text-ink-muted">{activityMember?.title || 'Team member'} · {activityMember?.email}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone={ROLE[activityMember?.role]?.tone}>{ROLE[activityMember?.role]?.label}</Badge>
                  <Badge tone="neutral">{pluralize(activity.tasks?.length || 0, 'assigned task')}</Badge>
                  <Badge tone="neutral">{pluralize(activity.projects?.length || 0, 'project')}</Badge>
                </div>
              </div>
            </div>

            {activity.tasks?.length ? (
              <section>
                <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Recently assigned tasks</h3>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {activity.tasks.slice(0, 8).map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => {
                          closeActivity()
                          navigate(`/tasks?task=${t.id}`)
                        }}
                        className="focus-ring flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-sunken/60"
                      >
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', t.status === 'DONE' ? 'bg-emerald-500' : t.status === 'IN_PROGRESS' ? 'bg-indigo-500' : t.status === 'IN_REVIEW' ? 'bg-amber-500' : 'bg-slate-400')} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{t.title}</span>
                        <span className="hidden max-w-[130px] truncate text-[12px] text-ink-faint sm:block">{t.project?.name}</span>
                        <span className="shrink-0 text-[11.5px] text-ink-faint">{t.dueDate ? fmtDate(t.dueDate) : 'No due date'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section>
              <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Workspace activity</h3>
              {activity.activity?.length ? (
                <ul className="space-y-1">
                  {activity.activity.slice(0, 20).map((log) => (
                    <li key={log.id} className="flex items-start gap-2.5 rounded-lg px-2 py-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] leading-snug text-ink">
                          <span className="font-semibold">{log.actor?.name || activityMember?.name || 'Member'}</span>{' '}
                          <span className="text-ink-muted">{describeActivity(log)}</span>
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-ink-faint">{timeAgo(log.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState compact icon={Activity} title="No recorded activity yet" description="Actions this member takes in the workspace will appear here." />
              )}
            </section>

            {activity.projects?.length ? (
              <section>
                <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Projects involved in</h3>
                <div className="flex flex-wrap gap-1.5">
                  {activity.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        closeActivity()
                        navigate(`/projects/${p.id}`)
                      }}
                      className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12.5px] font-medium text-ink-muted transition-colors hover:text-ink"
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full', { indigo: 'bg-indigo-500', blue: 'bg-blue-500', violet: 'bg-violet-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', cyan: 'bg-cyan-500', slate: 'bg-slate-400' }[p.color] || 'bg-indigo-500')} aria-hidden="true" />
                      {p.name}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!removing}
        onClose={() => !removeBusy && setRemoving(null)}
        onConfirm={confirmRemove}
        loading={removeBusy}
        title={
          removing?.id === user?.id
            ? `Leave ${activeWorkspace?.name || 'this workspace'}?`
            : `Remove ${removing?.name || 'this member'}?`
        }
        description={
          removing?.id === user?.id
            ? 'You will lose access to this workspace, its projects, tasks and messages. You can only rejoin if someone invites you again.'
            : 'They will immediately lose access to this workspace. Tasks assigned to them will be unassigned and they will be removed from projects.'
        }
        confirmLabel={removing?.id === user?.id ? 'Leave workspace' : 'Remove member'}
      />
    </div>
  )
}

// ================================================================= invite modal
function InviteModal({ open, onClose, workspaceId, workspaceName, isOwner, result, setResult, onInvited }) {
  const { toast } = useToast()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(inviteSchema), defaultValues: { email: '', name: '', role: 'MEMBER' } })

  useEffect(() => {
    if (open && !result) {
      reset({ email: '', name: '', role: 'MEMBER' })
    }
  }, [open, result, reset])

  const onSubmit = async (values) => {
    try {
      const res = await api.post(`/workspaces/${workspaceId}/team/invite`, {
        email: values.email.trim().toLowerCase(),
        role: values.role,
        name: values.name?.trim() || undefined,
      })
      onInvited?.()
      if (res.devInviteUrl) {
        setResult({
          email: values.email.trim().toLowerCase(),
          url: `${window.location.origin}${res.devInviteUrl}`,
          name: res.member?.name,
        })
        toast.success('Invite created')
      } else {
        toast.success(`${res.member?.name || values.email} was added to the workspace`)
        reset()
        onClose()
      }
    } catch (err) {
      toast.error(err.message || 'Could not invite this person')
    }
  }

  const copyLink = async () => {
    if (!result?.url) return
    try {
      await navigator.clipboard.writeText(result.url)
      toast.success('Invite link copied')
    } catch {
      toast.error('Could not copy automatically — select the link and copy it manually.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={result ? 'Invite link ready' : 'Invite a teammate'}
      description={
        result
          ? 'Share this link with them so they can set a password and sign in.'
          : `Add someone to ${workspaceName || 'this workspace'} and choose what they can do.`
      }
      size="md"
      icon={result ? Link2 : UserPlus}
      footer={
        result ? (
          <>
            <Button variant="secondary" size="sm" onClick={() => setResult(null)}>Invite someone else</Button>
            <Button size="sm" onClick={onClose}>Done</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button size="sm" type="submit" form="invite-form" loading={isSubmitting} icon={UserPlus}>Send invite</Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-surface-sunken/60 p-3.5">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-faint">Invited</p>
            <p className="mt-1 text-[14px] font-semibold text-ink">{result.name || result.email}</p>
            <p className="text-[12.5px] text-ink-muted">{result.email}</p>
          </div>
          <div>
            <label htmlFor="invite-link" className="label-base">Invite link</label>
            <div className="flex items-center gap-2">
              <Input id="invite-link" readOnly value={result.url} onFocus={(e) => e.target.select()} className="font-mono text-[12px]" />
              <Button variant="secondary" size="md" icon={Copy} onClick={copyLink}>Copy</Button>
            </div>
          </div>
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <strong className="font-semibold">Development mode:</strong> no email provider is configured, so the invite link is shown here instead of being emailed. It expires in 7 days and can be used once to set a password.
          </p>
        </div>
      ) : (
        <form id="invite-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Email address" htmlFor="inv-email" error={errors.email?.message} required>
            <Input id="inv-email" type="email" placeholder="teammate@company.com" autoComplete="off" invalid={!!errors.email} autoFocus {...register('email')} />
          </Field>
          <Field label="Full name" htmlFor="inv-name" error={errors.name?.message} optional hint="Used if they don't have an account yet.">
            <Input id="inv-name" placeholder="e.g. Taylor Reed" maxLength={60} invalid={!!errors.name} {...register('name')} />
          </Field>
          <Field label="Role" htmlFor="inv-role" error={errors.role?.message}>
            <Select id="inv-role" {...register('role')}>
              <option value="MEMBER">Member — collaborate on tasks, files and messages</option>
              <option value="MANAGER">Manager — create and manage projects, tasks and events</option>
              {isOwner ? <option value="ADMIN">Admin — manage members, projects and settings</option> : null}
            </Select>
          </Field>
          <p className="text-[12px] leading-relaxed text-ink-faint">
            If they already have a NEXUS account they are added immediately. Otherwise a pending account is created and they can activate it with the invite link.
            {!isOwner ? ' Only the workspace owner can grant admin access.' : ''}
          </p>
        </form>
      )}
    </Modal>
  )
}
