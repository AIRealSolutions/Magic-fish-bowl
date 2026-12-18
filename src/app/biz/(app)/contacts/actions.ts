'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireCapability } from '@/lib/tenant'
import { friendlyDbError } from '@/lib/http'

const back = (path: string, kind: 'ok' | 'error', msg: string): never => redirect(`${path}?${kind}=${encodeURIComponent(msg)}`)

const tagsFrom = (v: FormDataEntryValue | null) =>
  String(v ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '').slice(0, 40))
    .filter(Boolean)
    .slice(0, 20)

const ContactInput = z.object({
  full_name: z.string().trim().max(120).optional(),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).optional(),
  phone: z.string().trim().max(32).regex(/^[0-9+().\-\s]*$/).optional(),
  notes: z.string().trim().max(4000).optional(),
})

const MANUAL_CONSENT_TEXT =
  'Customer told a team member they want marketing email from this business (recorded by staff).'

export async function addContact(formData: FormData) {
  const { supabase, business, user } = await requireCapability('editContacts')
  const parsed = ContactInput.safeParse(Object.fromEntries(formData.entries()))
  if (!parsed.success || (!parsed.data.email && !parsed.data.phone)) back('/biz/contacts', 'error', 'Enter a valid email or phone.')
  const d = parsed.data!
  const { data, error } = await supabase
    .from('contacts')
    .insert({
      business_id: business.id,
      full_name: d.full_name || null,
      email: d.email || null,
      phone: d.phone || null,
      notes: d.notes || null,
      tags: tagsFrom(formData.get('tags')),
      source: 'manual',
    })
    .select('id')
    .single()
  if (error) back('/biz/contacts', 'error', error.code === '23505' ? 'A contact with that email already exists.' : friendlyDbError(error))
  if (formData.get('consent_email') === 'on' && d.email) {
    await supabase.from('consent_events').insert({
      business_id: business.id,
      contact_id: data!.id,
      channel: 'email',
      purpose: 'marketing',
      decision: 'granted',
      source: 'manual',
      disclosure_text: MANUAL_CONSENT_TEXT,
      evidence: { note: String(formData.get('consent_note') ?? '').slice(0, 300) },
      actor_user_id: user.id,
    })
  }
  redirect(`/biz/contacts/${data!.id}?ok=${encodeURIComponent('Contact added.')}`)
}

export async function updateContact(formData: FormData) {
  const { supabase, business } = await requireCapability('editContacts')
  const id = z.string().uuid().parse(formData.get('id'))
  const parsed = ContactInput.safeParse(Object.fromEntries(formData.entries()))
  if (!parsed.success || (!parsed.data.email && !parsed.data.phone)) back(`/biz/contacts/${id}`, 'error', 'Enter a valid email or phone.')
  const d = parsed.data!
  const { error } = await supabase
    .from('contacts')
    .update({ full_name: d.full_name || null, email: d.email || null, phone: d.phone || null, notes: d.notes || null, tags: tagsFrom(formData.get('tags')) })
    .eq('id', id)
    .eq('business_id', business.id)
  if (error) back(`/biz/contacts/${id}`, 'error', friendlyDbError(error))
  back(`/biz/contacts/${id}`, 'ok', 'Saved.')
}

export async function recordConsent(formData: FormData) {
  const { supabase, business, user } = await requireCapability('editContacts')
  const id = z.string().uuid().parse(formData.get('id'))
  const decision = z.enum(['granted', 'revoked']).parse(formData.get('decision'))
  const note = String(formData.get('note') ?? '').trim().slice(0, 300)
  if (decision === 'granted' && note.length < 5) back(`/biz/contacts/${id}`, 'error', 'Describe how the customer gave permission (when, where, how).')
  const { error } = await supabase.from('consent_events').insert({
    business_id: business.id,
    contact_id: id,
    channel: 'email',
    purpose: 'marketing',
    decision,
    source: 'manual',
    disclosure_text: decision === 'granted' ? MANUAL_CONSENT_TEXT : 'Customer asked to stop marketing email (recorded by staff).',
    evidence: { note },
    actor_user_id: user.id,
  })
  if (error) back(`/biz/contacts/${id}`, 'error', friendlyDbError(error))
  back(`/biz/contacts/${id}`, 'ok', decision === 'granted' ? 'Permission recorded.' : 'Opt-out recorded.')
}

export async function deleteContact(formData: FormData) {
  const { supabase, business } = await requireCapability('deleteContacts')
  const id = z.string().uuid().parse(formData.get('id'))
  const { error } = await supabase.from('contacts').delete().eq('id', id).eq('business_id', business.id)
  if (error) back(`/biz/contacts/${id}`, 'error', friendlyDbError(error))
  back('/biz/contacts', 'ok', 'Contact and their history were permanently deleted.')
}
