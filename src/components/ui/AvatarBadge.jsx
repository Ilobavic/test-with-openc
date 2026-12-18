import { cn, initials } from '../../lib/utils'

// Static tone classes so Tailwind keeps them.
const TONES = {
  neutral: 'bg-ink/[0.055] text-ink-muted ring-ink/[0.06] dark:bg-white/[0.07] dark:ring-white/[0.06]',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/10 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-400/20',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/10 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/10 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/20',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/10 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20',
  rose: 'bg-rose-50 text-rose-700 ring-rose-600/10 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/20',
  cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-600/10 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/20',
}

const DOTS = {
  neutral: 'bg-slate-400',
  brand: 'bg-indigo-500',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  cyan: 'bg-cyan-500',
}

export function Badge({ tone = 'neutral', children, className, dot = false, size = 'sm', ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-[11.5px]' : 'px-2.5 py-1 text-xs',
        TONES[tone] || TONES.neutral,
        className,
      )}
      {...props}
    >
      {dot ? <span className={cn('h-1.5 w-1.5 rounded-full', DOTS[tone] || DOTS.neutral)} aria-hidden="true" /> : null}
      {children}
    </span>
  )
}

const AVATAR_SIZES = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-8 w-8 text-xs',
  lg: 'h-10 w-10 text-sm',
  xl: 'h-16 w-16 text-xl',
  '2xl': 'h-20 w-20 text-2xl',
}

const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200',
  'bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-200',
  'bg-blue-100 text-blue-700 dark:bg-blue-500/25 dark:text-blue-200',
  'bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200',
  'bg-cyan-100 text-cyan-700 dark:bg-cyan-500/25 dark:text-cyan-200',
  'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-500/25 dark:text-fuchsia-200',
]

function hashString(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function Avatar({ name = '', src, size = 'md', className, ring = false, title }) {
  const tone = AVATAR_TONES[hashString(name || '?') % AVATAR_TONES.length]
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold',
        AVATAR_SIZES[size] || AVATAR_SIZES.md,
        !src && tone,
        ring && 'ring-2 ring-surface',
        className,
      )}
      title={title || name}
      aria-hidden={src ? undefined : 'true'}
    >
      {src ? (
        <img src={src} alt={name ? `${name}'s avatar` : 'Avatar'} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        initials(name)
      )}
    </span>
  )
}

export function AvatarStack({ users = [], max = 4, size = 'sm' }) {
  const shown = users.slice(0, max)
  const extra = users.length - shown.length
  return (
    <div className="flex items-center -space-x-1.5">
      {shown.map((u, i) => (
        <Avatar key={u?.id || i} name={u?.name} src={u?.avatarUrl} size={size} ring className="hover:z-10" />
      ))}
      {extra > 0 ? (
        <span
          className={cn(
            'relative inline-flex items-center justify-center rounded-full bg-ink/[0.07] font-semibold text-ink-muted ring-2 ring-surface dark:bg-white/10',
            size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-8 w-8 text-[11px]',
          )}
        >
          +{extra}
        </span>
      ) : null}
    </div>
  )
}
