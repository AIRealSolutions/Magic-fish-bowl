import 'server-only'
import { headers } from 'next/headers'

/** Best-effort client IP for rate limiting (hashed before storage). */
export async function clientIp(): Promise<string> {
  const h = await headers()
  return (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown'
}

/** Postgres/PostgREST error -> safe user-facing message. */
export function friendlyDbError(err: { message?: string; code?: string; hint?: string } | null | undefined): string {
  if (!err) return 'Something went wrong.'
  const m = err.message ?? ''
  if (m.includes('Plan limit reached')) return m + '. Upgrade your plan to add more.'
  if (err.code === '23505') return 'That already exists.'
  if (err.code === '42501' || m.includes('row-level security') || m.includes('permission denied') || m === 'forbidden')
    return 'You do not have permission to do that.'
  const known: Record<string, string> = {
    postal_address_required: 'Add your business postal address in Settings before sending marketing email (required by law).',
    content_required: 'Add a subject and message first.',
    campaign_not_draft: 'This campaign has already been approved.',
    subscription_inactive: 'Your subscription is not active. Visit Billing to continue sending.',
    claim_not_found: 'No offer found with that code.',
    invite_invalid: 'This invitation is invalid or has expired.',
    invite_email_mismatch: 'This invitation was sent to a different email address.',
    fishbowl_not_found: 'This form is not available.',
    fishbowl_version_changed: 'This form was just updated. Please reload and try again.',
    contact_required: 'Please enter an email or phone number.',
    phone_required: 'Please enter a phone number.',
    user_not_found: 'No account exists with that email. Ask them to sign up first.',
    last_admin: 'You cannot remove the last platform admin.',
    not_an_admin: 'That person is not a platform admin.',
    business_not_found: 'Business not found.',
    reason_required: 'Enter a reason.',
    invalid_plan: 'Choose a valid plan.',
    invalid_status: 'Choose a valid status.',
  }
  for (const k of Object.keys(known)) if (m.includes(k)) return known[k]
  return 'Something went wrong. Please try again.'
}
