import { prisma } from './prisma.js'
import { emitToUser, emitToWorkspace } from './realtime.js'

/** Record an activity entry and broadcast it to the workspace. */
export async function logActivity({ workspaceId, actorId, action, entityType, entityId = null, metadata = null }) {
  try {
    const activity = await prisma.activityLog.create({
      data: {
        workspaceId,
        actorId,
        action,
        entityType,
        entityId,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
      include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
    })
    emitToWorkspace(workspaceId, 'activity:new', {
      ...activity,
      metadata: metadata ?? null,
    })
    return activity
  } catch (err) {
    console.error('[activity] failed', err.message)
    return null
  }
}

/** Create a notification and push it to the user's realtime channel. */
export async function notify({ userId, workspaceId = null, type, title, body = null, link = null }) {
  try {
    const notification = await prisma.notification.create({
      data: { userId, workspaceId, type, title, body, link },
    })
    emitToUser(userId, 'notification:new', notification)
    return notification
  } catch (err) {
    console.error('[notify] failed', err.message)
    return null
  }
}

export async function notifyMany(userIds, payload) {
  const unique = [...new Set(userIds.filter(Boolean))]
  await Promise.all(unique.map((userId) => notify({ ...payload, userId })))
}

export function shiftDate(date, recurrence) {
  const d = new Date(date)
  if (recurrence === 'DAILY') d.setDate(d.getDate() + 1)
  else if (recurrence === 'WEEKLY') d.setDate(d.getDate() + 7)
  else if (recurrence === 'MONTHLY') d.setMonth(d.getMonth() + 1)
  else return null
  return d
}
