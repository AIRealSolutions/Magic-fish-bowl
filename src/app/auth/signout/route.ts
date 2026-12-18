import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  await supabase.auth.signOut()
  const res = NextResponse.redirect(new URL('/biz?login=1', req.nextUrl.origin), 303)
  res.cookies.delete('mfb_business')
  return res
}
