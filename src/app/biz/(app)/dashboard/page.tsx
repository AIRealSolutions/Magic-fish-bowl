import Link from 'next/link'
import { CheckCircle2, Circle } from 'lucide-react'
import { requireTenant } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { config } from '@/lib/config'
import { isoDaysAgo } from '@/lib/utils'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Dashboard' }

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireTenant()
  const since = isoDaysAgo(30)
  const head = { count: 'exact' as const, head: true }

  const [subs30, subsAll, bowls, consented, domains, campaigns] = await Promise.all([
    supabase.from('fishbowl_submissions').select('id', head).eq('business_id', business.id).gte('created_at', since),
    supabase.from('fishbowl_submissions').select('id', head).eq('business_id', business.id),
    supabase.from('fishbowls').select('id', head).eq('business_id', business.id).eq('status', 'published'),
    can(role, 'viewContacts')
      ? supabase.from('contact_consent_status').select('contact_id', head).eq('business_id', business.id)
          .eq('channel', 'email').eq('purpose', 'marketing').eq('decision', 'granted')
      : Promise.resolve({ count: null }),
    supabase.from('business_domains').select('id', head).eq('business_id', business.id).eq('status', 'active'),
    can(role, 'viewCampaigns')
      ? supabase.from('campaigns').select('id', head).eq('business_id', business.id).eq('status', 'sent')
      : Promise.resolve({ count: null }),
  ])
  const contacts = can(role, 'viewContacts')
    ? (await supabase.from('contacts').select('id', head).eq('business_id', business.id)).count
    : null

  const stats = [
    { label: 'Sign-ups (30 days)', value: subs30.count ?? 0 },
    { label: 'Total sign-ups', value: subsAll.count ?? 0 },
    ...(contacts !== null ? [{ label: 'Contacts', value: contacts }] : []),
    ...(consented.count !== null ? [{ label: 'Email opted in', value: consented.count ?? 0 }] : []),
    { label: 'Live fishbowls', value: bowls.count ?? 0 },
    ...(campaigns.count !== null ? [{ label: 'Campaigns sent', value: campaigns.count ?? 0 }] : []),
  ]

  const steps = [
    { done: !!business.postal_address, label: 'Add your postal address', href: '/biz/settings' },
    { done: (bowls.count ?? 0) > 0, label: 'Publish your first fishbowl', href: '/biz/fishbowls' },
    { done: (subsAll.count ?? 0) > 0, label: 'Print the QR code and collect your first sign-up', href: '/biz/fishbowls' },
    ...(config.mode === 'multi' ? [{ done: (domains.count ?? 0) > 0, label: 'Connect your own domain (optional)', href: '/biz/settings#domains' }] : []),
    { done: (campaigns.count ?? 0) > 0, label: 'Send your first campaign', href: '/biz/campaigns' },
  ]

  return (
    <div>
      <PageHeader title={business.name} subtitle="Your business. Your customers. Your data." />
      <Flash ok={ok} error={error} />
      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <div className="text-3xl font-bold text-gray-900">{s.value.toLocaleString()}</div>
            <div className="mt-1 text-sm text-gray-500">{s.label}</div>
          </div>
        ))}
      </div>
      <div className="card">
        <h2 className="mb-4 font-semibold text-gray-900">Getting started</h2>
        <ul className="space-y-3">
          {steps.map((s) => (
            <li key={s.label}>
              <Link href={s.href} className="flex items-center gap-3 text-sm hover:text-brand-700">
                {s.done ? <CheckCircle2 className="h-5 w-5 text-green-500" /> : <Circle className="h-5 w-5 text-gray-300" />}
                <span className={s.done ? 'text-gray-400 line-through' : 'text-gray-700'}>{s.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
