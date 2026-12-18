import Link from 'next/link'
import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { formatDate } from '@/lib/utils'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { addContact } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Contacts' }
const PAGE = 50

export default async function ContactsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error, sp, one } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireCapability('viewContacts')
  const q = (one(sp.q) ?? '').trim().slice(0, 100)
  const tag = (one(sp.tag) ?? '').trim().slice(0, 40)
  const page = Math.max(0, Number(one(sp.page) ?? 0) || 0)

  let query = supabase
    .from('contacts')
    .select('id, full_name, email, phone, tags, source, created_at, last_contacted_at', { count: 'exact' })
    .eq('business_id', business.id)
    .order('created_at', { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE - 1)
  if (q) {
    const safe = q.replace(/[%,()*\\]/g, ' ')
    query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`)
  }
  if (tag) query = query.contains('tags', [tag])
  const { data: contacts, count } = await query
  const ids = (contacts ?? []).map((c) => c.id)
  const { data: consent } = ids.length
    ? await supabase.from('contact_consent_status').select('contact_id, decision').in('contact_id', ids).eq('channel', 'email').eq('purpose', 'marketing')
    : { data: [] }
  const consentBy = new Map((consent ?? []).map((c) => [c.contact_id, c.decision]))
  const total = count ?? 0

  return (
    <div>
      <PageHeader
        title="Contacts"
        subtitle={`${total.toLocaleString()} private contacts. Only your team can see them.`}
        actions={can(role, 'exportContacts') ? <a href="/api/contacts/export" className="btn-secondary">Export CSV</a> : undefined}
      />
      <Flash ok={ok} error={error} />

      <form className="mb-4 flex gap-2" method="get">
        <input name="q" defaultValue={q} placeholder="Search name, email or phone" className="input" />
        {tag && <input type="hidden" name="tag" value={tag} />}
        <button className="btn-secondary">Search</button>
      </form>
      {tag && <p className="mb-4 text-sm">Filtered by tag <Badge tone="blue">{tag}</Badge> <Link href="/biz/contacts" className="ml-2 text-brand-600">clear</Link></p>}

      <div className="card mb-6 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-100 text-xs text-gray-500 uppercase">
            <tr><th className="p-3">Name</th><th className="p-3">Email / phone</th><th className="p-3">Email marketing</th><th className="p-3">Added</th></tr>
          </thead>
          <tbody>
            {(contacts ?? []).map((c) => {
              const d = consentBy.get(c.id)
              return (
                <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="p-3"><Link href={`/biz/contacts/${c.id}`} className="font-medium text-gray-900 hover:text-brand-700">{c.full_name || '(no name)'}</Link>
                    <div className="mt-1 flex flex-wrap gap-1">{(c.tags ?? []).map((t: string) => <Link key={t} href={`/biz/contacts?tag=${encodeURIComponent(t)}`}><Badge>{t}</Badge></Link>)}</div></td>
                  <td className="p-3 text-gray-600">{c.email}<div className="text-xs text-gray-400">{c.phone}</div></td>
                  <td className="p-3">{d === 'granted' ? <Badge tone="green">Opted in</Badge> : d === 'revoked' ? <Badge tone="red">Opted out</Badge> : <Badge>No permission</Badge>}</td>
                  <td className="p-3 text-gray-500">{formatDate(c.created_at, business.timezone)}<div className="text-xs text-gray-400">{c.source}</div></td>
                </tr>
              )
            })}
            {(contacts ?? []).length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-500">No contacts yet. Publish a fishbowl to start collecting.</td></tr>}
          </tbody>
        </table>
      </div>
      {total > PAGE && (
        <div className="mb-8 flex justify-between text-sm">
          {page > 0 ? <Link className="btn-secondary" href={`?q=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}&page=${page - 1}`}>← Newer</Link> : <span />}
          {(page + 1) * PAGE < total && <Link className="btn-secondary" href={`?q=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}&page=${page + 1}`}>Older →</Link>}
        </div>
      )}

      <details className="card">
        <summary className="cursor-pointer font-semibold">Add a contact manually</summary>
        <form action={addContact} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="full_name">Name</label><input id="full_name" name="full_name" maxLength={120} className="input" /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" maxLength={254} className="input" /></div>
          <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" maxLength={32} className="input" /></div>
          <div><label className="label" htmlFor="tags">Tags (comma separated)</label><input id="tags" name="tags" className="input" placeholder="buyer, open-house" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" rows={2} maxLength={4000} className="input" /></div>
          <div className="space-y-2 rounded-xl bg-gray-50 p-4 sm:col-span-2">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent_email" className="mt-1" /> The customer told me they want marketing email from us.</label>
            <input name="consent_note" maxLength={300} className="input" placeholder="How/when? e.g. 'Asked at counter 12/18, wrote email on sign-in sheet'" />
            <p className="help">Leave unchecked if you are not sure. Contacts without permission are never emailed marketing.</p>
          </div>
          <div className="sm:col-span-2"><SubmitButton>Add contact</SubmitButton></div>
        </form>
      </details>
    </div>
  )
}
