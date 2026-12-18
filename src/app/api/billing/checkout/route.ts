import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { requireTenant } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { config } from '@/lib/config'
import { createAdminClient } from '@/lib/supabase/server'
import { priceIdFor, stripe } from '@/lib/stripe'
import { sameOrigin } from '@/lib/origin'

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: { message: 'bad origin' } }, { status: 403 })
  if (!config.billingEnabled) return NextResponse.json({ error: { message: 'billing disabled' } }, { status: 404 })
  const { business, role, user } = await requireTenant()
  if (!can(role, 'manageBilling')) return NextResponse.json({ error: { message: 'forbidden' } }, { status: 403 })
  const plan = z.enum(['starter', 'pro', 'agency']).safeParse((await req.formData()).get('plan'))
  const price = plan.success ? priceIdFor(plan.data) : undefined
  if (!plan.success || !price) return NextResponse.redirect(new URL('/biz/billing?error=Invalid%20plan', req.url), 303)

  const s = stripe()
  let customerId = business.stripe_customer_id
  if (!customerId) {
    const customer = await s.customers.create(
      { email: user.email, name: business.name, metadata: { business_id: business.id } },
      { idempotencyKey: `customer-${business.id}` },
    )
    customerId = customer.id
    await createAdminClient().from('businesses').update({ stripe_customer_id: customerId }).eq('id', business.id).is('stripe_customer_id', null)
  }
  // Honour any remaining in-app trial: first charge happens when it ends.
  const trialEnd = business.trial_ends_at ? Math.floor(new Date(business.trial_ends_at).getTime() / 1000) : 0
  const session = await s.checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    client_reference_id: business.id,
    subscription_data: {
      metadata: { business_id: business.id },
      ...(trialEnd > Date.now() / 1000 + 48 * 3600 ? { trial_end: trialEnd } : {}),
    },
    metadata: { business_id: business.id, plan: plan.data },
    success_url: `${config.appUrl}/biz/billing?success=1`,
    cancel_url: `${config.appUrl}/biz/billing`,
  })
  return NextResponse.redirect(session.url!, 303)
}
