import Link from 'next/link'
import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { publicBaseUrl } from '@/lib/urls'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { deleteFishbowl, setFishbowlStatus, updateFishbowl } from '../actions'

export const dynamic = 'force-dynamic'

export default async function FishbowlDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business, role } = await requireCapability('buildMarketing')
  const [{ data: f }, { data: offers }] = await Promise.all([
    supabase.from('fishbowls').select('*').eq('id', id).eq('business_id', business.id).maybeSingle(),
    supabase.from('offers').select('id, title').eq('business_id', business.id).eq('is_active', true).order('created_at'),
  ])
  if (!f) notFound()
  const url = `${await publicBaseUrl(business.id)}/f/${f.slug}`
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M' })
  const live = f.status === 'published'

  return (
    <div>
      <PageHeader
        title={f.name}
        subtitle={f.location_label ?? undefined}
        actions={
          <>
            <Link href="/biz/fishbowls" className="btn-secondary">← All fishbowls</Link>
            <form action={setFishbowlStatus}>
              <input type="hidden" name="id" value={f.id} />
              <input type="hidden" name="status" value={live ? 'draft' : 'published'} />
              <SubmitButton className={live ? 'btn-secondary' : 'btn-primary'}>{live ? 'Unpublish' : 'Publish'}</SubmitButton>
            </form>
          </>
        }
      />
      <Flash ok={ok} error={error} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <form action={updateFishbowl} className="card space-y-4">
          <input type="hidden" name="id" value={f.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="name">Internal name</label>
              <input id="name" name="name" defaultValue={f.name} required maxLength={120} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="location_label">Location / event</label>
              <input id="location_label" name="location_label" defaultValue={f.location_label ?? ''} maxLength={120} className="input" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="headline">Headline customers see</label>
            <input id="headline" name="headline" defaultValue={f.headline} required maxLength={120} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="description">Short message</label>
            <textarea id="description" name="description" defaultValue={f.description ?? ''} maxLength={1000} rows={3} className="input" placeholder="Drop your info in the fishbowl for new listings and our monthly drawing." />
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="ask_phone" defaultChecked={f.ask_phone} /> Ask for phone</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="require_phone" defaultChecked={f.require_phone} /> Phone required</label>
          </div>
          <div>
            <label className="label" htmlFor="email_consent_text">Email permission checkbox text</label>
            <textarea id="email_consent_text" name="email_consent_text" defaultValue={f.email_consent_text} required minLength={20} maxLength={500} rows={2} className="input" />
            <p className="help">Shown unchecked. Exactly this wording is saved with each person&apos;s consent. Have counsel review it.</p>
          </div>
          <div>
            <label className="label" htmlFor="offer_id">Sign-up incentive (optional)</label>
            <select id="offer_id" name="offer_id" defaultValue={f.offer_id ?? ''} className="input">
              <option value="">None</option>
              {(offers ?? []).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </select>
            <p className="help">Each new sign-up gets a unique code to redeem. <Link href="/biz/offers" className="text-brand-600">Manage offers</Link></p>
          </div>
          <div>
            <label className="label" htmlFor="thank_you_text">Thank-you message</label>
            <input id="thank_you_text" name="thank_you_text" defaultValue={f.thank_you_text} required maxLength={300} className="input" />
          </div>
          <p className="rounded-xl bg-gray-50 p-3 text-xs text-gray-500">
            Text-message (SMS) capture stays off until carrier registration and legal review are complete.
          </p>
          <SubmitButton>Save</SubmitButton>
        </form>

        <div className="space-y-4">
          <div className="card text-center">
            <div className="mb-3 flex items-center justify-center gap-2">
              {live ? <Badge tone="green">Live</Badge> : <Badge tone="yellow">{f.status} — not accepting sign-ups</Badge>}
              <span className="text-xs text-gray-400">v{f.version}</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code for ${url}`} className="mx-auto w-56" />
            <p className="mt-3 text-xs break-all text-gray-500">{url}</p>
            <div className="mt-4 flex flex-col gap-2">
              <Link href={`/biz/fishbowls/${f.id}/print`} className="btn-secondary">Printable sign</Link>
              <a href={qr} download={`${f.slug}-qr.png`} className="btn-secondary">Download QR (PNG)</a>
              {live && <a href={url} target="_blank" rel="noreferrer" className="btn-secondary">Open live page ↗</a>}
            </div>
          </div>
          {can(role, 'deleteContacts') && (
            <form action={deleteFishbowl} className="text-center">
              <input type="hidden" name="id" value={f.id} />
              <SubmitButton className="btn-danger" confirm="Delete this fishbowl? Contacts it captured are kept.">Delete fishbowl</SubmitButton>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
