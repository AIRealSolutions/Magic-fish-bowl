import { requireCapability } from '@/lib/tenant'
import { config } from '@/lib/config'
import { PLANS, type Plan } from '@/lib/stripe'
import { formatDate } from '@/lib/utils'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Billing' }

export default async function BillingPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error, sp } = await flashFrom(searchParams)
  const { business: b } = await requireCapability('manageBilling')
  if (!config.billingEnabled || b.subscription_status === 'unmanaged') {
    return (
      <div>
        <PageHeader title="Billing" />
        <div className="card text-sm text-gray-600">Billing is not managed in this workspace. All features are available.</div>
      </div>
    )
  }
  const hasSub = !!b.stripe_subscription_id && b.subscription_status !== 'canceled'
  return (
    <div>
      <PageHeader title="Billing" subtitle="Your card is only charged after you choose a plan." />
      <Flash ok={sp.success ? 'Thanks! Your subscription is being activated.' : ok} error={error} />
      <div className="card mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-sm text-gray-500">Current plan</div>
          <div className="text-xl font-bold">{PLANS[b.plan].label} <Badge tone={b.subscription_status === 'active' ? 'green' : b.subscription_status === 'trialing' ? 'blue' : 'red'}>{b.subscription_status}</Badge></div>
          {b.subscription_status === 'trialing' && b.trial_ends_at && <div className="text-sm text-gray-500">Free trial ends {formatDate(b.trial_ends_at, b.timezone)}. Your fishbowls keep collecting after; sending requires a plan.</div>}
        </div>
        {b.stripe_customer_id && (
          <form action="/api/billing/portal" method="post"><button className="btn-secondary">Manage payment &amp; invoices</button></form>
        )}
      </div>
      {!hasSub && (
        <div className="grid gap-6 md:grid-cols-3">
          {(Object.keys(PLANS) as Plan[]).map((k) => (
            <form key={k} action="/api/billing/checkout" method="post" className="card flex flex-col">
              <input type="hidden" name="plan" value={k} />
              <div className="text-lg font-bold">{PLANS[k].label}</div>
              <div className="my-2 text-3xl font-extrabold">${PLANS[k].price}<span className="text-sm font-normal text-gray-400">/mo</span></div>
              <ul className="mb-6 flex-1 space-y-1 text-sm text-gray-600">{PLANS[k].features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
              <button className="btn-primary">Choose {PLANS[k].label}</button>
            </form>
          ))}
        </div>
      )}
    </div>
  )
}
