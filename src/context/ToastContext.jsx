import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn, uid } from '../lib/utils'

const ToastContext = createContext(null)

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
}

const ICON_COLORS = {
  success: 'text-emerald-500',
  error: 'text-rose-500',
  warning: 'text-amber-500',
  info: 'text-blue-500',
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef(new Map())

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id))
    const timer = timers.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
  }, [])

  const push = useCallback(
    (type, message, options = {}) => {
      const id = uid('toast')
      const toast = { id, type, message, title: options.title, action: options.action }
      setToasts((list) => [...list.slice(-3), toast])
      const duration = options.duration ?? (type === 'error' ? 6000 : 4000)
      const timer = setTimeout(() => dismiss(id), duration)
      timers.current.set(id, timer)
      return id
    },
    [dismiss],
  )

  const toast = useMemo(
    () => ({
      success: (message, options) => push('success', message, options),
      error: (message, options) => push('error', message, options),
      info: (message, options) => push('info', message, options),
      warning: (message, options) => push('warning', message, options),
      dismiss,
    }),
    [push, dismiss],
  )

  const value = useMemo(() => ({ toast }), [toast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined'
        ? createPortal(
            <div
              aria-live="polite"
              aria-atomic="false"
              className="pointer-events-none fixed inset-x-0 bottom-0 z-[120] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:top-auto sm:items-end sm:p-5"
            >
              {toasts.map((t) => {
                const Icon = ICONS[t.type] || Info
                return (
                  <div
                    key={t.id}
                    role={t.type === 'error' ? 'alert' : 'status'}
                    className="pointer-events-auto flex w-full max-w-sm animate-slide-in-right items-start gap-3 rounded-xl border border-line bg-surface-raised px-3.5 py-3 text-sm shadow-pop"
                  >
                    <Icon className={cn('mt-0.5 h-[18px] w-[18px] shrink-0', ICON_COLORS[t.type])} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      {t.title ? <p className="font-semibold text-ink">{t.title}</p> : null}
                      <p className="break-words text-ink-muted">{t.message}</p>
                      {t.action ? <div className="mt-1.5">{t.action}</div> : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => dismiss(t.id)}
                      className="focus-ring -m-1 rounded-md p-1 text-ink-faint transition-colors hover:bg-surface-sunken hover:text-ink"
                      aria-label="Dismiss notification"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx.toast
}
