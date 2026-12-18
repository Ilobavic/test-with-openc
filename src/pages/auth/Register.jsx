import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, Check, UserPlus } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Button, Field, Input } from '../../components/ui'
import { firstName } from '../../lib/utils'
import AuthLayout from './AuthLayout'
import { PasswordInput } from './PasswordInput'

const schema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name is too long'),
    email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
    workspaceName: z.string().trim().max(60, 'Workspace name is too long').optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Za-z]/, 'Password must include a letter')
      .regex(/[0-9]/, 'Password must include a number'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export default function Register() {
  const { register: registerUser } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [formError, setFormError] = useState('')
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', workspaceName: '', password: '', confirmPassword: '' },
  })

  const password = watch('password') || ''
  const rules = [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'Includes a letter', ok: /[A-Za-z]/.test(password) },
    { label: 'Includes a number', ok: /[0-9]/.test(password) },
  ]

  const onSubmit = async (values) => {
    setFormError('')
    try {
      const data = await registerUser({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        workspaceName: values.workspaceName?.trim() || undefined,
      })
      toast.success(`Welcome to NEXUS, ${firstName(data.user.name)}!`)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setFormError(err.message || 'Unable to create your account. Please try again.')
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start managing projects and collaborating with your team in minutes."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400">
            Sign in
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

        <Field label="Full name" htmlFor="name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" placeholder="Alex Morgan" invalid={!!errors.name} {...register('name')} />
        </Field>

        <Field label="Work email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@company.com" invalid={!!errors.email} {...register('email')} />
        </Field>

        <Field label="Workspace name" htmlFor="workspaceName" error={errors.workspaceName?.message} optional hint="We'll create this workspace for you. You can rename it later.">
          <Input id="workspaceName" autoComplete="organization" placeholder="e.g. Acme Product Team" invalid={!!errors.workspaceName} {...register('workspaceName')} />
        </Field>

        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" placeholder="Create a strong password" invalid={!!errors.password} {...register('password')} />
        </Field>

        {password ? (
          <ul className="grid grid-cols-3 gap-1.5" aria-label="Password requirements">
            {rules.map((r) => (
              <li
                key={r.label}
                className={`flex items-center gap-1 text-[11.5px] ${r.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink-faint'}`}
              >
                <Check className={`h-3 w-3 shrink-0 ${r.ok ? 'opacity-100' : 'opacity-40'}`} aria-hidden="true" />
                {r.label}
              </li>
            ))}
          </ul>
        ) : null}

        <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
          <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="Repeat your password" invalid={!!errors.confirmPassword} {...register('confirmPassword')} />
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={UserPlus}>
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>

        <p className="text-center text-[12px] leading-relaxed text-ink-faint">
          By creating an account you agree to use NEXUS responsibly and keep your login details secure.
        </p>
      </form>
    </AuthLayout>
  )
}
