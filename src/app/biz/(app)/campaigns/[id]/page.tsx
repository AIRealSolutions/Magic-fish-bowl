import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { config } from '@/lib/config'
import { formatDateTime } from '@/lib/utils'
import { renderMarketingEmail } from '@/lib/email'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { approveCampaign, cancelCampaign, deleteCampaign, saveCampaign } from '../actions'

export const dynamic = 'force-dynamic'

export default async function CampaignDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireCapability('viewCampaigns')
  const { data: c } = await supabase.from('campaigns').select('*').eq('id', id).eq('business_id', business.id).maybeSingle()
  if (!c) notFound()
  const draft = c.status === 'draft'
  const editable = draft && can(role, 'buildMarketing')

  // Recipient estimate: contacts with current email marketing permission (suppressions are re-checked at send time).
  let estimate: number | null = null
  if (draft && can(role, 'viewContacts')) {
    let q = supabase.from('contact_consent_status').select('contact_id', { count: 'exact', head: true })
      .eq('business_id', business.id).eq('channel', 'email').eq('purpose', 'marketing').eq('decision', 'granted')
    if (c.segment_tag) {
      const { data: tagged } = await supabase.from('contacts').select('id').eq('business_id', business.id).contains('tags', [c.segment_tag]).limit(5000)
      q = q.in('contact_id', (tagged ?? []).map((t) => t.id))
    }
    estimate = (await q).count ?? 0
  }
  const { data: outbox } = draft ? { data: [] } : await supabase.from('message_outbox').select('status').eq('campaign_id', c.id)
  const tally = (outbox ?? []).reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {})
  const preview = renderMarketingEmail({
    businessName: business.name,
    postalAddress: business.postal_address ?? '[postal address required]',
    brandColor: business.brand?.color,
    subject: c.subject || '(subject)',
    bodyText: c.body_text || '',
    contactName: 'Pat Customer',
    preferencesUrl: '#',
  })

  return (
    <div>
      <PageHeader title={c.name} subtitle={`Status: ${c.status}`} actions={<Link href="/biz/campaigns" className="btn-secondary">← Campaigns</Link>} />
      <Flash ok={ok} error={error} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <form action={saveCampaign} className="card space-y-4">
            <input type="hidden" name="id" value={c.id} />
            <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" defaultValue={c.name} disabled={!editable} required maxLength={120} className="input" /></div>
            <div><label className="label" htmlFor="subject">Subject line</label><input id="subject" name="subject" defaultValue={c.subject} disabled={!editable} maxLength={200} className="input" placeholder="New listings near you, {{first_name}}" /></div>
            <div>
              <label className="label" htmlFor="body_text">Message</label>
              <textarea id="body_text" name="body_text" defaultValue={c.body_text} disabled={!editable} rows={12} maxLength={20000} className="input font-mono text-xs" />
              <p className="help">Plain text. Use {'{{first_name}}'} and {'{{business_name}}'}. Links starting with https:// become clickable. Your address and unsubscribe link are added automatically.</p>
            </div>
            <div><label className="label" htmlFor="segment_tag">Only contacts tagged (optional)</label><input id="segment_tag" name="segment_tag" defaultValue={c.segment_tag ?? ''} disabled={!editable} maxLength={40} className="input" placeholder="buyer" /></div>
            {editable && <SubmitButton>Save draft</SubmitButton>}
          </form>

          {draft && can(role, 'sendCampaigns') && (
            <form action={approveCampaign} className="card space-y-3">
              <h2 className="font-semibold">Approve and send</h2>
              <p className="text-sm text-gray-600">About <strong>{estimate ?? '?'}</strong> contact(s) currently have email permission{c.segment_tag ? ` with tag “${c.segment_tag}”` : ''}. Opt-outs are re-checked right before each message is sent.</p>
              {!business.postal_address && <p className="rounded-lg bg-orange-50 p-2 text-sm text-orange-700">Add your postal address in <Link href="/biz/settings" className="underline">Settings</Link> first.</p>}
              {!config.emailEnabled && <p className="rounded-lg bg-orange-50 p-2 text-sm text-orange-700">Email sending is not configured on this server.</p>}
              <input type="hidden" name="id" value={c.id} />
              <label className="label" htmlFor="scheduled_at">Schedule (optional, your browser&apos;s local time)</label>
              <input id="scheduled_at" name="scheduled_at" type="datetime-local" className="input" />
              <SubmitButton confirm="Approve this campaign? Content is locked once approved.">Approve &amp; send</SubmitButton>
            </form>
          )}
          {draft && !can(role, 'sendCampaigns') && <p className="text-sm text-gray-500">A manager or owner must approve this campaign before it is sent.</p>}
          {draft && editable && (
            <form action={deleteCampaign}><input type="hidden" name="id" value={c.id} /><SubmitButton className="btn-danger" confirm="Delete this draft?">Delete draft</SubmitButton></form>
          )}

          {!draft && (
            <div className="card space-y-2 text-sm">
              <h2 className="font-semibold">Delivery</h2>
              <p>Approved {formatDateTime(c.approved_at, business.timezone)} · scheduled {formatDateTime(c.scheduled_at, business.timezone)}</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(tally).map(([k, v]) => <Badge key={k} tone={k === 'sent' ? 'green' : k === 'failed' ? 'red' : 'gray'}>{k}: {v}</Badge>)}
                {Object.keys(tally).length === 0 && <span className="text-gray-500">No eligible recipients.</span>}
              </div>
              {['scheduled', 'sending'].includes(c.status) && can(role, 'sendCampaigns') && (
                <form action={cancelCampaign}><input type="hidden" name="id" value={c.id} /><SubmitButton className="btn-danger" confirm="Stop this campaign?">Cancel remaining sends</SubmitButton></form>
              )}
            </div>
          )}
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold text-gray-700">Preview · {preview.subject}</div>
          <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="h-[640px] w-full rounded-2xl border border-gray-200 bg-white" />
        </div>
      </div>
    </div>
  )
}
