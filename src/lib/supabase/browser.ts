import { createBrowserClient } from '@supabase/ssr'

/** Browser client: used only for Supabase Auth (sign in / sign up). */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
}
