'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireCapability } from '@/lib/tenant'
import { createAdminClient } from '@/lib/supabase/server'
import { friendlyDbError } from '@/lib/http'
import { config, isPrimaryHost } from '@/lib/config'
import { CATEGORIES, TIMEZONES, isHexColor } from '@/lib/utils'
import { addProjectDomain, getProjectDomainStatus, removeProjectDomain } from '@/lib/vercel-domains'

const back = (kind: 'ok' | 'error', msg: string, hash = ''): never =>
  redirect(`/biz/settings?${kind}=${encodeURIComponent(msg)}${hash}`)

const Profile = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.enum(CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  postal_address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(32).optional(),
  website: z.union([z.literal(''), z.string().trim().url().max(200)]).optional(),
  reply_to_email: z.union([z.literal(''), z.string().trim().email().max(254)]).optional(),
  timezone: z.enum(TIMEZONES as [string, ...string[]]),
  brand_color: z.string().optional(),
  logo_url: z.union([z.literal(''), z.string().trim().url().startsWith('https://').max(500)]).optional(),
  voice: z.string().trim().max(500).optional(),
})

export async function saveProfile(formData: FormData) {
  const { supabase, business } = await requireCapability('editSettings')
  const p = Profile.safeParse(Object.fromEntries(formData.entries()))
  if (!p.success) back('error', 'Please check the fields (website and logo must be full https:// URLs).')
  const d = p.data!
  const { error } = await supabase
    .from('businesses')
    .update({
      name: d.name,
      category: d.category,
      postal_address: d.postal_address || null,
      phone: d.phone || null,
      website: d.website || null,
      reply_to_email: d.reply_to_email || null,
      timezone: d.timezone,
      brand: {
        ...business.brand,
        color: d.brand_color && isHexColor(d.brand_color) ? d.brand_color : business.brand?.color,
        logo_url: d.logo_url || null,
        voice: d.voice || null,
      },
    })
    .eq('id', business.id)
  if (error) back('error', friendlyDbError(error))
  revalidatePath('/biz', 'layout')
  back('ok', 'Settings saved.')
}

const HOST = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

export async function addDomain(formData: FormData) {
  const { business } = await requireCapability('manageDomains')
  if (config.mode !== 'multi') back('error', 'Dedicated installs use the deployment domain directly.', '#domains')
  if (business.plan === 'starter' && business.subscription_status !== 'unmanaged')
    back('error', 'Custom domains are available on Growth and Professional plans.', '#domains')
  const host = String(formData.get('hostname') ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  if (!HOST.test(host) || isPrimaryHost(host)) back('error', 'Enter a domain like join.yourbusiness.com', '#domains')
  const admin = createAdminClient()
  const { error } = await admin.from('business_domains').insert({ business_id: business.id, hostname: host })
  if (error) back('error', error.code === '23505' ? 'That domain is already connected to an account.' : friendlyDbError(error), '#domains')
  if (config.vercelDomainsEnabled) {
    const s = await addProjectDomain(host)
    await admin.from('business_domains').update({ verification: s.records, last_checked_at: new Date().toISOString(), status: s.error ? 'error' : 'pending' }).eq('hostname', host)
    if (s.error) back('error', `Domain saved but hosting setup failed: ${s.error}`, '#domains')
  }
  back('ok', 'Domain added. Create the DNS record below at your registrar (e.g. GoDaddy), then click Check.', '#domains')
}

export async function checkDomain(formData: FormData) {
  const { business } = await requireCapability('manageDomains')
  const id = z.string().uuid().parse(formData.get('id'))
  const admin = createAdminClient()
  const { data: d } = await admin.from('business_domains').select('hostname').eq('id', id).eq('business_id', business.id).single()
  if (!d) back('error', 'Domain not found.', '#domains')
  if (!config.vercelDomainsEnabled) back('error', 'Automatic verification is not configured. Ask your administrator to activate the domain.', '#domains')
  const s = await getProjectDomainStatus(d!.hostname)
  const active = s.verified && s.misconfigured === false
  await admin.from('business_domains').update({
    status: active ? 'active' : s.error ? 'error' : 'pending',
    verification: s.records,
    last_checked_at: new Date().toISOString(),
  }).eq('id', id)
  back(active ? 'ok' : 'error', active ? `${d!.hostname} is live!` : 'DNS is not pointing here yet. Changes can take up to an hour.', '#domains')
}

export async function setDomainFishbowl(formData: FormData) {
  const { supabase, business } = await requireCapability('manageDomains')
  const id = z.string().uuid().parse(formData.get('id'))
  const fid = String(formData.get('fishbowl_id') ?? '')
  const { error } = await supabase.from('business_domains').update({ default_fishbowl: fid || null }).eq('id', id).eq('business_id', business.id)
  if (error) back('error', friendlyDbError(error), '#domains')
  back('ok', 'Home page fishbowl updated (may take a minute to appear).', '#domains')
}

export async function removeDomain(formData: FormData) {
  const { business } = await requireCapability('manageDomains')
  const id = z.string().uuid().parse(formData.get('id'))
  const admin = createAdminClient()
  const { data } = await admin.from('business_domains').delete().eq('id', id).eq('business_id', business.id).select('hostname').single()
  if (data && config.vercelDomainsEnabled) await removeProjectDomain(data.hostname)
  back('ok', 'Domain removed.', '#domains')
}
