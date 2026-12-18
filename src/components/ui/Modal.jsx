import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './Button'

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Track the most recently opened modal so Escape / Tab only affect the top layer.
const modalStack = []

const SIZES = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  '2xl': 'sm:max-w-5xl',
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  bodyClassName,
  hideClose = false,
  closeOnBackdrop = true,
  icon: Icon,
  iconTone = 'brand',
}) {
  const titleId = useId()
  const descId = useId()
  const panelRef = useRef(null)
  const stackIdRef = useRef({})
  const [visible, setVisible] = useState(open)

  // Keep the panel mounted for the opening frame so the entry animation plays.
  useEffect(() => {
    if (open) setVisible(true)
    else {
      const t = setTimeout(() => setVisible(false), 160)
      return () => clearTimeout(t)
    }
    return undefined
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const token = {}
    stackIdRef.current = token
    modalStack.push(token)
    const previouslyFocused = document.activeElement

    const isTop = () => modalStack[modalStack.length - 1] === token

    const onKeyDown = (e) => {
      if (!isTop()) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose?.()
        return
      }
      if (e.key === 'Tab') {
        const nodes = Array.from(panelRef.current?.querySelectorAll(FOCUSABLE) || []).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        )
        if (!nodes.length) {
          e.preventDefault()
          panelRef.current?.focus()
          return
        }
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        const active = document.activeElement
        if (!panelRef.current?.contains(active)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        } else if (e.shiftKey && active === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && active === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusTimer = setTimeout(() => {
      const target =
        panelRef.current?.querySelector('[data-autofocus]') || panelRef.current?.querySelector(FOCUSABLE) || panelRef.current
      target?.focus?.({ preventScroll: true })
    }, 30)

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      clearTimeout(focusTimer)
      document.body.style.overflow = prevOverflow
      const idx = modalStack.indexOf(token)
      if (idx >= 0) modalStack.splice(idx, 1)
      if (previouslyFocused && typeof previouslyFocused.focus === 'function' && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true })
      }
    }
  }, [open, onClose])

  if (!visible || typeof document === 'undefined') return null

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4" aria-hidden={!open}>
      <div
        className={cn('fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] dark:bg-black/65', open ? 'animate-fade-in' : 'opacity-0')}
        onClick={closeOnBackdrop ? () => onClose?.() : undefined}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-modal outline-none sm:rounded-2xl',
          open ? 'animate-scale-in' : 'opacity-0',
          SIZES[size] || SIZES.md,
          className,
        )}
      >
        {title || !hideClose ? (
          <div className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-4">
            {Icon ? (
              <span
                className={cn(
                  'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                  iconTone === 'danger'
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
                    : 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300',
                )}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              {title ? (
                <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.01em] text-ink">
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p id={descId} className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">
                  {description}
                </p>
              ) : null}
            </div>
            {!hideClose ? (
              <button
                type="button"
                onClick={() => onClose?.()}
                className="focus-ring -mr-1 -mt-1 rounded-lg p-1.5 text-ink-faint transition-colors hover:bg-surface-sunken hover:text-ink"
                aria-label="Close dialog"
              >
                <X className="h-[18px] w-[18px]" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={cn('scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-4', bodyClassName)}>{children}</div>

        {footer ? (
          <div className="safe-bottom flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-sunken/60 px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  children,
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      description={description}
      size="sm"
      icon={variant === 'danger' ? AlertTriangle : undefined}
      iconTone={variant === 'danger' ? 'danger' : 'brand'}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={loading} data-autofocus>
            {cancelLabel}
          </Button>
          <Button variant={variant === 'danger' ? 'danger' : 'primary'} size="sm" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children ? <div className="text-sm text-ink-muted">{children}</div> : <span className="sr-only">{description || title}</span>}
    </Modal>
  )
}

// ------------------------------------------------------------------ Dropdown
const DropdownContext = createContext({ close: () => {} })

export function Dropdown({ trigger, children, align = 'end', className, panelClassName, width = 'w-56', label }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerWrapRef = useRef(null)
  const panelRef = useRef(null)
  const close = useCallback(() => {
    setOpen(false)
    const el = triggerWrapRef.current?.querySelector('button, [role="button"]')
    el?.focus?.({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    const t = setTimeout(() => {
      const first = panelRef.current?.querySelector('[role="menuitem"]:not([disabled])')
      if (first) first.focus({ preventScroll: true })
    }, 20)
    return () => {
      clearTimeout(t)
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, close])

  const onPanelKeyDown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const items = Array.from(panelRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])
    if (!items.length) return
    e.preventDefault()
    const idx = items.indexOf(document.activeElement)
    let next
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = items.length - 1
    else if (e.key === 'ArrowDown') next = (idx + 1) % items.length
    else next = (idx - 1 + items.length) % items.length
    items[next]?.focus()
  }

  return (
    <div ref={rootRef} className={cn('relative inline-flex', className)}>
      <span
        ref={triggerWrapRef}
        className="inline-flex"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        {trigger}
      </span>
      {open ? (
        <div
          ref={panelRef}
          role="menu"
          aria-label={label}
          onKeyDown={onPanelKeyDown}
          className={cn(
            'absolute top-full z-50 mt-1.5 animate-scale-in origin-top rounded-xl border border-line bg-surface-raised p-1 shadow-pop',
            align === 'end' ? 'right-0' : 'left-0',
            width,
            panelClassName,
          )}
        >
          <DropdownContext.Provider value={{ close }}>{typeof children === 'function' ? children({ close }) : children}</DropdownContext.Provider>
        </div>
      ) : null}
    </div>
  )
}

export function DropdownItem({ children, onClick, icon: Icon, danger = false, disabled = false, className, type = 'button', ...props }) {
  const { close } = useContext(DropdownContext)
  return (
    <button
      type={type}
      role="menuitem"
      disabled={disabled}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented) close()
      }}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-[13px] font-medium outline-none transition-colors hover:bg-ink/[0.045] focus-visible:bg-ink/[0.06] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 dark:hover:bg-white/[0.06] dark:focus-visible:bg-white/[0.07]',
        danger ? 'text-rose-600 dark:text-rose-400' : 'text-ink',
        className,
      )}
      {...props}
    >
      {Icon ? <Icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  )
}

export function DropdownSeparator() {
  return <div className="-mx-1 my-1 h-px bg-line" role="separator" />
}

export function DropdownLabel({ children }) {
  return <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">{children}</p>
}
