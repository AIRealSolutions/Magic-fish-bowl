import { NextResponse } from 'next/server'
import { config } from '@/lib/config'
import { createAdminClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/** Liveness + configuration check. No secrets, counts or identifiers. */
export async function GET() {
  const checks: Record<string, boolean> = {
    supabase_env: !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    token_secret: (process.env.MFB_TOKEN_SECRET ?? '').length >= 32,
    email: config.emailEnabled,
    billing: config.billingEnabled,
    cron_secret: !!process.env.CRON_SECRET,
  }
  let schema = false
  if (checks.supabase_env) {
    const { error } = await createAdminClient().from('businesses').select('id', { head: true, count: 'exact' }).limit(1)
    schema = !error
  }
  checks.mfb_schema_exposed = schema
  const ok = checks.supabase_env && checks.token_secret && schema
  return NextResponse.json({ status: ok ? 'ok' : 'degraded', mode: config.mode, checks }, { status: ok ? 200 : 503 })
}
