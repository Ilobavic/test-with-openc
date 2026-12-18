// Realtime hub — Socket.IO instance shared across routes.
let io = null

export function setIO(instance) {
  io = instance
}

export function getIO() {
  return io
}

export function emitToUser(userId, event, payload) {
  if (!io || !userId) return
  io.to(`user:${userId}`).emit(event, payload)
}

export function emitToWorkspace(workspaceId, event, payload) {
  if (!io || !workspaceId) return
  io.to(`ws:${workspaceId}`).emit(event, payload)
}
