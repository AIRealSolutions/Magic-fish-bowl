import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowRight, CheckCircle2, QrCode, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { config } from '@/lib/config'
import { createAdminClient } from '@/lib/supabase/server'
import { PLANS } from '@/lib/stripe'
import { Logo } from '@/components/Logo'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  // Dedicated install: the domain belongs to one business, so "/" is its fishbowl.
  if (config.mode === 'single') {
    const { data } = await createAdminClient()
      .from('fishbowls')
      .select('slug')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    redirect(data?.slug ? `/f/${data.slug}` : '/biz')
  }

  const name = config.appName
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-50 border-b border-gray-100 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-xl text-brand-700">
            <Logo name={name} />
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-gray-600 md:flex">
            <a href="#how" className="hover:text-brand-600">How it works</a>
            <a href="#pricing" className="hover:text-brand-600">Pricing</a>
            <Link href="/biz?login=1" className="hover:text-brand-600">Sign in</Link>
          </nav>
          <Link href="/biz" className="btn-primary">Get started</Link>
        </div>
      </header>

      <section className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-fish-indigo pt-20 pb-24">
        <div className="relative mx-auto max-w-4xl px-4 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-white/20 px-4 py-1.5 text-sm font-medium text-white">
            <Sparkles className="h-4 w-4 text-yellow-300" /> The business-card fishbowl, reinvented
          </div>
          <h1 className="mb-6 text-4xl font-extrabold tracking-tight text-white sm:text-5xl md:text-6xl">
            Your AI marketing department
            <span className="block text-yellow-300">for the customers you already have</span>
          </h1>
          <p className="mx-auto mb-10 max-w-2xl text-lg text-brand-100">
            Capture every walk-in, open-house visitor, event guest and caller with a QR code or link. Follow up with
            permission. Bring them back. Your business. Your customers. Your data.
          </p>
          <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link href="/biz" className="btn-primary px-8 py-4 text-base shadow-lg">
              Start free trial <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/biz?login=1" className="inline-flex items-center rounded-xl border-2 border-white/40 bg-white/10 px-8 py-4 font-semibold text-white hover:bg-white/20">
              Sign in
            </Link>
          </div>
          <p className="mt-4 text-sm text-brand-200">{config.trialDays}-day free trial · No credit card to start</p>
        </div>
      </section>

      <section id="how" className="bg-gray-50 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="mb-12 text-center text-3xl font-bold text-gray-900">Capture. Connect. Retain. Grow.</h2>
          <div className="grid gap-8 md:grid-cols-3">
            {[
              { icon: <QrCode className="h-8 w-8 text-brand-600" />, title: 'Put out your fishbowl', desc: 'Create a branded sign-up form in minutes. Print the QR code for your counter, open house or event, or share the link.' },
              { icon: <Users className="h-8 w-8 text-fish-coral" />, title: 'Build your private list', desc: 'Every sign-up lands in your own CRM with a record of exactly what they agreed to. Nobody else can see it.' },
              { icon: <Sparkles className="h-8 w-8 text-fish-purple" />, title: 'Follow up and grow', desc: 'Send approved campaigns and private offers to people who said yes. One-click unsubscribe is built in.' },
            ].map((s) => (
              <div key={s.title} className="card text-center">
                <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100">{s.icon}</div>
                <h3 className="mb-2 text-lg font-bold text-gray-900">{s.title}</h3>
                <p className="text-sm text-gray-500">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-2">
          <div>
            <div className="mb-3 text-sm font-semibold tracking-widest text-brand-600 uppercase">Standalone and private</div>
            <h2 className="mb-5 text-3xl font-bold text-gray-900">Your customers stay yours</h2>
            <p className="mb-6 text-gray-500">
              {name} is not a marketplace or a shared network. There is no consumer app, no public directory and no data shared
              between businesses. Use our hosted service on your own domain, or run a dedicated copy with its own database.
            </p>
            <ul className="space-y-3">
              {[
                'Private CRM per business, isolated at the database level',
                'Consent recorded per channel, with the exact wording shown',
                'Use your own domain for capture pages (e.g. join.yourbusiness.com)',
                'Export your data any time; cancel any time',
                'Team roles: owner, manager, marketer, staff, analyst',
              ].map((t) => (
                <li key={t} className="flex items-start gap-3 text-sm text-gray-700">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-500" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="card flex flex-col items-center gap-4 py-12 text-center">
            <ShieldCheck className="h-16 w-16 text-brand-600" />
            <p className="text-lg font-semibold">Your business. Your customers. Your data.</p>
          </div>
        </div>
      </section>

      <section id="pricing" className="bg-gray-50 py-20">
        <div className="mx-auto max-w-5xl px-4">
          <div className="mb-12 text-center">
            <h2 className="mb-3 text-3xl font-bold text-gray-900">Simple pricing</h2>
            <p className="text-gray-500">Start with a free trial. Add a card only when you decide to continue.</p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {(Object.keys(PLANS) as (keyof typeof PLANS)[]).map((k) => {
              const p = PLANS[k]
              const hi = k === 'pro'
              return (
                <div key={k} className={`card relative border-2 ${hi ? 'border-brand-500 shadow-xl' : 'border-gray-200'}`}>
                  {hi && <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-600 px-4 py-0.5 text-xs font-bold text-white">Most popular</div>}
                  <div className="text-lg font-bold">{p.label}</div>
                  <div className="text-sm text-gray-500">{p.blurb}</div>
                  <div className="my-4 text-3xl font-extrabold">${p.price}<span className="text-sm font-normal text-gray-400">/mo</span></div>
                  <ul className="mb-6 space-y-2">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2 text-sm text-gray-600"><CheckCircle2 className="mt-0.5 h-4 w-4 text-green-500" />{f}</li>
                    ))}
                  </ul>
                  <Link href="/biz" className={hi ? 'btn-primary w-full' : 'btn-secondary w-full'}>Start free trial</Link>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-100 py-10 text-center text-sm text-gray-500">
        <div className="mb-3 flex justify-center gap-6">
          <Link href="/privacy" className="hover:text-gray-700">Privacy</Link>
          <Link href="/terms" className="hover:text-gray-700">Terms</Link>
        </div>
        © {new Date().getFullYear()} {name}
      </footer>
    </div>
  )
}
