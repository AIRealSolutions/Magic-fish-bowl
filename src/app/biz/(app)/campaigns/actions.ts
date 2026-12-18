'use server'

import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireCapability } from '@/lib/tenant'
import { friendlyDbError } from '@/lib/http'
import { createAdminClient } from '@/lib/supabase/server'
import { dispatchOutbox } from '@/lib/dispatch'
import { config } from '@/lib/config'

const back = (path: string, kind: 'ok' | 'error', msg: string): never => redirect(`${path}?${kind}=${encodeURIComponent(msg)}`)

export async function createCampaign(formData: FormData) {
  const { supabase, business, user } = await requireCapability('buildMarketing')
  const name = z.string().trim().min(1).max(120).safeParse(formData.get('name'))
  if (!name.success) back('/biz/campaigns', 'error', 'Name your campaign.')
  const { data, error } = await supabase
    .from('campaigns')
    .insert({ business_id: business.id, name: name.data, created_by: user.id, subject: '', body_text: 'Hi {{first_name}},\n\n' })
    .select('id')
    .single()
  if (error) back('/biz/campaigns', 'error', friendlyDbError(error))
  redirect(`/biz/campaigns/${data!.id}`)
}

const Draft = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().max(200),
  body_text: z.string().max(20000),
  segment_tag: z.string().trim().max(40).optional(),
})

export async function saveCampaign(formData: FormData) {
  const { supabase, business } = await requireCapability('buildMarketing')
  const p = Draft.safeParse(Object.fromEntries(formData.entries()))
  const id = String(formData.get('id'))
  if (!p.success) back(`/biz/campaigns/${id}`, 'error', 'Please check the fields.')
  const d = p.data!
  const { data, error } = await supabase
    .from('campaigns')
    .update({ name: d.name, subject: d.subject, body_text: d.body_text, segment_tag: d.segment_tag?.toLowerCase() || null })
    .eq('id', d.id)
    .eq('business_id', business.id)
    .select('id')
  if (error) back(`/biz/campaigns/${d.id}`, 'error', friendlyDbError(error))
  if (!data?.length) back(`/biz/campaigns/${d.id}`, 'error', 'Approved campaigns cannot be edited.')
  back(`/biz/campaigns/${d.id}`, 'ok', 'Draft saved.')
}

/** Owner/manager approval: freezes content and queues consenting recipients. */
export async function approveCampaign(formData: FormData) {
  const { user } = await requireCapability('sendCampaigns')
  const id = z.string().uuid().parse(formData.get('id'))
  if (!config.emailEnabled) back(`/biz/campaigns/${id}`, 'error', 'Email sending is not configured on this server (RESEND_API_KEY / EMAIL_FROM).')
  const when = String(formData.get('scheduled_at') ?? '').trim()
  const scheduled = when ? new Date(when) : null
  if (scheduled && (isNaN(scheduled.getTime()) || scheduled.getTime() < Date.now() - 60_000))
    back(`/biz/campaigns/${id}`, 'error', 'Pick a time in the future, or leave blank to send now.')
  // Tenant + role are re-checked inside queue_campaign against the session user.
  const { data, error } = await createAdminClient().rpc('queue_campaign', {
    p_user: user.id,
    p_campaign: id,
    p_scheduled_at: scheduled ? scheduled.toISOString() : null,
  })
  if (error) back(`/biz/campaigns/${id}`, 'error', friendlyDbError(error))
  if (!scheduled) after(() => dispatchOutbox(2).catch((e) => console.error('dispatch failed', e)))
  back(`/biz/campaigns/${id}`, 'ok', `${data} recipient(s) queued${scheduled ? ' for the scheduled time' : '; sending now'}.`)
}

export async function cancelCampaign(formData: FormData) {
  const { user } = await requireCapability('sendCampaigns')
  const id = z.string().uuid().parse(formData.get('id'))
  const { error } = await createAdminClient().rpc('cancel_campaign', { p_user: user.id, p_campaign: id })
  if (error) back(`/biz/campaigns/${id}`, 'error', friendlyDbError(error))
  back(`/biz/campaigns/${id}`, 'ok', 'Campaign canceled. Messages not yet sent will not go out.')
}

export async function deleteCampaign(formData: FormData) {
  const { supabase, business } = await requireCapability('buildMarketing')
  const id = z.string().uuid().parse(formData.get('id'))
  await supabase.from('campaigns').delete().eq('id', id).eq('business_id', business.id).eq('status', 'draft')
  back('/biz/campaigns', 'ok', 'Draft deleted.')
}
