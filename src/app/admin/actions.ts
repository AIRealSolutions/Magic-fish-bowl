'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requirePlatformAdmin, PLAN_OPTIONS, STATUS_OPTIONS } from '@/lib/platform'
import { friendlyDbError } from '@/lib/http'

const go = (path: string, kind: 'ok' | 'error', msg: string): never =>
  redirect(`${path}${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}`)

const uuid = z.string().uuid()

export async function setPlan(formData: FormData) {
  const { supabase } = await requirePlatformAdmin()
  const p = z
    .object({
      business_id: uuid,
      plan: z.enum(PLAN_OPTIONS),
      status: z.enum(STATUS_OPTIONS),
      trial_ends_at: z.string().trim().optional(),
      note: z.string().trim().max(300).optional(),
    })
    .safeParse(Object.fromEntries(formData.entries()))
  if (!p.success) go('/admin/businesses', 'error', 'Invalid plan change.')
  const d = p.data!
  const path = `/admin/businesses/${d.business_id}`
  const trial = d.trial_ends_at ? new Date(`${d.trial_ends_at}T23:59:59Z`) : null
  if (trial && Number.isNaN(trial.getTime())) go(path, 'error', 'Invalid trial end date.')
  const { error } = await supabase.rpc('admin_set_plan', {
    p_business: d.business_id,
    p_plan: d.plan,
    p_status: d.status,
    p_trial_ends_at: trial ? trial.toISOString() : null,
    p_note: d.note || null,
  })
  if (error) go(path, 'error', friendlyDbError(error))
  revalidatePath('/admin', 'layout')
  go(path, 'ok', 'Plan updated.')
}

export async function suspendBusiness(formData: FormData) {
  const { supabase } = await requirePlatformAdmin()
  const p = z
    .object({ business_id: uuid, reason: z.string().trim().min(3, 'Give a reason').max(500) })
    .safeParse(Object.fromEntries(formData.entries()))
  const id = String(formData.get('business_id') ?? '')
  const path = uuid.safeParse(id).success ? `/admin/businesses/${id}` : '/admin/businesses'
  if (!p.success) go(path, 'error', 'Enter a reason for the suspension (the business owner can see it).')
  const { error } = await supabase.rpc('admin_suspend_business', { p_business: p.data!.business_id, p_reason: p.data!.reason })
  if (error) go(path, 'error', friendlyDbError(error))
  revalidatePath('/admin', 'layout')
  go(path, 'ok', 'Business suspended. Its public pages, custom domains and email sending are paused.')
}

export async function unsuspendBusiness(formData: FormData) {
  const { supabase } = await requirePlatformAdmin()
  const p = uuid.safeParse(formData.get('business_id'))
  if (!p.success) go('/admin/businesses', 'error', 'Invalid business.')
  const path = `/admin/businesses/${p.data}`
  const { error } = await supabase.rpc('admin_unsuspend_business', { p_business: p.data })
  if (error) go(path, 'error', friendlyDbError(error))
  revalidatePath('/admin', 'layout')
  go(path, 'ok', 'Suspension lifted.')
}

export async function grantAdmin(formData: FormData) {
  const { supabase } = await requirePlatformAdmin()
  const p = z
    .object({ email: z.string().trim().toLowerCase().email(), note: z.string().trim().max(200).optional() })
    .safeParse(Object.fromEntries(formData.entries()))
  if (!p.success) go('/admin/admins', 'error', 'Enter a valid email address.')
  const { error } = await supabase.rpc('admin_grant_platform_admin', { p_email: p.data!.email, p_note: p.data!.note || null })
  if (error) go('/admin/admins', 'error', friendlyDbError(error))
  revalidatePath('/admin/admins')
  go('/admin/admins', 'ok', `${p.data!.email} is now a platform admin.`)
}

export async function revokeAdmin(formData: FormData) {
  const { supabase, user } = await requirePlatformAdmin()
  const p = uuid.safeParse(formData.get('user_id'))
  if (!p.success) go('/admin/admins', 'error', 'Invalid user.')
  const { error } = await supabase.rpc('admin_revoke_platform_admin', { p_user: p.data })
  if (error) go('/admin/admins', 'error', friendlyDbError(error))
  if (p.data === user.id) redirect('/biz/dashboard')
  revalidatePath('/admin/admins')
  go('/admin/admins', 'ok', 'Admin access removed.')
}
