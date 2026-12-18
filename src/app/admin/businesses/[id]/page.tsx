import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePlatformAdmin, PLAN_OPTIONS, STATUS_OPTIONS, statusTone } from '@/lib/platform'
import { PageHeader } from '@/components/PageHeader'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { Badge } from '@/components/Badge'
import { SubmitButton } from '@/components/SubmitButton'
import { formatDate, formatDateTime } from '@/lib/utils'
import { setPlan, suspendBusiness, unsuspendBusiness } from '../../actions'

export const metadata = { title: 'Business' }

interface Detail {
  business: {
    id: string; name: string; slug: string; category: string | null; postal_address: string | null; phone: string | null
    website: string | null; reply_to_email: string | null; timezone: string; plan: string; subscription_status: string
    trial_ends_at: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null
    suspended_at: string | null; suspended_reason: string | null; created_at: string
  }
  members: { user_id: string; email: string | null; role: string; status: string; created_at: string }[]
  domains: { hostname: string; status: string; created_at: string }[]
  counts: Record<'contacts' | 'fishbowls' | 'published' | 'offers' | 'campaigns' | 'submissions_30d' | 'emails_sent_30d', number>
  audit: { action: string; target: string | null; meta: Record<string, unknown>; created_at: string; actor_email: string | null }[]
}

export default async function AdminBusiness({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const { ok, error } = await flashFrom(searchParams)
  const { supabase } = await requirePlatformAdmin()
  const { data, error: loadError } = await supabase.rpc('admin_get_business', { p_business: id })
  if (loadError?.message.includes('business_not_found')) notFound()
  if (loadError || !data) throw new Error('Could not load business')
  const d = data as Detail
  const b = d.business
  const suspended = !!b.suspended_at
  const counts: [string, number][] = [
    ['Contacts', d.counts.contacts],
    ['Fishbowls', d.counts.fishbowls],
    ['Published', d.counts.published],
    ['Offers', d.counts.offers],
    ['Campaigns', d.counts.campaigns],
    ['Sign-ups (30d)', d.counts.submissions_30d],
    ['Emails sent (30d)', d.counts.emails_sent_30d],
  ]

  return (
    <div>
      <Link href="/admin/businesses" className="mb-4 inline-block text-sm text-gray-500 hover:text-gray-800">← Businesses</Link>
      <PageHeader
        title={b.name}
        subtitle={`${b.slug} · created ${formatDate(b.created_at)}`}
        actions={
          <div className="flex gap-1">
            <Badge tone="gray">{b.plan}</Badge>
            <Badge tone={statusTone(b.subscription_status, suspended)}>{suspended ? 'suspended' : b.subscription_status.replace('_', ' ')}</Badge>
          </div>
        }
      />
      <Flash ok={ok} error={error} />

      {suspended && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="font-semibold">Suspended {formatDateTime(b.suspended_at)}</div>
          <div className="mt-1">Reason: {b.suspended_reason}</div>
          <div className="mt-1 text-red-700">Public pages, custom domains and email sending are paused. The team can still sign in and export their data.</div>
        </div>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {counts.map(([label, n]) => (
          <div key={label} className="card p-3">
            <div className="text-xs text-gray-500">{label}</div>
            <div className="text-xl font-bold tabular-nums">{Number(n).toLocaleString()}</div>
          </div>
        ))}
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-4 font-semibold">Plan &amp; status</h2>
          <form action={setPlan} className="space-y-3">
            <input type="hidden" name="business_id" value={b.id} />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="plan">Plan</label>
                <select id="plan" name="plan" defaultValue={b.plan} className="input">
                  {PLAN_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="status">Status</label>
                <select id="status" name="status" defaultValue={b.subscription_status} className="input">
                  {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="trial_ends_at">Trial ends (if trialing)</label>
              <input id="trial_ends_at" name="trial_ends_at" type="date" className="input"
                     defaultValue={b.trial_ends_at ? b.trial_ends_at.slice(0, 10) : ''} />
            </div>
            <div>
              <label className="label" htmlFor="note">Note for the audit log</label>
              <input id="note" name="note" className="input" maxLength={300} placeholder="e.g. Comped for beta feedback" />
            </div>
            {b.stripe_subscription_id && (
              <p className="text-xs text-amber-700">
                This business pays through Stripe. Stripe will overwrite these values at its next billing event; change the subscription in Stripe for lasting changes.
              </p>
            )}
            <SubmitButton>Save plan</SubmitButton>
          </form>
        </section>

        <section className="card">
          <h2 className="mb-4 font-semibold">{suspended ? 'Lift suspension' : 'Suspend business'}</h2>
          {suspended ? (
            <form action={unsuspendBusiness}>
              <input type="hidden" name="business_id" value={b.id} />
              <p className="mb-4 text-sm text-gray-600">Restores public pages, custom domains and sending. Held emails resume on the next dispatch run.</p>
              <SubmitButton className="btn-primary" confirm={`Lift the suspension on ${b.name}?`}>Lift suspension</SubmitButton>
            </form>
          ) : (
            <form action={suspendBusiness} className="space-y-3">
              <input type="hidden" name="business_id" value={b.id} />
              <p className="text-sm text-gray-600">Pauses public capture pages, custom domains and outbound email. Data is kept and the team can still sign in and export it.</p>
              <div>
                <label className="label" htmlFor="reason">Reason (visible to the business owner)</label>
                <textarea id="reason" name="reason" required minLength={3} maxLength={500} rows={3} className="input" />
              </div>
              <SubmitButton className="btn-danger" confirm={`Suspend ${b.name}?`}>Suspend</SubmitButton>
            </form>
          )}
        </section>
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 font-semibold">Profile</h2>
          <dl className="grid grid-cols-3 gap-y-2 text-sm">
            {([
              ['Category', b.category], ['Postal address', b.postal_address], ['Phone', b.phone], ['Website', b.website],
              ['Reply-to', b.reply_to_email], ['Timezone', b.timezone], ['Stripe customer', b.stripe_customer_id],
              ['Stripe subscription', b.stripe_subscription_id],
            ] as [string, string | null][]).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-gray-500">{k}</dt>
                <dd className="col-span-2 break-all text-gray-900">{v || '—'}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Team ({d.members.length})</h2>
          <ul className="space-y-2 text-sm">
            {d.members.map((m) => (
              <li key={m.user_id} className="flex items-center justify-between gap-2">
                <span className="truncate">{m.email ?? m.user_id}</span>
                <span className="flex gap-1">
                  <Badge tone={m.role === 'owner' ? 'blue' : 'gray'}>{m.role}</Badge>
                  {m.status !== 'active' && <Badge tone="yellow">{m.status}</Badge>}
                </span>
              </li>
            ))}
          </ul>
          <h2 className="mt-6 mb-3 font-semibold">Custom domains ({d.domains.length})</h2>
          {d.domains.length === 0 ? (
            <p className="text-sm text-gray-500">None.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {d.domains.map((x) => (
                <li key={x.hostname} className="flex items-center justify-between">
                  <span>{x.hostname}</span>
                  <Badge tone={x.status === 'active' ? 'green' : 'yellow'}>{x.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card overflow-x-auto p-0">
        <h2 className="p-4 pb-2 font-semibold">Recent activity</h2>
        {d.audit.length === 0 ? (
          <p className="p-4 pt-0 text-sm text-gray-500">No activity yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody>
              {d.audit.map((a, i) => (
                <tr key={i} className="border-t border-gray-50 align-top">
                  <td className="p-3 whitespace-nowrap text-gray-500">{formatDateTime(a.created_at)}</td>
                  <td className="p-3 font-mono text-xs">{a.action}</td>
                  <td className="p-3 text-gray-600">{a.actor_email ?? 'system'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="mt-6 text-xs text-gray-400">
        Customer records (contacts, sign-ups, consent, message content) are private to this business and are not shown here.
      </p>
    </div>
  )
}
