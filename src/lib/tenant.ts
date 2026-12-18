import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { can, type Capability, type Role } from '@/lib/roles'

export const ACTIVE_BUSINESS_COOKIE = 'mfb_business'

export interface Business {
  id: string
  name: string
  slug: string
  category: string | null
  postal_address: string | null
  phone: string | null
  website: string | null
  reply_to_email: string | null
  timezone: string
  brand: { color?: string; logo_url?: string; voice?: string }
  plan: 'starter' | 'pro' | 'agency'
  subscription_status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'unmanaged'
  trial_ends_at: string | null
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  suspended_at: string | null
  suspended_reason: string | null
}

export interface Membership {
  role: Role
  business: Business
}

export const getUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
})

export const getMemberships = cache(async (): Promise<Membership[]> => {
  const user = await getUser()
  if (!user) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('business_members')
    .select('role, business:businesses(*)')
    .eq('user_id', user.id)
    .eq('status', 'active')
  if (error) throw new Error(`Could not load memberships: ${error.message}`)
  return ((data ?? []) as unknown as Membership[]).filter((m) => m.business)
})

/**
 * Resolves the signed-in user and the business they are acting for. The active
 * business comes from a cookie but is ALWAYS re-validated against the user's
 * memberships, so a forged cookie grants nothing.
 */
export const requireTenant = cache(async () => {
  const user = await getUser()
  if (!user) redirect('/biz?login=1')
  const memberships = await getMemberships()
  if (memberships.length === 0) redirect('/biz/onboarding')
  const wanted = (await cookies()).get(ACTIVE_BUSINESS_COOKIE)?.value
  const active = memberships.find((m) => m.business.id === wanted) ?? memberships[0]
  const supabase = await createClient()
  return { user, supabase, business: active.business, role: active.role, memberships }
})

export async function requireCapability(cap: Capability) {
  const t = await requireTenant()
  if (!can(t.role, cap)) redirect('/biz/dashboard?error=' + encodeURIComponent('You do not have permission to do that.'))
  return t
}
