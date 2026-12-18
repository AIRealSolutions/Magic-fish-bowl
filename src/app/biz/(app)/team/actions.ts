'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireCapability } from '@/lib/tenant'
import { createAdminClient } from '@/lib/supabase/server'
import { friendlyDbError } from '@/lib/http'
import { hashToken, newOpaqueToken } from '@/lib/tokens'
import { config } from '@/lib/config'
import { escapeHtml, sendEmail } from '@/lib/email'

const back = (kind: 'ok' | 'error', msg: string, extra = ''): never =>
  redirect(`/biz/team?${kind}=${encodeURIComponent(msg)}${extra}`)

export async function inviteMember(formData: FormData) {
  const { business, user } = await requireCapability('manageTeam')
  const p = z
    .object({ email: z.string().trim().toLowerCase().email(), role: z.enum(['manager', 'marketer', 'staff', 'analyst']) })
    .safeParse(Object.fromEntries(formData.entries()))
  if (!p.success) back('error', 'Enter a valid email and role.')
  const token = newOpaqueToken()
  const { error } = await createAdminClient().from('business_invites').insert({
    business_id: business.id,
    email: p.data!.email,
    role: p.data!.role,
    token_hash: hashToken(token),
    invited_by: user.id,
  })
  if (error) back('error', friendlyDbError(error))
  const link = `${config.appUrl}/invite/${token}`
  const sent = await sendEmail({
    to: p.data!.email,
    subject: `You're invited to join ${business.name} on ${config.appName}`,
    text: `${user.email} invited you to join ${business.name} as ${p.data!.role}.\n\nAccept: ${link}\n\nThis link expires in 7 days.`,
    html: `<p>${escapeHtml(user.email ?? 'A teammate')} invited you to join <strong>${escapeHtml(business.name)}</strong> as ${p.data!.role}.</p><p><a href="${link}">Accept invitation</a></p><p style="color:#64748b;font-size:12px">This link expires in 7 days.</p>`,
  })
  if (sent.ok) back('ok', `Invitation emailed to ${p.data!.email}.`)
  // No email provider: show the link once so the owner can share it directly.
  back('ok', `Invitation created. Share this link with ${p.data!.email} (shown once):`, `&link=${encodeURIComponent(link)}`)
}

export async function changeRole(formData: FormData) {
  const { supabase, business, user } = await requireCapability('manageTeam')
  const userId = z.string().uuid().parse(formData.get('user_id'))
  const role = z.enum(['owner', 'manager', 'marketer', 'staff', 'analyst']).parse(formData.get('role'))
  if (userId === user.id && role !== 'owner') {
    const { count } = await supabase.from('business_members').select('user_id', { count: 'exact', head: true })
      .eq('business_id', business.id).eq('role', 'owner').eq('status', 'active')
    if ((count ?? 0) <= 1) back('error', 'Add another owner before stepping down.')
  }
  const { error } = await supabase.from('business_members').update({ role }).eq('business_id', business.id).eq('user_id', userId)
  if (error) back('error', friendlyDbError(error))
  back('ok', 'Role updated.')
}

export async function removeMember(formData: FormData) {
  const { supabase, business, user } = await requireCapability('manageTeam')
  const userId = z.string().uuid().parse(formData.get('user_id'))
  if (userId === user.id) back('error', 'You cannot remove yourself.')
  const { error } = await supabase.from('business_members').delete().eq('business_id', business.id).eq('user_id', userId)
  if (error) back('error', friendlyDbError(error))
  back('ok', 'Member removed.')
}

export async function revokeInvite(formData: FormData) {
  const { supabase, business } = await requireCapability('manageTeam')
  const id = z.string().uuid().parse(formData.get('id'))
  await supabase.from('business_invites').delete().eq('id', id).eq('business_id', business.id)
  back('ok', 'Invitation revoked.')
}
