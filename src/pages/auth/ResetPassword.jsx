import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, CheckCircle2, KeyRound } from 'lucide-react'
import { api } from '../../lib/api'
import { useToast } from '../../context/ToastContext'
import { Button, Field } from '../../components/ui'
import AuthLayout from './AuthLayout'
import { PasswordInput } from './PasswordInput'

const schema = z
  .object({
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

export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const navigate = useNavigate()
  const { toast } = useToast()
  const [done, setDone] = useState(false)
  const [formError, setFormError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirmPassword: '' } })

  const onSubmit = async (values) => {
    setFormError('')
    try {
      await api.post('/auth/reset-password', { token, password: values.password }, { auth: false })
      setDone(true)
      toast.success('Password updated. You can sign in now.')
    } catch (err) {
      setFormError(err.message || 'This reset link is invalid or has expired.')
    }
  }

  if (!token) {
    return (
      <AuthLayout title="Reset link missing" subtitle="This page needs a valid password reset link.">
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>The link is missing its reset token. Request a new link to continue.</p>
          </div>
        </div>
        <Button className="mt-4 w-full" onClick={() => navigate('/forgot-password')} icon={KeyRound}>
          Request a new reset link
        </Button>
      </AuthLayout>
    )
  }

  if (done) {
    return (
      <AuthLayout title="Password updated" subtitle="Your password has been changed successfully.">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center dark:border-emerald-500/25 dark:bg-emerald-500/10">
          <CheckCircle2 className="mx-auto mb-2.5 h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <p className="text-sm text-ink-muted">You can now sign in with your new password. Any invite tied to this account is now active.</p>
        </div>
        <Button className="mt-5 w-full" size="lg" onClick={() => navigate('/login', { replace: true })}>
          Continue to sign in
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Make it at least 8 characters and include a letter and a number."
      footer={
        <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError ? (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[13px] text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}
        <Field label="New password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" placeholder="Enter a new password" invalid={!!errors.password} {...register('password')} />
        </Field>
        <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
          <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="Repeat your new password" invalid={!!errors.confirmPassword} {...register('confirmPassword')} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting} icon={KeyRound}>
          {isSubmitting ? 'Updating password…' : 'Update password'}
        </Button>
      </form>
    </AuthLayout>
  )
}
