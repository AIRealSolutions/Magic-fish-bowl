import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyPreferenceToken } from '@/lib/tokens'
import { SubmitButton } from '@/components/SubmitButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Email preferences', robots: { index: false } }

async function load(token: string) {
  const v = verifyPreferenceToken(token)
  if (!v) return null
  const admin = createAdminClient()
  const [{ data: biz }, { data: status }] = await Promise.all([
    admin.from('businesses').select('name, postal_address').eq('id', v.businessId).maybeSingle(),
    admin
      .from('contact_consent_status')
      .select('decision')
      .eq('business_id', v.businessId)
      .eq('contact_id', v.contactId)
      .eq('channel', 'email')
      .eq('purpose', 'marketing')
      .maybeSingle(),
  ])
  if (!biz) return null
  return { ...v, biz, subscribed: status?.decision === 'granted' }
}

async function update(formData: FormData) {
  'use server'
  const token = String(formData.get('token') ?? '')
  const v = verifyPreferenceToken(token)
  if (!v) redirect('/')
  const optIn = formData.get('choice') === 'subscribe'
  const { error } = await createAdminClient().rpc('set_email_preference', {
    p_business: v.businessId,
    p_contact: v.contactId,
    p_opt_in: optIn,
    p_source: 'preference_center',
    p_evidence: { at: new Date().toISOString() },
  })
  if (error) redirect(`/p/${token}?error=1`)
  redirect(`/p/${token}?saved=${optIn ? 'in' : 'out'}`)
}

export default async function PreferencesPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ saved?: string; error?: string }>
}) {
  const { token } = await params
  const sp = await searchParams
  const d = await load(token)
  if (!d) notFound()
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="card w-full max-w-md">
        <h1 className="text-xl font-bold text-gray-900">{d.biz.name}</h1>
        <p className="mt-1 mb-6 text-sm text-gray-500">Email preferences</p>
        {sp.saved === 'out' && <p className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">You have been unsubscribed from marketing email from {d.biz.name}.</p>}
        {sp.saved === 'in' && <p className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">You are subscribed to marketing email from {d.biz.name}.</p>}
        {sp.error && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">Something went wrong. Please try again.</p>}
        <p className="mb-6 text-sm text-gray-700">
          Status: <strong>{d.subscribed ? 'Subscribed to news and offers' : 'Not subscribed to marketing email'}</strong>
        </p>
        <form action={update} className="flex flex-col gap-3">
          <input type="hidden" name="token" value={token} />
          {d.subscribed ? (
            <SubmitButton name="choice" value="unsubscribe" className="btn-primary">Unsubscribe from marketing email</SubmitButton>
          ) : (
            <SubmitButton name="choice" value="subscribe" className="btn-secondary">Subscribe to news and offers</SubmitButton>
          )}
        </form>
        <p className="mt-6 text-xs text-gray-400">
          Your information is held only by {d.biz.name}{d.biz.postal_address ? `, ${d.biz.postal_address}` : ''}. To access or delete it, reply to any email or contact the business directly.
        </p>
      </div>
    </main>
  )
}
