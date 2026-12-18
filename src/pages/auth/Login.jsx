import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, LogIn, Sparkles } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Button, Field, Input } from '../../components/ui'
import { firstName } from '../../lib/utils'
import AuthLayout from './AuthLayout'
import { PasswordInput } from './PasswordInput'

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})

const DEMO = { email: 'demo@nexus.app', password: 'Demo1234!' }

export default function Login() {
  const { login } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [formError, setFormError] = useState('')
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  const from = location.state?.from?.pathname
    ? `${location.state.from.pathname}${location.state.from.search || ''}`
    : '/dashboard'

  const onSubmit = async (values) => {
    setFormError('')
    try {
      const data = await login(values.email, values.password)
      toast.success(`Welcome back, ${firstName(data.user.name)}!`)
      navigate(from, { replace: true })
    } catch (err) {
      setFormError(err.message || 'Unable to sign in. Please try again.')
    }
  }

  const fillDemo = () => {
    setValue('email', DEMO.email, { shouldValidate: true })
    setValue('password', DEMO.password, { shouldValidate: true })
    setFormError('')
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to continue to your workspace."
      footer={
        <>
          New to NEXUS?{' '}
          <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError ? (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[13px] text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <Field label="Email address" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@company.com" invalid={!!errors.email} {...register('email')} />
        </Field>

        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="current-password" placeholder="Enter your password" invalid={!!errors.password} {...register('password')} />
        </Field>

        <div className="flex justify-end">
          <Link to="/forgot-password" className="focus-ring rounded text-[13px] font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={LogIn}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-5 rounded-xl border border-dashed border-line bg-surface-sunken p-3.5">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-ink">Explore with the demo account</p>
            <p className="mt-0.5 break-all font-mono text-[12px] text-ink-muted">
              {DEMO.email} · {DEMO.password}
            </p>
          </div>
          <button
            type="button"
            onClick={fillDemo}
            className="focus-ring shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-[12px] font-medium text-ink shadow-xs transition-colors hover:bg-surface-sunken"
          >
            Fill
          </button>
        </div>
      </div>
    </AuthLayout>
  )
}
