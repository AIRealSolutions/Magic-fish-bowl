import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyPreferenceToken } from '@/lib/tokens'

/** RFC 8058 one-click unsubscribe (List-Unsubscribe-Post). */
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t') ?? ''
  const v = verifyPreferenceToken(token)
  if (!v) return NextResponse.json({ error: { message: 'invalid token' } }, { status: 400 })
  const { error } = await createAdminClient().rpc('set_email_preference', {
    p_business: v.businessId,
    p_contact: v.contactId,
    p_opt_in: false,
    p_source: 'unsubscribe_link',
    p_evidence: { one_click: true, at: new Date().toISOString() },
  })
  if (error) return NextResponse.json({ error: { message: 'unavailable' } }, { status: 503 })
  return NextResponse.json({ data: { unsubscribed: true } })
}

/** A human clicking the header link in a browser lands on the preference page. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t') ?? ''
  return NextResponse.redirect(new URL(`/p/${encodeURIComponent(token)}`, req.nextUrl.origin), 303)
}
