import Link from 'next/link'
import { requirePlatformAdmin } from '@/lib/platform'
import { PageHeader } from '@/components/PageHeader'
import { BusinessTable, type BusinessRow } from './BusinessTable'

export const metadata = { title: 'Overview' }

interface Stats {
  businesses: number; active: number; trialing: number; past_due: number; canceled: number
  unmanaged: number; suspended: number; users: number; contacts: number; submissions_30d: number; new_businesses_30d: number
}

export default async function AdminOverview() {
  const { supabase } = await requirePlatformAdmin()
  const [{ data: statsRows, error }, { data: recent }] = await Promise.all([
    supabase.rpc('admin_stats'),
    supabase.rpc('admin_list_businesses', { p_search: null, p_limit: 8, p_offset: 0 }),
  ])
  if (error) throw new Error('Could not load platform stats')
  const s = (statsRows as Stats[])[0]
  const tiles: [string, number, string?][] = [
    ['Businesses', s.businesses, `${s.new_businesses_30d} new in 30 days`],
    ['Paying', s.active, `${s.past_due} past due`],
    ['On trial', s.trialing],
    ['Canceled', s.canceled],
    ['Suspended', s.suspended],
    ['User accounts', s.users],
    ['Contacts captured', s.contacts],
    ['Sign-ups (30 days)', s.submissions_30d],
  ]
  return (
    <div>
      <PageHeader title="Platform overview" subtitle="Every business on this installation. Customer records stay private to each business." />
      <div className="mb-10 grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="card">
            <div className="text-xs font-medium text-gray-500">{label}</div>
            <div className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{Number(value).toLocaleString()}</div>
            {sub && <div className="mt-1 text-xs text-gray-400">{sub}</div>}
          </div>
        ))}
      </div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Newest businesses</h2>
        <Link href="/admin/businesses" className="text-sm text-brand-700 hover:underline">All businesses →</Link>
      </div>
      <BusinessTable rows={(recent ?? []) as BusinessRow[]} />
    </div>
  )
}
