import Link from 'next/link'
import { requireCapability } from '@/lib/tenant'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { formatDate } from '@/lib/utils'
import { createFishbowl } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Fishbowls' }

export default async function FishbowlsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business } = await requireCapability('buildMarketing')
  const { data: bowls } = await supabase
    .from('fishbowls')
    .select('id, name, slug, status, location_label, published_at, fishbowl_submissions(count)')
    .eq('business_id', business.id)
    .order('created_at', { ascending: false })

  return (
    <div>
      <PageHeader title="Fishbowls" subtitle="Branded sign-up forms with a QR code for your counter, open house, event or website." />
      <Flash ok={ok} error={error} />
      <form action={createFishbowl} className="card mb-8 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="name">New fishbowl name</label>
          <input id="name" name="name" required maxLength={120} className="input" placeholder="Front counter" />
        </div>
        <div>
          <label className="label" htmlFor="location_label">Where will it be used? <span className="text-gray-400">(optional)</span></label>
          <input id="location_label" name="location_label" maxLength={120} className="input" placeholder="Saturday open house, 12 Oak St" />
        </div>
        <SubmitButton>Create</SubmitButton>
      </form>
      <div className="space-y-3">
        {(bowls ?? []).length === 0 && <p className="text-sm text-gray-500">No fishbowls yet. Create one above.</p>}
        {(bowls ?? []).map((b) => {
          const count = (b.fishbowl_submissions as unknown as { count: number }[])?.[0]?.count ?? 0
          return (
            <Link key={b.id} href={`/biz/fishbowls/${b.id}`} className="card flex items-center justify-between gap-4 hover:border-brand-200">
              <div className="min-w-0">
                <div className="truncate font-semibold text-gray-900">{b.name}</div>
                <div className="truncate text-xs text-gray-500">{b.location_label ?? `/f/${b.slug}`}</div>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-sm text-gray-500">
                <span>{count} sign-ups</span>
                {b.status === 'published' ? <Badge tone="green">Live · {formatDate(b.published_at)}</Badge> : <Badge>{b.status}</Badge>}
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
