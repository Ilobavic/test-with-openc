import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { ChartPie } from 'lucide-react'
import { cn } from '../lib/utils'
import { EmptyState } from './ui'

export const STATUS_COLORS = {
  BACKLOG: '#94a3b8',
  TODO: '#3b82f6',
  IN_PROGRESS: '#6366f1',
  IN_REVIEW: '#f59e0b',
  DONE: '#10b981',
}

export const PRIORITY_COLORS = {
  LOW: '#94a3b8',
  MEDIUM: '#3b82f6',
  HIGH: '#f59e0b',
  URGENT: '#f43f5e',
}

export const PROJECT_STATUS_COLORS = {
  PLANNING: '#3b82f6',
  ACTIVE: '#6366f1',
  ON_HOLD: '#f59e0b',
  COMPLETED: '#10b981',
}

export const CHART = {
  brand: '#6366f1',
  brandLight: '#a5b4fc',
  blue: '#3b82f6',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  violet: '#8b5cf6',
  cyan: '#06b6d4',
  slate: '#94a3b8',
}

/** Shared tooltip for all Recharts charts (theme-aware through CSS variables). */
export function ChartTooltip({ active, payload, label, labelFormatter, formatter }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line bg-surface-raised px-3 py-2 text-xs shadow-pop">
      {label !== undefined ? <p className="mb-1 font-semibold text-ink">{labelFormatter ? labelFormatter(label) : label}</p> : null}
      <div className="space-y-0.5">
        {payload.map((p) => (
          <p key={`${p.dataKey ?? p.name}`} className="flex items-center gap-2 text-ink-muted">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color || p.fill || p.payload?.fill }} aria-hidden="true" />
            <span>{p.name}</span>
            <span className="ml-auto pl-3 font-semibold tabular-nums text-ink">{formatter ? formatter(p.value, p) : p.value}</span>
          </p>
        ))}
      </div>
    </div>
  )
}

/** Donut chart with centre total and always-visible legend rows. */
export function StatusDonut({ data = [], total = 0, height = 190, centerLabel = 'tasks', className }) {
  const nonZero = data.filter((d) => d.value > 0)
  if (!total || nonZero.length === 0) {
    return (
      <EmptyState
        compact
        icon={ChartPie}
        title="No tasks yet"
        description="Create tasks in a project and their status breakdown will appear here."
        className={className}
      />
    )
  }
  return (
    <div className={cn('grid items-center gap-4 sm:grid-cols-[1fr_auto] sm:gap-2', className)}>
      <div className="relative mx-auto w-full max-w-[220px]" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={nonZero} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="90%" paddingAngle={2} strokeWidth={0} isAnimationActive>
              {nonZero.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <ChartTooltip formatter={(v) => `${v} ${centerLabel}`} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink tabular-nums">{total}</span>
          <span className="mt-1 text-[11.5px] text-ink-faint">{centerLabel}</span>
        </div>
      </div>
      <ul className="min-w-[140px] space-y-2 sm:pr-1">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2 text-[13px]">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden="true" />
            <span className="flex-1 truncate text-ink-muted">{d.label || d.name}</span>
            <span className="font-semibold tabular-nums text-ink">{d.value}</span>
            <span className="w-9 text-right text-[11.5px] tabular-nums text-ink-faint">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Small inline legend used in card headers. */
export function LegendDot({ color, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />
      {children}
    </span>
  )
}
