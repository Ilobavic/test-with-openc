import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'

/** Underline tabs with optional counts. Controlled via value/onChange. */
export function Tabs({ tabs, value, onChange, className, ariaLabel = 'Tabs' }) {
  const listRef = useRef(null)
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    const idx = tabs.findIndex((t) => t.id === value)
    if (idx < 0) return
    e.preventDefault()
    let next = idx
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length
    if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length
    if (e.key === 'Home') next = 0
    if (e.key === 'End') next = tabs.length - 1
    onChange(tabs[next].id)
    const btn = listRef.current?.querySelectorAll('[role="tab"]')[next]
    btn?.focus()
  }
  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('scrollbar-none -mb-px flex gap-5 overflow-x-auto border-b border-line', className)}
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        const Icon = tab.icon
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              'focus-ring relative inline-flex shrink-0 items-center gap-1.5 border-b-2 px-0.5 pb-2.5 pt-1 text-[13.5px] font-medium transition-colors',
              active ? 'border-brand-600 text-ink dark:border-brand-400' : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
            {tab.label}
            {typeof tab.count === 'number' ? (
              <span
                className={cn(
                  'ml-0.5 rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums',
                  active ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300' : 'bg-ink/[0.06] text-ink-muted dark:bg-white/[0.07]',
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

/** Compact segmented control for view switches / filters. */
export function SegmentedControl({ options, value, onChange, className, size = 'md', ariaLabel }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('inline-flex shrink-0 items-center rounded-lg border border-line bg-surface-sunken p-0.5', className)}
    >
      {options.map((opt) => {
        const active = opt.value === value
        const Icon = opt.icon
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            title={opt.title || opt.label}
            onClick={() => onChange(opt.value)}
            className={cn(
              'focus-ring inline-flex items-center justify-center gap-1.5 rounded-[6px] font-medium transition-all',
              size === 'sm' ? 'h-7 px-2 text-xs' : 'h-7 px-2.5 text-[12.5px]',
              active ? 'bg-surface text-ink shadow-xs ring-1 ring-line/60' : 'text-ink-muted hover:text-ink',
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            {opt.label ? <span className={opt.hideLabel ? 'hidden sm:inline' : undefined}>{opt.label}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({ checked, onChange, disabled = false, label, id, className }) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'focus-ring relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-brand-600' : 'bg-ink/15 dark:bg-white/20',
        className,
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-150',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
        aria-hidden="true"
      />
    </button>
  )
}

export function Pagination({ page, totalPages, onChange, className }) {
  if (!totalPages || totalPages <= 1) return null
  const pages = []
  const push = (p) => {
    if (!pages.includes(p)) pages.push(p)
  }
  push(1)
  for (let p = page - 1; p <= page + 1; p++) if (p > 1 && p < totalPages) push(p)
  push(totalPages)
  pages.sort((a, b) => a - b)

  const rendered = []
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) rendered.push(`gap-${pages[i - 1]}`)
    rendered.push(p)
  })

  return (
    <nav className={cn('flex items-center justify-between gap-3', className)} aria-label="Pagination">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, page - 1))}
        disabled={page <= 1}
        className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-ink shadow-xs transition-colors hover:bg-surface-sunken disabled:pointer-events-none disabled:opacity-45"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Previous</span>
      </button>
      <div className="flex items-center gap-1">
        {rendered.map((item) =>
          typeof item === 'number' ? (
            <button
              key={item}
              type="button"
              onClick={() => onChange(item)}
              aria-current={item === page ? 'page' : undefined}
              aria-label={`Page ${item}`}
              className={cn(
                'focus-ring hidden h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-[13px] font-medium tabular-nums transition-colors sm:inline-flex',
                item === page ? 'bg-brand-600 text-white shadow-xs' : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
              )}
            >
              {item}
            </button>
          ) : (
            <span key={item} className="hidden px-1 text-ink-faint sm:inline">
              …
            </span>
          ),
        )}
        <span className="text-[13px] font-medium text-ink-muted sm:hidden">
          Page {page} of {totalPages}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onChange(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
        className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-ink shadow-xs transition-colors hover:bg-surface-sunken disabled:pointer-events-none disabled:opacity-45"
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </nav>
  )
}
