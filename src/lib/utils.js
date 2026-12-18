// Shared display metadata and pure helpers.

export function cn(...parts) {
  return parts.flat(Infinity).filter(Boolean).join(' ')
}

export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function firstName(name = '') {
  return String(name).trim().split(/\s+/)[0] || name
}

// ------------------------------------------------------------ date helpers
export function toDate(value) {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function fmtDate(value, opts = {}) {
  const d = toDate(value)
  if (!d) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', ...opts })
}

export function fmtDateTime(value) {
  const d = toDate(value)
  if (!d) return '—'
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function fmtTime(value) {
  const d = toDate(value)
  if (!d) return '—'
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export function fmtShort(value) {
  const d = toDate(value)
  if (!d) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function fmtMonthYear(value) {
  const d = toDate(value)
  if (!d) return ''
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

export function fmtWeekday(value) {
  const d = toDate(value)
  if (!d) return ''
  return d.toLocaleDateString('en-US', { weekday: 'short' })
}

export function startOfDay(value = new Date()) {
  const d = new Date(value)
  d.setHours(0, 0, 0, 0)
  return d
}

export function addDays(value, n) {
  const d = new Date(value)
  d.setDate(d.getDate() + n)
  return d
}

export function addMonths(value, n) {
  const d = new Date(value)
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  return d
}

export function startOfWeek(value = new Date()) {
  const d = startOfDay(value)
  const offset = (d.getDay() + 6) % 7 // Monday
  d.setDate(d.getDate() - offset)
  return d
}

export function startOfMonth(value = new Date()) {
  const d = startOfDay(value)
  d.setDate(1)
  return d
}

export function isSameDay(a, b) {
  const x = toDate(a)
  const y = toDate(b)
  if (!x || !y) return false
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}

export function isToday(value) {
  return isSameDay(value, new Date())
}

/** ISO week key e.g. 2026-W03 — used to group tasks by week. */
export function weekKey(value) {
  const d = startOfDay(new Date(value))
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day + 3) // Thursday of this ISO week
  const year = d.getFullYear()
  const firstThursday = new Date(year, 0, 4)
  const fday = (firstThursday.getDay() + 6) % 7
  firstThursday.setDate(firstThursday.getDate() - fday + 3)
  const week = 1 + Math.round((d - firstThursday) / (7 * 86400000))
  return `${year}-W${String(week).padStart(2, '0')}`
}

/** Human relative time, e.g. "5m ago", "in 3d". */
export function timeAgo(value) {
  const d = toDate(value)
  if (!d) return '—'
  const diff = Date.now() - d.getTime()
  const future = diff < 0
  const s = Math.abs(diff) / 1000
  const fmt = (n, unit) => (future ? `in ${n}${unit}` : `${n}${unit} ago`)
  if (s < 45) return future ? 'in a moment' : 'just now'
  if (s < 3600) return fmt(Math.round(s / 60), 'm')
  if (s < 86400) return fmt(Math.round(s / 3600), 'h')
  if (s < 86400 * 30) return fmt(Math.round(s / 86400), 'd')
  return fmtDate(d)
}

/** Due-date metadata relative to now. */
export function dueMeta(dueDate, status) {
  const d = toDate(dueDate)
  if (!d) return { label: 'No due date', tone: 'neutral', overdue: false, soon: false }
  const today = startOfDay()
  const due = startOfDay(d)
  const diff = Math.round((due - today) / 86400000)
  if (status === 'DONE') return { label: fmtShort(d), tone: 'neutral', overdue: false, soon: false }
  if (diff < 0) return { label: `${Math.abs(diff)}d overdue`, tone: 'rose', overdue: true, soon: false }
  if (diff === 0) return { label: 'Due today', tone: 'amber', overdue: false, soon: true }
  if (diff === 1) return { label: 'Due tomorrow', tone: 'amber', overdue: false, soon: true }
  if (diff <= 7) return { label: `Due in ${diff}d`, tone: 'blue', overdue: false, soon: true }
  return { label: fmtShort(d), tone: 'neutral', overdue: false, soon: false }
}

/** Convert a Date → value for <input type="date"> (local timezone). */
export function toDateInput(value) {
  const d = toDate(value)
  if (!d) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Convert a Date → value for <input type="datetime-local">. */
export function toDateTimeInput(value) {
  const d = toDate(value)
  if (!d) return ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${toDateInput(d)}T${hh}:${mm}`
}

/** Parse a date-only input ("2026-01-15") to an ISO string, optionally at a given local time. */
export function dateInputToIso(value, { endOfDay = false } = {}) {
  if (!value) return null
  if (typeof value === 'string' && value.includes('T')) {
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const [y, m, day] = String(value).split('-').map(Number)
  if (!y || !m || !day) return null
  const d = endOfDay ? new Date(y, m - 1, day, 23, 59, 0) : new Date(y, m - 1, day, 12, 0, 0)
  return d.toISOString()
}

export function fmtBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function pct(part, total) {
  if (!total) return 0
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)))
}

export function pluralize(n, word, plural) {
  return `${n} ${n === 1 ? word : plural || word + 's'}`
}

/** Deterministic pseudo-random id for UI-only keys. */
export function uid(prefix = 'id') {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

export function debounce(fn, ms = 250) {
  let t
  const wrapped = (...args) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), ms)
  }
  wrapped.cancel = () => clearTimeout(t)
  return wrapped
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n))
}

/** Trigger a client-side file download from text content. */
export function downloadText(filename, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
