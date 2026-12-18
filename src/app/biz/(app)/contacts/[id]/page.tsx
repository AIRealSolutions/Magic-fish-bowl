import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { formatDateTime } from '@/lib/utils'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { deleteContact, recordConsent, updateContact } from '../actions'

export const dynamic = 'force-dynamic'

export default async function ContactDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireCapability('viewContacts')
  const tz = business.timezone
  const [{ data: c }, { data: events }, { data: subs }, { data: claims }] = await Promise.all([
    supabase.from('contacts').select('*').eq('id', id).eq('business_id', business.id).maybeSingle(),
    supabase.from('consent_events').select('*').eq('contact_id', id).eq('business_id', business.id).order('occurred_at', { ascending: false }),
    supabase.from('fishbowl_submissions').select('created_at, fishbowl:fishbowls(name)').eq('contact_id', id).eq('business_id', business.id).order('created_at', { ascending: false }),
    supabase.from('offer_claims').select('code, status, issued_at, redeemed_at, offer:offers(title)').eq('contact_id', id).eq('business_id', business.id),
  ])
  if (!c) notFound()
  const latestEmail = (events ?? []).find((e) => e.channel === 'email' && e.purpose === 'marketing')

  return (
    <div>
      <PageHeader title={c.full_name || c.email || c.phone} subtitle={`Added ${formatDateTime(c.created_at, tz)} via ${c.source}`} actions={<Link href="/biz/contacts" className="btn-secondary">← Contacts</Link>} />
      <Flash ok={ok} error={error} />
      <div className="grid gap-6 lg:grid-cols-2">
        <form action={updateContact} className="card space-y-4">
          <input type="hidden" name="id" value={c.id} />
          <div><label className="label" htmlFor="full_name">Name</label><input id="full_name" name="full_name" defaultValue={c.full_name ?? ''} maxLength={120} className="input" /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={c.email ?? ''} maxLength={254} className="input" /></div>
          <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" defaultValue={c.phone ?? ''} maxLength={32} className="input" /></div>
          <div><label className="label" htmlFor="tags">Tags</label><input id="tags" name="tags" defaultValue={(c.tags ?? []).join(', ')} className="input" /></div>
          <div><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" defaultValue={c.notes ?? ''} rows={4} maxLength={4000} className="input" /></div>
          <SubmitButton>Save</SubmitButton>
        </form>

        <div className="space-y-6">
          <div className="card">
            <h2 className="mb-3 font-semibold">Email marketing permission</h2>
            <p className="mb-4 text-sm">
              {latestEmail?.decision === 'granted' ? <Badge tone="green">Opted in</Badge> : latestEmail ? <Badge tone="red">Opted out</Badge> : <Badge>No permission on record</Badge>}
            </p>
            <form action={recordConsent} className="space-y-2">
              <input type="hidden" name="id" value={c.id} />
              <input name="note" maxLength={300} className="input" placeholder="How did they tell you? (required to record permission)" />
              <div className="flex gap-2">
                <SubmitButton name="decision" value="granted" className="btn-secondary">Record permission</SubmitButton>
                <SubmitButton name="decision" value="revoked" className="btn-secondary">Record opt-out</SubmitButton>
              </div>
            </form>
            <ul className="mt-4 space-y-2 text-xs text-gray-600">
              {(events ?? []).map((e) => (
                <li key={e.id} className="rounded-lg bg-gray-50 p-2">
                  <strong className={e.decision === 'granted' ? 'text-green-700' : 'text-red-700'}>{e.decision}</strong> · {e.channel} {e.purpose} · {e.source} · {formatDateTime(e.occurred_at, tz)}
                  {e.disclosure_text && <div className="mt-1 text-gray-500 italic">“{e.disclosure_text}”</div>}
                  {e.evidence?.note && <div className="mt-1 text-gray-500">Note: {e.evidence.note}</div>}
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">History</h2>
            <ul className="space-y-1 text-sm text-gray-600">
              {(subs ?? []).map((s, i) => <li key={i}>Signed up at <strong>{(s.fishbowl as unknown as { name: string } | null)?.name ?? 'a fishbowl'}</strong> · {formatDateTime(s.created_at, tz)}</li>)}
              {(claims ?? []).map((cl) => <li key={cl.code}>Offer <strong>{(cl.offer as unknown as { title: string } | null)?.title}</strong> · code {cl.code} · {cl.status}</li>)}
              {c.last_contacted_at && <li>Last emailed {formatDateTime(c.last_contacted_at, tz)}</li>}
              {(subs ?? []).length === 0 && (claims ?? []).length === 0 && <li className="text-gray-400">No activity yet.</li>}
            </ul>
          </div>
          {can(role, 'deleteContacts') && (
            <form action={deleteContact}>
              <input type="hidden" name="id" value={c.id} />
              <SubmitButton className="btn-danger" confirm="Permanently delete this contact and all their history? Use this for deletion requests.">Delete contact (privacy request)</SubmitButton>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
