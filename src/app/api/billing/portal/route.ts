import { NextResponse, type NextRequest } from 'next/server'
import { requireTenant } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { config } from '@/lib/config'
import { stripe } from '@/lib/stripe'
import { sameOrigin } from '@/lib/origin'

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: { message: 'bad origin' } }, { status: 403 })
  if (!config.billingEnabled) return NextResponse.json({ error: { message: 'billing disabled' } }, { status: 404 })
  const { business, role } = await requireTenant()
  if (!can(role, 'manageBilling') || !business.stripe_customer_id)
    return NextResponse.redirect(new URL('/biz/billing', req.url), 303)
  const session = await stripe().billingPortal.sessions.create({
    customer: business.stripe_customer_id,
    return_url: `${config.appUrl}/biz/billing`,
  })
  return NextResponse.redirect(session.url, 303)
}
