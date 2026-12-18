import 'server-only'
import { config } from '@/lib/config'
import { createAdminClient } from '@/lib/supabase/server'

/** Base URL for a business's public pages: its active custom domain if any. */
export async function publicBaseUrl(businessId: string): Promise<string> {
  if (config.mode === 'multi') {
    const { data } = await createAdminClient()
      .from('business_domains')
      .select('hostname')
      .eq('business_id', businessId)
      .eq('status', 'active')
      .order('created_at')
      .limit(1)
      .maybeSingle()
    if (data?.hostname) return `https://${data.hostname}`
  }
  return config.appUrl
}
