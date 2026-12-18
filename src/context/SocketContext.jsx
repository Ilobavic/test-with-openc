import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { getToken } from '../lib/api'
import { useAuth } from './AuthContext'

const SocketContext = createContext(null)

/**
 * Keeps one authenticated Socket.IO connection alive while signed in.
 * The server joins the socket to every workspace the user belongs to.
 */
export function SocketProvider({ children }) {
  const { user, activeWorkspaceId } = useAuth()
  const [socket, setSocket] = useState(null)
  const socketRef = useRef(null)

  useEffect(() => {
    const token = getToken()
    if (!user || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
        setSocket(null)
      }
      return undefined
    }

    const s = io(window.location.origin, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
    })
    socketRef.current = s
    setSocket(s)
    s.on('connect_error', () => {
      /* realtime is an enhancement — polling/refetch still works */
    })

    return () => {
      s.disconnect()
      if (socketRef.current === s) socketRef.current = null
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (socket && activeWorkspaceId) socket.emit('workspace:join', activeWorkspaceId)
  }, [socket, activeWorkspaceId])

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
}

export function useSocket() {
  return useContext(SocketContext)
}

/** Subscribe to a socket event for the lifetime of the component. */
export function useSocketEvent(event, handler) {
  const socket = useSocket()
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!socket) return undefined
    const listener = (...args) => ref.current?.(...args)
    socket.on(event, listener)
    return () => socket.off(event, listener)
  }, [socket, event])
}
