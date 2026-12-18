'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireCapability } from '@/lib/tenant'
import { friendlyDbError } from '@/lib/http'
import { randomSuffix, slugify } from '@/lib/slug'

const back = (path: string, kind: 'ok' | 'error', msg: string): never => redirect(`${path}?${kind}=${encodeURIComponent(msg)}`)

export async function createFishbowl(formData: FormData) {
  const { supabase, business } = await requireCapability('buildMarketing')
  const name = z.string().trim().min(1).max(120).safeParse(formData.get('name'))
  if (!name.success) back('/biz/fishbowls', 'error', 'Give your fishbowl a name.')
  const slug = `${slugify(business.slug, 24)}-${slugify(name.data!, 24)}-${randomSuffix(4)}`.slice(0, 64).replace(/-+$/, '')
  const { data, error } = await supabase
    .from('fishbowls')
    .insert({
      business_id: business.id,
      slug,
      name: name.data,
      location_label: String(formData.get('location_label') ?? '').slice(0, 120) || null,
      headline: `Join ${business.name}`,
    })
    .select('id')
    .single()
  if (error) back('/biz/fishbowls', 'error', friendlyDbError(error))
  redirect(`/biz/fishbowls/${data!.id}?ok=${encodeURIComponent('Fishbowl created. Customize it, then publish.')}`)
}

const Update = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  location_label: z.string().trim().max(120).optional(),
  headline: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  ask_phone: z.literal('on').optional(),
  require_phone: z.literal('on').optional(),
  email_consent_text: z.string().trim().min(20).max(500),
  thank_you_text: z.string().trim().min(1).max(300),
  offer_id: z.union([z.literal(''), z.string().uuid()]).optional(),
})

export async function updateFishbowl(formData: FormData) {
  const { supabase, business } = await requireCapability('buildMarketing')
  const parsed = Update.safeParse(Object.fromEntries(formData.entries()))
  const id = String(formData.get('id'))
  if (!parsed.success) back(`/biz/fishbowls/${id}`, 'error', 'Please check the form. Consent text must be at least 20 characters.')
  const d = parsed.data!
  const { data: current } = await supabase.from('fishbowls').select('status').eq('id', d.id).eq('business_id', business.id).single()
  const { error } = await supabase
    .from('fishbowls')
    .update({
      name: d.name,
      location_label: d.location_label || null,
      headline: d.headline,
      description: d.description || null,
      ask_phone: d.ask_phone === 'on' || d.require_phone === 'on',
      require_phone: d.require_phone === 'on',
      email_consent_text: d.email_consent_text,
      thank_you_text: d.thank_you_text,
      offer_id: d.offer_id || null,
    })
    .eq('id', d.id)
    .eq('business_id', business.id)
  if (error) back(`/biz/fishbowls/${d.id}`, 'error', friendlyDbError(error))
  // Republish so the live version (and consent evidence) reflect the new text.
  if (current?.status === 'published') await supabase.rpc('set_fishbowl_status', { p_fishbowl: d.id, p_status: 'published' })
  revalidatePath('/biz/fishbowls')
  back(`/biz/fishbowls/${d.id}`, 'ok', current?.status === 'published' ? 'Saved and republished.' : 'Saved.')
}

export async function setFishbowlStatus(formData: FormData) {
  const { supabase } = await requireCapability('buildMarketing')
  const id = z.string().uuid().parse(formData.get('id'))
  const status = z.enum(['draft', 'published', 'archived']).parse(formData.get('status'))
  const { error } = await supabase.rpc('set_fishbowl_status', { p_fishbowl: id, p_status: status })
  if (error) back(`/biz/fishbowls/${id}`, 'error', friendlyDbError(error))
  revalidatePath('/biz/fishbowls')
  back(`/biz/fishbowls/${id}`, 'ok', status === 'published' ? 'Published! Your QR code is live.' : status === 'draft' ? 'Unpublished.' : 'Archived.')
}

export async function deleteFishbowl(formData: FormData) {
  const { supabase, business } = await requireCapability('deleteContacts')
  const id = z.string().uuid().parse(formData.get('id'))
  const { error } = await supabase.from('fishbowls').delete().eq('id', id).eq('business_id', business.id)
  if (error) back(`/biz/fishbowls/${id}`, 'error', friendlyDbError(error))
  back('/biz/fishbowls', 'ok', 'Fishbowl deleted. Contacts it captured are kept.')
}
