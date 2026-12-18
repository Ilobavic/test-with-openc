import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import { COLOR_DOT } from '../../lib/constants'

export function Card({ children, className, ...props }) {
  return (
    <div className={cn('card', className)} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ children, className, action }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pb-3 pt-4', className)}>
      <div className="min-w-0">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

export function CardTitle({ children, className, as: Tag = 'h3' }) {
  return <Tag className={cn('text-[14.5px] font-semibold tracking-[-0.01em] text-ink', className)}>{children}</Tag>
}

export function CardDescription({ children, className }) {
  return <p className={cn('mt-0.5 text-[13px] text-ink-muted', className)}>{children}</p>
}

export function CardContent({ children, className }) {
  return <div className={cn('px-5 pb-5', className)}>{children}</div>
}

export function Spinner({ className, label = 'Loading' }) {
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 text-sm text-ink-muted', className)}>
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function PageLoader({ label = 'Loading…' }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-ink-muted" role="status">
      <Loader2 className="h-6 w-6 animate-spin text-brand-500" aria-hidden="true" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />
}

export function SkeletonText({ lines = 3, className }) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className={cn('skeleton h-3', i === lines - 1 ? 'w-2/3' : i % 2 ? 'w-11/12' : 'w-full')} />
      ))}
    </div>
  )
}

export function SkeletonCard({ className }) {
  return (
    <div className={cn('card p-5', className)} aria-hidden="true">
      <div className="flex items-center gap-3">
        <div className="skeleton h-10 w-10 rounded-lg" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-3.5 w-1/2" />
          <div className="skeleton h-3 w-1/3" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className="skeleton h-3 w-full" />
        <div className="skeleton h-3 w-4/5" />
      </div>
      <div className="skeleton mt-5 h-1.5 w-full rounded-full" />
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action, className, compact = false }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-8' : 'px-6 py-14',
        className,
      )}
    >
      {Icon ? (
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted shadow-xs">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      ) : null}
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function ErrorState({ title = 'Something went wrong', description, onRetry, className }) {
  return (
    <div className={cn('card flex flex-col items-center px-6 py-12 text-center', className)} role="alert">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-[13.5px] text-ink-muted">{description}</p> : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="focus-ring mt-4 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink shadow-xs transition-colors hover:bg-surface-sunken"
        >
          Try again
        </button>
      ) : null}
    </div>
  )
}

export function ProgressBar({ value = 0, tone = 'brand', size = 'md', className, showLabel = false, label }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  const colorClass = {
    brand: 'bg-brand-500',
    emerald: 'bg-emerald-500',
    amber: 'bg-amber-500',
    rose: 'bg-rose-500',
    blue: 'bg-blue-500',
    violet: 'bg-violet-500',
  }[tone] || 'bg-brand-500'
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div
        className={cn('relative w-full overflow-hidden rounded-full bg-ink/[0.07] dark:bg-white/[0.09]', size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-2.5' : 'h-2')}
        role="progressbar"
        aria-valuenow={v}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || 'Progress'}
      >
        <div className={cn('h-full rounded-full transition-[width] duration-500 ease-out', colorClass)} style={{ width: `${v}%` }} />
      </div>
      {showLabel ? <span className="w-9 shrink-0 text-right text-xs font-medium tabular-nums text-ink-muted">{v}%</span> : null}
    </div>
  )
}

export function ColorDot({ color = 'indigo', className }) {
  return <span className={cn('inline-block h-2 w-2 shrink-0 rounded-full', COLOR_DOT[color] || COLOR_DOT.indigo, className)} aria-hidden="true" />
}

/** Consistent page header used at the top of every workspace page. */
export function PageHeader({ title, description, actions, children, className }) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0">
        <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[26px]">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
