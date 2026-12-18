import { requireCapability } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { config } from '@/lib/config'
import { CATEGORIES, TIMEZONES } from '@/lib/utils'
import { dnsInstructions } from '@/lib/vercel-domains'
import { Badge } from '@/components/Badge'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { addDomain, checkDomain, removeDomain, saveProfile, setDomainFishbowl } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Settings' }

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, business: b, role } = await requireCapability('editSettings')
  const showDomains = config.mode === 'multi' && can(role, 'manageDomains')
  const [{ data: domains }, { data: bowls }] = showDomains
    ? await Promise.all([
        supabase.from('business_domains').select('*').eq('business_id', b.id).order('created_at'),
        supabase.from('fishbowls').select('id, name').eq('business_id', b.id).eq('status', 'published'),
      ])
    : [{ data: [] }, { data: [] }]

  return (
    <div>
      <PageHeader title="Settings" />
      <Flash ok={ok} error={error} />
      <form action={saveProfile} className="card mb-8 grid gap-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Business profile</h2>
        <div><label className="label" htmlFor="name">Business name</label><input id="name" name="name" defaultValue={b.name} required maxLength={120} className="input" /></div>
        <div><label className="label" htmlFor="category">Category</label>
          <select id="category" name="category" defaultValue={b.category ?? 'other'} className="input">{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="postal_address">Postal address (shown in every marketing email)</label><input id="postal_address" name="postal_address" defaultValue={b.postal_address ?? ''} maxLength={300} className="input" /></div>
        <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" defaultValue={b.phone ?? ''} maxLength={32} className="input" /></div>
        <div><label className="label" htmlFor="website">Website</label><input id="website" name="website" defaultValue={b.website ?? ''} className="input" placeholder="https://" /></div>
        <div><label className="label" htmlFor="reply_to_email">Reply-to email for campaigns</label><input id="reply_to_email" name="reply_to_email" type="email" defaultValue={b.reply_to_email ?? ''} className="input" /><p className="help">Replies from customers go here.</p></div>
        <div><label className="label" htmlFor="timezone">Time zone</label>
          <select id="timezone" name="timezone" defaultValue={b.timezone} className="input">{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <h2 className="mt-4 font-semibold sm:col-span-2">Brand</h2>
        <div><label className="label" htmlFor="brand_color">Brand color</label><input id="brand_color" name="brand_color" type="color" defaultValue={b.brand?.color ?? '#0284c7'} className="h-11 w-24 rounded-lg border border-gray-200" /></div>
        <div><label className="label" htmlFor="logo_url">Logo URL</label><input id="logo_url" name="logo_url" defaultValue={b.brand?.logo_url ?? ''} className="input" placeholder="https://…/logo.png" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="voice">Brand voice notes</label><textarea id="voice" name="voice" defaultValue={b.brand?.voice ?? ''} rows={2} maxLength={500} className="input" placeholder="Friendly, local, plain-spoken. Never pushy." /><p className="help">Used by upcoming AI content tools.</p></div>
        <div className="sm:col-span-2"><SubmitButton>Save settings</SubmitButton></div>
      </form>

      {showDomains && (
        <section id="domains" className="card">
          <h2 className="mb-1 font-semibold">Custom domain</h2>
          <p className="mb-4 text-sm text-gray-500">Serve your sign-up pages and email links from your own domain, e.g. <code>join.yourbusiness.com</code>. Your dashboard stays at {new URL(config.appUrl).hostname}.</p>
          <div className="mb-6 space-y-4">
            {(domains ?? []).map((d) => (
              <div key={d.id} className="rounded-xl border border-gray-100 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-sm">{d.hostname} {d.status === 'active' ? <Badge tone="green">Live</Badge> : d.status === 'error' ? <Badge tone="red">Error</Badge> : <Badge tone="yellow">Waiting for DNS</Badge>}</div>
                  <div className="flex gap-2">
                    {d.status !== 'active' && <form action={checkDomain}><input type="hidden" name="id" value={d.id} /><SubmitButton className="btn-secondary py-1.5">Check</SubmitButton></form>}
                    <form action={removeDomain}><input type="hidden" name="id" value={d.id} /><SubmitButton className="btn-danger py-1.5" confirm="Disconnect this domain?">Remove</SubmitButton></form>
                  </div>
                </div>
                {d.status !== 'active' && (
                  <div className="mt-3 text-xs text-gray-600">
                    <p className="mb-2">At your DNS provider (GoDaddy: My Products → DNS → Add record):</p>
                    <table className="w-full font-mono"><thead className="text-gray-400"><tr><th className="text-left">Type</th><th className="text-left">Name</th><th className="text-left">Value</th></tr></thead>
                      <tbody>{[...dnsInstructions(d.hostname), ...((d.verification as { type: string; name: string; value: string }[]) ?? [])].map((r, i) => (
                        <tr key={i}><td>{r.type}</td><td>{r.name}</td><td className="break-all">{r.value}</td></tr>))}</tbody></table>
                  </div>
                )}
                {d.status === 'active' && (
                  <form action={setDomainFishbowl} className="mt-3 flex gap-2 text-sm">
                    <input type="hidden" name="id" value={d.id} />
                    <select name="fishbowl_id" defaultValue={d.default_fishbowl ?? ''} className="input py-1.5">
                      <option value="">Home page: newest live fishbowl</option>
                      {(bowls ?? []).map((f) => <option key={f.id} value={f.id}>Home page: {f.name}</option>)}
                    </select>
                    <SubmitButton className="btn-secondary py-1.5">Save</SubmitButton>
                  </form>
                )}
              </div>
            ))}
          </div>
          <form action={addDomain} className="flex flex-col gap-2 sm:flex-row">
            <input name="hostname" required className="input" placeholder="join.yourbusiness.com" />
            <SubmitButton>Add domain</SubmitButton>
          </form>
        </section>
      )}
    </div>
  )
}
