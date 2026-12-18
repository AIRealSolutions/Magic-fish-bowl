/**
 * Runtime configuration. One codebase supports two deployment modes:
 *
 *  - MFB_MODE=multi  (default) Hosted SaaS. Many businesses share one Supabase
 *    database; Row Level Security keeps every business's data private. Each
 *    business may attach its own custom domain for its public pages.
 *
 *  - MFB_MODE=single Dedicated install. One business, its own Vercel project,
 *    its own Supabase project and its own domain. Billing is optional.
 */
export type TenancyMode = 'multi' | 'single'

function env(name: string): string | undefined {
  const v = process.env[name]
  return v && v.trim() !== '' ? v.trim() : undefined
}

export const config = {
  get mode(): TenancyMode {
    return env('MFB_MODE') === 'single' ? 'single' : 'multi'
  },
  get appUrl(): string {
    return (env('NEXT_PUBLIC_APP_URL') ?? 'http://localhost:3000').replace(/\/$/, '')
  },
  get appName(): string {
    return env('NEXT_PUBLIC_APP_NAME') ?? 'MagicFishbowl'
  },
  /** Hostnames that serve the full app (dashboard + marketing). Everything else is a custom domain. */
  get primaryHosts(): string[] {
    const hosts = new Set<string>(['localhost', '127.0.0.1'])
    try {
      hosts.add(new URL(this.appUrl).hostname)
    } catch {}
    for (const h of (env('MFB_PRIMARY_HOSTS') ?? '').split(',')) if (h.trim()) hosts.add(h.trim().toLowerCase())
    return [...hosts]
  },
  /** Allow new businesses to sign up (hosted mode). Single mode always allows exactly one. */
  get allowSignup(): boolean {
    return env('MFB_ALLOW_SIGNUP') !== 'false'
  },
  get billingEnabled(): boolean {
    return !!env('STRIPE_SECRET_KEY') && !!env('STRIPE_WEBHOOK_SECRET')
  },
  get emailEnabled(): boolean {
    return !!env('RESEND_API_KEY') && !!env('EMAIL_FROM')
  },
  get vercelDomainsEnabled(): boolean {
    return !!env('VERCEL_API_TOKEN') && !!env('VERCEL_PROJECT_ID')
  },
  get trialDays(): number {
    const n = Number(env('MFB_TRIAL_DAYS') ?? '14')
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 14
  },
  env,
}

export function isPrimaryHost(host: string): boolean {
  const h = host.toLowerCase()
  if (config.primaryHosts.includes(h)) return true
  // Vercel preview/production URLs always serve the full app.
  if (h.endsWith('.vercel.app')) return true
  return false
}
