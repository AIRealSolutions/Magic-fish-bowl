'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ACTIVE_BUSINESS_COOKIE, getMemberships } from '@/lib/tenant'

export async function switchBusiness(formData: FormData) {
  const id = String(formData.get('business_id') ?? '')
  const memberships = await getMemberships()
  if (!memberships.some((m) => m.business.id === id)) redirect('/biz/dashboard')
  ;(await cookies()).set(ACTIVE_BUSINESS_COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  redirect('/biz/dashboard')
}
