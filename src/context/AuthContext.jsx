import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, getToken, setToken } from '../lib/api'
import { useTheme } from './ThemeContext'

const AuthContext = createContext(null)
const WS_KEY = 'nexus.workspace'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [workspaces, setWorkspaces] = useState([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(() => {
    try {
      return localStorage.getItem(WS_KEY) || null
    } catch {
      return null
    }
  })
  const [booting, setBooting] = useState(true)
  const { setTheme } = useTheme()

  const applySession = useCallback(
    (data, { keepWorkspace = false } = {}) => {
      setUser(data.user)
      setWorkspaces(data.workspaces || [])
      setActiveWorkspaceId((prev) => {
        const list = data.workspaces || []
        const saved = prev && list.some((w) => w.id === prev) ? prev : null
        const next = saved || list[0]?.id || null
        if (next) {
          try {
            localStorage.setItem(WS_KEY, next)
          } catch {
            /* ignore */
          }
        }
        return next
      })
      if (data.user?.theme && !keepWorkspace) setTheme(data.user.theme)
    },
    [setTheme],
  )

  const clearSession = useCallback(() => {
    setToken(null)
    setUser(null)
    setWorkspaces([])
  }, [])

  // Boot: restore session from stored token
  useEffect(() => {
    let cancelled = false
    async function boot() {
      if (!getToken()) {
        setBooting(false)
        return
      }
      try {
        const data = await api.get('/auth/me')
        if (cancelled) return
        applySession(data)
      } catch {
        if (!cancelled) clearSession()
      } finally {
        if (!cancelled) setBooting(false)
      }
    }
    boot()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Global 401 handling
  useEffect(() => {
    const onUnauthorized = () => clearSession()
    window.addEventListener('nexus:unauthorized', onUnauthorized)
    return () => window.removeEventListener('nexus:unauthorized', onUnauthorized)
  }, [clearSession])

  const login = useCallback(
    async (email, password) => {
      const data = await api.post('/auth/login', { email, password }, { auth: false })
      setToken(data.token)
      applySession(data)
      return data
    },
    [applySession],
  )

  const register = useCallback(
    async (payload) => {
      const data = await api.post('/auth/register', payload, { auth: false })
      setToken(data.token)
      applySession(data)
      return data
    },
    [applySession],
  )

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {})
    } catch {
      /* token may already be invalid */
    }
    clearSession()
  }, [clearSession])

  const refreshMe = useCallback(async () => {
    const data = await api.get('/auth/me')
    applySession(data, { keepWorkspace: true })
    return data
  }, [applySession])

  const refreshWorkspaces = useCallback(async () => {
    try {
      const data = await api.get('/workspaces')
      setWorkspaces(data.items || [])
      return data.items || []
    } catch {
      return null
    }
  }, [])

  const updateUser = useCallback((patch) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev))
  }, [])

  const completeOnboarding = useCallback(
    async (payload) => {
      const data = await api.patch('/auth/onboarding', { ...payload, complete: true })
      setToken(data.token)
      applySession(data, { keepWorkspace: true })
      return data
    },
    [applySession],
  )

  const switchWorkspace = useCallback((id) => {
    setActiveWorkspaceId(id)
    try {
      localStorage.setItem(WS_KEY, id)
    } catch {
      /* ignore */
    }
  }, [])

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null,
    [workspaces, activeWorkspaceId],
  )

  const value = useMemo(
    () => ({
      user,
      workspaces,
      activeWorkspace,
      activeWorkspaceId: activeWorkspace?.id || null,
      role: activeWorkspace?.role || null,
      booting,
      isAuthenticated: !!user,
      login,
      register,
      logout,
      refreshMe,
      refreshWorkspaces,
      updateUser,
      completeOnboarding,
      switchWorkspace,
    }),
    [user, workspaces, activeWorkspace, booting, login, register, logout, refreshMe, refreshWorkspaces, updateUser, completeOnboarding, switchWorkspace],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
