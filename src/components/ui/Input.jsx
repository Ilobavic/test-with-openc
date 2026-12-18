import { forwardRef, useId } from 'react'
import { AlertCircle, ChevronDown, Search, X } from 'lucide-react'
import { cn } from '../../lib/utils'

export const Input = forwardRef(function Input({ className, invalid, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'input-base',
        invalid && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
        className,
      )}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )
})

export const Textarea = forwardRef(function Textarea({ className, invalid, rows = 3, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(
        'input-base h-auto min-h-[76px] resize-y py-2 leading-relaxed',
        invalid && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
        className,
      )}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )
})

export const Select = forwardRef(function Select({ className, children, invalid, ...props }, ref) {
  return (
    <div className={cn('relative', className)}>
      <select
        ref={ref}
        className={cn(
          'input-base cursor-pointer appearance-none pr-8',
          invalid && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
        )}
        aria-invalid={invalid || undefined}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
    </div>
  )
})

/**
 * Accessible field wrapper: label + control + hint/error.
 * Works with react-hook-form by spreading `register()` onto the control.
 */
export function Field({ label, htmlFor, hint, error, required, children, className, optional }) {
  const autoId = useId()
  const id = htmlFor || autoId
  return (
    <div className={cn('min-w-0', className)}>
      {label ? (
        <label htmlFor={id} className="label-base">
          {label}
          {optional ? <span className="ml-1 font-normal text-ink-faint">(optional)</span> : null}
          {required ? <span className="ml-0.5 text-rose-500" aria-hidden="true">*</span> : null}
        </label>
      ) : null}
      {typeof children === 'function' ? children(id) : children}
      {error ? (
        <p className="mt-1.5 flex items-start gap-1 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-faint">{hint}</p>
      ) : null}
    </div>
  )
}

export const SearchInput = forwardRef(function SearchInput(
  { value, onChange, placeholder = 'Search…', className, onClear, 'aria-label': ariaLabel = 'Search' },
  ref,
) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="input-base pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            if (onClear) onClear()
            else if (onChange) onChange({ target: { value: '' } })
          }}
          className="focus-ring absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint transition-colors hover:bg-surface-sunken hover:text-ink"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  )
})
