import { NextResponse, type NextRequest } from 'next/server'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/server'
import { mapStatus, planForPrice, stripe } from '@/lib/stripe'

/**
 * Signed, replay-safe Stripe webhook. Events are deduplicated by id, and the
 * subscription is always re-fetched from Stripe so out-of-order delivery
 * cannot regress state.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: 'not configured' }, { status: 404 })
  const s = stripe()
  let event: Stripe.Event
  try {
    event = s.webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') ?? '', secret)
  } catch {
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: fresh, error: dupErr } = await admin
    .from('billing_events')
    .upsert({ id: event.id, type: event.type }, { onConflict: 'id', ignoreDuplicates: true })
    .select('id')
  if (dupErr) return NextResponse.json({ error: 'db' }, { status: 500 })
  if (!fresh?.length) {
    const { data: prior } = await admin.from('billing_events').select('processed_at').eq('id', event.id).single()
    if (prior?.processed_at) return NextResponse.json({ received: true, duplicate: true })
  }

  let subscriptionId: string | null = null
  if (event.type === 'checkout.session.completed') {
    const cs = event.data.object as Stripe.Checkout.Session
    subscriptionId = typeof cs.subscription === 'string' ? cs.subscription : cs.subscription?.id ?? null
  } else if (event.type.startsWith('customer.subscription.')) {
    subscriptionId = (event.data.object as Stripe.Subscription).id
  } else if (event.type === 'invoice.payment_failed' || event.type === 'invoice.paid') {
    const inv = event.data.object as Stripe.Invoice & { subscription?: string | { id: string } | null }
    const sub = inv.parent?.subscription_details?.subscription ?? inv.subscription
    subscriptionId = typeof sub === 'string' ? sub : sub?.id ?? null
  }

  if (subscriptionId) {
    const sub = await s.subscriptions.retrieve(subscriptionId)
    const businessId = sub.metadata?.business_id
    if (businessId) {
      const plan = planForPrice(sub.items.data[0]?.price?.id)
      const { error } = await admin
        .from('businesses')
        .update({
          stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
          stripe_subscription_id: sub.id,
          subscription_status: mapStatus(sub.status),
          trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
          ...(plan ? { plan } : {}),
        })
        .eq('id', businessId)
        .neq('subscription_status', 'unmanaged')
      if (error) return NextResponse.json({ error: 'db' }, { status: 500 }) // Stripe retries
      await admin.from('audit_log').insert({ business_id: businessId, action: 'billing.' + event.type, meta: { status: sub.status, plan } })
    }
  }
  await admin.from('billing_events').update({ processed_at: new Date().toISOString() }).eq('id', event.id)
  return NextResponse.json({ received: true })
}
