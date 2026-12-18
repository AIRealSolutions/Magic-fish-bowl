import 'server-only'
import type { NextRequest } from 'next/server'

/** CSRF defence for cookie-authenticated form posts to route handlers. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return req.headers.get('sec-fetch-site') === 'same-origin'
  try {
    return new URL(origin).host === req.headers.get('host')
  } catch {
    return false
  }
}
