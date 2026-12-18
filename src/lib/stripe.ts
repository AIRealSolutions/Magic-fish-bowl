import 'server-only'
import Stripe from 'stripe'

export type Plan = 'starter' | 'pro' | 'agency'

export const PLANS: Record<Plan, { label: string; price: number; blurb: string; features: string[] }> = {
  starter: {
    label: 'Starter',
    price: 49,
    blurb: 'One location getting started',
    features: ['3 fishbowls', '3 private offers', '3 team seats', 'Email campaigns', 'CSV export'],
  },
  pro: {
    label: 'Growth',
    price: 99,
    blurb: 'Busy businesses and teams',
    features: ['25 fishbowls', '25 private offers', '10 team seats', 'Custom domain', 'Priority support'],
  },
  agency: {
    label: 'Professional',
    price: 199,
    blurb: 'Multi-location and agencies',
    features: ['Unlimited fishbowls', 'Unlimited offers', 'Unlimited seats', 'Custom domains', 'Dedicated support'],
  },
}

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new Error('Stripe is not configured')
  return new Stripe(key)
}

export function priceIdFor(plan: Plan): string | undefined {
  return {
    starter: process.env.STRIPE_PRICE_STARTER,
    pro: process.env.STRIPE_PRICE_PRO,
    agency: process.env.STRIPE_PRICE_AGENCY,
  }[plan]
}

export function planForPrice(priceId: string | null | undefined): Plan | null {
  if (!priceId) return null
  for (const p of ['starter', 'pro', 'agency'] as Plan[]) if (priceIdFor(p) === priceId) return p
  return null
}

export function mapStatus(s: Stripe.Subscription.Status): 'trialing' | 'active' | 'past_due' | 'canceled' {
  switch (s) {
    case 'trialing':
      return 'trialing'
    case 'active':
      return 'active'
    case 'past_due':
    case 'unpaid':
    case 'incomplete':
      return 'past_due'
    default:
      return 'canceled'
  }
}
