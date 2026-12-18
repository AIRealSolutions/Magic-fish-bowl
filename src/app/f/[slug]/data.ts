import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/server'

export interface PublicFishbowl {
  fishbowl_id: string
  business_id: string
  business_name: string
  business_slug: string
  brand: { color?: string; logo_url?: string } | null
  postal_address: string | null
  headline: string
  description: string | null
  ask_phone: boolean
  require_phone: boolean
  email_consent_text: string
  sms_enabled: boolean
  sms_consent_text: string | null
  thank_you_text: string
  version: number
  offer_title: string | null
  offer_description: string | null
}

export const getPublicFishbowl = cache(async (slug: string): Promise<PublicFishbowl | null> => {
  if (!/^[a-z0-9-]{4,64}$/.test(slug)) return null
  const { data, error } = await createAdminClient().rpc('get_public_fishbowl', { p_slug: slug })
  if (error) throw new Error(error.message)
  return ((data ?? []) as PublicFishbowl[])[0] ?? null
})

export function brandColor(f: PublicFishbowl): string {
  const c = f.brand?.color
  return c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#0284c7'
}
