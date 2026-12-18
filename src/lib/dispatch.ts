import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { renderMarketingEmail, sendEmail } from '@/lib/email'
import { signPreferenceToken } from '@/lib/tokens'
import { publicBaseUrl } from '@/lib/urls'

interface Leased {
  id: string
  business_id: string
  campaign_id: string
  contact_id: string
  to_address: string
  subject: string
  body_text: string
  business_name: string
  postal_address: string
  reply_to_email: string | null
  contact_name: string | null
  brand: { color?: string } | null
}

/**
 * Leases due outbox messages (consent and suppression re-checked in the
 * database at lease time), sends each one and records the per-message result.
 */
export async function dispatchOutbox(maxBatches = 4, batchSize = 50) {
  const admin = createAdminClient()
  const totals = { sent: 0, failed: 0 }
  const baseCache = new Map<string, string>()
  for (let i = 0; i < maxBatches; i++) {
    const { data, error } = await admin.rpc('claim_outbox', { p_limit: batchSize })
    if (error) throw new Error(`claim_outbox failed: ${error.message}`)
    const batch = (data ?? []) as Leased[]
    if (batch.length === 0) break
    for (const m of batch) {
      if (!baseCache.has(m.business_id)) baseCache.set(m.business_id, await publicBaseUrl(m.business_id))
      const base = baseCache.get(m.business_id)!
      const token = signPreferenceToken(m.business_id, m.contact_id)
      const prefsUrl = `${base}/p/${token}`
      const oneClick = `${base}/api/unsubscribe?t=${encodeURIComponent(token)}`
      const email = renderMarketingEmail({
        businessName: m.business_name,
        postalAddress: m.postal_address,
        brandColor: m.brand?.color,
        subject: m.subject,
        bodyText: m.body_text,
        contactName: m.contact_name,
        preferencesUrl: prefsUrl,
      })
      const result = await sendEmail({
        to: m.to_address,
        subject: email.subject,
        html: email.html,
        text: email.text,
        fromName: m.business_name,
        replyTo: m.reply_to_email,
        idempotencyKey: `outbox-${m.id}`,
        headers: {
          'List-Unsubscribe': `<${oneClick}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      })
      const ok = result.ok
      await admin.rpc('complete_outbox', {
        p_id: m.id,
        p_ok: ok,
        p_provider_id: result.id ?? null,
        // Permanent errors (bad address, config) are failed immediately, not retried.
        p_error: ok ? null : result.error,
        p_permanent: !ok && !result.retryable,
      })
      if (ok) totals.sent++
      else totals.failed++
    }
  }
  return totals
}
