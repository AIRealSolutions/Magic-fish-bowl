import 'server-only'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getUser } from '@/lib/tenant'

export { PLAN_OPTIONS, STATUS_OPTIONS, statusTone } from '@/lib/platform-ui'

/**
 * Platform super-admins operate the hosted service. The check runs in the
 * database (mfb.am_platform_admin uses auth.uid()), and every admin RPC
 * re-checks it, so this helper only decides what to render.
 */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const user = await getUser()
  if (!user) return false
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('am_platform_admin')
  return !error && data === true
})

export async function requirePlatformAdmin() {
  const user = await getUser()
  if (!user) redirect('/biz?login=1&next=/admin')
  // Non-admins get a plain 404 so the console's existence is not advertised.
  if (!(await isPlatformAdmin())) notFound()
  const supabase = await createClient()
  return { user, supabase }
}
