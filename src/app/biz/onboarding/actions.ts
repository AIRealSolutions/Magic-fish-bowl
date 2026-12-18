'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { config } from '@/lib/config'
import { createAdminClient } from '@/lib/supabase/server'
import { ACTIVE_BUSINESS_COOKIE, getUser } from '@/lib/tenant'
import { randomSuffix, slugify } from '@/lib/slug'
import { TIMEZONES, CATEGORIES } from '@/lib/utils'

const Input = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.enum(CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  postal_address: z.string().trim().max(300).optional(),
  timezone: z.enum(TIMEZONES as [string, ...string[]]),
})

/**
 * Creates a business for the SIGNED-IN user (never a user id from the form).
 * Plan and status are decided here on the server.
 */
export async function createBusiness(formData: FormData) {
  const user = await getUser()
  if (!user) redirect('/biz?login=1')
  const parsed = Input.safeParse(Object.fromEntries(formData.entries()))
  if (!parsed.success) redirect('/biz/onboarding?error=' + encodeURIComponent('Please complete the required fields.'))
  const admin = createAdminClient()

  if (config.mode === 'single') {
    const { count } = await admin.from('businesses').select('id', { count: 'exact', head: true })
    if ((count ?? 0) > 0) {
      redirect('/biz/onboarding?error=' + encodeURIComponent('This workspace already has an owner. Ask them to invite you.'))
    }
  } else if (!config.allowSignup) {
    redirect('/biz/onboarding?error=' + encodeURIComponent('New sign-ups are currently closed.'))
  } else {
    // Light abuse guard: one user may create at most 5 businesses.
    const { count } = await admin.from('businesses').select('id', { count: 'exact', head: true }).eq('created_by', user.id)
    if ((count ?? 0) >= 5) redirect('/biz/onboarding?error=' + encodeURIComponent('Business limit reached for this account.'))
  }

  const status = config.mode === 'single' || !config.billingEnabled ? 'unmanaged' : 'trialing'
  let businessId: string | null = null
  for (let attempt = 0; attempt < 4 && !businessId; attempt++) {
    const base = slugify(parsed.data.name)
    const slug = attempt === 0 ? base : `${base.slice(0, 40)}-${randomSuffix(4)}`
    const { data, error } = await admin.rpc('create_business', {
      p_user_id: user.id,
      p_name: parsed.data.name,
      p_slug: slug,
      p_category: parsed.data.category,
      p_postal_address: parsed.data.postal_address || null,
      p_timezone: parsed.data.timezone,
      p_status: status,
      p_trial_days: config.trialDays,
    })
    if (!error) businessId = data as string
    else if (error.code !== '23505') {
      console.error('create_business failed', error.code)
      redirect('/biz/onboarding?error=' + encodeURIComponent('Could not create your business. Please try again.'))
    }
  }
  if (!businessId) redirect('/biz/onboarding?error=' + encodeURIComponent('Could not create your business. Please try again.'))

  ;(await cookies()).set(ACTIVE_BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  redirect('/biz/fishbowls?ok=' + encodeURIComponent('Welcome! Create your first fishbowl to start capturing customers.'))
}
