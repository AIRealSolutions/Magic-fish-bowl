import { NextResponse, type NextRequest } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { dispatchOutbox } from '@/lib/dispatch'

export const maxDuration = 60

/** Durable outbox worker. Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const got = req.headers.get('authorization') ?? ''
  const want = `Bearer ${secret}`
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return NextResponse.json({ error: { message: 'unauthorized' } }, { status: 401 })
  }
  try {
    const result = await dispatchOutbox(8)
    return NextResponse.json({ data: result })
  } catch (e) {
    console.error('dispatch error', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: { message: 'dispatch failed' } }, { status: 503 })
  }
}
