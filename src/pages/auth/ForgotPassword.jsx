import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, CheckCircle2, KeyRound, Mail } from 'lucide-react'
import { api } from '../../lib/api'
import { Button, Field, Input } from '../../components/ui'
import AuthLayout from './AuthLayout'

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
})

export default function ForgotPassword() {
  const [result, setResult] = useState(null)
  const [requesting, setRequesting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } })

  const onSubmit = async (values) => {
    setRequesting(true)
    try {
      const data = await api.post('/auth/forgot-password', { email: values.email.trim() }, { auth: false })
      setResult({ message: data.message || 'If an account exists for that email, a reset link has been created.', devResetUrl: data.devResetUrl })
    } catch (err) {
      setResult({ message: '', error: err.message || 'Something went wrong. Please try again.' })
    } finally {
      setRequesting(false)
    }
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter the email associated with your account and we'll create a link to reset your password."
      footer={
        <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to sign in
        </Link>
      }
    >
      {result ? (
        <div className="space-y-4">
          {result.error ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
              {result.error}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/10">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <div>
                    <p className="text-[13.5px] font-semibold text-ink">Check your inbox</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">{result.message}</p>
                  </div>
                </div>
              </div>
              {result.devResetUrl ? (
                <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-4 text-[13px] dark:border-amber-500/30 dark:bg-amber-500/10">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">Development mode</p>
                  <p className="mt-1 leading-relaxed text-amber-900/80 dark:text-amber-200/80">
                    No email provider is configured, so the reset link is shown here instead of being emailed. Links expire after 30 minutes.
                  </p>
                  <Link
                    to={result.devResetUrl}
                    className="focus-ring mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-amber-700"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Open reset password page
                  </Link>
                </div>
              ) : null}
            </>
          )}
          <Button variant="secondary" className="w-full" onClick={() => setResult(null)} icon={Mail}>
            Use a different email
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Email address" htmlFor="email" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" placeholder="you@company.com" invalid={!!errors.email} {...register('email')} />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={requesting} icon={Mail}>
            {requesting ? 'Creating reset link…' : 'Send reset link'}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
