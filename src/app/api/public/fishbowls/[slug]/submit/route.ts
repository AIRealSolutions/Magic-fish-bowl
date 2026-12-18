import { NextResponse, after, type NextRequest } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/server'
import { hashForBucket, signPreferenceToken } from '@/lib/tokens'
import { friendlyDbError } from '@/lib/http'
import { config } from '@/lib/config'
import { escapeHtml, sendEmail } from '@/lib/email'
import { getPublicFishbowl } from '@/app/f/[slug]/data'

const Body = z.object({
  nonce: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
  version: z.coerce.number().int().min(0),
  full_name: z.string().trim().max(120).optional().default(''),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).optional().default(''),
  phone: z.string().trim().max(32).regex(/^[0-9+().\-\s]*$/, 'Invalid phone').optional().default(''),
  email_opt_in: z.string().optional(),
  sms_opt_in: z.string().optional(),
  website: z.string().optional(), // honeypot
})

/**
 * Public capture endpoint. Accepts a plain HTML form post (no JS needed) or
 * JSON. Contact data goes to exactly one business. Rate-limited per IP.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params
  const isJson = (req.headers.get('content-type') ?? '').includes('application/json')
  const back = (path: string) => new URL(path, req.nextUrl.origin)
  const fail = (message: string, status = 400) =>
    isJson
      ? NextResponse.json({ error: { message } }, { status })
      : NextResponse.redirect(back(`/f/${slug}?error=${encodeURIComponent(message)}`), 303)

  const raw = isJson ? await req.json().catch(() => ({})) : Object.fromEntries((await req.formData()).entries())
  const parsed = Body.safeParse(raw)
  if (!parsed.success) return fail('Please check your details and try again.')
  const b = parsed.data
  if (b.website) return isJson ? NextResponse.json({ data: { ok: true } }) : NextResponse.redirect(back(`/f/${slug}/thanks`), 303)
  if (!b.email && !b.phone) return fail('Please enter an email or phone number.')

  const admin = createAdminClient()
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const ipHash = hashForBucket(ip)
  const [perForm, perIp] = await Promise.all([
    admin.rpc('rate_limit_hit', { p_bucket: `fb:${slug}:${ipHash}`, p_window_seconds: 600, p_max: 8 }),
    admin.rpc('rate_limit_hit', { p_bucket: `ip:${ipHash}`, p_window_seconds: 3600, p_max: 40 }),
  ])
  if (perForm.data === false || perIp.data === false) return fail('Too many attempts. Please wait a few minutes.', 429)

  const { data, error } = await admin.rpc('submit_fishbowl', {
    p_slug: slug,
    p_version: b.version,
    p_nonce: b.nonce,
    p_full_name: b.full_name,
    p_email: b.email || null,
    p_phone: b.phone || null,
    p_email_opt_in: b.email_opt_in === '1' || b.email_opt_in === 'true',
    p_sms_opt_in: b.sms_opt_in === '1' || b.sms_opt_in === 'true',
    p_evidence: {
      ip_hash: ipHash,
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 200),
      submitted_at: new Date().toISOString(),
      form_url: `${req.nextUrl.origin}/f/${slug}`,
    },
  })
  if (error) return fail(friendlyDbError(error), error.code === 'P0002' ? 404 : 400)
  const row = (data as { contact_id: string; business_id: string; claim_code: string | null; duplicate: boolean }[])[0]

  // Transactional receipt (requested by the person): confirmation + offer code
  // + how to opt out. Sent after the response so the page stays fast.
  if (b.email && !row.duplicate && config.emailEnabled) {
    after(async () => {
      const f = await getPublicFishbowl(slug)
      if (!f) return
      const prefs = `${req.nextUrl.origin}/p/${signPreferenceToken(row.business_id, row.contact_id)}`
      const codeLine = row.claim_code && f.offer_title ? `Your code for "${f.offer_title}": ${row.claim_code}` : ''
      const text = `Thanks for signing up with ${f.business_name}!\n\n${codeLine}\n\nManage your preferences: ${prefs}\n${f.business_name}${f.postal_address ? ' · ' + f.postal_address : ''}`
      await sendEmail({
        to: b.email,
        subject: `Welcome to ${f.business_name}`,
        text,
        html: `<p>Thanks for signing up with <strong>${escapeHtml(f.business_name)}</strong>!</p>${
          codeLine ? `<p style="font-size:18px"><strong>${escapeHtml(codeLine)}</strong></p>` : ''
        }<p style="font-size:12px;color:#64748b"><a href="${escapeHtml(prefs)}">Manage your preferences</a><br>${escapeHtml(
          f.business_name,
        )}${f.postal_address ? ' · ' + escapeHtml(f.postal_address) : ''}</p>`,
        fromName: f.business_name,
        idempotencyKey: `welcome-${row.contact_id}-${b.nonce}`,
      })
    })
  }

  const thanks = `/f/${slug}/thanks${row.claim_code ? `?code=${encodeURIComponent(row.claim_code)}` : ''}`
  return isJson
    ? NextResponse.json({ data: { ok: true, claimCode: row.claim_code, duplicate: row.duplicate } })
    : NextResponse.redirect(back(thanks), 303)
}
