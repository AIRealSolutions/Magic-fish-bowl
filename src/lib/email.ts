import 'server-only'
import { config } from '@/lib/config'

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Very small, safe text -> HTML: escape, then paragraphs, line breaks and bare https links. */
export function textToHtml(text: string): string {
  return escapeHtml(text.trim())
    .split(/\n{2,}/)
    .map((p) =>
      p
        .replace(/\n/g, '<br>')
        .replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:inherit">$1</a>'),
    )
    .map((p) => `<p style="margin:0 0 16px">${p}</p>`)
    .join('')
}

export function personalize(text: string, vars: { first_name?: string | null; business_name: string }): string {
  const first = (vars.first_name ?? '').trim().split(/\s+/)[0] || 'there'
  return text.replace(/\{\{\s*first_name\s*\}\}/g, first).replace(/\{\{\s*business_name\s*\}\}/g, vars.business_name)
}

export interface MarketingEmailInput {
  businessName: string
  postalAddress: string
  brandColor?: string
  subject: string
  bodyText: string
  contactName?: string | null
  preferencesUrl: string
}

/** Marketing email with sender identity, postal address and working unsubscribe (CAN-SPAM). */
export function renderMarketingEmail(i: MarketingEmailInput) {
  const body = personalize(i.bodyText, { first_name: i.contactName, business_name: i.businessName })
  const subject = personalize(i.subject, { first_name: i.contactName, business_name: i.businessName })
  const color = i.brandColor && /^#[0-9a-fA-F]{6}$/.test(i.brandColor) ? i.brandColor : '#0284c7'
  const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:${color};color:#fff;padding:16px 24px;font-weight:bold;font-size:18px">${escapeHtml(i.businessName)}</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.6">${textToHtml(body)}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5">
You are receiving this because you asked ${escapeHtml(i.businessName)} to keep in touch.<br>
${escapeHtml(i.businessName)} · ${escapeHtml(i.postalAddress)}<br>
<a href="${escapeHtml(i.preferencesUrl)}" style="color:#64748b">Unsubscribe or manage preferences</a>
</td></tr></table></td></tr></table></body></html>`
  const text = `${body}\n\n--\nYou are receiving this because you asked ${i.businessName} to keep in touch.\n${i.businessName} · ${i.postalAddress}\nUnsubscribe or manage preferences: ${i.preferencesUrl}\n`
  return { subject, html, text }
}

export interface SendResult {
  ok: boolean
  id?: string
  error?: string
  retryable?: boolean
}

/** Sends via Resend's HTTP API. Returns a per-message result; never throws. */
export async function sendEmail(msg: {
  to: string
  subject: string
  html: string
  text: string
  fromName?: string
  replyTo?: string | null
  headers?: Record<string, string>
  idempotencyKey?: string
}): Promise<SendResult> {
  if (!config.emailEnabled) return { ok: false, error: 'email_not_configured', retryable: false }
  const fromAddress = process.env.EMAIL_FROM!
  const from = msg.fromName ? `${msg.fromName.replace(/[<>"]/g, '')} <${fromAddress}>` : fromAddress
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        ...(msg.idempotencyKey ? { 'Idempotency-Key': msg.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        reply_to: msg.replyTo || undefined,
        headers: msg.headers,
      }),
    })
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string }
    if (res.ok && data.id) return { ok: true, id: data.id }
    return {
      ok: false,
      error: `${res.status} ${data.name ?? ''}`.trim(),
      retryable: res.status === 429 || res.status >= 500,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'network_error', retryable: true }
  }
}
