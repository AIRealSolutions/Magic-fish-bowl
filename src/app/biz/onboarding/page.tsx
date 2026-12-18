import { redirect } from 'next/navigation'
import { config } from '@/lib/config'
import { getMemberships, getUser } from '@/lib/tenant'
import { CATEGORIES, TIMEZONES } from '@/lib/utils'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { SubmitButton } from '@/components/SubmitButton'
import { Logo } from '@/components/Logo'
import { createBusiness } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Set up your business' }

export default async function OnboardingPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getUser()
  if (!user) redirect('/biz?login=1')
  const memberships = await getMemberships()
  const { ok, error, sp } = await flashFrom(searchParams)
  if (memberships.length > 0 && !sp.new) redirect('/biz/dashboard')

  return (
    <main className="min-h-screen bg-gradient-to-b from-brand-50 to-white px-4 py-12">
      <div className="mx-auto max-w-lg">
        <div className="mb-8 text-center">
          <Logo name={config.appName} className="text-xl text-brand-700" />
          <h1 className="mt-4 text-2xl font-bold text-gray-900">Set up your business</h1>
          <p className="mt-1 text-sm text-gray-500">
            {config.mode === 'single'
              ? 'This is your private workspace. You will be its owner.'
              : `Your contacts are private to your business. ${config.billingEnabled ? `Free for ${config.trialDays} days, no card needed.` : ''}`}
          </p>
        </div>
        <Flash ok={ok} error={error} />
        <form action={createBusiness} className="card space-y-4">
          <div>
            <label className="label" htmlFor="name">Business name</label>
            <input id="name" name="name" required maxLength={120} className="input" placeholder="Lightkeeper Realty" />
          </div>
          <div>
            <label className="label" htmlFor="category">Category</label>
            <select id="category" name="category" required className="input" defaultValue="">
              <option value="" disabled>Select…</option>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="postal_address">Business postal address</label>
            <input id="postal_address" name="postal_address" maxLength={300} className="input" placeholder="123 Market St, Wilmington, NC 28401" />
            <p className="help">Required in every marketing email by law. You can add it later in Settings.</p>
          </div>
          <div>
            <label className="label" htmlFor="timezone">Time zone</label>
            <select id="timezone" name="timezone" className="input" defaultValue="America/New_York">
              {TIMEZONES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <SubmitButton className="btn-primary w-full">Create business</SubmitButton>
        </form>
        <p className="mt-6 text-center text-xs text-gray-400">Joining someone else&apos;s team? Open the invitation link they sent you.</p>
      </div>
    </main>
  )
}
