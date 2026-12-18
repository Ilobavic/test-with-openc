import { useId } from 'react'
import { cn } from '../lib/utils'

export function LogoMark({ className }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8 shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={`lg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8.5" fill={`url(#lg-${id})`} />
      <path d="M9.5 22.5v-13l13 13v-13" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Logo({ className, markClassName, hideText = false }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark className={markClassName} />
      {hideText ? null : <span className="text-[17px] font-bold tracking-[-0.04em] text-ink">NEXUS</span>}
    </span>
  )
}

/** Colored workspace tile with initial. */
const TILE_COLORS = {
  indigo: 'bg-indigo-600',
  blue: 'bg-blue-600',
  violet: 'bg-violet-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  rose: 'bg-rose-600',
  cyan: 'bg-cyan-600',
  slate: 'bg-slate-600',
}

export function WorkspaceTile({ name = 'W', accent = 'indigo', size = 'md', className }) {
  const letter = (name.trim()[0] || 'W').toUpperCase()
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg font-semibold text-white shadow-xs',
        TILE_COLORS[accent] || TILE_COLORS.indigo,
        size === 'sm' ? 'h-6 w-6 rounded-md text-[11px]' : size === 'lg' ? 'h-10 w-10 text-base' : 'h-8 w-8 text-[13px]',
        className,
      )}
      aria-hidden="true"
    >
      {letter}
    </span>
  )
}
