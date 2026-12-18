import Link from 'next/link'
import { requirePlatformAdmin } from '@/lib/platform'
import { PageHeader } from '@/components/PageHeader'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { BusinessTable, type BusinessRow } from '../BusinessTable'

export const metadata = { title: 'Businesses' }
const PAGE = 50

export default async function AdminBusinesses({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error, sp, one } = await flashFrom(searchParams)
  const q = (one(sp.q) ?? '').slice(0, 100)
  const page = Math.max(1, Number.parseInt(one(sp.page) ?? '1', 10) || 1)
  const { supabase } = await requirePlatformAdmin()
  const { data, error: loadError } = await supabase.rpc('admin_list_businesses', {
    p_search: q || null,
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  })
  if (loadError) throw new Error('Could not load businesses')
  const rows = (data ?? []) as BusinessRow[]
  const total = rows[0] ? Number(rows[0].total) : 0
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const href = (p: number) => `/admin/businesses?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`
  return (
    <div>
      <PageHeader title="Businesses" subtitle={`${total.toLocaleString()} ${q ? 'matching' : 'total'}`} />
      <Flash ok={ok} error={error} />
      <form className="mb-6 flex gap-2" action="/admin/businesses">
        <input name="q" defaultValue={q} className="input max-w-sm" placeholder="Search name, slug or member email" aria-label="Search businesses" />
        <button className="btn-secondary">Search</button>
        {q && <Link href="/admin/businesses" className="btn-secondary">Clear</Link>}
      </form>
      <BusinessTable rows={rows} />
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-gray-500">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn-secondary" href={href(page - 1)}>← Previous</Link>}
            {page < pages && <Link className="btn-secondary" href={href(page + 1)}>Next →</Link>}
          </div>
        </div>
      )}
    </div>
  )
}
