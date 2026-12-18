'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireCapability } from '@/lib/tenant'
import { friendlyDbError } from '@/lib/http'

const back = (kind: 'ok' | 'error', msg: string): never => redirect(`/biz/offers?${kind}=${encodeURIComponent(msg)}`)

const Offer = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  terms: z.string().trim().max(1000).optional(),
  expires_at: z.string().optional(),
  max_claims: z.string().optional(),
})

export async function createOffer(formData: FormData) {
  const { supabase, business } = await requireCapability('buildMarketing')
  const p = Offer.safeParse(Object.fromEntries(formData.entries()))
  if (!p.success) back('error', 'Give the offer a title.')
  const max = p.data!.max_claims ? Number(p.data!.max_claims) : null
  const { error } = await supabase.from('offers').insert({
    business_id: business.id,
    title: p.data!.title,
    description: p.data!.description || null,
    terms: p.data!.terms || null,
    expires_at: p.data!.expires_at ? new Date(p.data!.expires_at + 'T23:59:59').toISOString() : null,
    max_claims: max && max > 0 ? Math.floor(max) : null,
  })
  if (error) back('error', friendlyDbError(error))
  back('ok', 'Offer created. Attach it to a fishbowl as a sign-up incentive.')
}

export async function toggleOffer(formData: FormData) {
  const { supabase, business } = await requireCapability('buildMarketing')
  const id = z.string().uuid().parse(formData.get('id'))
  const active = formData.get('active') === 'true'
  const { error } = await supabase.from('offers').update({ is_active: active }).eq('id', id).eq('business_id', business.id)
  if (error) back('error', friendlyDbError(error))
  back('ok', active ? 'Offer activated.' : 'Offer paused.')
}

export async function redeemCode(formData: FormData) {
  const { supabase, business } = await requireCapability('redeemOffers')
  const code = String(formData.get('code') ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9]{4,16}$/.test(code)) back('error', 'Enter the code shown on the customer’s phone.')
  const { data, error } = await supabase.rpc('redeem_claim', { p_business: business.id, p_code: code })
  if (error) back('error', friendlyDbError(error))
  const r = (data as { offer_title: string; contact_name: string | null; status: string }[])[0]
  if (r.status !== 'redeemed') back('error', `Code ${code} was already ${r.status}.`)
  back('ok', `Redeemed “${r.offer_title}” for ${r.contact_name ?? 'customer'}.`)
}
