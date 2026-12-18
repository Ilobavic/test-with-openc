import { Link } from 'react-router-dom'
import { ArrowUpRight, Inbox } from 'lucide-react'
import { cn, timeAgo } from '../lib/utils'
import { Avatar, EmptyState, Skeleton } from './ui'
import { describeActivity, activityLink } from '../lib/activity'

// ------------------------------------------------------------------ StatCard
const STAT_TONES = {
  brand: 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300',
  blue: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300',
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'brand', to, loading = false, className }) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-ink-muted">{label}</p>
        {Icon ? (
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', STAT_TONES[tone] || STAT_TONES.brand)}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        {loading ? (
          <Skeleton className="h-8 w-16" />
        ) : (
          <p className="text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink tabular-nums">{value}</p>
        )}
      </div>
      {hint ? <p className="mt-2 text-xs text-ink-faint">{hint}</p> : null}
      {to ? (
        <ArrowUpRight className="absolute right-4 top-4 h-3.5 w-3.5 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      ) : null}
    </>
  )
  const cls = cn(
    'card relative block p-4 transition-all duration-200',
    to && 'group hover:-translate-y-px hover:border-ink-faint/40 hover:shadow-pop focus-ring',
    className,
  )
  if (to) {
    return (
      <Link to={to} className={cls}>
        {inner}
      </Link>
    )
  }
  return <div className={cls}>{inner}</div>
}

// --------------------------------------------------------------- ActivityFeed
export function ActivityFeed({ items = [], loading = false, workspaceId, emptyTitle = 'No activity yet', emptyDescription, className, compact = false }) {
  if (loading) {
    return (
      <div className={cn('space-y-4', className)}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-start gap-3">
            <Skeleton className="h-7 w-7 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-2.5 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    )
  }
  if (!items.length) {
    return <EmptyState compact icon={Inbox} title={emptyTitle} description={emptyDescription} className={className} />
  }
  return (
    <ul className={cn('space-y-1', className)}>
      {items.map((log) => {
        const href = activityLink(log, workspaceId)
        const text = log.description || describeActivity(log)
        const content = (
          <>
            <Avatar name={log.actor?.name || 'Someone'} src={log.actor?.avatarUrl} size="sm" className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-snug text-ink-muted">
                <span className="font-semibold text-ink">{log.actor?.name || 'Someone'}</span> {text}
              </p>
              <p className="mt-0.5 text-[11.5px] text-ink-faint">{timeAgo(log.createdAt)}</p>
            </div>
          </>
        )
        return (
          <li key={log.id}>
            {href ? (
              <Link
                to={href}
                className={cn(
                  'focus-ring flex items-start gap-2.5 rounded-lg transition-colors hover:bg-surface-sunken',
                  compact ? 'px-2 py-1.5' : 'px-2.5 py-2',
                )}
              >
                {content}
              </Link>
            ) : (
              <div className={cn('flex items-start gap-2.5', compact ? 'px-2 py-1.5' : 'px-2.5 py-2')}>{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Section heading with optional action, used inside cards. */
export function SectionTitle({ children, action, className }) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-ink-faint">{children}</h2>
      {action}
    </div>
  )
}
