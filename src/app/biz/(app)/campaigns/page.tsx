import Link from 'next/link'
import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { formatDateTime } from '@/lib/utils'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { createCampaign } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Campaigns' }

const TONE = { draft: 'gray', scheduled: 'blue', sending: 'yellow', sent: 'green', canceled: 'red' } as const

export default async function CampaignsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireCapability('viewCampaigns')
  const { data: campaigns } = await supabase
    .from('campaigns')
    .select('id, name, status, subject, scheduled_at, completed_at, created_at')
    .eq('business_id', business.id)
    .order('created_at', { ascending: false })

  return (
    <div>
      <PageHeader title="Campaigns" subtitle="Email only the contacts who said yes. Every message includes your address and one-click unsubscribe." />
      <Flash ok={ok} error={error} />
      {can(role, 'buildMarketing') && (
        <form action={createCampaign} className="card mb-8 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1"><label className="label" htmlFor="name">New campaign</label><input id="name" name="name" required maxLength={120} className="input" placeholder="December new listings" /></div>
          <SubmitButton>Create draft</SubmitButton>
        </form>
      )}
      <div className="space-y-3">
        {(campaigns ?? []).map((c) => (
          <Link key={c.id} href={`/biz/campaigns/${c.id}`} className="card flex items-center justify-between gap-4 hover:border-brand-200">
            <div className="min-w-0">
              <div className="truncate font-semibold">{c.name}</div>
              <div className="truncate text-xs text-gray-500">{c.subject || '(no subject yet)'}</div>
            </div>
            <div className="shrink-0 text-right text-xs text-gray-500">
              <Badge tone={TONE[c.status as keyof typeof TONE]}>{c.status}</Badge>
              <div className="mt-1">{formatDateTime(c.completed_at ?? c.scheduled_at ?? c.created_at, business.timezone)}</div>
            </div>
          </Link>
        ))}
        {(campaigns ?? []).length === 0 && <p className="text-sm text-gray-500">No campaigns yet.</p>}
      </div>
    </div>
  )
}
