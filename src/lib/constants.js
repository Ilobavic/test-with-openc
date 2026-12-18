// Enum-like display metadata shared across pages.

export const TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']

export const TASK_STATUS = {
  BACKLOG: { label: 'Backlog', tone: 'neutral', dot: 'bg-slate-400', bar: 'bg-slate-400' },
  TODO: { label: 'To do', tone: 'blue', dot: 'bg-blue-500', bar: 'bg-blue-500' },
  IN_PROGRESS: { label: 'In progress', tone: 'brand', dot: 'bg-indigo-500', bar: 'bg-indigo-500' },
  IN_REVIEW: { label: 'In review', tone: 'amber', dot: 'bg-amber-500', bar: 'bg-amber-500' },
  DONE: { label: 'Done', tone: 'emerald', dot: 'bg-emerald-500', bar: 'bg-emerald-500' },
}

export const PROJECT_STATUSES = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED']

export const PROJECT_STATUS = {
  PLANNING: { label: 'Planning', tone: 'blue' },
  ACTIVE: { label: 'Active', tone: 'brand' },
  ON_HOLD: { label: 'On hold', tone: 'amber' },
  COMPLETED: { label: 'Completed', tone: 'emerald' },
}

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']

export const PRIORITY = {
  LOW: { label: 'Low', tone: 'neutral', dot: 'bg-slate-400', rank: 1 },
  MEDIUM: { label: 'Medium', tone: 'blue', dot: 'bg-blue-500', rank: 2 },
  HIGH: { label: 'High', tone: 'amber', dot: 'bg-amber-500', rank: 3 },
  URGENT: { label: 'Urgent', tone: 'rose', dot: 'bg-rose-500', rank: 4 },
}

export const ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER']

export const ROLE = {
  OWNER: { label: 'Owner', tone: 'brand', description: 'Full control including workspace settings and billing.' },
  ADMIN: { label: 'Admin', tone: 'violet', description: 'Manage members, projects and workspace settings.' },
  MANAGER: { label: 'Manager', tone: 'blue', description: 'Create and manage projects, tasks and events.' },
  MEMBER: { label: 'Member', tone: 'neutral', description: 'Collaborate on tasks, files and messages.' },
}

export const ROLE_RANK = { MEMBER: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 }

export const NOTIFICATION_TYPES = {
  TASK_ASSIGNED: { label: 'Assignments', tone: 'brand' },
  TASK_COMPLETED: { label: 'Completions', tone: 'emerald' },
  DEADLINE: { label: 'Deadlines', tone: 'amber' },
  PROJECT_UPDATED: { label: 'Projects', tone: 'blue' },
  MESSAGE: { label: 'Messages', tone: 'violet' },
  INVITATION: { label: 'Invitations', tone: 'cyan' },
  MENTION: { label: 'Mentions', tone: 'rose' },
}

export const EVENT_TYPES = {
  EVENT: { label: 'Event', tone: 'brand' },
  MEETING: { label: 'Meeting', tone: 'violet' },
  DEADLINE: { label: 'Deadline', tone: 'amber' },
}

export const ACCENTS = [
  { value: 'indigo', label: 'Indigo' },
  { value: 'blue', label: 'Blue' },
  { value: 'violet', label: 'Violet' },
  { value: 'emerald', label: 'Emerald' },
  { value: 'amber', label: 'Amber' },
  { value: 'rose', label: 'Rose' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'slate', label: 'Slate' },
]

// Static class maps so Tailwind's content scanner keeps these utilities.
export const COLOR_DOT = {
  indigo: 'bg-indigo-500',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  cyan: 'bg-cyan-500',
  slate: 'bg-slate-400',
}

export const COLOR_SOFT = {
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-600/10 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/20',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/10 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/10 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/20',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/10 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20',
  rose: 'bg-rose-50 text-rose-700 ring-rose-600/10 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/20',
  cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-600/10 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/20',
  slate: 'bg-slate-100 text-slate-700 ring-slate-600/10 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/10 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-400/20',
  neutral: 'bg-ink/[0.05] text-ink-muted ring-ink/5 dark:bg-white/[0.06]',
}

export const COLOR_HEX = {
  indigo: '#6366f1',
  blue: '#3b82f6',
  violet: '#8b5cf6',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  cyan: '#06b6d4',
  slate: '#94a3b8',
  brand: '#6366f1',
  neutral: '#94a3b8',
}

export const LABEL_COLORS = ['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose', 'cyan', 'slate']

export const PROJECT_COLORS = ['indigo', 'blue', 'violet', 'emerald', 'amber', 'rose', 'cyan', 'slate']

export const FILE_ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx'
