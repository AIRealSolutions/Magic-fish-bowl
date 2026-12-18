import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { formatDate } from '@/lib/utils'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { createOffer, redeemCode, toggleOffer } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Offers' }

export default async function OffersPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireCapability('redeemOffers')
  const { data: offers } = await supabase
    .from('offers')
    .select('id, title, description, expires_at, max_claims, is_active, offer_claims(count)')
    .eq('business_id', business.id)
    .order('created_at', { ascending: false })
  const builder = can(role, 'buildMarketing')

  return (
    <div>
      <PageHeader title="Private offers" subtitle="Incentives for your own customers. Never listed publicly." />
      <Flash ok={ok} error={error} />
      <form action={redeemCode} className="card mb-8 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="label" htmlFor="code">Redeem a customer code</label>
          <input id="code" name="code" required maxLength={16} className="input font-mono uppercase" placeholder="A1B2C3D4" autoComplete="off" />
        </div>
        <SubmitButton>Redeem</SubmitButton>
      </form>

      <div className="mb-8 space-y-3">
        {(offers ?? []).map((o) => {
          const claimed = (o.offer_claims as unknown as { count: number }[])?.[0]?.count ?? 0
          return (
            <div key={o.id} className="card flex items-center justify-between gap-4">
              <div>
                <div className="font-semibold">{o.title} {o.is_active ? <Badge tone="green">Active</Badge> : <Badge>Paused</Badge>}</div>
                {o.description && <div className="text-sm text-gray-500">{o.description}</div>}
                <div className="mt-1 text-xs text-gray-400">
                  {claimed} issued{o.max_claims ? ` of ${o.max_claims}` : ''} · {o.expires_at ? `expires ${formatDate(o.expires_at, business.timezone)}` : 'no expiry'}
                </div>
              </div>
              {builder && (
                <form action={toggleOffer}>
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="active" value={String(!o.is_active)} />
                  <SubmitButton className="btn-secondary">{o.is_active ? 'Pause' : 'Activate'}</SubmitButton>
                </form>
              )}
            </div>
          )
        })}
        {(offers ?? []).length === 0 && <p className="text-sm text-gray-500">No offers yet.</p>}
      </div>

      {builder && (
        <form action={createOffer} className="card grid gap-4 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">New offer</h2>
          <div className="sm:col-span-2"><label className="label" htmlFor="title">Title</label><input id="title" name="title" required maxLength={120} className="input" placeholder="Free home valuation" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="description">Description</label><input id="description" name="description" maxLength={1000} className="input" /></div>
          <div><label className="label" htmlFor="expires_at">Expires</label><input id="expires_at" name="expires_at" type="date" className="input" /></div>
          <div><label className="label" htmlFor="max_claims">Max codes</label><input id="max_claims" name="max_claims" type="number" min={1} className="input" placeholder="Unlimited" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="terms">Terms</label><textarea id="terms" name="terms" rows={2} maxLength={1000} className="input" placeholder="One per household. Not valid with other offers." /></div>
          <div className="sm:col-span-2"><SubmitButton>Create offer</SubmitButton></div>
        </form>
      )}
    </div>
  )
}
