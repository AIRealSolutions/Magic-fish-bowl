import 'server-only'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function secret(): string {
  const s = process.env.MFB_TOKEN_SECRET
  if (!s || s.length < 32) throw new Error('MFB_TOKEN_SECRET must be set (32+ chars)')
  return s
}

const b64url = (b: Buffer) => b.toString('base64url')

/**
 * Signed, login-free preference/unsubscribe token for one contact of one
 * business. Stateless: rotate MFB_TOKEN_SECRET to invalidate all links.
 */
export function signPreferenceToken(businessId: string, contactId: string): string {
  const payload = b64url(Buffer.from(JSON.stringify({ b: businessId, c: contactId, v: 1 })))
  const sig = b64url(createHmac('sha256', secret()).update('pref.' + payload).digest()).slice(0, 32)
  return `${payload}.${sig}`
}

export function verifyPreferenceToken(token: string): { businessId: string; contactId: string } | null {
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const expected = b64url(createHmac('sha256', secret()).update('pref.' + payload).digest()).slice(0, 32)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof data.b !== 'string' || typeof data.c !== 'string') return null
    return { businessId: data.b, contactId: data.c }
  } catch {
    return null
  }
}

export function newOpaqueToken(): string {
  return b64url(randomBytes(24))
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Non-reversible, salted hash for rate-limit buckets (no raw IPs stored). */
export function hashForBucket(value: string): string {
  return createHmac('sha256', secret()).update('rl.' + value).digest('hex').slice(0, 32)
}
