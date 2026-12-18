import Link from 'next/link'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/server'
import { ACTIVE_BUSINESS_COOKIE, getUser } from '@/lib/tenant'
import { hashToken } from '@/lib/tokens'
import { friendlyDbError } from '@/lib/http'
import { SubmitButton } from '@/components/SubmitButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Join team', robots: { index: false } }

async function accept(formData: FormData) {
  'use server'
  const token = String(formData.get('token') ?? '')
  const user = await getUser()
  if (!user?.email) redirect(`/biz?login=1&next=/invite/${token}`)
  const { data, error } = await createAdminClient().rpc('accept_invite', {
    p_user: user.id,
    p_email: user.email,
    p_token_hash: hashToken(token),
  })
  if (error) redirect(`/invite/${token}?error=${encodeURIComponent(friendlyDbError(error))}`)
  ;(await cookies()).set(ACTIVE_BUSINESS_COOKIE, data as string, { httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  redirect('/biz/dashboard?ok=' + encodeURIComponent('Welcome to the team!'))
}

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { token } = await params
  const { error } = await searchParams
  const { data: invite } = await createAdminClient()
    .from('business_invites')
    .select('email, role, expires_at, accepted_at, business:businesses(name)')
    .eq('token_hash', hashToken(token))
    .maybeSingle()
  const user = await getUser()
  const valid = invite && !invite.accepted_at && new Date(invite.expires_at) > new Date()
  const bizName = (invite?.business as unknown as { name: string } | null)?.name

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="card w-full max-w-md text-center">
        {!valid ? (
          <p className="text-sm text-gray-600">This invitation is invalid, already used or expired.</p>
        ) : (
          <>
            <h1 className="text-xl font-bold">Join {bizName}</h1>
            <p className="mt-2 text-sm text-gray-500">You were invited as <strong>{invite.role}</strong> ({invite.email}).</p>
            {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {user ? (
              <form action={accept} className="mt-6">
                <input type="hidden" name="token" value={token} />
                <SubmitButton className="btn-primary w-full">Accept invitation</SubmitButton>
                <p className="mt-3 text-xs text-gray-400">Signed in as {user.email}</p>
              </form>
            ) : (
              <div className="mt-6 flex flex-col gap-2">
                <Link className="btn-primary" href={`/biz?next=/invite/${token}`}>Create account with {invite.email}</Link>
                <Link className="btn-secondary" href={`/biz?login=1&next=/invite/${token}`}>I already have an account</Link>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
