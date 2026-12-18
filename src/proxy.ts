import { NextResponse, type NextRequest } from 'next/server'
import { isPrimaryHost, config as appConfig } from '@/lib/config'
import { updateSession } from '@/lib/supabase/proxy'

/**
 * 1. Custom domains (hosted mode): a business's own hostname serves ONLY its
 *    public pages (capture forms, preference centre). "/" shows its default
 *    fishbowl. Anything else is sent to the main app.
 * 2. Everywhere else: refresh the Supabase session and guard /biz/*.
 */
type Resolved = { business_slug: string; fishbowl_slug: string | null } | null
const cache = new Map<string, { at: number; value: Resolved }>()
const TTL_MS = 60_000

async function resolveDomain(host: string): Promise<Resolved> {
  const hit = cache.get(host)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value
  let value: Resolved = null
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/resolve_domain`, {
      method: 'POST',
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Content-Profile': 'mfb',
        'Accept-Profile': 'mfb',
      },
      body: JSON.stringify({ p_host: host }),
    })
    if (res.ok) {
      const rows = (await res.json()) as Resolved[]
      value = rows[0] ?? null
    }
  } catch {
    value = null
  }
  cache.set(host, { at: Date.now(), value })
  return value
}

const PUBLIC_ON_CUSTOM_DOMAIN = [/^\/f\//, /^\/p\//, /^\/api\/public\//, /^\/api\/unsubscribe$/, /^\/robots\.txt$/]

export async function proxy(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').split(':')[0].toLowerCase()
  const { pathname } = request.nextUrl

  if (appConfig.mode === 'multi' && host && !isPrimaryHost(host)) {
    const r = await resolveDomain(host)
    if (!r) return new NextResponse('This domain is not connected to an active account.', { status: 404 })
    if (pathname === '/') {
      const url = request.nextUrl.clone()
      url.pathname = r.fishbowl_slug ? `/f/${r.fishbowl_slug}` : '/coming-soon'
      return NextResponse.rewrite(url)
    }
    if (pathname === '/coming-soon' || PUBLIC_ON_CUSTOM_DOMAIN.some((re) => re.test(pathname))) {
      return NextResponse.next()
    }
    return NextResponse.redirect(new URL(pathname + request.nextUrl.search, appConfig.appUrl))
  }

  return updateSession(request)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}
