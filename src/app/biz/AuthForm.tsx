'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/browser'
import { Logo } from '@/components/Logo'

type Mode = 'login' | 'signup' | 'forgot'

export default function AuthForm({ appName, defaultMode }: { appName: string; defaultMode: 'login' | 'signup' }) {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next')
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null
  const [mode, setMode] = useState<Mode>(defaultMode)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setInfo('')
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const supabase = createClient()
    setLoading(true)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        router.replace(safeNext ?? '/biz/dashboard')
        router.refresh()
        return
      }
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/biz/reset`,
        })
        if (error) throw error
        setInfo('If that email has an account, a reset link is on its way.')
        return
      }
      if (password.length < 10) throw new Error('Use at least 10 characters for your password.')
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext ?? '/biz/onboarding')}` },
      })
      if (error) throw error
      if (data.session) {
        router.replace(safeNext ?? '/biz/onboarding')
        router.refresh()
      } else {
        setInfo('Check your email to confirm your address, then come back to finish setting up.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-brand-50 to-white">
      <div className="px-6 pt-6">
        <Link href="/" className="text-sm text-gray-500 hover:text-gray-700">← Home</Link>
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pt-10 pb-16">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center">
            <Logo name={appName} className="text-xl text-brand-700" />
            <h1 className="mt-4 text-2xl font-bold text-gray-900">
              {mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Create your account' : 'Reset password'}
            </h1>
          </div>

          {mode !== 'forgot' && (
            <div className="mb-6 flex gap-1 rounded-xl bg-gray-100 p-1">
              {(['signup', 'login'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMode(m); setError(''); setInfo('') }}
                  className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${mode === m ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}
                >
                  {m === 'signup' ? 'Sign up' : 'Sign in'}
                </button>
              ))}
            </div>
          )}

          {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          {info && <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{info}</div>}

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required className="input" autoComplete="email" placeholder="you@business.com" />
            </div>
            {mode !== 'forgot' && (
              <div>
                <label className="label" htmlFor="password">Password</label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={mode === 'signup' ? 10 : 1}
                  className="input"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              </div>
            )}
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Continue' : 'Send reset link'}
            </button>
          </form>
          <div className="mt-4 text-center text-sm text-gray-500">
            {mode === 'login' && <button type="button" onClick={() => setMode('forgot')} className="hover:text-gray-700">Forgot password?</button>}
            {mode === 'forgot' && <button type="button" onClick={() => setMode('login')} className="hover:text-gray-700">← Back to sign in</button>}
          </div>
        </div>
      </div>
    </div>
  )
}
