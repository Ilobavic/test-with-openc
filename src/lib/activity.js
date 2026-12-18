// Client-side description of activity log entries (mirrors server/lib/analytics.js).

export function describeActivity(log) {
  if (!log) return ''
  let meta = log.metadata || {}
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta)
    } catch {
      meta = {}
    }
  }
  const q = (v) => (v ? `"${v}"` : '')
  const status = (v) => String(v || '').replace(/_/g, ' ').toLowerCase()
  const map = {
    'workspace.created': `created the workspace`,
    'workspace.updated': `updated workspace settings`,
    'project.created': `created project ${q(meta.name)}`,
    'project.updated': `updated project ${q(meta.name)}`,
    'project.archived': `archived project ${q(meta.name)}`,
    'project.restored': `restored project ${q(meta.name)}`,
    'project.deleted': `deleted project ${q(meta.name)}`,
    'project.member_added': `added ${meta.name || 'a member'} to ${q(meta.project) || 'a project'}`,
    'task.created': `created task ${q(meta.title)}`,
    'task.updated': `updated task ${q(meta.title)}`,
    'task.status_changed': `moved task ${q(meta.title)} to ${status(meta.status)}`,
    'task.deleted': `deleted task ${q(meta.title)}`,
    'task.recurred': `recurring task ${q(meta.title)} scheduled its next occurrence`,
    'task.bulk_deleted': `deleted ${meta.count || 0} tasks`,
    'task.bulk_updated': `updated ${meta.count || 0} tasks in bulk`,
    'comment.created': `commented on ${q(meta.title) || 'a task'}`,
    'member.invited': `invited ${meta.name || 'a member'} as ${status(meta.role)}`,
    'member.role_changed': `changed ${meta.name || "a member's"} role to ${status(meta.role)}`,
    'member.removed': `removed ${meta.name || 'a member'} from the workspace`,
    'member.left': `left the workspace`,
    'event.created': `created event ${q(meta.title)}`,
    'event.updated': `updated event ${q(meta.title)}`,
    'event.deleted': `deleted event ${q(meta.title)}`,
    'file.uploaded': `uploaded ${q(meta.name) || 'a file'}`,
    'file.deleted': `deleted file ${q(meta.name)}`,
  }
  return map[log.action] || String(log.action || '').replace(/[._]/g, ' ')
}

/** Map an activity entity to a route in the current workspace. */
export function activityLink(log, workspaceId) {
  const meta = typeof log.metadata === 'string' ? safeJson(log.metadata) : log.metadata || {}
  if (!workspaceId) return null
  switch (log.entityType) {
    case 'project':
      return log.entityId ? `/projects/${log.entityId}` : '/projects'
    case 'task':
      return log.entityId ? `/tasks?task=${log.entityId}` : '/tasks'
    case 'member':
      return '/team'
    case 'event':
      return '/calendar'
    case 'file':
      return '/files'
    default:
      return meta.name ? '/dashboard' : null
  }
}

function safeJson(s) {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
