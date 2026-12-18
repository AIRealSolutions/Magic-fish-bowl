import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { SubmitButton } from '@/components/SubmitButton'

export const dynamic = 'force-dynamic'

async function setPassword(formData: FormData) {
  'use server'
  const pw = String(formData.get('password') ?? '')
  if (pw.length < 10) redirect('/biz/reset?error=' + encodeURIComponent('Use at least 10 characters.'))
  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password: pw })
  if (error) redirect('/biz/reset?error=' + encodeURIComponent(error.message))
  redirect('/biz/dashboard?ok=' + encodeURIComponent('Password updated.'))
}

export default async function ResetPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <form action={setPassword} className="card w-full max-w-sm space-y-4">
        <h1 className="text-xl font-bold">Choose a new password</h1>
        <Flash ok={ok} error={error} />
        <input name="password" type="password" minLength={10} required className="input" autoComplete="new-password" />
        <SubmitButton>Save password</SubmitButton>
      </form>
    </main>
  )
}
